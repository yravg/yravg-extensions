import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadPlaywright } from '../canvas/cli.js';
import { serve } from './lib/static-server.mjs';

const { chromium } = await loadPlaywright(process.cwd());
const browser = await chromium.launch();
const server = await serve(fileURLToPath(new URL('../charts/', import.meta.url)));
try {
  const page = await browser.newPage();
  await page.route(server.url, route => route.fulfill({ contentType: 'text/html', body:
    '<!doctype html><meta charset="utf-8"><style>body{margin:0}svg{display:block;width:100%;max-width:600px}</style><body></body>' }));
  await page.goto(server.url);
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 720 });
    const results = await page.evaluate(async () => {
      const { signedStack, signedAxis, stackRect, chartTokens } = await import('./index.js');
      document.body.replaceChildren();
      const draw = (label, values, bounds = {}) => {
        const column = signedStack(values);
        const axis = signedAxis([column], { top: 10, bottom: 130, ...bounds });
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 600 145');
        svg.setAttribute('role', 'img');
        svg.setAttribute('aria-label', label);
        document.body.append(svg);
        function node(tag, attrs, text = '') {
          const el = document.createElementNS(svg.namespaceURI, tag);
          for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
          el.textContent = text;
          svg.append(el);
          return el;
        }
        const colors = chartTokens('light');
        node('text', { x: 8, y: 75, fill: colors['--yc-ink'] }, label);
        for (const segment of column.segments) {
          const { y, height, clip } = stackRect(segment, axis);
          if (height > 0) node('rect', { x: 300, y, width: 80, height, fill: colors[`--yc-series-${segment.index + 1}`] });
          if (clip) node('text', { x: 390, y: clip === 'above' ? 20 : 130 }, clip);
        }
        const zero = node('line', { x1: 260, x2: 390, y1: axis.zero, y2: axis.zero, stroke: colors['--yc-ink'] });
        const boundsPx = svg.getBoundingClientRect();
        const scale = boundsPx.width / 600;
        const relative = y => Math.round((y - boundsPx.y) / scale);
        return {
          baseline: relative(zero.getBoundingClientRect().y),
          bars: [...svg.querySelectorAll('rect')].map(r => {
            const { top, bottom } = r.getBoundingClientRect();
            return [relative(top), relative(bottom)];
          }),
        };
      };
      return [draw('Mixed', [5, -3, -4, 0]), draw('Negative', [-1, -3]), draw('Positive', [3, 1]),
        draw('Clipped', [8, -3, -4], { min: -5, max: 7 }), draw('Zero', [0]), draw('Missing', [null])];
    });
    assert.deepEqual(results, [
      { baseline: 60, bars: [[10, 60], [60, 90], [90, 130]] },
      { baseline: 10, bars: [[10, 40], [40, 130]] },
      { baseline: 130, bars: [[40, 130], [10, 40]] },
      { baseline: 80, bars: [[10, 80], [80, 110], [110, 130]] },
      { baseline: 130, bars: [] }, { baseline: 130, bars: [] },
    ]);
    assert.equal(await page.getByRole('img', { name: 'Mixed' }).count(), 1);
    assert.equal(await page.getByText('above', { exact: true }).count(), 1);
    assert.equal(await page.getByText('below', { exact: true }).count(), 1);
    if (process.env.STACK_PROOF_DIR) await page.screenshot({ path: `${process.env.STACK_PROOF_DIR}/stack-${width}.png`, fullPage: true });
  }
  console.log('Signed stack Chromium: 320 and 1280 px, 12 SVGs, zero lines, cumulative clipping and bounds PASS');
} finally {
  await browser.close();
  await server.close();
}
