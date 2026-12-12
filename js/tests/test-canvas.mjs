// The canvas board standard's shared code (js/canvas): Screen numbers and the lock check, the r= link, Command
// palette entries, Floating windows, the board diff's pure parts, the state verdicts, the cases file, and the check
// CLI on an earlier board-diff run (no browser). Run: node js/tests/test-canvas.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as S from '../canvas/screens.js';
import * as L from '../canvas/link.js';
import * as P from '../canvas/palette.js';
import * as W from '../canvas/wins.js';
import * as D from '../canvas/board-diff-core.js';
import * as V from '../canvas/states-core.js';
import { boardList, boardUrl } from '../canvas/board-diff.js';
import { boardHash, parseArgs, loadPlaywright } from '../canvas/cli.js';
import { run } from '../canvas/run.js';
import { inputOnly, inputsOf, sceneProblem } from '../canvas/input-only.js';
import { loadScene, sceneDrivers } from '../canvas/scenes.js';

const HERE = path.dirname(fileURLToPath(import.meta.url)), FX = path.join(HERE, 'fixtures/canvas');
let pass = 0, failed = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + e.message); } };

const REG = [
  { n: 'F01', en: 'Timeline', id: 'Garis waktu', kw: 'timeline swimlane', open: { view: 'timeline' } },
  { n: 'F08', en: 'Grid tab', id: 'Tab Grid', kw: 'grid spreadsheet', open: { view: 'grid' } },
  { n: 'U04', name: 'Keyboard shortcuts', names: { id: 'Pintasan keyboard' }, kw: 'keys', open: { app: 'shortcuts' } },
];

await t('normNumber: every spelling people type', () => {
  assert.equal(S.normNumber('f8'), 'F08'); assert.equal(S.normNumber(' U 4 '), 'U04'); assert.equal(S.normNumber('C123'), 'C123');
  assert.equal(S.normNumber('grid'), ''); assert.equal(S.normNumber('8'), ''); assert.equal(S.normNumber(null), '');
});
await t('exactNumber / byNumber: registered numbers only', () => {
  assert.equal(S.exactNumber(REG, 'f8').n, 'F08'); assert.equal(S.exactNumber(REG, 'F99'), null); assert.equal(S.byNumber(REG, 'u04').n, 'U04');
});
await t('nameOf: en / name, a language from names or the Milestonium-style field', () => {
  assert.equal(S.nameOf(REG[1], 'id'), 'Tab Grid'); assert.equal(S.nameOf(REG[2], 'id'), 'Pintasan keyboard');
  assert.equal(S.nameOf(REG[2], 'en'), 'Keyboard shortcuts'); assert.equal(S.nameOf(REG[0], 'fr'), 'Timeline');
});
await t('searchText: number spellings, both names, keywords', () => {
  const s = S.searchText(REG[1], 'id');
  for (const w of ['f08', 'f8', ' 8 ', 'grid tab', 'tab grid', 'spreadsheet']) assert.ok(s.includes(w), w);
});
await t('checkLock: a clean registry passes; lock file or its map', () => {
  const lock = S.lockFrom(REG);
  assert.deepEqual(S.checkLock(REG, lock, { contiguous: false }), []);
  assert.deepEqual(S.checkLock(REG, lock.screens, { contiguous: false }), []);
});
await t('checkLock: removed, renamed, unlocked, gaps', () => {
  const lock = { F01: 'Timeline', F02: 'Gantt', F08: 'Grid', U04: 'Keyboard shortcuts' };
  const e = S.checkLock(REG.concat({ n: 'H01', en: 'Chat' }), lock);
  assert.deepEqual(e, ['F02 was removed (a locked number stays)', 'F08 was renamed (lock: Grid)', 'H01 is not in the lock file', 'F series has a gap at F02', 'U series has a gap at U01']);
});
await t('checkLock: canvas boards need their screen and title; others say after: true', () => {
  const reg = [{ n: 'F01', en: 'Timeline' }, { n: 'F02', en: 'Later', after: true }, { n: 'F03', en: 'Odd' }];
  const e = S.checkLock(reg, S.lockFrom(reg), { canvas: [{ screen: 'F01', title: 'Timeline' }, { screen: 'F04' }] });
  assert.deepEqual(e, ['F04 is a canvas board with no screen', 'F03 is not on the canvas: mark it after: true']);
});
await t('canonical numbers only: F00, F001, F010 are not numbers; normNumber gives the one spelling', () => {
  for (const n of ['F01', 'F09', 'F10', 'F99', 'F100', 'F999', 'C123']) assert.ok(S.NUMBER_RE.test(n), n);
  for (const n of ['F00', 'F001', 'F010', 'F1', 'F1000', 'f01']) assert.ok(!S.NUMBER_RE.test(n), n);
  assert.equal(S.normNumber('F001'), 'F01'); assert.equal(S.normNumber('F0'), '');
  assert.deepEqual(S.checkLock([{ n: 'F01', en: 'A' }, { n: 'F001', en: 'B' }], { F01: 'A', F001: 'B' }), ['bad number F001']);
});
await t('nextFree / lockFrom: numbers are never reused, old lock entries stay', () => {
  assert.equal(S.nextFree(REG, 'f', { F09: 'retired?' }), 'F10');
  assert.equal(S.nextFree([], 'C'), 'C01');
  assert.equal(S.nextFree([{ n: 'F999' }], 'F'), '', 'a full series has no next number');
  const l = S.lockFrom([{ n: 'F01', en: 'New name' }], { screens: { F01: 'Old', F02: 'Two' } });
  assert.deepEqual(l.screens, { F01: 'Old', F02: 'Two' });
});
await t('cases/screens-cases.json is current (Rust crates/yravg-screens-core must match it)', () => {
  const f = new URL('../../cases/screens-cases.json', import.meta.url);
  const before = fs.readFileSync(f, 'utf8');
  execFileSync(process.execPath, [new URL('./gen-screens-cases.mjs', import.meta.url).pathname], { stdio: 'pipe' });
  assert.equal(fs.readFileSync(f, 'utf8'), before, 'stale: regenerate with node js/tests/gen-screens-cases.mjs and commit');
});

