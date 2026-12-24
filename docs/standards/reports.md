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
  a viewBox and accessible name. Use [chart tokens](charts.md) for plots; see the paper palette limits below. `reportTokens('dark')` and `reportTokens('light')`
  expose immutable `--yr-*` properties for matching custom content. Light is the default.

## Print boundaries

By default the host chooses `@page` size/margins and hides its own chrome. Remove fixed heights, clipping,
transforms and virtual scrolling on ancestors in print, or mount a standalone print view.
Render all rows. A page is a logical group, not a fixed-height sheet: long tables flow across
sheets with repeating headers. Split very wide tables or choose landscape rather than shrinking
text. Each following `.yr-page` starts a fresh sheet. Use `.yr-break` for a forced break before
an internal block and `.yr-keep` only for short blocks that should stay together. Rows, figures
and `.yr-note` already request this. A block taller than the printable area can still fragment.

## Optional paper settings

The same markup works on older pins: unknown classes and attributes are inert.

```html
<article class="yr-report" data-density="compact" data-orientation="landscape" data-folios="true">
  <section class="yr-page">
    <h1 class="yr-title yr-subject" dir="auto">Service review</h1>
    <ul class="yr-legend" aria-label="Series"><li>01 · Received</li><li>02 · Resolved</li></ul>
    <footer class="yr-footer">Source: sample register</footer>
  </section>
</article>
```

After upgrading, use the optional attribute helper or keep the HTML above:

```js
import { reportAttributes } from '@yravg/extensions/reports';
const attrs = reportAttributes({ density: 'compact', orientation: 'landscape', folios: true });
for (const [name, value] of Object.entries(attrs)) article.setAttribute(name, value);
```

The helper returns only recognized values. On changes replace the previous attributes, not just
new keys. Comfortable is the default. Compact reduces space between cells, metrics and sections
without shrinking the table type. Neither setting scales or rotates the screen preview.

- Orientation selects a named A4 portrait or landscape sheet for this report only. Omit it to
  keep a host size such as Letter. Host margins and counters remain in charge unless numbered
  sheets are requested. For Chromium PDF export enable `preferCSSPageSize`.
- `data-folios="true"` requires an orientation. It sets 10 mm top and side margins, reserves 16 mm at the bottom and adds a centered
  document-wide current/total counter in browsers supporting page margin boxes. Omit it when
  the browser or host already supplies page numbers. The source footer stays in normal flow
  once per placement, never a fixed overlay. Unsupported browsers still show that source note.
- Set `lang` correctly and apply `yr-subject` and `dir="auto"` on long subject cells, not numeric
  columns. The default table intentionally scrolls for wide content. Provide fonts for every
  script in the PDF environment. The multilingual smoke fixture uses CJK and Arabic fonts.
- The bounded SVG legend helper may omit entries. Render the **full** series array as an
  adjacent `ul.yr-legend` with text keys matching the plot. Its grid wraps across sheets. Do not
  put the list inside an unbreakable plot, fixed-height container or `yr-keep`. A figure with a
  legend can fragment. Avoid conveying meaning through color alone.
- Print changes the shared `--yc-*` colors on `[data-yc-plot]` to the light palette even with
  inline dark variables. This cannot recolor raster images, canvas pixels, hard-coded SVG fills
  or nested theme overrides. Render those with the light palette in the host before printing.

## Verification

`npm test` checks class exports, chart palette agreement, CSS parity and text contrast.
For the browser smoke test, install Chromium through Playwright and put Poppler's `pdftotext`, `pdfinfo` and `pdftoppm`
on PATH. Run `PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs npm run test:reports-smoke`.
Set `REPORT_PDF` to a writable PDF path to retain the synthetic stress fixture for inspection.
Set `REPORT_PROOF_DIR` to an existing directory to keep the portrait and landscape stress PDFs.
Tests compare sheet dimensions, extracted content and repeated pagination, not metadata or binary hashes.

## Native modal preview

[Open the standalone example](preview-example.html) for a filtered register and a session
handoff. Both use the same native dialog, standard `reports.css` and `reportClasses.preview`
(`yr-preview`). No JS runtime, React dependency, cloned document, global event listener or
`beforeprint`/`afterprint` state is needed in this library. The host owns the content and print action.

Mount **one** `body > dialog.yr-preview > article.yr-report` at a time. Call `showModal()`, not
`show()` or a declarative `open` attribute. The direct body portal lets print CSS hide other
body children only while `:modal` matches and forward the article's named A4 sheet to the root.
The normal document's printing returns as soon as the dialog closes. Keep the report in a single
DOM tree. Do not mount another print-only portal, overlay or modal alongside it. Do not print
from the background while a preview is open. The scope is visual, not a data protection boundary.

A host using React can conditionally mount this component. The invoker should be a named button
with `aria-haspopup="dialog"` that stays mounted. Keep the localized labels visible on the paper
as well as on the print button. Example labels below are English.

```jsx
import { useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { reportClasses as r, reportAttributes } from '@yravg/extensions/reports';
import '@yravg/extensions/reports.css';

function Preview({ title, landscape, children, onDismiss }) {
  const ref = useRef(null);
  const id = useId();
  const orientation = landscape ? 'landscape' : 'portrait';
  const paper = `A4 ${orientation}`;
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    dialog.querySelector('[data-close]')?.focus({ preventScroll: true });
    return () => { if (dialog.open) dialog.close(); };
  }, []);
  return createPortal(
    <dialog ref={ref} className={r.preview} aria-labelledby={id}
      onClose={event => { if (!event.currentTarget.open) onDismiss(); }}>
      <article className={r.report} {...reportAttributes({ orientation, folios: true })}>
        <div className={r.toolbar}>
          <h2 id={id}>{title} preview</h2>
          <button type="button" onClick={() => window.print()}>Print {paper}</button>
          <button type="button" data-close="" onClick={() => ref.current.close()}>Close</button>
        </div>
        <section className={r.page}>
          <header className={r.header}>
            <p className={r.eyebrow}>{paper}</p>
            <h1 className={r.title}>{title}</h1>
          </header>
          {children}
        </section>
      </article>
    </dialog>, document.body,
  );
}
```

Native Escape and `close()` restore focus to the previously focused element. Do not cancel
Escape or remove the invoker before closing. The `open` check ignores stale close events after
an effect cleanup/reopen. Use an explicit focus fallback if the invoker can disappear. In plain
DOM hosts reset prior rows with `replaceChildren()` on close and scroll to the start on reopening.
Map values to text (`textContent` or escaped JSX), never HTML strings. Keep the full filtered
rows, not a virtualized screen slice. Avoid printing hidden data. For very long subjects use
`yr-subject` and `dir="auto"`. For handoff text render separate paragraphs, not a single
unbreakable `yr-keep` block. Without folios the host owns margins and counters. The numbered A4 sheets set their own margins and counters.

Requires native modal dialogs, `:modal`, `:has()` and CSS paged media. Use a dedicated print
route instead on unsupported engines. Validate the actual browser with the host stylesheet;
Chromium is covered here. `npm run test:reports-smoke` checks native keyboard traversal, Escape,
focus return, repeat use, literal markup, long values, paginated landscape tables, portrait text,
closed and unmounted host printing, and 72 dpi ink bounds on both orientations against a zero-margin dark host. The open modal forces light print color schemes on html and body only for print. Each folio is checked for dark ink on white paper. Use Playwright's native print media (clear any forced screen
emulation) and `preferCSSPageSize: true`. Set `REPORT_PROOF_DIR` to retain the synthetic PDFs.
