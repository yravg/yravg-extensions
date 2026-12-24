import { verifyReportPreview } from './lib/report-preview.mjs';
import { verifyReportPaper } from './lib/report-paper.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { loadPlaywright } from '../canvas/cli.js';

const { chromium } = await loadPlaywright(process.cwd());
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(new URL('../../docs/standards/report-example.html', import.meta.url).href);
  const region = page.getByRole('region', { name: 'Queue by priority' });
  assert.equal(await region.getByRole('table', { name: 'Queue by priority' }).count(), 1);
  assert.equal(await page.getByRole('heading', { name: 'Service review', level: 1 }).count(), 1);
  assert.equal(await page.locator('.yr-print').isVisible(), false);
  await page.getByRole('button', { name: 'Dark preview' }).click();
  await page.keyboard.press('Tab');
  assert(await region.evaluate(el => document.activeElement === el && getComputedStyle(el).outlineStyle === 'solid'));
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const count = await page.locator('.yr-metrics').evaluate(el => new Set([...el.children].map(item => item.offsetLeft)).size);
    assert.equal(count, width === 320 ? 1 : width === 390 ? 2 : 3);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await page.setViewportSize({ width: 320, height: 844 });
  await page.locator('tbody').evaluate(body => {
    body.rows[0].cells[1].textContent = 'A'.repeat(95);
    for (let i = 3; i <= 100; i++) {
      const row = body.rows[1].cloneNode(true);
      row.cells[0].textContent = 'R' + String(i).padStart(3, '0');
      row.cells[1].textContent = 'Start' + i;
      row.cells[2].textContent = 'End' + i;
      body.append(row);
    }
  });
  assert(await region.evaluate(el => el.scrollWidth > el.clientWidth && document.documentElement.scrollWidth <= innerWidth));
  await page.emulateMedia({ media: 'print' });
  assert.equal(await page.locator('.yr-toolbar').isVisible(), false);
  assert(await page.locator('.yr-print').isVisible());
  assert.equal(await page.locator('article').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(255, 255, 255)');
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true, path: process.env.REPORT_PDF });
  const pages = execFileSync('pdftotext', ['-layout', '-', '-'], { input: pdf, encoding: 'utf8' }).split('\f');
  if (!pages.at(-1).trim()) pages.pop();
  assert(pages.length >= 4 && pages.every(text => text.trim()));
  assert.match(pages[0], /Printed copy/);
  assert.doesNotMatch(pages.join(''), /Print review|Dark preview/);
  assert.match(pages.at(-1), /^\s*Method/);
  assert.doesNotMatch(pages.at(-1), /Reference|Source:/);
  assert.match(pages.at(-2), /Source: sample register/);
  for (const text of pages.filter(text => /R\d{3}/.test(text))) assert.match(text, /Reference\s+Priority\s+Days open/);
  assert.equal(pages.join('').match(/R\d{3}/g).length, 100);
  for (let i = 3; i <= 100; i++) {
    const rowPage = pages.find(text => text.includes('R' + String(i).padStart(3, '0')));
    assert(rowPage?.includes(`Start${i}`) && rowPage.includes(`End${i}`), `row ${i} split`);
  }
  await page.locator('article').evaluate(el => {
    el.innerHTML = '<div style="height:230mm">Opening</div>' +
      '<div class="yr-keep"><div style="height:30mm">Together</div><div style="height:30mm">Still together</div></div>' +
      '<div class="yr-break">Final sheet</div>';
  });
  const breaks = execFileSync('pdftotext', ['-', '-'], {
    input: await page.pdf({ preferCSSPageSize: true }), encoding: 'utf8',
  }).split('\f').map(text => text.trim().replace(/\s+/g, ' '));
  assert.deepEqual(breaks, ['Opening', 'Together Still together', 'Final sheet', '']);
  await verifyReportPaper(page);
  await verifyReportPreview(page);
  console.log(`Reports PASS: 320/390/1440, keyboard, dark to paper, ${pages.length} PDF pages, repeated headers, 100 rows`);
} finally {
  await browser.close();
}
