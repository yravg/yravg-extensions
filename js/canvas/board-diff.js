// The board diff: each canvas board's drawn app window against the running app, pixel for pixel and word for word.
// Generalised from Milestonium tools/board-diff.mjs (FW.14) and tools/board-states.mjs (FW.18). Board side: the board
// file as plain HTML (file://, or served from --boards-url), the state's switch button [data-state] clicked, every state
// unit [data-view] hidden but the state's, reader marks hidden, the window inside the shown unit snapped to whole pixels
// and its inner box (1 px border left out) captured. App side: a fresh browser at that size opens the start page and
// the board's scene drives the state through an input-only page (input-only.js); a state no scene drives is FAIL, never
// measured. PASS = at most max % of pixels differ (a channel differs by more than tol), the board's words in the app in
// the same order, 0 page errors, at least one input event, no "Not built yet" text or [data-todo] stand-in, and no more
// [data-later] controls than the board's window marks as later.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { words, missingRuns, applyVariant } from './board-diff-core.js';
import { NOT_BUILT } from './states-core.js';
import { loadPlaywright, readJson } from './cli.js';
import { inputOnly, inputsOf } from './input-only.js';
import { loadScene } from './scenes.js';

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

// state: the state to show (its switch is clicked when the board has one; the first state may have none)
// frame: for a device-frame board, which frame of cfg.frames to measure (its index among the shown frames), else null
export async function boardShot(page, url, cfg, state, first, frame = null) {
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector(cfg.boardWindow, { state: 'attached', timeout: 15000 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  if (state) {
    const q = '[data-state="' + state.replace(/"/g, '') + '"]';
    const sw = await page.$('button' + q + ', [role="button"]' + q); // the switch button, not the States card row
    if (!sw && !first) throw new Error('board has no switch button for state ' + state);
    if (sw) { await sw.click(); await page.waitForTimeout(300); }
  }
  await page.addStyleTag({ content: cfg.boardNotes + '{visibility:hidden !important}' + (cfg.boardMarks ? cfg.boardMarks + '{outline:none !important}' : '') });
  const fr = frame == null || !cfg.frames ? null : { index: frame, selector: cfg.frames.selector, hide: cfg.frames.hide || '', others: cfg.frames.others || '', window: cfg.frames.window || '' };
  const box = await page.evaluate(([state, win, notes, inset, fr]) => {
    const shown = e => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
    // one [data-view] unit per state: show the state's, hide the others, take the window inside it
    const units = [...document.querySelectorAll('[data-view]')];
    const unit = state ? units.find(u => u.dataset.view === state) : null;
    if (units.length && state && !unit) return { missing: 'no [data-view="' + state + '"] on the board' };
    if (unit) units.forEach(u => { if (u !== unit) u.style.display = 'none'; else if (getComputedStyle(u).display === 'none') u.style.display = ''; });
    const scope = unit || document;
    let w = unit && unit.matches(win) ? unit : [...scope.querySelectorAll(win)].find(shown) || scope.querySelector(win);
    if (fr) {
      // a device frame (a screen drawn at its design size, scaled down on the board): measured at its native size
      const el = [...scope.querySelectorAll(fr.selector)].filter(shown)[fr.index];
      if (!el) return { missing: 'no device frame ' + fr.index + ' (' + fr.selector + ') shown on the board' };
      const host = (fr.window && el.closest(fr.window)) || w || el.parentElement;
      // the other frames (and whatever else the config names: device labels, specs) are hidden, so none overlaps this one
      for (const d of host.querySelectorAll(fr.others ? fr.selector + ', ' + fr.others : fr.selector)) if (!d.contains(el) && !el.contains(d)) d.style.visibility = 'hidden';
      if (fr.hide) for (const x of el.querySelectorAll(fr.hide)) x.style.display = 'none';
      el.style.transform = 'none';
      for (let a = el.parentElement; a && a !== host && a !== document.body; a = a.parentElement) { a.style.overflow = 'visible'; a.style.width = 'auto'; a.style.height = 'auto'; a.style.transform = 'none'; }
      if (host.contains(el) && host !== el) { host.style.overflow = 'visible'; host.style.boxShadow = 'none'; host.style.height = Math.ceil(el.getBoundingClientRect().bottom - host.getBoundingClientRect().top + 8) + 'px'; }
      w = el; inset = 0;
    }
    if (!w) return null;
    // the window on whole pixels: a fractional page offset would move every glyph by a sub-pixel (its own position
    // kept: a static window moves relatively, a positioned one by its own top / left; no transform, which changes how
    // text is drawn). No scrolling: the capture is a full-page clip, and scrolling would also move scroll boxes inside
    // the board (a board that draws its window in a short strip).
    let r = w.getBoundingClientRect();
    const dx = Math.round(r.x + scrollX) - (r.x + scrollX), dy = Math.round(r.y + scrollY) - (r.y + scrollY);
    if (dx || dy) {
      const cs = getComputedStyle(w);
      if (cs.position === 'static') { w.style.position = 'relative'; w.style.left = dx + 'px'; w.style.top = dy + 'px'; }
      else { const t = parseFloat(cs.top), l = parseFloat(cs.left); if (!Number.isNaN(t)) w.style.top = (t + dy) + 'px'; if (!Number.isNaN(l)) w.style.left = (l + dx) + 'px'; }
      r = w.getBoundingClientRect();
    }
    if (r.width < 3 || r.height < 3) return { missing: 'the window of this state is not shown on the board (' + Math.round(r.width) + 'x' + Math.round(r.height) + ')' };
    const c = w.cloneNode(true); c.querySelectorAll(notes).forEach(n => n.remove());
    document.body.appendChild(c); c.style.position = 'absolute'; c.style.left = '-99999px'; c.style.display = 'block'; c.style.transform = 'none';
    const text = c.innerText; c.remove();
    return { x: Math.round(r.x + scrollX) + inset, y: Math.round(r.y + scrollY) + inset, w: Math.round(r.width - 2 * inset), h: Math.round(r.height - 2 * inset), text, later: w.querySelectorAll('[data-later]').length, frame: !!fr };
  }, [state || null, cfg.boardWindow, cfg.boardNotes, Number(cfg.boardInset ?? 1), fr]);
  if (!box || box.missing) return box;
  // page coordinates with fullPage: a window taller than the board viewport is captured whole
  const png = await page.screenshot({ fullPage: true, clip: { x: box.x, y: box.y, width: box.w, height: box.h } });
  return { box, png };
}

async function appShot(browser, o, b, state, size, scene) {
  const { cfg, root, base } = o;
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h } });
  const demo = cfg.demo ? path.resolve(root, cfg.demo) : '', variant = cfg.variants ? path.resolve(root, cfg.variants, b.id + '.json') : '';
  const P = demo && fs.existsSync(demo) ? readJson(demo) : null;
  const show = P && variant && fs.existsSync(variant) ? applyVariant(P, readJson(variant)) : {};
  if (typeof cfg.seed === 'function') await ctx.addInitScript(cfg.seed, { project: P, id: b.id }); // the demo data only: never per state (a state is reached by input)
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  let why = null, inputs = 0, start = '';
  try {
    await page.goto(base + (cfg.start || ''), { waitUntil: 'domcontentloaded' });
    await page.waitForSelector(cfg.ready, { timeout: 10000 }).catch(() => {});
    if (cfg.overlay) for (let i = 0; i < 2 && await page.$(cfg.overlay); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(150); }
    const pal = n => palette(page, cfg, n);
    const p = inputOnly(page, { id: b.id, palette: pal, startUrls: !!cfg.startUrls, base });
    const h = Object.freeze({ base, id: b.id, state, project: P, show, palette: p.palette });
    try { await scene.run(p, h); } catch (e) { why = 'scene: ' + String(e.message || e).split('\n')[0]; }
    ({ inputs, start } = inputsOf(p));
    await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(400);
    const text = await page.evaluate(sel => { const c = document.body.cloneNode(true); c.querySelectorAll(sel + ',script,style').forEach(n => n.remove()); document.documentElement.appendChild(c); c.style.position = 'absolute'; c.style.left = '-99999px'; const t = c.innerText; c.remove(); return t; }, cfg.appHidden);
    const marks = await page.evaluate(() => ({ todo: document.querySelectorAll('[data-todo]').length, later: document.querySelectorAll('[data-later]').length }));
    const png = await page.screenshot({ clip: { x: 0, y: 0, width: size.w, height: size.h } });
    return { png, text, errs, why, inputs, start, ...marks };
  } finally { await ctx.close(); }
}

