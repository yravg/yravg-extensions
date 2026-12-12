// The board diff: each canvas board's drawn app window against the running app, pixel for pixel and word for word.
// Generalised from Milestonium tools/board-diff.mjs (FW.14). Board side: the board file as plain HTML (file://, or
// served from --boards-url), the reader marks
// hidden, the window's inner box (1 px border left out) captured; for a later state the board's switch button
// [data-state="<state>"] is clicked first. App side: the app at that inner size, the demo project plus the board's
// variant handed to config.seed, driven by the scene (default: Command palette, type the Screen number, Enter).
// PASS = at most max % of pixels differ (a channel differs by more than tol), the board's words appear in the app in
// the same order, 0 page errors, no "Not built yet" text or [data-todo] stand-in, and no more [data-later] controls
// than the board's window marks as later.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { words, missingInOrder, applyVariant } from './board-diff-core.js';
import { NOT_BUILT } from './states-core.js';
import { loadPlaywright, readJson } from './cli.js';

const BOARD_FILE = /^[A-Z]\d+-.*\.dc\.html$/;

// the boards to measure: from the manifest (board file per screen, its states) or every <ID>-*.dc.html in the folder
export function boardList(boardsDir, manifest, only) {
  const list = manifest
    ? manifest.map(b => ({ id: b.screen, file: b.board, states: (b.states || []).map(s => s.state) }))
    : fs.readdirSync(boardsDir).filter(f => BOARD_FILE.test(f)).sort().map(f => ({ id: f.split('-')[0], file: f, states: [] }));
  return list.filter(b => !only || only.includes(b.id));
}

// a board loads from disk (file://), or from boardsUrl when the boards must be served (e.g. they fetch /absolute assets)
export function boardUrl(boardsDir, file, boardsUrl) {
  if (boardsUrl) return boardsUrl.replace(/\/?$/, '/') + encodeURIComponent(file);
  return pathToFileURL(path.join(boardsDir, file)).href;
}

async function palette(page, cfg, n) {
  await page.keyboard.press(cfg.paletteKey); await page.waitForSelector(cfg.paletteInput, { timeout: 4000 });
  await page.keyboard.type(n); await page.waitForTimeout(250); await page.keyboard.press('Enter');
  await page.waitForTimeout(900);
}