await t('r= link: read and written without losing other params', () => {
  assert.equal(L.rOf('#/p/x?sel=a1&r=F08'), 'F08'); assert.equal(L.rOf('#/home'), '');
  assert.equal(L.withR('#/p/x?sel=a1', 'F15'), '#/p/x?sel=a1&r=F15');
  assert.equal(L.withR('#/p/x?r=F08&sel=a1', 'F15'), '#/p/x?r=F15&sel=a1');
  assert.equal(L.withR('#/p/x?r=F08', ''), '#/p/x');
});

await t('palette entries: one per screen, label "<n> · <name>", keywords, Favourite flag', () => {
  const e = P.paletteEntries(REG, { lang: 'id', favs: ['F08'] });
  assert.equal(e.length, 3);
  assert.deepEqual({ ...e[1], keywords: undefined }, { id: 'scr:F08', kind: 'screen', n: 'F08', label: 'F08 · Tab Grid', keywords: undefined, fav: true });
  assert.ok(e[1].keywords.includes('f8'));
});
await t('palette: a typed number leads, words rank prefix > word start > anywhere', () => {
  const e = P.paletteEntries(REG);
  assert.equal(P.exactId(REG, 'f8'), 'scr:F08');
  assert.equal(P.rankPalette(e, 'f8', [], P.rankEntries, P.exactId(REG, 'f8'))[0].id, 'scr:F08');
  assert.deepEqual(P.rankEntries(e, 'grid').map(x => x.id), ['scr:F08']);
  assert.equal(P.rankEntries(e, 'nope').length, 0);
  assert.equal(P.rankEntries(e, '').length, 3);
  const r = P.rankEntries([{ id: 'a', label: 'Quick export' }, { id: 'b', label: 'Re-export' }, { id: 'c', label: 'Export' }], 'export');
  assert.deepEqual(r.map(x => x.id), ['c', 'a', 'b']);
  assert.deepEqual(P.rankEntries([{ id: 'x', label: 'Café view' }], 'cafe').map(x => x.id), ['x']);
});
await t("palette groups: exact, recent, Favourites, screens, then the app's own kinds", () => {
  const e = P.paletteEntries(REG, { favs: ['U04'] }).concat({ id: 'cmd:x', kind: 'command', label: 'X' }, { id: 'z', kind: 'custom', label: 'Z' });
  assert.deepEqual(P.groupPalette(e, []).map(g => g[0]), ['favourite', 'screen', 'command', 'custom']);
  assert.deepEqual(P.groupPalette(e, ['scr:F01'], 'scr:F08').map(g => g[0]), ['exact', 'recent', 'favourite', 'command', 'custom']);
  assert.deepEqual(P.pushRecent(['a', 'b'], 'b'), ['b', 'a']);
});

