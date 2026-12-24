import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

function checkSheetMargins(input, pageNumber) {
  const pixels = execFileSync('pdftoppm', ['-gray', '-r', '72', '-f', String(pageNumber), '-singlefile', '-'], { input });
  const [header, w, h] = pixels.toString('ascii', 0, 32).match(/^P5\s+(\d+)\s+(\d+)\s+255\s/);
  let left = +w, right = +w, top = +h;
  for (let i = 0; i < w * h; i++) {
    if (pixels[header.length + i] >= 220) continue;
    left = Math.min(left, i % w);
    right = Math.min(right, w - 1 - (i % w));
    top = Math.min(top, Math.floor(i / w));
  }
  const footer = pixels.subarray(header.length + w * (h - 42));
  const ink = footer.reduce((n, shade) => n + (shade < 220 ? 1 : 0), 0);
  assert(ink > 0 && ink < footer.length * .02, `sheet ${pageNumber}: expected a visible folio on white paper, got ${ink}/${footer.length} dark pixels`);
  if (pageNumber !== 1) return;
  for (const side of [left, right]) assert(side >= 27 && side <= 30, '10 mm side margin');
  assert(top >= 27 && top <= 38, '10 mm top margin before the paper label');
}

export async function verifyReportPreview(page) {
  await page.emulateMedia({ media: null, colorScheme: 'dark' });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(new URL('../../../docs/standards/preview-example.html', import.meta.url).href);
  await page.addStyleTag({ content: 'html, body { color-scheme: dark !important; background: #111; color: white; } @page { size: Letter; margin: 0; } body { height: 100vh; overflow: hidden; } body::before { content: "HostBanner"; }' });
  await page.evaluate(() => document.body.prepend('HostText'));
  const dialog = page.getByRole('dialog');
  const read = async (name, width, height) => {
    await page.emulateMedia({ media: 'print' });
    const scheme = name.startsWith('preview-') ? 'light' : 'dark';
    assert.deepEqual(await page.evaluate(() => [document.documentElement, document.body].map(el => getComputedStyle(el).colorScheme)), [scheme, scheme]);
    await page.emulateMedia({ media: null });
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), 'dark');
    const path = process.env.REPORT_PROOF_DIR && `${process.env.REPORT_PROOF_DIR}/${name}.pdf`;
    const input = await page.pdf({ preferCSSPageSize: true, printBackground: true, path });
    const text = execFileSync('pdftotext', ['-layout', '-', '-'], { input, encoding: 'utf8' });
    const pages = text.trimEnd().split('\f');
    const info = execFileSync('pdfinfo', ['-f', '1', '-l', String(pages.length), '-'], { input, encoding: 'utf8' });
    const sizes = [...info.matchAll(/size:\s+([\d.]+) x ([\d.]+) pts/g)];
    assert.equal(sizes.length, pages.length);
    for (const [, w, h] of sizes) assert(Math.abs(w - width) < 2 && Math.abs(h - height) < 2, `${name}: ${w} x ${h}`);
    if (name.startsWith('preview-')) pages.forEach((_, i) => checkSheetMargins(input, i + 1));
    return pages;
  };
  const original = await read('workspace', 612, 792);
  assert.equal(original.length, 1);
  assert.match(original[0], /Workspace/);
  assert.match(original[0], /HostText/);
  assert.match(original[0], /HostBanner/);
  assert.doesNotMatch(original[0], /Source:|Print A4/);
  const open = async (kind, title, orientation) => {
    await page.locator(`#${kind}`).click();
    assert.equal(await page.getByRole('dialog', { name: `${title} preview` }).count(), 1);
    assert.equal(await dialog.getByRole('button', { name: `Print A4 ${orientation}` }).count(), 1);
    assert(await dialog.evaluate(el => el.matches(':modal') && el.scrollWidth <= el.clientWidth && el.querySelector('#close') === document.activeElement));
    await page.keyboard.press('Shift+Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'print');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'close');
  };
  const close = async (kind, escape) => {
    if (escape) await page.keyboard.press('Escape');
    else await dialog.getByRole('button', { name: 'Close' }).click();
    await page.waitForFunction(() => !document.querySelector('dialog').open && !document.querySelector('#content').childElementCount);
    assert.equal(await page.evaluate(() => document.activeElement.id), kind);
    assert.deepEqual(await read('workspace-restored', 612, 792), original);
  };
  await open('register', 'Register', 'landscape');
  await dialog.locator('tbody').evaluate(body => {
    for (let i = 3; i <= 120; i++) {
      const row = body.rows[0].cloneNode(true);
      row.cells[0].textContent = `R${String(i).padStart(3, '0')}`;
      row.cells[1].textContent = i === 3 ? '<img src=x onerror=alert(1)> ' + 'Z'.repeat(256) + ' EndSubject' : `Entry ${i}`;
      body.append(row);
    }
  });
  assert.equal(await dialog.locator('img').count(), 0);
  await dialog.evaluate(el => { el.scrollTop = el.scrollHeight; });
  const sheets = await read('preview-register', 842, 595);
  assert(sheets.length > 2);
  const all = sheets.join('');
  assert.match(all, /A4 landscape/);
  assert.doesNotMatch(all, /Workspace|HostText|HostBanner|Print A4|Close|Register preview|Next step/);
  assert.match(all.replace(/\s+/g, ''), /<imgsrc=xonerror=alert\(1\)>Z{256}EndSubject/);
  assert.deepEqual(all.match(/R\d{3}/g), Array.from({ length: 120 }, (_, i) => `R${String(i + 1).padStart(3, '0')}`));
  sheets.forEach((sheet, i) => {
    assert.match(sheet, /Reference\s+Subject/);
    assert(sheet.replace(/\s/g, '').endsWith(`${i + 1}/${sheets.length}`));
  });
  await close('register', true);
  await page.setViewportSize({ width: 1280, height: 800 });
  await open('handoff', 'Session handoff', 'portrait');
  assert.equal(await dialog.locator('draft').count(), 0);
  assert.equal(await dialog.locator('#content').textContent(), 'Next step: review <draft> & confirm dates.');
  const handoff = await read('preview-handoff', 595, 842);
  assert.equal(handoff.length, 1);
  assert.match(handoff[0], /A4 portrait[\s\S]+Session handoff[\s\S]+Next step/);
  assert.match(handoff[0], /<draft> & confirm dates/);
  assert.doesNotMatch(handoff[0], /Workspace|HostText|HostBanner|Print A4|Close|R001|Reference|preview/);
  await close('handoff', false);
  await open('register', 'Register', 'landscape');
  assert.equal(await dialog.locator('tbody tr').count(), 2);
  await close('register', true);
  await page.locator('dialog').evaluate(el => el.remove());
  assert.deepEqual(await read('workspace-unmounted', 612, 792), original);
  console.log(`Preview PASS: 3 modal cycles, Escape, focus return, closed Letter restored, ${sheets.length} A4 landscape sheets, 1 A4 portrait, white folios on dark host`);
}
