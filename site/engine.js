// A small 3D engine for blocks, straight on WebGL2, so the page needs no 3D library. It draws one shape many times: a box
// with round edges. With its edges fully round, the same shape is a cylinder, a pill or a ball. Narrower at the top, it is
// a cone, a pyramid or a roof. A ring is a row of pills (see `arc` in blocks.js).
// The floor is x and y, and z goes up. Seen from the usual camera, x runs to the right and y comes towards you.
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
// Turns, as quaternions
export const turn = (axis, angle) => { const s = Math.sin(angle / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)]; };
export const both = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const spin = (q, v) => { const t = cross(q, v).map((x, i) => x + q[3] * v[i]); return add(v, cross(q, t), 2); };
export const STILL = [0, 0, 0, 1];
export const STRIP = .32; // how deep the name of a block is, along its front edge

/* The finish. Each one says how the blocks and what stands on them (`toy`) take the light: how far the light wraps around,
   how strong the shine is, how tight, and how much of the sky they mirror. Then for all: `near` is the soft shade where
   two things meet, `rim` the light around the outline, `bevel` the light on the round edges, `soft` how wide a shadow's
   edge grows, `plain` how much each side is one flat tone, `round` how round the edges are. `body` and `name` repaint
   the blocks and their names. To change the finish of the page, change FINISH in blocks.js. */
export const LOOKS = {
  clay: { block: [.6, 0, 8, 0], toy: [.6, 0, 8, 0], near: 1, rim: .06, bevel: 0, soft: 1.6, round: 1.6 },
  satin: { block: [.3, .14, 24, .08], toy: [.3, .14, 24, .08], near: .85, rim: .18, bevel: .12, soft: 1.1 },
  gloss: { block: [.1, .7, 110, .38], toy: [.1, .7, 110, .38], near: .7, rim: .28, bevel: .3, soft: .8, round: .9 },
  porcelain: { block: [.15, .8, 200, .55], toy: [.45, 0, 8, 0], near: .8, rim: .2, bevel: .35, soft: 1, round: 1.2 },
  paper: { block: [.1, 0, 8, 0], toy: [.1, 0, 8, 0], near: .5, rim: 0, bevel: 0, soft: .3, plain: .85, round: .3 },
  duo: { block: [.45, .03, 12, .02], toy: [.14, .5, 70, .25], near: .9, rim: .16, bevel: .14, soft: 1.15 },
  cream: { block: [.45, .04, 14, .03], toy: [.2, .35, 60, .18], near: .9, rim: .1, bevel: .1, soft: 1.15, body: '#f1ebdc' },
  night: { block: [.3, .3, 40, .25], toy: [.25, .3, 60, .16], near: .7, rim: .34, bevel: .3, soft: 1, body: '#2a2d36', name: '#f6f3eb' },
};

const SUN = unit([-.52, .5, 1.2]);
/* palette:start */
const TONE = { floor: '#33343a', under: '#1b1c21', low: [0.408, 0.412, 0.427], high: [0.871, 0.875, 0.875], rim: [0.561, 0.561, 0.576], glow: [0.93, 1, 0.476], lamp: [0.205, 0.22, 0.105], grid: [0.122, 0.125, 0.106], hand: [0.09, 0.1, 0.08], wave: [0.419, 0.45, 0.214], side1: '#bac4ec', side2: '#8696dd', core1: '#a4b350', core2: '#7c8938' };
/* palette:end */
const tone = (name) => { const c = TONE[name], n = typeof c === 'string' ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) : c; return `vec3(${n.map((x) => x.toFixed(4)).join(', ')})`; };
// How many samples a soft shadow takes. Fewer show as dots in the shadow of what floats high; more cost time on every pixel.
const TAPS = Number(new URLSearchParams(globalThis.location?.search).get('taps')) || 20;
const SIZE = 22; // numbers per shape: centre 3, half size 3, round edge 2, turn 4, colour 3 and own light 1, name 1 and how visible 1, how narrow the top is 2, what it is 1, how high above the floor it floats 1