const VIEW = { w: 1440, h: 900 };
await t('wins: open, front, reopen, phone width maximised', () => {
  let s = W.openWin(W.empty(), 'F15', VIEW); s = W.openWin(s, 'F06', VIEW);
  assert.equal(W.frontOf(s), 'F06'); s = W.openWin(s, 'F15', VIEW); assert.equal(W.frontOf(s), 'F15');
  assert.equal(W.openWin(W.empty(), 'F15', { w: 390, h: 844 }).wins.F15.mode, 'max');
});
await t('wins: minimise / restore, maximise, dock, close, Favourite star, clamp, layers', () => {
  let s = W.openWin(W.empty(), 'F15', VIEW); s = W.openWin(s, 'F06', VIEW); s = W.toggleMax(s, 'F06'); s = W.minimise(s, 'F06');
  assert.equal(W.frontOf(s), 'F15'); s = W.restore(s, 'F06'); assert.equal(s.wins.F06.mode, 'max');
  s = W.toggleDock(s, 'F15'); assert.equal(s.wins.F15.mode, 'dock'); s = W.toggleDock(s, 'F15'); assert.equal(s.wins.F15.mode, 'float');
  s = W.toggleFav(s, 'F15'); assert.ok(W.isFav(s, 'F15')); s = W.toggleFav(s, 'F15'); assert.ok(!W.isFav(s, 'F15'));
  s = W.moveWin(s, 'F15', 5000, -300, VIEW); assert.ok(s.wins.F15.x <= VIEW.w - 120 && s.wins.F15.y >= 8);
  s = W.resizeWin(s, 'F15', 10, 10, VIEW); assert.equal(s.wins.F15.w, W.MIN_W);
  assert.ok(Object.keys(s.wins).every(n => W.layerOf(s, n) < 50));
  s = W.closeWin(s, 'F15'); s = W.closeWin(s, 'F06'); assert.equal(W.frontOf(s), null);
});

