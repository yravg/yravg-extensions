function theme(surface, ink, muted, grid, frame, alert, series) {
  return Object.freeze({
    '--yc-surface': surface, '--yc-ink': ink, '--yc-muted': muted, '--yc-grid': grid,
    '--yc-frame': frame, '--yc-alert': alert, '--yc-accent': series[0],
    '--yc-radius': '10px', '--yc-tick': '11px', '--yc-legend': '11.5px', '--yc-stroke': '2px',
    '--yc-shadow': '0 1px 3px color-mix(in srgb, var(--yc-ink) 6%, transparent)',
    ...Object.fromEntries(series.map((color, i) => ['--yc-series-' + (i + 1), color])),
  });
}
const light = theme('#FFFFFF', '#172B40', '#50657B', '#E6EDF3', '#D8E2EB', '#AE3246',
  ['#087570', '#487FAE', '#4347AA', '#AE600E', '#834FA3', '#586A80', '#347B44', '#B54060']);
const dark = theme('#152332', '#EDF4FA', '#AFC1D1', '#304153', '#374E61', '#FF92A3',
  ['#5CD9C4', '#80BAFC', '#B5ABFF', '#F8BB6B', '#E5A6F8', '#C2CFDE', '#91D491', '#FF92AC']);
export const chartTokens = mode => mode === 'dark' ? dark : light;

const units = ch => /[\u2e80-\uffff]|\p{Extended_Pictographic}/u.test(ch) ? 1.05 : /[MW@%]/.test(ch) ? .95 : .62;
export function legendRows(labels, width, fontSize, maxRows = 2) {
  if (!(width > 0 && fontSize > 0 && maxRows >= 1)) return [];
  const inset = 4, gap = fontSize, room = width - inset * 2, key = fontSize * 1.55;
  if (room < key + fontSize) return [];
  let x = inset, row = 0;
  const entries = [];
  for (const [index, label] of labels.entries()) {
    const full = String(label), chars = Array.from(full);
    let span = key + chars.reduce((n, c) => n + units(c) * fontSize, 0);
    if (x > inset && x + span > width - inset) { x = inset; row++; }
    if (row >= maxRows) break;
    let text = full;
    if (span > room) {
      span = key + fontSize;
      text = '';
      for (const c of chars) {
        const advance = units(c) * fontSize;
        if (span + advance > room) break;
        text += c; span += advance;
      }
      text += '…';
    }
    entries.push({ index, x, row, width: span, text, full });
    x += span + gap;
  }
  return entries;
}

export { signedStack, signedAxis, stackRect } from './signed.js';
