import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chartTokens } from '@yravg/extensions/charts';
import { reportAttributes } from '@yravg/extensions/reports';

function sheets(input, orientation) {
  const text = execFileSync('pdftotext', ['-layout', '-', '-'], { input, encoding: 'utf8' });
  const pages = text.trimEnd().split('\f');
  const info = execFileSync('pdfinfo', ['-f', '1', '-l', String(pages.length), '-'], { input, encoding: 'utf8' });
  const sizes = [...info.matchAll(/size:\s+([\d.]+) x ([\d.]+) pts/g)];
  assert.equal(sizes.length, pages.length);
  for (const [, width, height] of sizes) {
    const [short, long] = orientation === 'portrait' ? [width, height] : [height, width];
    assert(Math.abs(short - 595) < 2 && Math.abs(long - 842) < 2, `${orientation}: ${width}x${height}`);
  }
  return pages;
}

export async function verifyReportPaper(page) {
  await page.reload();
  await page.emulateMedia({ media: 'screen' });
  const article = page.locator('article');
  const codes = Array.from({ length: 120 }, (_, i) => `Key${String(i).padStart(3, '0')}`);
  await article.evaluate((el, { codes, tokens }) => {
    el.dataset.theme = 'dark';
    el.innerHTML = `<section class="yr-page"><h1 class="yr-title">Analysis</h1>
      <div class="yr-scroll"><table class="yr-table"><thead><tr><th>Subject</th></tr></thead>
      <tbody><tr><td dir="auto" class="yr-subject">StartSubject ${'調整事項'.repeat(14)} مرحبا ${'A'.repeat(150)} EndSubject</td></tr></tbody></table></div>
      <figure class="yr-figure"><div data-yc-plot>Distribution</div><figcaption>Series</figcaption>
      <ul class="yr-legend">${codes.map(code => `<li>${code} · Service</li>`).join('')}</ul></figure>
      <footer class="yr-footer">SourceNote</footer></section>`;
    const plot = el.querySelector('[data-yc-plot]');
    for (const [key, value] of Object.entries(tokens)) plot.style.setProperty(key, value);
  }, { codes, tokens: chartTokens('dark') });
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
      [...document.querySelectorAll('.yr-scroll, .yr-subject, .yr-legend li')].every(el => el.scrollWidth <= el.clientWidth + 1)));
  }
  const ink = () => page.locator('[data-yc-plot]').evaluate(el => getComputedStyle(el).getPropertyValue('--yc-ink').trim());
  assert.equal(await ink(), chartTokens('dark')['--yc-ink']);
  await page.emulateMedia({ media: 'print' });
  assert.equal(await ink(), chartTokens('light')['--yc-ink']);
  const render = async (orientation, density, folios = true) => {
    await article.evaluate((el, attrs) => {
      el.removeAttribute('data-folios');
      for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    }, reportAttributes({ orientation, density, folios }));
    assert.equal(await article.evaluate(el => getComputedStyle(el).page), `yr-${orientation}${folios ? '-numbered' : ''}`);
    const path = process.env.REPORT_PROOF_DIR && `${process.env.REPORT_PROOF_DIR}/${orientation}-${density}-${folios}.pdf`;
    const pages = sheets(await page.pdf({ preferCSSPageSize: true, printBackground: true, path }), orientation);
    if (folios) pages.forEach((sheet, i) => assert(sheet.replace(/\s/g, '').endsWith(`${i + 1}/${pages.length}`), sheet.slice(-100)));
    return pages;
  };
  for (const orientation of ['portrait', 'landscape']) {
    const pages = await render(orientation, 'compact');
    assert.equal(pages.length, 2, '120 short labels should fit on two sheets');
    const text = pages.join('');
    assert(text.replace(/\s/g, '').includes('調整事項'.repeat(14)));
    assert.match(text, /مرحبا/);
    assert.match(text, /StartSubject[\s\S]+EndSubject/);
    assert.equal(text.replace(/\s/g, '').match(/A{150}/g)?.length, 1);
    assert.deepEqual(text.match(/Key\d{3}/g), codes);
    assert.equal(text.match(/SourceNote/g)?.length, 1);
    assert.match(pages.at(-1), /Key119[\s\S]+SourceNote/);
    console.log(`${orientation}: ${pages.length} sheets, 120 labels, source and folios PASS`);
  }
  await article.evaluate(el => {
    el.innerHTML = `<table class="yr-table"><thead><tr><th>Listing</th></tr></thead><tbody>${
      Array.from({ length: 150 }, (_, i) => `<tr><td>Entry${i}</td></tr>`).join('')}</tbody></table>`;
  });
  await page.addStyleTag({ content: '@page { @bottom-right { content: "Host " counter(page); } }' });
  const regular = await render('portrait', 'comfortable', false);
  const dense = await render('portrait', 'compact', false);
  assert.deepEqual([regular.length, dense.length], [5, 4]);
  for (const run of [regular, dense]) {
    run.forEach((sheet, i) => assert(sheet.trim().endsWith(`Host ${i + 1}`)));
    assert.equal(run.join('').match(/Entry\d+/g).length, 150);
  }
  assert.deepEqual(await render('portrait', 'compact', false), dense);
  console.log(`150 rows: ${regular.length} comfortable vs ${dense.length} compact; repeat pagination and host footer PASS`);
}