const SHAPE = `#version 300 es
precision highp float;
layout(location=0) in vec3 aSide; layout(location=1) in vec3 aOut;
layout(location=2) in vec3 iAt; layout(location=3) in vec3 iHalf; layout(location=4) in vec2 iEdge; layout(location=5) in vec4 iTurn; layout(location=6) in vec4 iColor; layout(location=7) in vec2 iTag; layout(location=8) in vec4 iForm;
uniform mat4 uSee;
out vec3 vAt, vOut, vIn; flat out vec3 vHalf; flat out vec4 vColor; flat out vec3 vTag; out float vUp, vRound; flat out float vFloat;
vec3 rot(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  vec3 r = min(vec3(iEdge.x, iEdge.x, iEdge.y), iHalf), p = aSide * (iHalf - r) + aOut * r, n = normalize(aOut / max(r, vec3(1e-4)));
  vUp = n.z; vIn = p; vRound = (1. - max(abs(aOut.x), max(abs(aOut.y), abs(aOut.z)))) * (1. - smoothstep(.3, .7, r.x / min(iHalf.x, iHalf.y)));
  // Narrower at the top: the sides lean in
  vec2 lean = abs(n.xy) * iHalf.xy * (1. - iForm.xy) / (2. * iHalf.z);
  p.xy *= mix(vec2(1.), iForm.xy, p.z / iHalf.z * .5 + .5); n = normalize(vec3(n.xy, n.z + lean.x + lean.y));
  vHalf = iHalf; vColor = iColor; vTag = vec3(iTag, iForm.z); vFloat = iForm.w; vOut = rot(iTurn, n); vAt = iAt + rot(iTurn, p);
  gl_Position = uSee * vec4(vAt, 1.);
}`;
const COMMON = `#version 300 es
precision highp float; precision highp sampler2DShadow; precision highp sampler2DArray;
uniform vec3 uEye, uSun, uCore, uHand; uniform float uFlat, uGlow, uHandOn; uniform mat4 uSunSee; uniform vec4 uWave[3];
uniform sampler2DShadow uShade; uniform sampler2D uDeep, uTop; uniform vec4 uSoft; uniform int uTaps; uniform vec4 uMood; uniform float uBlur;
out vec4 color;
float grain() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832; }
vec2 ring(int i, int n, float a) { float t = float(i) * 2.39996 + a; return vec2(cos(t), sin(t)) * sqrt((float(i) + .5) / float(n)); }
// How much sun reaches a point. The edge of a shadow is wider the further away the thing that casts it.
float lit(vec3 p, float a) {
  vec3 s = (uSunSee * vec4(p, 1.)).xyz * .5 + .5;
  if (s.x < .01 || s.y < .01 || s.x > .99 || s.y > .99) return 1.;
  float deep = 0., hits = 0.;
  for (int i = 0; i < 5; i++) { float d = texture(uDeep, s.xy + ring(i, 5, a) * uSoft.x).r; if (d < s.z - .0022) { deep += d; hits += 1.; } }
  if (hits < .5) return 1.;
  float wide = clamp((s.z - deep / hits) * uSoft.y, uSoft.z, uSoft.x), sum = 0.;
  for (int i = 0; i < uTaps && i < 32; i++) sum += texture(uShade, vec3(s.xy + ring(i, uTaps, a) * wide, s.z - .0016));
  return sum / float(uTaps);
}
// The soft shade where two things meet. A picture of the heights, taken from straight above and blurred, says how much higher
// the things around a point are than the point itself. With ground at 1 it reads only what rests on the floor.
float near(vec3 p, vec3 n, float ground) {
  float up = smoothstep(.15, .6, n.z); if (uMood.x * up < .01) return 1.;
  vec2 at = (p.xy + n.xy * .05) * uSoft.w + .5, a = textureLod(uTop, at, uBlur - 1.).rg, b = textureLod(uTop, at, uBlur + .7).rg;
  float h = mix(a.r, a.g, ground) - p.z, wide = mix(b.r, b.g, ground) - p.z;
  return 1. - uMood.x * up * min(clamp(h / .1, 0., 1.) * .45 + clamp(wide / .16, 0., 1.) * .45, .75) * (1. - smoothstep(.7, 1.5, max(h, wide)));
}`;
const PAINT = `${COMMON}
in vec3 vAt, vOut, vIn; flat in vec3 vHalf; flat in vec4 vColor; flat in vec3 vTag; in float vUp, vRound;
uniform sampler2DArray uTags; uniform vec4 uLook[2]; uniform vec3 uName;
void main() {
  vec3 n = normalize(vOut), v = normalize(uEye - vAt), base = vColor.rgb;
  float front = (vHalf.y - vIn.y) / ${STRIP.toFixed(2)};
  if (vTag.y > 0. && vUp > .9 && front < 1.) { float t = texture(uTags, vec3(vIn.x / vHalf.x * .5 + .5, 1. - front, vTag.x)).a; base = mix(base, uName, t * vTag.y); }
  vec4 look = uLook[vTag.z > .5 ? 1 : 0];
  float a = grain(), s = lit(vAt + n * .035, a), by = near(vAt, n, 0.), sun = clamp((dot(n, uSun) + look.x) / (1. + look.x), 0., 1.) * s;
  // The sky from above, and the blue of the floor from below
  vec3 air = mix(${tone('low')}, ${tone('high')}, smoothstep(-.6, 1., n.z)) * mix(.86, 1., smoothstep(0., .8, vAt.z));
  vec3 c = base * (air * .68 * by + vec3(1., .985, .93) * sun * .44 * mix(1., by, .4));
  vec3 d = uCore - vAt; c += (base * .75 + .25) * ${tone('glow')} * uGlow * max(dot(n, normalize(d)) * .7 + .3, 0.) * .85 / (1. + dot(d, d) * .55) * (1. - smoothstep(.1, .28, vColor.a));
  vec3 h = uHand - vAt; c += base * vec3(.95, .97, 1.) * uHandOn * max(dot(n, normalize(h)), 0.) * .55 / (1. + dot(h, h) * .3);
  c += pow(max(dot(n, normalize(uSun + v)), 0.), look.z) * look.y * s + pow(max(dot(n, normalize(normalize(h) + v)), 0.), 90.) * .5 * uHandOn;
  // What it mirrors: the sky above and the floor below, more where the eye skims the surface
  vec3 back = reflect(-v, n), sky = mix(${tone('floor')} * 1.2, vec3(.96, .97, 1.), smoothstep(-.2, .5, back.z)) + smoothstep(.8, .97, dot(back, uSun)) * .5;
  c = mix(c, sky * (base * .35 + .65), look.w * (.22 + .78 * pow(1. - max(dot(n, v), 0.), 4.)) * mix(.5, 1., by));
  c += ${tone('rim')} * pow(1. - max(dot(n, v), 0.), 4.) * uMood.y;
  c += base * smoothstep(0., .22, vRound) * max(n.z, 0.) * (.4 + .6 * s) * uMood.z;
  c = mix(c, base * 1.02, vColor.a);
  // The logo's three tones: the top, the side on the left, the side on the right
  vec3 f = abs(n), tint = f.z > .55 ? vec3(1.) : f.y > f.x ? ${tone('side1')} : ${tone('side2')};
  vec3 one = vTag.z > 1.5 && f.z < .55 ? (f.y > f.x ? ${tone('core1')} : ${tone('core2')}) : base * tint;
  c = mix(c, base * mix(vec3(1.), tint, .8) * (.9 + .1 * s), uMood.w * (1. - uFlat));
  color = vec4(mix(c, one, uFlat), 1.);
}`;
const FLOOR_AT = `#version 300 es
precision highp float; layout(location=0) in vec2 aAt; uniform mat4 uSee; out vec3 vAt;
void main() { vAt = vec3(aAt * 60., 0.); gl_Position = uSee * vec4(vAt, 1.); }`;
const FLOOR = `${COMMON}
in vec3 vAt; uniform float uGrid;
void main() {
  vec3 blue = ${tone('floor')}, c = blue; float far = length(vAt.xy), on = 1. - uFlat, a = grain();
  c = mix(${tone('under')}, c, mix(1., lit(vAt + vec3(0., 0., .01), a) * mix(1., near(vAt, vec3(0., 0., 1.), 1.), .8), on));
  vec2 g = vAt.xy / 2., w = fwidth(g), l = smoothstep(w * 1.2, w * .2, abs(fract(g - .5) - .5));
  c += max(l.x, l.y) * uGrid * on * ${tone('grid')} * smoothstep(17., 4., far);
  vec2 d = vAt.xy - uCore.xy; c += ${tone('lamp')} * uGlow * on * exp(-dot(d, d) * .11);
  vec2 h = vAt.xy - uHand.xy; c += ${tone('hand')} * uHandOn * on * exp(-dot(h, h) * .22);
  for (int i = 0; i < 3; i++) { float r = length(vAt.xy - uWave[i].xy) - uWave[i].z * 6.5; c += ${tone('wave')} * uWave[i].w * on * exp(-r * r * 5.); }
  color = vec4(c, 1.);
}`;