async function boardShot(page, url, cfg, state) {
  await page.goto(url, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  if (state) {
    const q = '[data-state="' + state.replace(/"/g, '') + '"]';
    const sw = await page.$('button' + q + ', [role="button"]' + q); // the switch button, not the States card row
    if (!sw) throw new Error('board has no switch button for state ' + state);
    await sw.click(); await page.waitForTimeout(300);
  }
  await page.addStyleTag({ content: cfg.boardNotes + '{visibility:hidden !important}.new,.part{outline:none !important}' });
  // the window on whole pixels: a fractional page offset would move every glyph by a sub-pixel
  // (its own position kept: a static window moves relatively, a positioned one by its own top / left; no transform,
  // which would change how text is drawn); a window below the fold is scrolled into view
  await page.evaluate(win => {
    const w = document.querySelector(win); if (!w) return;
    w.scrollIntoView({ block: 'start', inline: 'start' });
    const r = w.getBoundingClientRect(), x = r.x + scrollX, y = r.y + scrollY, dx = Math.round(x) - x, dy = Math.round(y) - y;
    if (!dx && !dy) return;
    const cs = getComputedStyle(w);
    if (cs.position === 'static') { w.style.position = 'relative'; w.style.left = dx + 'px'; w.style.top = dy + 'px'; return; }
    const top = parseFloat(cs.top), left = parseFloat(cs.left);
    if (!Number.isNaN(top)) w.style.top = (top + dy) + 'px';
    if (!Number.isNaN(left)) w.style.left = (left + dx) + 'px';
  }, cfg.boardWindow);
  const box = await page.evaluate(([sel, win]) => {
    const w = document.querySelector(win); if (!w) return null;
    const r = w.getBoundingClientRect(), c = w.cloneNode(true); c.querySelectorAll(sel).forEach(n => n.remove());
    document.body.appendChild(c); c.style.position = 'absolute'; c.style.left = '-99999px';
    const text = c.innerText; c.remove();
    return { x: r.x + scrollX + 1, y: r.y + scrollY + 1, w: Math.round(r.width - 2), h: Math.round(r.height - 2), text, later: w.querySelectorAll('[data-later]').length };
  }, [cfg.boardNotes, cfg.boardWindow]);
  if (!box) return null;
  // page coordinates with fullPage: a window taller than the board viewport is captured whole
  const png = await page.screenshot({ fullPage: true, clip: { x: box.x, y: box.y, width: box.w, height: box.h } });
  return { box, png };
}

async function appShot(browser, o, b, state, size) {
  const { cfg, root, base } = o;
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h } });
  const demo = cfg.demo ? path.resolve(root, cfg.demo) : '', variant = cfg.variants ? path.resolve(root, cfg.variants, b.id + '.json') : '';
  const P = demo && fs.existsSync(demo) ? readJson(demo) : null;
  const show = P && variant && fs.existsSync(variant) ? applyVariant(P, readJson(variant)) : {};
  if (typeof cfg.seed === 'function') await ctx.addInitScript(cfg.seed, { project: P, id: b.id, state: state || null });
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  try {
    await page.goto(base + (cfg.start || ''), { waitUntil: 'domcontentloaded' });
    await page.waitForSelector(cfg.ready, { timeout: 10000 }).catch(() => {});
    if (cfg.overlay) for (let i = 0; i < 2 && await page.$(cfg.overlay); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(150); }
    const scene = cfg.scenes ? path.resolve(root, cfg.scenes, b.id + '.mjs') : '';
    const h = { base, id: b.id, state: state || null, project: P, show, config: cfg, palette: n => palette(page, cfg, n) };
    if (scene && fs.existsSync(scene)) await (await import(pathToFileURL(scene).href)).default(page, h);
    else await palette(page, cfg, b.id);
    await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(400);
    const text = await page.evaluate(sel => { const c = document.body.cloneNode(true); c.querySelectorAll(sel + ',script,style').forEach(n => n.remove()); document.documentElement.appendChild(c); c.style.position = 'absolute'; c.style.left = '-99999px'; const t = c.innerText; c.remove(); return t; }, cfg.appHidden);
    const marks = await page.evaluate(() => ({ todo: document.querySelectorAll('[data-todo]').length, later: document.querySelectorAll('[data-later]').length }));
    const png = await page.screenshot({ clip: { x: 0, y: 0, width: size.w, height: size.h } });
    return { png, text, errs, ...marks };
  } finally { await ctx.close(); }
}

// pixel diff in a page: both PNGs on canvases; a pixel differs when a channel differs by more than tol
async function diff(page, a, b, tol) {
  return page.evaluate(async ([a, b, tol]) => {
    const load = s => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = 'data:image/png;base64,' + s; });
    const [ia, ib] = await Promise.all([load(a), load(b)]), w = Math.max(ia.width, ib.width), h = Math.max(ia.height, ib.height);
    const px = img => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0); return x.getImageData(0, 0, w, h).data; };
    const da = px(ia), db = px(ib), dc = document.createElement('canvas'); dc.width = w; dc.height = h;
    const dx = dc.getContext('2d'), od = dx.createImageData(w, h); let n = 0;
    for (let i = 0; i < da.length; i += 4) {
      const bad = Math.abs(da[i] - db[i]) > tol || Math.abs(da[i + 1] - db[i + 1]) > tol || Math.abs(da[i + 2] - db[i + 2]) > tol;
      if (bad) { n++; od.data[i] = 230; od.data[i + 1] = 40; od.data[i + 2] = 40; od.data[i + 3] = 255; }
      else { const g = (da[i] + da[i + 1] + da[i + 2]) / 3; od.data[i] = od.data[i + 1] = od.data[i + 2] = 200 + g / 5; od.data[i + 3] = 255; }
    }
    dx.putImageData(od, 0, 0);
    return { pct: (100 * n) / (w * h), w, h, png: dc.toDataURL('image/png').split(',')[1] };
  }, [a.toString('base64'), b.toString('base64'), tol]);
}

