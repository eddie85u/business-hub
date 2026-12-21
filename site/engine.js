// A small 3D engine for blocks, straight on WebGL2, so the page needs no 3D library. It draws one shape many times: a box
// with round edges. With its edges fully round, the same shape is a cylinder or a ball.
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

const SUN = unit([-.52, .5, 1.2]);
/* palette:start */
const TONE = { floor: '#2843c4', under: '#1d37b3', low: [0.5, 0.56, 0.86], high: [0.92, 0.93, 0.98], rim: [0.537, 0.596, 0.875], glow: [0.919, 1, 0.466], lamp: [0.202, 0.22, 0.103], grid: [0.121, 0.129, 0.134], hand: [0.09, 0.1, 0.08], wave: [0.414, 0.45, 0.21] };
/* palette:end */
const tone = (name) => { const c = TONE[name], n = typeof c === 'string' ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) : c; return `vec3(${n.map((x) => x.toFixed(4)).join(', ')})`; };
const SIZE = 18; // numbers per block: centre 3, half size 3, round edge 2, turn 4, colour 3 and own light 1, label 1 and how visible 1

const SHAPE = `#version 300 es
precision highp float;
layout(location=0) in vec3 aSide; layout(location=1) in vec3 aOut;
layout(location=2) in vec3 iAt; layout(location=3) in vec3 iHalf; layout(location=4) in vec2 iEdge; layout(location=5) in vec4 iTurn; layout(location=6) in vec4 iColor; layout(location=7) in vec2 iTag;
uniform mat4 uSee;
out vec3 vAt, vOut, vIn; flat out vec3 vHalf; flat out vec4 vColor; flat out vec2 vTag; out float vUp;
vec3 rot(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  vec3 r = min(vec3(iEdge.x, iEdge.x, iEdge.y), iHalf), p = aSide * (iHalf - r) + aOut * r, n = normalize(aOut / max(r, vec3(1e-4)));
  vIn = p; vUp = n.z; vHalf = iHalf; vColor = iColor; vTag = iTag; vOut = rot(iTurn, n); vAt = iAt + rot(iTurn, p);
  gl_Position = uSee * vec4(vAt, 1.);
}`;
const COMMON = `#version 300 es
precision highp float; precision highp sampler2DShadow; precision highp sampler2DArray;
uniform vec3 uEye, uSun, uCore, uHand; uniform float uFlat, uGlow, uHandOn; uniform mat4 uSunSee; uniform sampler2DShadow uShade; uniform vec4 uWave[3];
out vec4 color;
float lit(vec3 p) {
  vec3 s = (uSunSee * vec4(p, 1.)).xyz * .5 + .5;
  if (s.x < .01 || s.y < .01 || s.x > .99 || s.y > .99) return 1.;
  float sum = 0., px = 1.3 / float(textureSize(uShade, 0).x);
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) sum += texture(uShade, vec3(s.xy + vec2(x, y) * px, s.z - .0016));
  return sum / 9.;
}`;
const PAINT = `${COMMON}
in vec3 vAt, vOut, vIn; flat in vec3 vHalf; flat in vec4 vColor; flat in vec2 vTag; in float vUp;
uniform sampler2DArray uTags;
void main() {
  vec3 n = normalize(vOut), v = normalize(uEye - vAt), base = vColor.rgb;
  if (vTag.y > 0. && vUp > .9) { vec4 t = texture(uTags, vec3(vIn.xy / vHalf.xy * .5 + .5, vTag.x)); base = mix(base, t.rgb / max(t.a, .001), t.a * vTag.y); }
  float s = lit(vAt + n * .035), sun = max(dot(n, uSun), 0.) * s;
  // The sky from above, and the blue of the floor from below
  vec3 air = mix(${tone('low')}, ${tone('high')}, smoothstep(-.6, 1., n.z)) * mix(.86, 1., smoothstep(0., .8, vAt.z));
  vec3 c = base * (air * .72 + vec3(1., .985, .93) * sun * .55);
  vec3 d = uCore - vAt; c += (base * .75 + .25) * ${tone('glow')} * uGlow * max(dot(n, normalize(d)) * .7 + .3, 0.) * .85 / (1. + dot(d, d) * .55) * (1. - smoothstep(.1, .28, vColor.a));
  vec3 h = uHand - vAt; c += base * vec3(.95, .97, 1.) * uHandOn * max(dot(n, normalize(h)), 0.) * .55 / (1. + dot(h, h) * .3);
  c += pow(max(dot(n, normalize(uSun + v)), 0.), 70.) * .4 * s + pow(max(dot(n, normalize(normalize(h) + v)), 0.), 90.) * .5 * uHandOn;
  c += ${tone('rim')} * pow(1. - max(dot(n, v), 0.), 4.) * .28;
  c = mix(c, base * 1.02, vColor.a);
  color = vec4(mix(c, base, uFlat), 1.);
}`;
const FLOOR_AT = `#version 300 es
precision highp float; layout(location=0) in vec2 aAt; uniform mat4 uSee; out vec3 vAt;
void main() { vAt = vec3(aAt * 60., 0.); gl_Position = uSee * vec4(vAt, 1.); }`;
const FLOOR = `${COMMON}
in vec3 vAt; uniform float uGrid;
void main() {
  vec3 blue = ${tone('floor')}, c = blue; float far = length(vAt.xy), on = 1. - uFlat;
  c = mix(${tone('under')}, c, mix(1., lit(vAt + vec3(0., 0., .01)), on));
  vec2 g = vAt.xy / 2., w = fwidth(g), l = smoothstep(w * 1.2, w * .2, abs(fract(g - .5) - .5));
  c += max(l.x, l.y) * uGrid * on * ${tone('grid')} * smoothstep(17., 4., far);
  vec2 d = vAt.xy - uCore.xy; c += ${tone('lamp')} * uGlow * on * exp(-dot(d, d) * .11);
  vec2 h = vAt.xy - uHand.xy; c += ${tone('hand')} * uHandOn * on * exp(-dot(h, h) * .22);
  for (int i = 0; i < 3; i++) { float r = length(vAt.xy - uWave[i].xy) - uWave[i].z * 6.5; c += ${tone('wave')} * uWave[i].w * on * exp(-r * r * 5.); }
  color = vec4(c, 1.);
}`;

