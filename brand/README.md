# The brand's colours

The project's own look: cobalt blue, a pear-green accent, cream and a soft charcoal. A light and a dark version, and the device chooses. A hub's own look is its theme, not this.

`palette.json` holds every value. Change a colour there, never in a page, then:

```
node brand/palette.mjs        # writes it into the web page, its 3D scene, the picker, the demo's theme and the logo files
npm run site                  # builds
```

`node brand/palette.mjs other.json` puts in another whole palette. After a change of the lead or accent colour, make the pictures again: the screens, light and dark (`node site/shots.mjs <folder with playwright-core and sharp>`), the link previews and the small icons (`node brand/share.mjs <same folder>`: `share-*.jpg`, `icon-96.png`, `icon-maskable-512.png`, `favicon.ico`), the other PNG icons and `docs/dashboard.png` with `docs/dashboard-dark.png`. The page for a wrong address and the web manifest read `palette.json` at each build.

## The six to remember

| Name | Light | Dark | Use |
| --- | --- | --- | --- |
| Cobalt, `lead` | `#2843c4` | `#2843c4` | The opening scene, wide bands, what is picked, the main button of the hub. White words on it: 7.8 to 1 |
| Pear, `accent` | `#d9ec6e` | `#d0e264` | The core block, the main button of the web page, small marks. Dark words on it: 12.5 to 1. Never a wide band, never words |
| Cream, `paper` | `#f6f3eb` | `#1f2126` | The page |
| Ink, `ink` | `#1e2026` | `#ece8df` | Words. On the page: 14.7 to 1, in the dark 13.2 to 1 |
| Charcoal, `night` | `#24262d` | `#18191d` | The dark sections of the web page, code. Cream words on it: 13.6 to 1 |
| Card, `card` | `#fffdf5` | `#303237` | What lifts off the page (in the hub `#2a2c31` in the dark) |

No pure white page, no pure black. White is for the 3D blocks and for words on cobalt.

## Web page and picker (`site` in palette.json)

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `soft` | `#5f5f61` | `#afaca8` | Second words, 5.7 and 7.1 to 1 on the page |
| `line` | `#d8d5cf` | `#383a3f` | Thin lines |
| `tile`, `tile-side` | `#eae7e0`, `#cbc9c4` | `#2c2e34`, `#14151a` | A module to press, and its lower edge |
| `band`, `on-band`, `band-side` | `#e7e4dd`, `#1e2026`, `#d9ec6e` | `#292b30`, `#ece8df`, `#d0e264` | The band of the four steps |
| `lead-deep`, `lead-side` | `#1e32b3`, `#110f98` | same | Cobalt one step down, and the lower edge of a cobalt block |
| `accent-side` | `#a3b42f` | `#9bab21` | The lower edge of a pear block |
| `card-side` | `#b2bae3` | `#192c89` | The lower edge of a card |
| `pick`, `on-pick`, `pick-side` | as `lead` | as `lead` | A module that is picked |
| `night-2`, `night-3`, `night-side` | `#34363e`, `#42454c`, `#1c1e24` | `#27282d`, `#35363b`, `#101115` | Raised, line and lower edge inside a dark section |
| `on-night`, `-soft`, `-quiet` | `#f6f3eb`, `#cccac5`, `#aaa9a7` | `#ece8df`, `#c2bfb8`, `#a09d99` | Words on charcoal: 13.6, 9.2 and 6.4 to 1 |
| `foot`, `code` | `#1d1f26`, `#24262d` | `#141418` | The foot of the page, code |
| `ring`, `ring-in` | `#d9ec6e`, `#1d1f26` | `#d0e264`, `#111216` | The two rings of keyboard focus |

## The hub's theme (`hub` in palette.json, written to `examples/theme/theme.css`)

