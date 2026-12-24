import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reportAttributes, reportClasses, reportTokens } from '@yravg/extensions/reports';
import { chartTokens } from '@yravg/extensions/charts';

const css = readFileSync(new URL(import.meta.resolve('@yravg/extensions/reports.css')), 'utf8');
const keys = `report toolbar page header eyebrow title subtitle meta metrics metric section heading
  figure scroll table numeric note footer keep break screen print subject legend preview`.split(/\s+/);
assert(Object.isFrozen(reportClasses));
for (const key of keys) {
  assert.equal(reportClasses[key], `yr-${key}`);
  assert.match(css, new RegExp(`\\.yr-${key}\\b`));
}
assert.doesNotMatch(css, /@page(?!\s+yr-)/);
function luminance(hex) {
  const channels = hex.slice(1).match(/../g).map(pair => parseInt(pair, 16) / 255);
  const [r, g, b] = channels.map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * b;
}
for (const mode of ['light', 'dark']) {
  const tokens = reportTokens(mode);
  assert(Object.isFrozen(tokens));
  assert.equal(tokens['--yr-accent'], chartTokens(mode)['--yc-accent']);
  const rule = mode === 'dark' ? '.yr-report[data-theme="dark"]' : '.yr-report';
  const block = css.split(`${rule} {`)[1].split('}')[0];
  for (const [key, value] of Object.entries(tokens)) assert(block.includes(`${key}: ${value};`), key);
  for (const fg of ['ink', 'muted', 'accent']) for (const bg of ['surface', 'canvas']) {
    const a = luminance(tokens[`--yr-${fg}`]), b = luminance(tokens[`--yr-${bg}`]);
    assert((Math.max(a, b) + .05) / (Math.min(a, b) + .05) >= 4.5, `${mode}: ${fg}/${bg}`);
  }
}
assert.equal(reportTokens(), reportTokens('light'));
assert.deepEqual(reportAttributes(), {});
assert.deepEqual(reportAttributes({ density: 'dense', orientation: 'auto', folios: true }), {});
for (const density of ['compact', 'comfortable']) for (const orientation of ['portrait', 'landscape']) {
  assert.deepEqual(reportAttributes({ density, orientation, folios: true }), {
    'data-density': density, 'data-orientation': orientation, 'data-folios': 'true',
  });
  assert.deepEqual(reportAttributes({ orientation }), { 'data-orientation': orientation });
}
for (const [key, value] of Object.entries(chartTokens('light'))) {
  if (value.startsWith('#')) assert(css.includes(`${key}: ${value} !important;`), key);
}
console.log('Reports: class exports, chart palette, CSS parity, AA contrast and paper attributes PASS');
