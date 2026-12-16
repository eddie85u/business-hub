# Themes

A theme is a folder: `theme.css` (the variables), `mark.svg` (logo and tab icon) and, if it has its own letters, `fonts/`. The rest of the hub only uses the variables, so a new look never touches a module.

Copy `plain/`, change the values, and point `theme` in `hub.config.js` at your folder. A business's own theme lives in that business's repo, not here.

- Keep `--rev`, `--cost`, `--blue` and `--amber` easy to tell apart, also for colour-blind people: they are the chart colours (revenue, cost, EBITDA, likely).
- Green, amber and red (`--good`, `--warn`, `--bad` and friends) only mean status. Never use them as decoration.
- Text on `--canvas`, `--card` and `--surface` needs a contrast of at least 4.5 to 1.
