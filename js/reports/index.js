import { chartTokens } from '../charts/index.js';

const names = `report toolbar page header eyebrow title subtitle meta metrics metric section heading
  figure scroll table numeric note footer keep break screen print`.split(/\s+/);
export const reportClasses = Object.freeze(Object.fromEntries(names.map(key => [key, `yr-${key}`])));

function palette(mode) {
  const chart = chartTokens(mode);
  return Object.freeze({
    ...Object.fromEntries(['surface', 'ink', 'muted', 'accent', 'frame', 'grid', 'radius', 'shadow']
      .map(key => [`--yr-${key}`, chart[`--yc-${key}`].replace('--yc-', '--yr-')])),
    '--yr-canvas': mode === 'dark' ? '#0E1925' : '#F3F6F9',
  });
}
const light = palette('light'), dark = palette('dark');
export const reportTokens = mode => mode === 'dark' ? dark : light;
