import './test-signed-stack.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chartTokens, legendRows } from '@yravg/extensions/charts';
const luminance = hex => hex.slice(1).match(/../g).map(c => parseInt(c, 16) / 255).reduce((a, v, i) => a + [0.2126, 0.7152, 0.0722][i] * (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4), 0);
for (const mode of ['light', 'dark']) {
  const t = chartTokens(mode), bg = luminance(t['--yc-surface']);
  const ratio = c => (Math.max(c, bg) + .05) / (Math.min(c, bg) + .05);
  const colors = Array.from({length: 8}, (_, i) => t['--yc-series-' + (i + 1)]);
  assert.equal(new Set(colors).size, 8);
  for (const c of colors) assert.ok(ratio(luminance(c)) >= 3, c);
  for (const k of ['ink', 'muted', 'accent', 'alert']) assert.ok(ratio(luminance(t['--yc-' + k])) >= 4.5, k);
  assert.ok(ratio(luminance(t['--yc-grid'])) < 1.6);
  assert.ok(Object.isFrozen(t));
}
assert.equal(chartTokens('unknown'), chartTokens('light'));
for (const width of [96, 170, 320, 480, 900]) {
  const a = legendRows(['Late', 'Baseline cost', '資源'.repeat(30), 'Total'], width, 12);
  assert.ok(a.length && a[0].index === 0);
  for (const [i, r] of a.entries()) {
    assert.ok(r.x >= 0 && r.x + r.width <= width && r.row < 2);
    if (i && r.row === a[i-1].row) assert.ok(r.x >= a[i-1].x + a[i-1].width);
  }
}
assert.deepEqual(legendRows([], 200, 11), []);
assert.deepEqual(legendRows(['x'], 0, 11), []);
assert.match(readFileSync(new URL(import.meta.resolve('@yravg/extensions/charts.css')), 'utf8'), /prefers-reduced-motion/);
console.log('Chart tokens, contrast, legend fitting and CSS exports passed');
