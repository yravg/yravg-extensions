import { chartTokens } from '../charts/index.js';

const names = `report toolbar page header eyebrow title subtitle meta metrics metric section heading
  figure scroll table numeric note footer keep break screen print subject legend preview`.split(/\s+/);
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

export function reportAttributes({ density, orientation, folios } = {}) {
  const attrs = {};
  if (density === 'compact' || density === 'comfortable') attrs['data-density'] = density;
  if (orientation === 'portrait' || orientation === 'landscape') {
    attrs['data-orientation'] = orientation;
    if (folios === true) attrs['data-folios'] = 'true';
  }
  return attrs;
}
