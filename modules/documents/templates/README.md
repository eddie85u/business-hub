# Document templates

These are examples for the demo, not legal advice. A business keeps its own in its private repo and points to them in `hub.config.js`: `documents: './documents'`.

One file per document, `10-nda.md`: the number only sets the order, the rest is its name. First the settings, then a line with `---`, then the text. What each setting and field means is at the top of [rules.js](../rules.js), and a mistake stops the build.

- **A blank** is `{{start}}` and needs its `field`. Alone on a line and marked `long`, it becomes a list.
- **Where values come from:** `client.*` and `person.*` (any text field of the record), `deal.title`, `deal.contact`, `deal.amount`, `deal.start`, `candidate.name`, `.role`, `.client`, `.country`, `.start`, `.pay`, `signed.<template>` (the day that one was signed), `today`, `same` (what was written in another document for them) or `= a fixed text`.
- **Who signs for us** comes from Setup. The signature lines are added at the end.
- **Signing online:** a blank marked `theirs` and left empty is filled in by the other side on the page where it signs. A date of theirs may stay empty there; any other one is required.
- **A change here** reaches drafts. Final and signed documents keep the text they had.
