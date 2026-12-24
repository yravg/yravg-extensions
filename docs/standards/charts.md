# Chart presentation contract

Import `chartTokens` and `legendRows` from `@yravg/extensions/charts` and load `@yravg/extensions/charts.css` once. No framework, network call, font download or data store is needed.

```js
const theme = chartTokens('dark');
for (const [key, value] of Object.entries(theme)) plot.style.setProperty(key, value);
plot.setAttribute('data-yc-plot', '');
const labels = legendRows(series.map(s => s.name), plot.clientWidth, parseFloat(theme['--yc-legend']));
```

`chartTokens('light' | 'dark')` returns a frozen CSS property map. The eight distinct `--yc-series-1` through `--yc-series-8` colours meet 3:1 on their own surface. Use ink, muted, accent or alert for text (4.5:1); grid and frame are decorative. Recheck contrast if replacing the surface. Preserve user colour overrides and pair status colours with labels or shapes. Scope the theme to the chart or its owning panel, not the document.

On SVG elements inside the plot, `data-yc-grid`, `data-yc-axis`, `data-yc-legend` and `data-yc-label` opt into grid, tick, key and annotation styling. Supply an accessible name and keyboard equivalents for pointer actions. Reduced motion and print suppress transitions; print hides transient tooltips.

`legendRows(labels, widthPx, fontPx, maxRows = 2)` returns `{index, x, row, width, text, full}` in input order. Layout reserves marker space and wraps rows using approximate glyph advances; pass strings as text nodes. Always expose full series names in the accessible summary, including entries beyond the row limit. Measure actual target fonts for dense displays. The caller owns series semantics, units and timing.

## Signed vertical stacks

These are additive geometry helpers. Existing palette, legend and stylesheet imports do not change.
Build one stack per category **and per axis/group**. Filter hidden series first. Never add a line or
reference value into a bar stack. For example, given visible bars with a numeric `vals` array:

```js
import { signedStack, signedAxis, stackRect } from '@yravg/extensions/charts';

const columns = categories.map((_, i) => signedStack(bars.map(bar => bar.vals[i])));
const axis = signedAxis(columns, {
  top: 12, bottom: 212,
  include: [...lines.flatMap(line => line.vals), ...references.map(ref => ref.v)],
});
for (const [i, column] of columns.entries()) {
  for (const segment of column.segments) {
    const { y, height, clip } = stackRect(segment, axis);
    if (height > 0) drawBar(i, bars[segment.index], y, height, segment.value);
    if (clip) markClipped(i, clip); // deduplicate by category and direction
  }
}
```

`drawBar` and `markClipped` are host callbacks. A time-series adapter can pass
`series.map(s => s.valuesByTime.get(time))` instead. For grouped (not stacked) bars, create a
one-value stack per bar and compute a shared axis over those stacks. Keep x positions, labels,
units, accessible text and tick formatting in the host.

- `signedStack(values)` accepts an array of finite numbers. Nulls, gaps, non-finite values and
  non-numbers (including numeric strings) count as missing, not as zero. Parse formatted values
  in the adapter. `hasData` is true for a measured zero but false for an empty/missing column.
  Neither zero nor missing creates a mark. Each `{index, value, start, end}` retains its input
  index and source value. `positive` and `negative` are independent signed totals, not magnitudes.
  A sum outside the finite range throws `RangeError`; rescale units before stacking.
- `signedAxis(columns, options)` returns `{min, max, hasData, zero, y}`. Auto bounds include
  zero, both cumulative extrema across columns and finite values in optional `include` (which
  also contribute to axis `hasData`). All negative means `[negative, 0]`, all positive means
  `[0, positive]`. Zero-only and empty use `[0, 1]` solely for layout. Show a zero or no-data
  message, not a fictitious reading. Use column `hasData` if a reference is present without bars.
- `top` and `bottom` default to 0 and 1. `zero` is the pixel position of zero, **not** necessarily
  the plot bottom. `y(value)` clamps to the plot, returning `null` for missing values. Skip missing
  line points rather than coercing null into a coordinate. Generate signed ticks including zero;
  draw category labels below the plot, not at the zero line. Round only final display labels.
- Optional `min` and `max` are hard limits, not hints. They must bracket or touch zero and
  increase strictly. Invalid bounds or non-increasing pixel limits throw `RangeError`. For a
  minimum visible range instead, pass the desired limits in `include`. With only `max: 0` and
  no negative values the layout fallback is `[-1, 0]`.
- `stackRect(segment, axis)` yields `{y, height, clip}`. `clip` is `null`, `'above'` or `'below'`
  based on the **cumulative end**, even for a fully clipped segment (zero visible height).
  Do not enforce a minimum bar height or use the net sum as an axis bound. `[5, -3, -4, 0]`
  spans `[-7, 5]` with three marks: `0→5`, `0→-3`, `-3→-7`. The last one clips below `min: -5`.
  Keep its true value available in the data table or tooltip. Label both sides when showing totals.

### Checks

`npm test` runs the regression and 5,000 seeded datasets through the public package entry.
`PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node js/tests/smoke-signed-stack.mjs` measures
rendered SVG bounds and baselines at 320 and 1280 px in Chromium. Set `STACK_PROOF_DIR` to an
existing directory to save the two test screenshots. No production or client data is needed.