await t('board diff core: words in order, variants over the demo', () => {
  assert.deepEqual(D.words(' Jacket fabrication\n 40%\xa0 '), ['Jacket', 'fabrication', '40%']);
  assert.deepEqual(D.missingInOrder(['a', 'b', 'c'], ['x', 'a', 'y', 'b', 'c']), []);
  assert.equal(D.missingInOrder(['a', 'b', 'c'], ['b', 'a']).length, 2, 'only one of a, b can keep its order; c is absent');
  // one absent word is reported alone: a greedy scan jumping to a later 'the' would lose every word after it
  const board = 'the plan starts on Monday and the crew sails on Friday'.split(' '), app = 'the plan starts Monday and the crew sails on Friday the end'.split(' ');
  assert.deepEqual(D.missingInOrder(board, app), ['on']);
  assert.deepEqual(D.missingRuns('a b c d e f'.split(' '), 'a d e f'.split(' ')), [['b', 'c']]);
  assert.deepEqual(D.missingRuns('a b c d'.split(' '), 'a c'.split(' ')), [['b'], ['d']]);
  const p = { name: 'A', items: [{ id: 'j', progress: 40, notes: 'n' }, { id: 'x' }] };
  const show = D.applyVariant(p, { items: { j: { progress: 38, notes: null }, x: null, k: { name: 'New' } }, project: { name: 'B' }, show: { c: 9 } });
  assert.deepEqual(p, { name: 'B', items: [{ id: 'j', progress: 38 }, { id: 'k', name: 'New' }] });
  assert.deepEqual(show, { c: 9 });
});
await t('board list and board URLs: manifest boards, or <ID>-*.dc.html in the folder; served or file://', () => {
  const m = JSON.parse(fs.readFileSync(path.join(FX, 'canvas-states.json'), 'utf8'));
  assert.deepEqual(boardList(path.join(FX, 'boards'), m, ['X01']), [{ id: 'X01', file: 'X01-demo-list.dc.html', states: ['one', 'two'] }]);
  assert.deepEqual(boardList(path.join(FX, 'boards'), null).map(b => b.id), ['X01', 'X02', 'X04']);
  assert.equal(boardUrl(path.join(FX, 'boards'), 'X01-a.dc.html'), 'file://' + path.join(FX, 'boards', 'X01-a.dc.html'));
  assert.equal(boardUrl(FX, 'a b.html', 'http://b/c'), 'http://b/c/a%20b.html');
});
await t('board hash = lint_boards.mjs hash (sha256, 16 hex)', () => {
  const m = JSON.parse(fs.readFileSync(path.join(FX, 'canvas-states.json'), 'utf8'));
  for (const b of m) assert.equal(boardHash(fs.readFileSync(path.join(FX, 'boards', b.board), 'utf8')), b.hash, b.board);
});
await t('verdicts: state 1 from the diff, later states need a scene, changed or missing boards fail, Not built yet fails', () => {
  const man = [
    { board: 'F04.html', hash: 'a', screen: 'F04', states: [{ state: 'one' }, { state: 'two' }, { state: 'three' }] },
    { board: 'F05.html', hash: 'b', screen: 'F05', states: [{ state: 'one' }] },
    { board: 'F06.html', hash: 'c', screen: 'F06', states: [{ state: 'one' }] },
    { board: 'F07.html', hash: 'd', screen: 'F07', states: [{ state: 'one' }] },
    { board: 'F08.html', hash: 'e', screen: 'F08', states: [{ state: 'one' }] },
    { board: 'F09.html', hash: 'f', screen: 'F09', states: [{ state: 'one' }] },
  ];
  const hashes = { 'F04.html': 'a', 'F05.html': 'b', 'F06.html': 'x', 'F07.html': null, 'F08.html': 'e', 'F09.html': 'f' };
  const diff = [{ id: 'F04', pass: true, pct: 0.4, inputs: 2 }, { id: 'F04:two', pass: true, pct: 0.2, inputs: 5 },{ id: 'F05', pass: false, pct: 12.5, missing: 3, firstMissing: ['Lag'], errors: ['boom'] }, { id: 'F08', pass: false, notBuilt: true, pct: 0 }, { id: 'F09', pass: false, extraLater: 2, pct: 0 }];
  const v = V.verdicts(man, hashes, diff, { F04: ['one', 'two'], F05: ['one'], F06: ['one'], F07: ['one'], F08: ['one'], F09: ['one'] }), at = (n, s) => v.find(x => x.screen === n && x.state === s);
  assert.equal(at('F04', 'one').verdict, 'PASS'); assert.equal(at('F04', 'two').verdict, 'PASS');
  assert.match(at('F04', 'three').reason, /no scene drives/);
  assert.match(at('F05', 'one').reason, /12\.5% pixels differ, 3 words missing \(Lag\), 1 page errors/);
  assert.match(at('F06', 'one').reason, /board changed/); assert.match(at('F07', 'one').reason, /not found/);
  assert.match(at('F08', 'one').reason, /Not built yet/);
  assert.match(at('F09', 'one').reason, /2 more data-later controls/);
  assert.deepEqual(V.summary(v), { boards: 6, states: 8, pass: 2, fail: 6 });
  // a result with no input count (an older run, or a scene that sent none) is never PASS
  const old = V.verdicts(man.slice(0, 1), hashes, [{ id: 'F04', pass: true, pct: 0.4 }], { F04: ['one'] });
  assert.equal(old[0].verdict, 'FAIL'); assert.match(old[0].reason, /not reached by input/);
});
await t('manifest problems: shape of lint_boards.mjs --manifest output', () => {
  assert.deepEqual(V.manifestProblems([{ board: 'a', hash: 'h', screen: 'F01', states: [{ state: 's' }] }]), []);
  assert.equal(V.manifestProblems({}).length, 1);
  assert.deepEqual(V.manifestProblems([{ board: 'a', hash: 'h', screen: 'X1', states: [] }, { board: 'b', screen: 'F01', states: [{}] }, { board: 'c', hash: 'h', screen: 'F01', states: [{ state: 's' }] }, { board: 'd', hash: 'h', screen: 'F01', states: [{ state: 's' }] }]),
    ['a: screen X1 is not a Screen number', 'a: no states', 'b: no hash', 'b: a state without a name', 'c: screen F01 is on two boards', 'd: screen F01 is on two boards']);
  assert.ok(V.NOT_BUILT.test('Feature: Not built yet.')); assert.ok(!V.NOT_BUILT.test('Not built'));
  assert.deepEqual(V.manifestProblems([{ board: 'a', hash: 'h', screen: 'F01', states: [{ state: 's' }, { state: 's' }] }]), ['a: state s is listed twice']);
});
await t('scenes: a source that reaches past the input-only page is refused (comments may name the calls)', () => {
  for (const bad of ["await page.goto('/x')", 'await page.evaluate(() => 1)', "page.$eval('b', b => b.click())", "ctx.addInitScript(f)", "localStorage.setItem('a', 1)", 'sessionStorage.clear()', 'loc._frame', 'Object.prototype.x', 'globalThis.fetch']) assert.ok(sceneProblem(bad), bad);
  assert.match(sceneProblem("await page.goto('/x')"), /scene uses goto: scenes get an input-only page/);
  assert.equal(sceneProblem("// no page.goto( here\n/* nor page.evaluate( */\nawait page.keyboard.press('Enter');"), '');
  // reaching the app from Node instead: network, processes, dynamic code, file writes
  for (const bad of ["await fetch(h.base + 'api', { method: 'PUT' })", "await import('node:fs')", "require('fs')", "import { exec } from 'node:child_process'",
    "import http from 'node:http'", 'new WebSocket(u)', "fs.writeFileSync('data.json', s)", "await fs.promises.writeFile('x', s)", "fs.rmSync('x')", "eval('1')", "new Function('return 1')"]) assert.ok(sceneProblem(bad), bad);
  // words inside plain strings are text, not code; reading files and a URL in a string are fine
  assert.equal(sceneProblem("await p.getByText('prototype').click(); await p.getByRole('button', { name: \"Clear localStorage\" }).click();"), '');
  assert.equal(sceneProblem("const u = 'https://x/'; const j = JSON.parse(fs.readFileSync(path.join(ROOT, 'a.json'), 'utf8'));"), '');
  assert.ok(sceneProblem("const u = 'https://x/'; await page.goto(u)"), 'a // inside a string does not hide the rest of the line');
});
await t('scenes: helpers imported from the scenes folder are scanned too; a scene that does not load fails its board only', async () => {
  const d = path.join(FX, '.out', 'libscenes');
  fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, '_lib.mjs'), "export const put = (b) => fetch(b + 'api/state', { method: 'PUT' });\n");
  fs.writeFileSync(path.join(d, 'X01.mjs'), "import { put } from './_lib.mjs';\nexport default async (p, h) => { await put(h.base); await p.reload(); };\n");
  fs.writeFileSync(path.join(d, 'X02.mjs'), "import { nope } from './missing.mjs';\nexport default async p => nope(p);\n");
  const a = await loadScene(d, 'X01', 'one'), b = await loadScene(d, 'X02', 'one');
  assert.match(a.problem, /scene uses fetch.*\[in _lib\.mjs\]/);
  assert.match(b.problem, /^scene does not load: /);
  assert.deepEqual([a.driven, b.driven], [[], []]);
});
await t('input-only page: input counted, waits and locators work, no goto / evaluate / storage; wraps again (Milestonium defineScene)', async () => {
  const calls = [], rec = k => async (...x) => { calls.push(k); return x; };
  const loc = { click: rec('click'), focus: rec('focus'), waitFor: rec('waitFor'), count: async () => 1, first() { return loc; }, evaluate: rec('evaluate'), page: () => fake, _frame: {} };
  const fake = { keyboard: { press: rec('press'), type: rec('type'), down: rec('down'), up: rec('up'), insertText: rec('ins') }, mouse: { click: rec('mclick'), move: rec('move'), down: rec('md'), up: rec('mu'), wheel: rec('wheel'), dblclick: rec('mdbl') },
    locator: () => loc, getByRole: () => loc, getByText: () => loc, getByLabel: () => loc, getByTitle: () => loc, getByPlaceholder: () => loc, getByTestId: () => loc, getByAltText: () => loc,
    waitForTimeout: rec('wait'), waitForSelector: rec('waitSel'), url: () => 'http://x/', reload: rec('reload'), goto: rec('goto'), evaluate: rec('evaluate'), context: () => ({}) };
  const s = inputOnly(fake, { id: 'X01', palette: rec('palette') });
  for (const k of ['goto', 'evaluate', 'context', 'addInitScript', 'route']) assert.equal(s[k], undefined, k);
  await s.keyboard.press('Enter'); await s.locator('b').first().click(); await s.getByRole('button').focus(); await s.wait(10); await s.waitFor('#x'); await s.palette('X01');
  assert.equal(s.inputs(), 6);
  assert.throws(() => s.locator('b').evaluate, /input and reading only/);
  assert.throws(() => s.locator('b')._frame, /may not read locator\._frame/);
  assert.throws(() => s.locator('b').page, /input and reading only/);
  const again = inputOnly(s, { id: 'X01', palette: s.palette }); // what Milestonium's scenes/_lib.mjs does with the page it gets
  await again.keyboard.press('k'); await again.locator('b').click(); await again.wait(5); await again.waitFor('#y'); await again.palette('X01');
  assert.equal(s.inputs(), 11, 'inputs through the second wrapper are counted by the first');
  assert.ok(!calls.includes('goto') && !calls.includes('evaluate'));
  // nothing a scene gets back is a Playwright object; the page and the counter cannot be changed
  fake.reload = async () => ({ frame: () => ({ page: () => fake }) });
  const t2 = inputOnly(fake, { id: 'X01', palette: rec('palette') });
  assert.equal(await t2.reload(), undefined, 'reload resolves to nothing (no Response -> frame -> page)');
  assert.equal(await t2.locator('b').click(), undefined);
  assert.throws(() => { 'use strict'; t2.inputs = () => 99; }, TypeError);
  assert.throws(() => { 'use strict'; t2.keyboard.press = () => 0; }, TypeError);
  assert.deepEqual(inputsOf(t2), { inputs: 1, start: '' }, 'a reload is not an input (it proves no click path)');
  // an input that throws is not counted
  const tThrow = inputOnly({ ...fake, locator: () => ({ click: async () => { throw new Error('Timeout'); } }) }, { id: 'X01' });
  await assert.rejects(() => tThrow.locator('#nope').click({ timeout: 1 }), /Timeout/);
  assert.deepEqual(inputsOf(tThrow), { inputs: 0, start: '' });
  assert.equal(t2.goto, undefined, 'no goto without startUrls');
  // locators passed to Playwright are the real ones (dragTo, and, or, filter({ has }))
  const got = [], realLoc = { dragTo: async x => { got.push(x); }, and: x => { got.push(x); return realLoc; }, filter: o => { got.push(o.has); return realLoc; }, first() { return realLoc; } };
  const page2 = { ...fake, locator: () => realLoc };
  const t3 = inputOnly(page2, {});
  const a = t3.locator('a');
  await a.dragTo(t3.locator('b')); a.and(t3.locator('c')); a.filter({ has: t3.locator('d') });
  assert.ok(got.every(x => x === realLoc), 'the proxies are swapped for the real locators');
});
await t('startUrls: one same-origin start URL before any input; later or foreign ones throw', async () => {
  const went = [];
  const fake = { keyboard: { press: async () => {} }, mouse: {}, url: () => 'http://app/', goto: async u => { went.push(u); return { frame: () => ({}) }; }, waitForTimeout: async () => {} };
  const s = inputOnly(fake, { startUrls: true, base: 'http://app/' });
  await assert.rejects(s.goto('http://evil/x'), /not on the app/);
  assert.equal(await s.goto('/p/x?artifact=y'), undefined);
  assert.deepEqual(went, ['http://app/p/x?artifact=y']);
  assert.deepEqual(inputsOf(s), { inputs: 0, start: '/p/x?artifact=y' });
  await assert.rejects(s.goto('/other'), /URL shortcut/);
  const s2 = inputOnly(fake, { startUrls: true, base: 'http://app/' });
  await s2.keyboard.press('k');
  await assert.rejects(s2.goto('/p/x'), /URL shortcut/);
});
await t('scene files: driven states for both shapes; a refused scene drives none; first state needs a scene', async () => {
  const dir = path.join(FX, 'scenes');
  assert.deepEqual((await loadScene(dir, 'X01', 'one')).driven, ['one', 'two']);
  assert.deepEqual((await loadScene(dir, 'X02', 'one')).driven, ['one']);
  assert.equal(await loadScene(dir, 'X09', 'one'), null);
  const bad = path.join(FX, '.out/badscenes'); fs.mkdirSync(bad, { recursive: true });
  fs.writeFileSync(path.join(bad, 'X01.mjs'), "export default async page => { await page.goto('http://x/'); };\n");
  const r = await loadScene(bad, 'X01', 'one');
  assert.deepEqual(r.driven, []); assert.match(r.problem, /goto/);
  const m = JSON.parse(fs.readFileSync(path.join(FX, 'canvas-states.json'), 'utf8'));
  assert.deepEqual(await sceneDrivers(dir, m), { drivers: { X01: ['one', 'two'], X02: ['one'], X04: ['tab', 'phone'] }, problems: {} });
  const refused = await sceneDrivers(bad, m);
  assert.deepEqual(refused.drivers, { X01: [] }); assert.match(refused.problems.X01, /scene uses goto: .*\(X01\.mjs\)/);
  const vr = V.verdicts(m, { [m[0].board]: m[0].hash }, [], refused.drivers, [], refused.problems);
  assert.match(vr[0].reason, /scene uses goto/, 'a refused scene says why, not just "no scene drives"');
  // startUrls: goto allowed in the scene source (the runtime still allows it once, before any input)
  assert.equal((await loadScene(bad, 'X01', 'one', { startUrls: true })).problem, '');
  const v = V.verdicts([{ board: 'a', hash: 'h', screen: 'F01', states: [{ state: 'one' }] }], { a: 'h' }, [{ id: 'F01', pass: true, pct: 0 }], {});
  assert.equal(v[0].verdict, 'FAIL'); assert.equal(v[0].reason, 'no scene drives this state');
});
await t('Playwright: a CommonJS entry (chromium under default) loads; a module with no chromium or a crash exits 2', async () => {
  const dir = path.join(FX, '.out/pw'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'cjs.cjs'), 'module.exports = { chromium: { launch: () => "ok" } };\n');
  fs.writeFileSync(path.join(dir, 'none.mjs'), 'export const firefox = {};\n');
  const old = process.env.PLAYWRIGHT_MODULE;
  try {
    process.env.PLAYWRIGHT_MODULE = path.join(dir, 'cjs.cjs');
    assert.equal((await loadPlaywright(FX)).chromium.launch(), 'ok');
    process.env.PLAYWRIGHT_MODULE = path.join(dir, 'none.mjs');
    await assert.rejects(loadPlaywright(FX), /has no chromium/);
    const l = [];
    assert.equal(await run(['http://127.0.0.1:9/', '--root', FX, '--only', 'X01'], 'check', x => l.push(x)), 2);
    assert.ok(l.some(x => x.startsWith('FAIL run: ') && /has no chromium/.test(x)), l.join(' | '));
  } finally { if (old == null) delete process.env.PLAYWRIGHT_MODULE; else process.env.PLAYWRIGHT_MODULE = old; }
});
await t('flags: positional URL, value flags (a URL too), on / off flags never take a value, --k=v', () => {
  const a = parseArgs(['http://x/', '--only', 'F04,F19', '--board-only', '--tol', '30']);
  assert.equal(a.url, 'http://x/'); assert.deepEqual(a.flags, { only: 'F04,F19', 'board-only': true, tol: '30' });
  const b = parseArgs(['--board-only', 'http://x/', '--max=2', '--boards-url', 'http://b/boards/', 'http://app/']);
  assert.equal(b.url, 'http://x/'); assert.deepEqual(b.flags, { 'board-only': true, max: '2', 'boards-url': 'http://b/boards/' });
  assert.equal(parseArgs(['--boards-url', 'http://b/', 'http://app/']).url, 'http://app/');
  assert.deepEqual(parseArgs(['--help', 'x']).flags, { help: true });
});
await t('setting errors exit 2 with a message: bare value flag, missing file, --only naming no board, no manifest', async () => {
  const say = async argv => { const l = []; const code = await run(argv, 'check', x => l.push(x)); return [code, l.join(' | ')]; };
  let [c, m] = await say(['--root', FX, '--diff']); assert.equal(c, 2); assert.match(m, /no value for --diff/);
  [c, m] = await say(['--root', FX, '--diff', 'nope.json']); assert.equal(c, 2); assert.match(m, /file not found: .*nope\.json/);
  [c, m] = await say(['--root', FX, '--diff', 'results.json', '--only', 'X2,Y01']); assert.equal(c, 2); assert.match(m, /names no board in the manifest: Y01/);
  [c, m] = await say(['--root', FX, '--diff', 'results.json', '--only', 'x1']); assert.equal(c, 0, 'x1 is X01 in another spelling');
  [c, m] = await say(['http://127.0.0.1:9/', '--root', path.join(FX, 'boards'), '--boards', '.']); // no config there: no manifest
  assert.equal(c, 2); assert.match(m, /no manifest/, 'stops before any browser run');
});
await t('a check where every state is skipped fails (nothing checked is not a pass)', async () => {
  const l = [];
  assert.equal(await run(['--root', FX, '--diff', 'results.json', '--only', 'X01', '--skip', 'X01:one,X01:two'], 'check', x => l.push(x)), 1);
  assert.ok(l.includes('FAIL nothing checked: every state is skipped or out of scope'));
});
await t('check CLI on an earlier run (--diff, no browser): lock + one line per state, exit 1 on a FAIL', async () => {
  const lines = [];
  const code = await run(['--root', FX, '--diff', 'results.json'], 'check', l => lines.push(l));
  assert.equal(code, 1);
  assert.deepEqual(lines, [
    'lock: 4 screens, PASS',
    'PASS X01 one  0.1% pixels', 'PASS X01 two  0.2% pixels',
    'FAIL X02 one  app shows "Not built yet" (or a [data-todo] stand-in)', 'FAIL X02 two  no scene drives this state',
    'PASS X04 tab  0.1% pixels', 'PASS X04 phone  0% pixels',
    'canvas-states: 3 boards, 6 states, 4 PASS, 2 FAIL',
  ]);
  const only = [];
  assert.equal(await run(['--root', FX, '--diff', 'results.json', '--only', 'X01'], 'check', l => only.push(l)), 0);
  assert.equal(only.at(-1), 'canvas-states: 1 boards, 2 states, 2 PASS, 0 FAIL');
});
await t('check CLI as a process: bin entry runs, --help, usage without a URL', () => {
  const out = execFileSync(process.execPath, [path.join(HERE, '../canvas/check.mjs'), '--help'], { encoding: 'utf8' });
  assert.match(out, /yravg-canvas-check <app-url>/);
  let code = 0; try { execFileSync(process.execPath, [path.join(HERE, '../canvas/check.mjs')], { cwd: FX, stdio: 'pipe' }); } catch (e) { code = e.status; }
  assert.equal(code, 2);
  const pkg = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.bin['yravg-canvas-check'], 'js/canvas/check.mjs');
});
await t('states-check CLI (Milestonium flags --diff, --json) exits 0 and writes the JSON', async () => {
  const lines = [], out = path.join(FX, '.out/states.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  assert.equal(await run(['--root', FX, '--diff', 'results.json', '--json', '.out/states.json'], 'states', l => lines.push(l)), 0);
  assert.equal(JSON.parse(fs.readFileSync(out, 'utf8')).summary.pass, 4);
  assert.ok(!lines.some(l => l.startsWith('lock:')), 'states-check does not run the lock check');
});
await t('--skip: listed states are left out as SKIP, never PASS; state 1 keeps its rule', async () => {
  const lines = [];
  assert.equal(await run(['--root', FX, '--diff', 'results.json', '--skip', 'X02:two,X02:one'], 'check', l => lines.push(l)), 0);
  assert.ok(lines.includes('SKIP X02 two  left out (--skip)'));
  assert.equal(lines.at(-1), 'canvas-states: 2 boards, 4 states, 4 PASS, 0 FAIL, 2 SKIP');
  const one = [];
  assert.equal(await run(['--root', FX, '--diff', 'results.json', '--skip', 'X01:one'], 'check', l => one.push(l)), 1);
  assert.ok(one.includes('PASS X01 two  0.2% pixels'), 'X01 two is still measured as a later state');
});
await t('--board-only in the check still fails on a lock problem', async () => {
  const dir = path.join(FX, '.out/badlock2'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'lock.json'), JSON.stringify({ screens: { X01: 'Renamed' } }));
  assert.equal(await run(['--root', FX, '--diff', 'results.json', '--board-only', '--lock', '.out/badlock2/lock.json'], 'check', () => {}), 1);
});
await t('lock failure fails the check even when every state passes', async () => {
  const dir = path.join(FX, '.out/badlock'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'lock.json'), JSON.stringify({ screens: { X01: 'Demo list', X02: 'Demo detail', X03: 'Settings added after the canvas', X04: 'Devices', X05: 'Retired' } }));
  const lines = [];
  const code = await run(['--root', FX, '--diff', 'results.json', '--only', 'X01', '--lock', '.out/badlock/lock.json'], 'check', l => lines.push(l));
  assert.equal(code, 1); assert.ok(lines.includes('FAIL lock  X05 was removed (a locked number stays)'));
});

console.log(failed ? failed + ' failed, ' + pass + ' passed' : 'canvas: ' + pass + ' pass');
process.exit(failed ? 1 : 0);
