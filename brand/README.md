# The brand's colours

The project's own look: cream and a soft charcoal, cobalt for what you press, and a quiet pear green for the one thing to notice. A light and a dark version, and the device chooses. A hub's own look is its theme, not this.

`palette.json` holds every value. Change a colour there, never in a page, then:

```
node brand/palette.mjs        # writes it into the web page, its 3D scene, the picker, the demo's theme and the logo files
npm run site                  # builds
```

`node brand/palette.mjs other.json` puts in another whole palette. After a change of the lead or accent colour, make the pictures again: the screens, light and dark (`node site/shots.mjs <folder with playwright-core and sharp>`), the link previews and the small icons (`node brand/share.mjs <same folder>`: `share-*.jpg`, `icon-*.png`, `favicon.ico`), and `docs/dashboard.png` with `docs/dashboard-dark.png`. The page for a wrong address and the web manifest read `palette.json` at each build.

## The seven to remember

| Name | Light | Dark | Use |
| --- | --- | --- | --- |
| Soft charcoal, `lead` | `#33343a` | `#33343a` | The opening scene. Cream words on it: 10.8 to 1 |
| Cobalt, `pick` and the hub's `primary` | `#3550c6` | `#3b54b8` | What you press or picked, links, the logo. White words on it: 6.7 to 1 |
| Pear, `accent` | `#d3e36c` | `#c8d86a` | The one thing to notice: the core block, the main button of the web page, the strip above the demo. Dark words on it: 11.2 to 1. Never words |
| Cream, `paper` | `#f6f3eb` | `#252629` | The page. In the dark, between a plain grey and a lifted graphite |
| Ink, `ink` | `#222327` | `#ebe8e1` | Words. On the page: 14.2 to 1, in the dark 12.4 to 1 |
| Charcoal, `night` | `#2b2c30` | `#1f2022` | The dark sections of the web page, code |
| Card, `card` | `#fffdf5` | `#4a4c53` | What lifts off the page (in the hub `#303134` in the dark) |

No pure white page and nothing near black. White is for the 3D blocks and for words on cobalt.

## The hub's theme (`hub` in palette.json, written to `examples/theme/theme.css`)

The names of `themes/README.md`, plus the menu (`bar...`: part of the page, cream by day and charcoal by night) and the strip above the demo (`demo`: pale pear by day `#ebf1b7`, a quiet pear by night `#a7b45d`).

Status only, never decoration:

| | Light | Dark |
| --- | --- | --- |
| Green: `rev`, `good`, `good-soft` | `#1F7A58`, `#DCEEDF`, `#EDF5EC` | `#63C29A`, `#22392D`, `#1E2C26` |
| Amber: `amber`, `warn`, `warn-soft`, `warn-ink` | `#D29A1C`, `#F7EAC3`, `#FBF4DD`, `#6F4E00` | `#DDAE45`, `#3F3519`, `#2E291C`, `#E8C768` |
| Red: `red`, `bad`, `bad-soft`, `bad-ink` | `#C4442E`, `#F6DDD6`, `#FAECE7`, `#8C2A1C` | `#E5735E`, `#47261F`, `#33221F`, `#F2A999` |

Chart lines: revenue is `accent`, cost `#BC6C28` / `#DD9A5E`, EBITDA `#7557A6` / `#AE93DE`, margin `#0F8697` / `#55BDCB`.

## The 3D scene (`scene`)

One version for both modes, since the floor is the soft charcoal in both. `engine` holds the floor and the light, `blocks` the colours of the blocks.

Two choices of the scene are one word each, at the top of `site/blocks.js`:

- `FINISH`: how the blocks are lit. `duo` (matt blocks, a little shine on what stands on them) is in use. The others: `clay`, `satin`, `gloss`, `porcelain`, `paper`, `cream`, `night`. They are the `LOOKS` table of `site/engine.js`.
- `ENDING`: how the hub becomes the logo. `rise` is in use. The others: `open`, `drop`, `stack`, `steps`, `spring`.

To see another without changing a file, add it to the address: `?look=gloss`, `?end=open`.

## The logo files (`logo`)

The mark is a cube with one corner open and the core inside it. A solid has three lit sides, so each colour has two darker tones: `palette.mjs` mixes them from `lead`, `core`, `onDark` and `ink`, for the logo files and for the last picture of the opening scene, which is the mark itself.

On a dark ground: a white cube with pale blue sides, a pear core, white letters. On a light ground: a cobalt cube, a pear core, ink letters. The icon is the white mark on a cobalt square. The demo's mark (`examples/theme/mark.svg`) is the same icon.
