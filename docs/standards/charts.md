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