// pixel diff in a page: both PNGs on canvases; a pixel differs when a channel differs by more than tol
async function diff(page, a, b, tol) {
  return page.evaluate(async ([a, b, tol]) => {
    const load = s => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = 'data:image/png;base64,' + s; });
    const [ia, ib] = await Promise.all([load(a), load(b)]), w = Math.max(ia.width, ib.width), h = Math.max(ia.height, ib.height);
    const px = img => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#f0f'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0); return x.getImageData(0, 0, w, h).data; };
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
  const jobs = [], skip = new Set(o.skip || []);
  for (const b of boardList(o.boardsDir, o.manifest, o.only)) {
    const scene = o.boardOnly ? null : await loadScene(o.cfg.scenes ? path.resolve(o.root, o.cfg.scenes) : '', b.id, b.states[0], { startUrls: !!o.cfg.startUrls });
    if (!b.states.length) { jobs.push([b, null, 0, scene]); continue; }
    b.states.forEach((st, k) => { if (!skip.has(b.id + ':' + st)) jobs.push([b, st, k, scene]); });
  }
  const browser = await chromium.launch(), results = [];
  try {
    const bp = await browser.newPage({ viewport: o.cfg.boardViewport });
    for (const [b, state, k, scene] of jobs) {
      const id = k ? b.id + ':' + state : b.id, tag = id.replace(':', '--');
      const no = why => { results.push({ id, pass: false, why }); log('FAIL ' + id + '  ' + why); };
      try {
        if (!o.boardOnly) {
          if (scene && scene.problem) { no(scene.problem + ' (' + path.basename(scene.file) + ')'); continue; }
          // no manifest (states unknown): a board's scene drives its one state
          if (!scene || !(state == null ? !!scene.run : scene.driven.includes(state))) { no('no scene drives this state'); continue; }
        }
        const frame = o.cfg.frames && typeof o.cfg.frames.of === 'function' ? o.cfg.frames.of(b.id, state) : null;
        const ref = await boardShot(bp, boardUrl(o.boardsDir, b.file, o.boardsUrl), o.cfg, state, !k, frame == null ? null : frame);
        if (ref && ref.missing) { no(ref.missing); continue; }
        if (!ref) { results.push({ id, textOnly: true, why: 'no window drawn on the board: text only' }); log('TEXT ' + id + '  no window drawn on the board: text only'); continue; }
        fs.writeFileSync(path.join(o.out, tag + '-board.png'), ref.png);
        if (o.boardOnly) { results.push({ id, size: [ref.box.w, ref.box.h], words: words(ref.box.text).length }); log('REF  ' + id + '  ' + ref.box.w + 'x' + ref.box.h); continue; }
        const app = await appShot(browser, o, b, state, ref.box, scene);
        fs.writeFileSync(path.join(o.out, tag + '-app.png'), app.png);
        const d = await diff(bp, ref.png, app.png, o.tol);
        fs.writeFileSync(path.join(o.out, tag + '-diff.png'), Buffer.from(d.png, 'base64'));
        const runs = missingRuns(words(ref.box.text), words(app.text)), miss = runs.flat();
        const runText = runs.slice(0, 4).map(r => '"' + r.slice(0, 6).join(' ') + (r.length > 6 ? ' …' : '') + '"').join(', ') + (runs.length > 4 ? ' …' : '');
        const notBuilt = NOT_BUILT.test(app.text) || app.todo > 0; // a "Not built yet" text or a [data-todo] stand-in
        const extraLater = Math.max(0, app.later - ref.box.later); // data-later controls the board does not mark as later
        const why = app.why || (!app.inputs ? 'the scene used no input' : '');
        const pass = !why && d.pct <= o.max && !miss.length && !app.errs.length && !notBuilt && !extraLater && words(ref.box.text).length > 0;
        results.push({ id, pass, pct: +d.pct.toFixed(2), missing: miss.length, firstMissing: miss.slice(0, 12), missingRuns: runs.slice(0, 8).map(r => r.slice(0, 12)), errors: app.errs, notBuilt, extraLater, inputs: app.inputs, ...(app.start ? { start: app.start } : {}), ...(ref.box.frame ? { frame: true } : {}), ...(why ? { why } : {}) });
        log((pass ? 'PASS ' : 'FAIL ') + id + (why ? '  ' + why + ';' : '') + '  pixels ' + d.pct.toFixed(2) + '%  words missing ' + miss.length + (runs.length ? ' in ' + runs.length + ' runs: ' + runText : '') + (app.errs.length ? '  page errors ' + app.errs.length : '') + (notBuilt ? '  "Not built yet"' : '') + (extraLater ? '  ' + extraLater + ' more data-later than the board' : ''));
      } catch (e) {
        // scene errors are caught in appShot and reported per state; anything that gets here is the run itself failing
        // (app down, a selector in the config that does not parse, frames.of or seed throwing, the browser gone): exit 2
        throw new Error(id + ': ' + String(e.message || e).split('\n')[0], { cause: e });
      }
    }
  } finally { await browser.close(); }
  fs.writeFileSync(path.join(o.out, 'results.json'), JSON.stringify(results, null, 1));
  const pass = results.filter(r => r.pass).length, measured = results.filter(r => r.pct != null).length;
  log('board-diff: ' + pass + ' PASS, ' + (results.length - pass) + ' FAIL (' + measured + ' measured, ' + (results.length - measured) + ' not measured)');
  return results;
}