The names of `themes/README.md`, plus these for the menu and what core paints white:

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `canvas`, `surface`, `card`, `border` | `#f6f3eb`, `#e9e6df`, `#fffdf5`, `#d6d3cd` | `#1f2126`, `#26282d`, `#2a2c31`, `#3c3e43` | Page, quiet area, card, line |
| `ink`, `muted` | `#1e2026`, `#636465` | `#ece8df`, `#aaa8a4` | Words: muted is 5.3 to 1 or more |
| `accent` | `#2843c4` | `#87a7fd` | Links, the tab you are on, the first chart line |
| `primary`, `on-primary`, `primary-side` | `#2843c4`, `#ffffff`, `#110f98` | same | The main button |
| `bar`, `bar-ink`, `bar-soft` | `#2843c4`, `#ffffff`, `#d4d9f3` | `#17191e`, `#ece8df`, `#c1bfb8` | The menu: cobalt by day, charcoal by night |
| `bar-on`, `bar-on-ink`, `bar-hover`, `bar-mark` | `#fffdf5`, `#2843c4`, `#1e32b3`, `#d9ec6e` | `#34363c`, `#ece8df`, `#25272d`, `#d0e264` | Where you are in the menu |
| `demo`, `demo-ink` | `#eef5b8`, `#1e2026` | `#2e3035`, `#ece8df` | The strip above the demo |
| `on-ink`, `on-rev` | `#ffffff` | `#1f2126` | Words on an ink or green button |

Status only, never decoration:

| | Light | Dark |
| --- | --- | --- |
| Green: `rev`, `good`, `good-soft` | `#1F7A58`, `#DCEEDF`, `#EDF5EC` | `#63C29A`, `#22392D`, `#1E2C26` |
| Amber: `amber`, `warn`, `warn-soft`, `warn-ink` | `#D29A1C`, `#F7EAC3`, `#FBF4DD`, `#6F4E00` | `#DDAE45`, `#3F3519`, `#2E291C`, `#E8C768` |
| Red: `red`, `bad`, `bad-soft`, `bad-ink` | `#C4442E`, `#F6DDD6`, `#FAECE7`, `#8C2A1C` | `#E5735E`, `#47261F`, `#33221F`, `#F2A999` |

Chart lines: revenue is `accent`, cost `#BC6C28` / `#DD9A5E`, EBITDA `#7557A6` / `#AE93DE`, margin `#0F8697` / `#55BDCB`.

## The 3D scene (`scene`)

One version for both modes, since the floor is cobalt in both. `engine`: `floor` `#2843c4`, `under` (a shadow on the floor) `#1d37b3`, `low` and `high` (the light on a block from the floor and from the sky), `rim`, `glow`, `lamp`, `grid`, `hand`, `wave`. `blocks`: `white` `#ffffff`, `blue` `#2843c4`, `deep` `#151ea2`, `pale` `#bac3ec`, `lime` and `core` `#d9ec6e`, `slot` `#3550cd`, `ink` and `name` `#1e2026`.

Two choices of the scene are one word each, at the top of `site/blocks.js`:

- `FINISH`: how the blocks are lit. `duo` (matt blocks, a little shine on what stands on them) is in use. The others: `clay`, `satin`, `gloss`, `porcelain`, `paper`, `cream`, `night`. They are the `LOOKS` table of `site/engine.js`.
- `ENDING`: how the hub becomes the logo. `rise` is in use. The others: `open`, `drop`, `stack`, `steps`, `spring`.

To see another without changing a file, add it to the address: `?look=gloss`, `?end=open`.

## The logo files (`logo`)

The mark is a cube with one corner open and the core inside it. A solid has three lit sides, so each colour has two darker tones: `palette.mjs` mixes them from `lead`, `core`, `onDark` and `ink`, for the logo files and for the last picture of the opening scene, which is the mark itself.

On a dark or cobalt ground: a white cube with pale blue sides, a pear core, white letters. On a light ground: a cobalt cube, a pear core, ink letters. The icon is the white mark on a cobalt square. The demo's mark (`examples/theme/mark.svg`) is the same icon.