function mesh(k = 7) {
  const at = [], index = [], cols = 4 * (k + 1), rows = 2 * (k + 1);
  for (let q = 0; q < 4; q++) for (let i = 0; i <= k; i++) {
    const a = (q + i / k) * Math.PI / 2, x = q === 0 || q === 3 ? 1 : -1, y = q < 2 ? 1 : -1;
    for (const z of [1, -1]) for (let j = 0; j <= k; j++) { const b = (z > 0 ? 1 - j / k : -j / k) * Math.PI / 2; at.push(x, y, z, Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)); }
  }
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows - 1; r++) { const a = c * rows + r, b = ((c + 1) % cols) * rows + r; index.push(a, a + 1, b, b, a + 1, b + 1); }
  for (const r of [0, rows - 1]) { const [a, b, c, d] = [0, 1, 2, 3].map((q) => q * (k + 1) * rows + r); index.push(a, b, c, a, c, d); }
  return [new Float32Array(at), new Uint16Array(index)];
}

/** One canvas with its own scene, in one finish. Gives null where WebGL2 is not there, and the page keeps its flat picture. */
export function engine(canvas, look = LOOKS.duo) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const program = (vs, fs) => {
    const p = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s); }
    gl.linkProgram(p);
    const seen = {}; return { p, u: (n) => (seen[n] ??= gl.getUniformLocation(p, n)) };
  };
  const paint = program(SHAPE, PAINT), floor = program(FLOOR_AT, FLOOR), dark = program(SHAPE, '#version 300 es\nprecision highp float; in vec3 vAt; flat in float vFloat; out vec4 high; void main() { high = vec4(vAt.z, vAt.z * (1. - smoothstep(.1, .6, vFloat)), 0., 1.); }');
  // The graphics card prepares the three programs by itself. Asking it too early would stop the page until it is done.
  const side = gl.getExtension('KHR_parallel_shader_compile'), rest = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const ready = (async () => {
    for (const { p } of [paint, floor, dark]) {
      do await rest(16); while (side && !gl.isContextLost() && !gl.getProgramParameter(p, side.COMPLETION_STATUS_KHR));
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s)).join('\n'));
    }
  })();
  const [points, index] = mesh();
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
  for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12); }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
  const each = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, each);
  let from = 0; [3, 3, 2, 4, 4, 2, 4].forEach((n, i) => { gl.enableVertexAttribArray(i + 2); gl.vertexAttribPointer(i + 2, n, gl.FLOAT, false, SIZE * 4, from * 4); gl.vertexAttribDivisor(i + 2, 1); from += n; });
  const plane = gl.createVertexArray(); gl.bindVertexArray(plane);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  // Two pictures of the scene: how far things are from the sun, for the shadows, and how high they are seen from straight above,
  // for the shade where things meet. The second needs numbers with a fraction in a picture: without them that shade is left out.
  const DEPTH = Math.min(2048, gl.getParameter(gl.MAX_TEXTURE_SIZE)), HIGH = 512, fine = gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float');
  const picture = (unit, kind, size, how, levels = 1) => { const map = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, map); gl.texStorage2D(gl.TEXTURE_2D, levels, kind, size, size); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], ...how]) gl.texParameteri(gl.TEXTURE_2D, k, v); return map; };
  const shade = { size: DEPTH, frame: gl.createFramebuffer(), map: picture(0, gl.DEPTH_COMPONENT24, DEPTH, [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) };
  gl.bindFramebuffer(gl.FRAMEBUFFER, shade.frame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shade.map, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
  const top = fine && { size: HIGH, frame: gl.createFramebuffer(), map: picture(3, gl.RG16F, HIGH, [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR]], 8) };
  if (top) { const far = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, far); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, HIGH, HIGH); gl.bindFramebuffer(gl.FRAMEBUFFER, top.frame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, top.map, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, far); }
  // The picture from the sun, read once more as plain numbers
  const plainly = gl.createSampler(); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.NONE]]) gl.samplerParameteri(plainly, k, v);
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, shade.map); gl.bindSampler(2, plainly);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.enable(gl.DEPTH_TEST);
  let data = new Float32Array(SIZE * 512), n = 0, tags = null;
  const sunSee = (r) => { const a = unit(cross(SUN, [0, 0, 1])), b = cross(SUN, a); return new Float32Array([a[0] / r, b[0] / r, -SUN[0] / 16, 0, a[1] / r, b[1] / r, -SUN[1] / 16, 0, a[2] / r, b[2] / r, -SUN[2] / 16, 0, 0, 0, 0, 1]); };
  const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);

  return {
    ready, look,
    size(w, h, dpr) { const W = Math.round(w * dpr), H = Math.round(h * dpr); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; } },
    // One name per block: `paper(c, i)` writes number i on a strip of 1024 by 128. A few at a time, so a phone keeps scrolling.
    async labels(count, paper) {
      const page = document.createElement('canvas'), c = page.getContext('2d', { willReadFrequently: true }); page.width = 1024; page.height = 128;
      gl.activeTexture(gl.TEXTURE1); if (tags) gl.deleteTexture(tags); tags = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tags);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 8, gl.RGBA8, 1024, 128, count);
      for (let i = 0; i < count; i++) { if (i && i % 3 === 0) { await rest(0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tags); } c.clearRect(0, 0, 1024, 128); paper(c, i); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, 1024, 128, 1, gl.RGBA, gl.UNSIGNED_BYTE, page); }
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, gl.CLAMP_TO_EDGE);
      const more = gl.getExtension('EXT_texture_filter_anisotropic'); if (more) gl.texParameterf(gl.TEXTURE_2D_ARRAY, more.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    },
    clear() { n = 0; },
    // `kind`: 0 a block, 1 what stands on it, 2 the core. `narrow`: how wide and deep the top is, next to the base. `aloft`: how high above the floor it floats.
    put(at, half, edge, q, color, own = 0, tag = 0, seen = 0, narrow = null, kind = 0, aloft = 0) {
      if (n * SIZE >= data.length) { const more = new Float32Array(data.length * 2); more.set(data); data = more; }
      const o = n++ * SIZE; data.set(at, o); data.set(half, o + 3); data[o + 6] = edge[0]; data[o + 7] = edge[1]; data.set(q, o + 8); data.set(color, o + 12);
      data[o + 15] = own; data[o + 16] = tag; data[o + 17] = seen; data[o + 18] = narrow ? narrow[0] : 1; data[o + 19] = narrow ? narrow[1] : 1; data[o + 20] = kind; data[o + 21] = aloft;
    },
    // `fine` from 1 down to 0 takes fewer samples for the soft shadows, on a slow device. `close` from 1 down to 0 takes away
    // the shade where two things meet: blocks that grow into one wall have no such shade between them.
    draw(cam, { flat = 0, glow = 1, core = [0, 0, 1], hand = null, handOn = 0, waves = [], reach = 9, grid = 1, fine = 1, close = 1 }) {
      const see = sunSee(reach), above = new Float32Array([1 / reach, 0, 0, 0, 0, 1 / reach, 0, 0, 0, 0, -1 / 8, 0, 0, 0, 7 / 8, 1]);
      gl.bindBuffer(gl.ARRAY_BUFFER, each); gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, n * SIZE), gl.DYNAMIC_DRAW);
      gl.useProgram(dark.p); gl.bindVertexArray(vao);
      for (const [to, m] of [[shade, see], [top, above]]) {
        if (!to) continue;
        gl.bindFramebuffer(gl.FRAMEBUFFER, to.frame); gl.viewport(0, 0, to.size, to.size); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.uniformMatrix4fv(dark.u('uSee'), false, m);
        if (to === shade) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3); }
        gl.drawElementsInstanced(gl.TRIANGLES, index.length, gl.UNSIGNED_SHORT, 0, n); gl.disable(gl.POLYGON_OFFSET_FILL);
      }
      if (top) { gl.activeTexture(gl.TEXTURE3); gl.generateMipmap(gl.TEXTURE_2D); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(...hex(TONE.floor), 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const rings = new Float32Array(12); waves.slice(-3).forEach((w, i) => rings.set([w.x, w.y, w.age, w.on], i * 4));
      for (const g of [paint, floor]) {
        gl.useProgram(g.p); gl.uniformMatrix4fv(g.u('uSee'), false, cam.see); gl.uniformMatrix4fv(g.u('uSunSee'), false, see);
        gl.uniform3fv(g.u('uEye'), cam.eye); gl.uniform3fv(g.u('uSun'), SUN); gl.uniform3fv(g.u('uCore'), core); gl.uniform3fv(g.u('uHand'), hand ?? [0, 0, 5]);
        gl.uniform1f(g.u('uFlat'), flat); gl.uniform1f(g.u('uGlow'), glow); gl.uniform1f(g.u('uHandOn'), hand ? handOn : 0); gl.uniform4fv(g.u('uWave'), rings);
        gl.uniform1i(g.u('uShade'), 0); gl.uniform1i(g.u('uDeep'), 2); gl.uniform1i(g.u('uTop'), 3);
        // How far to look for what casts a shadow, how fast its edge widens, its narrowest edge, and the size of the picture from above
        gl.uniform4f(g.u('uSoft'), .2 * (look.soft ?? 1) / reach, .85 * (look.soft ?? 1) / reach, .9 / DEPTH, .5 / reach);
        gl.uniform1i(g.u('uTaps'), fine > .5 ? TAPS : 6); gl.uniform1f(g.u('uBlur'), Math.log2(28 / reach)); gl.uniform4f(g.u('uMood'), top ? (look.near ?? .8) * (1 - flat) * close : 0, look.rim ?? .2, look.bevel ?? .1, look.plain ?? 0);
        if (g === paint) { gl.uniform1i(g.u('uTags'), 1); gl.uniform4fv(g.u('uLook'), [...look.block, ...look.toy]); gl.uniform3fv(g.u('uName'), hex(look.name ?? '#1e2026')); gl.bindVertexArray(vao); gl.drawElementsInstanced(gl.TRIANGLES, index.length, gl.UNSIGNED_SHORT, 0, n); }
        else { gl.uniform1f(g.u('uGrid'), grid); gl.bindVertexArray(plane); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
      }
    },
  };
}