function mesh(k = 5) {
  const at = [], index = [], cols = 4 * (k + 1), rows = 2 * (k + 1);
  for (let q = 0; q < 4; q++) for (let i = 0; i <= k; i++) {
    const a = (q + i / k) * Math.PI / 2, x = q === 0 || q === 3 ? 1 : -1, y = q < 2 ? 1 : -1;
    for (const z of [1, -1]) for (let j = 0; j <= k; j++) { const b = (z > 0 ? 1 - j / k : -j / k) * Math.PI / 2; at.push(x, y, z, Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)); }
  }
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows - 1; r++) { const a = c * rows + r, b = ((c + 1) % cols) * rows + r; index.push(a, a + 1, b, b, a + 1, b + 1); }
  for (const r of [0, rows - 1]) { const [a, b, c, d] = [0, 1, 2, 3].map((q) => q * (k + 1) * rows + r); index.push(a, b, c, a, c, d); }
  return [new Float32Array(at), new Uint16Array(index)];
}

/** One canvas with its own scene. Gives null where WebGL2 is not there, and the page keeps its flat picture. */
export function engine(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const program = (vs, fs) => {
    const p = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s); }
    gl.linkProgram(p);
    const seen = {}; return { p, u: (n) => (seen[n] ??= gl.getUniformLocation(p, n)) };
  };
  const paint = program(SHAPE, PAINT), floor = program(FLOOR_AT, FLOOR), dark = program(SHAPE, '#version 300 es\nprecision lowp float; void main() {}');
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
  let from = 0; [3, 3, 2, 4, 4, 2].forEach((n, i) => { gl.enableVertexAttribArray(i + 2); gl.vertexAttribPointer(i + 2, n, gl.FLOAT, false, SIZE * 4, from * 4); gl.vertexAttribDivisor(i + 2, 1); from += n; });
  const plane = gl.createVertexArray(); gl.bindVertexArray(plane);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const DEPTH = Math.min(2048, gl.getParameter(gl.MAX_TEXTURE_SIZE)), map = gl.createTexture(), frame = gl.createFramebuffer();
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, map); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, DEPTH, DEPTH);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, map, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.enable(gl.DEPTH_TEST);
  let data = new Float32Array(SIZE * 256), n = 0, tags = null;
  const sunSee = (r) => { const a = unit(cross(SUN, [0, 0, 1])), b = cross(SUN, a); return new Float32Array([a[0] / r, b[0] / r, -SUN[0] / 16, 0, a[1] / r, b[1] / r, -SUN[1] / 16, 0, a[2] / r, b[2] / r, -SUN[2] / 16, 0, 0, 0, 0, 1]); };

  return {
    ready,
    size(w, h, dpr) { const W = Math.round(w * dpr), H = Math.round(h * dpr); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; } },
    // One label per block: `paper(c, i)` draws number i on a sheet of 512 by 256. A few at a time, so a phone keeps scrolling.
    async labels(count, paper) {
      const page = document.createElement('canvas'), c = page.getContext('2d'); page.width = 512; page.height = 256;
      gl.activeTexture(gl.TEXTURE1); if (tags) gl.deleteTexture(tags); tags = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tags);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 10, gl.RGBA8, 512, 256, count); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      for (let i = 0; i < count; i++) { if (i && i % 3 === 0) { await rest(0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tags); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); } c.clearRect(0, 0, 512, 256); paper(c, i); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, 512, 256, 1, gl.RGBA, gl.UNSIGNED_BYTE, page); }
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      const more = gl.getExtension('EXT_texture_filter_anisotropic'); if (more) gl.texParameterf(gl.TEXTURE_2D_ARRAY, more.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    },
    clear() { n = 0; },
    put(at, half, edge, q, color, own = 0, tag = 0, seen = 0) {
      if (n * SIZE >= data.length) { const more = new Float32Array(data.length * 2); more.set(data); data = more; }
      data.set([...at, ...half, edge[0], edge[1], ...q, ...color, own, tag, seen], n++ * SIZE);
    },
    draw(cam, { flat = 0, glow = 1, core = [0, 0, 1], hand = null, handOn = 0, waves = [], reach = 9, grid = 1 }) {
      const see = sunSee(reach);
      gl.bindBuffer(gl.ARRAY_BUFFER, each); gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, n * SIZE), gl.DYNAMIC_DRAW);
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.viewport(0, 0, DEPTH, DEPTH); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(dark.p); gl.uniformMatrix4fv(dark.u('uSee'), false, see); gl.bindVertexArray(vao);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3); gl.drawElementsInstanced(gl.TRIANGLES, index.length, gl.UNSIGNED_SHORT, 0, n); gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(...[1, 3, 5].map((i) => parseInt(TONE.floor.slice(i, i + 2), 16) / 255), 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const rings = new Float32Array(12); waves.slice(-3).forEach((w, i) => rings.set([w.x, w.y, w.age, w.on], i * 4));
      for (const g of [paint, floor]) {
        gl.useProgram(g.p); gl.uniformMatrix4fv(g.u('uSee'), false, cam.see); gl.uniformMatrix4fv(g.u('uSunSee'), false, see);
        gl.uniform3fv(g.u('uEye'), cam.eye); gl.uniform3fv(g.u('uSun'), SUN); gl.uniform3fv(g.u('uCore'), core); gl.uniform3fv(g.u('uHand'), hand ?? [0, 0, 5]);
        gl.uniform1f(g.u('uFlat'), flat); gl.uniform1f(g.u('uGlow'), glow); gl.uniform1f(g.u('uHandOn'), hand ? handOn : 0); gl.uniform4fv(g.u('uWave'), rings); gl.uniform1i(g.u('uShade'), 0);
        if (g === paint) { gl.uniform1i(g.u('uTags'), 1); gl.bindVertexArray(vao); gl.drawElementsInstanced(gl.TRIANGLES, index.length, gl.UNSIGNED_SHORT, 0, n); }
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