// o: { base, root, boardsDir, boardsUrl?, manifest?, only?, skip?, tol, max, out, boardOnly?, drivers?, cfg, log }
// skip: ['<ID>:<state>'] states left out (e.g. live-only states in a sample-mode run)
export async function runBoardDiff(o) {
  const log = o.log || (l => console.log(l));
  const { chromium } = await loadPlaywright(o.root);
  fs.mkdirSync(o.out, { recursive: true });
  const jobs = [];
  for (const b of boardList(o.boardsDir, o.manifest, o.only)) {
    const skip = new Set(o.skip || []);
    if (!b.states.length || !skip.has(b.id + ':' + b.states[0])) jobs.push([b, null]);
    for (const s of b.states.slice(1)) if (!skip.has(b.id + ':' + s) && ((o.drivers || {})[b.id] || []).includes(s)) jobs.push([b, s]);
  }
  const browser = await chromium.launch(), results = [];
  try {
    const bp = await browser.newPage({ viewport: o.cfg.boardViewport });
    for (const [b, state] of jobs) {
      const id = state ? b.id + ':' + state : b.id, tag = id.replace(':', '--');
      try {
        const ref = await boardShot(bp, boardUrl(o.boardsDir, b.file, o.boardsUrl), o.cfg, state);
        if (!ref) { results.push({ id, textOnly: true, why: 'no window drawn on the board: text only' }); log('TEXT ' + id + '  no window drawn on the board: text only'); continue; }
        fs.writeFileSync(path.join(o.out, tag + '-board.png'), ref.png);
        if (o.boardOnly) { results.push({ id, size: [ref.box.w, ref.box.h], words: words(ref.box.text).length }); log('REF  ' + id + '  ' + ref.box.w + 'x' + ref.box.h); continue; }
        const app = await appShot(browser, o, b, state, ref.box);
        fs.writeFileSync(path.join(o.out, tag + '-app.png'), app.png);
        const d = await diff(bp, ref.png, app.png, o.tol);
        fs.writeFileSync(path.join(o.out, tag + '-diff.png'), Buffer.from(d.png, 'base64'));
        const miss = missingInOrder(words(ref.box.text), words(app.text));
        const notBuilt = NOT_BUILT.test(app.text) || app.todo > 0; // a "Not built yet" text or a [data-todo] stand-in
        const extraLater = Math.max(0, app.later - ref.box.later); // data-later controls the board does not mark as later
        const pass = d.pct <= o.max && !miss.length && !app.errs.length && !notBuilt && !extraLater;
        results.push({ id, pass, pct: +d.pct.toFixed(2), missing: miss.length, firstMissing: miss.slice(0, 12), errors: app.errs, notBuilt, extraLater });
        log((pass ? 'PASS ' : 'FAIL ') + id + '  pixels ' + d.pct.toFixed(2) + '%  words missing ' + miss.length + (miss.length ? ' (' + miss.slice(0, 6).join(' ') + ' …)' : '') + (app.errs.length ? '  page errors ' + app.errs.length : '') + (notBuilt ? '  "Not built yet"' : '') + (extraLater ? '  ' + extraLater + ' more data-later than the board' : ''));
      } catch (e) { results.push({ id, pass: false, why: String(e.message || e).split('\n')[0] }); log('FAIL ' + id + '  ' + String(e.message || e).split('\n')[0]); }
    }
  } finally { await browser.close(); }
  fs.writeFileSync(path.join(o.out, 'results.json'), JSON.stringify(results, null, 1));
  const pass = results.filter(r => r.pass).length, drawn = results.filter(r => !r.textOnly).length;
  log('board-diff: ' + pass + ' PASS, ' + (drawn - pass) + ' remaining (' + drawn + ' measured with a drawn window; ' + (results.length - drawn) + ' text only)');
  return results;
}