/** A camera that looks at `to` from an angle and shows it at X, Y of the canvas, where one block unit is `u` pixels. */
export function camera({ W, H, X, Y, u, yaw, tilt, lens, to = [0, 0, 0] }) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw), st = Math.sin(tilt), ct = Math.cos(tilt), f = 1 / Math.tan(lens / 2), far = (H / 2) * f / u;
  const r = [cs, -sn, 0], up = [-sn * st, -cs * st, ct], back = [sn * ct, cs * ct, st], sx = 2 * X / W - 1, sy = 1 - 2 * Y / H, fx = f * H / W, near = far * .2, end = far * 4;
  const eye = add(to, back, far), A = (end + near) / (end - near), B = -2 * end * near / (end - near);
  const see = new Float32Array(16), deep = far + dot(back, to);
  for (let i = 0; i < 3; i++) { see[i * 4] = fx * r[i] - sx * back[i]; see[i * 4 + 1] = f * up[i] - sy * back[i]; see[i * 4 + 2] = -A * back[i]; see[i * 4 + 3] = -back[i]; }
  see[12] = -fx * dot(r, to) + sx * deep; see[13] = -f * dot(up, to) + sy * deep; see[14] = A * deep + B; see[15] = deep;
  // Where a point of the screen falls, on a plane `z` above the floor
  const touch = (x, y, z = 0) => { const d = add(add(back.map((v) => -v), r, (2 * x / W - 1 - sx) / fx), up, (1 - 2 * y / H - sy) / f); const k = (z - eye[2]) / d[2]; return k > 0 ? add(eye, d, k) : null; };
  return { see, eye, touch, right: r, down: [sn, cs, 0] };
}
