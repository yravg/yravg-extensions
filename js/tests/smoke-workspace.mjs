import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch();
try {
  for (const width of [1280,390]) {
    const page = await browser.newPage({ viewport: {width,height:800} });
    page.setDefaultTimeout(3000);
    await page.goto(new URL('../../docs/standards/workspace-example.html',import.meta.url).href);
    await page.click('#rows button:nth-child(2)');
    await page.fill('input','6');
    await page.click('#preview');
    for (const mode of ['studio','browser','workspace']) {
      await page.selectOption('#layout',mode);
      assert.equal(await page.isVisible('#nav'),mode === 'browser' || (mode === 'workspace' && width > 800));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),width);
      if (!await page.isVisible('#tool')) await page.click('#inspect');
      assert.equal(await page.innerText('output'),'5 → 6 weeks');
    }
    await page.click('#cancel');
    assert.equal(await page.inputValue('input'),'5');
    await page.fill('input','6');
    await page.click('#preview');
    await page.click('#apply');
    assert.equal(await page.innerText('#rows [aria-pressed=true]'),'Design · 6w');
    await page.close();
    console.log('Workspace passed at',width);
  }
} finally {
  await browser.close();
}
