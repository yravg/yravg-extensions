# Report previews and print

Open [the standalone example](report-example.html) in a browser, switch to dark mode and print.
Use a pinned package revision. No component framework or script-generated markup is required.

```js
import { reportClasses as r, reportTokens } from '@yravg/extensions/reports';
import '@yravg/extensions/reports.css';

// Optional: the stylesheet already supplies the palette on the article.
const ink = reportTokens('light')['--yr-ink'];
const article = document.createElement('article');
article.className = r.report;
article.dataset.theme = 'dark';
```

Each class key is its suffix: `r.page` is `yr-page`. Keep the semantic elements; the classes
style them but do not supply labels, structure, keyboard handling or translations.

- Name the `article.yr-report` with `aria-labelledby` pointing to a unique `h1.yr-title`.
  Put native buttons in `.yr-toolbar` before the pages. Use `.yr-screen` for other controls
  and `.yr-print` for print-only content. Bind print to a user action after fonts and charts load.
- Use sibling `section.yr-page` elements, each with a heading. The first can start with
  `header.yr-header` containing `.yr-eyebrow`, `.yr-title`, `.yr-subtitle` and `.yr-meta`.
  Follow with `dl.yr-metrics > div.yr-metric > dt + dd` and `section.yr-section > h2.yr-heading`.
  Include units and text for status, not just color. Use `footer.yr-footer` for source notes.
- Give `div.yr-scroll` a region role, `tabindex="0"` and `aria-labelledby` pointing to the
  `table.yr-table` caption. Use `thead`, `tbody`, `th scope="col"` and `th scope="row"`.
  Apply `.yr-numeric` to numeric headers and cells. Only the table region should scroll horizontally.
- For `figure.yr-figure`, include a `figcaption` and a text equivalent or data table. Give SVGs
  a viewBox and accessible name. Use [chart tokens](charts.md) for plots; render dark charts
  in the light palette before printing. `reportTokens('dark')` and `reportTokens('light')`
  expose immutable `--yr-*` properties for matching custom content. Light is the default.

## Print boundaries

The host chooses `@page` size/margins and hides its own chrome. Remove fixed heights, clipping,
transforms and virtual scrolling on ancestors in print, or mount a standalone print view.
Render all rows. A page is a logical group, not a fixed-height sheet: long tables flow across
sheets with repeating headers. Split very wide tables or choose landscape rather than shrinking
text. Each following `.yr-page` starts a fresh sheet. Use `.yr-break` for a forced break before
an internal block and `.yr-keep` only for short blocks that should stay together. Rows, figures
and `.yr-note` already request this. A block taller than the printable area can still fragment.

## Verification

`npm test` checks class exports, chart palette agreement, CSS parity and text contrast.
For the browser smoke test, install Chromium through Playwright and put Poppler's `pdftotext`
on PATH. Run `PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs npm run test:reports-smoke`.
Set `REPORT_PDF` to a writable PDF path to retain the synthetic stress fixture for inspection.
