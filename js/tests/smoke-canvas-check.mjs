// The canvas check end to end in a real browser, on the fixture app (js/tests/fixtures/canvas): X01 (a multi-state board,
// one [data-view] unit per state, driven by an input-only scene) matches its board in both states, X02 (a scene in the
// shape of Milestonium's defineScene) says "Not built yet" and fails, X02's second state has no scene and fails unmeasured,
// the lock check passes. Needs Playwright (PLAYWRIGHT_MODULE or an installed playwright); without it the test says SKIP
// and exits 0. Run: npm run test:canvas-smoke
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './lib/static-server.mjs';
import { run } from '../canvas/run.js';
import { loadPlaywright } from '../canvas/cli.js';

const FX = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/canvas');
try { await loadPlaywright(FX); } catch (e) { console.log('SKIP canvas smoke: ' + e.message); process.exit(0); }

const s = await serve(FX), lines = [];
try {
  const code = await run([s.url, '--root', FX, '--json', '.out/check.json'], 'check', l => { lines.push(l); console.log(l); });
  const r = JSON.parse(fs.readFileSync(path.join(FX, '.out/check.json'), 'utf8'));
  const v = (n, st) => r.states.find(x => x.screen === n && x.state === st);
  assert.equal(code, 1, 'X02 fails, so the check exits 1');
  assert.deepEqual(r.lock, []);
  assert.equal(v('X01', 'one').verdict, 'PASS', v('X01', 'one').reason);
  assert.equal(v('X01', 'two').verdict, 'PASS', v('X01', 'two').reason);
  assert.equal(v('X02', 'one').verdict, 'FAIL');
  assert.match(v('X02', 'one').reason, /Not built yet/);
  assert.match(v('X02', 'two').reason, /no scene drives/);
  // X04 is a device-frame board (two frames scaled to half, a status bar hidden, an .isnew outline removed):
  // each state is measured at its frame's own size
  assert.equal(v('X04', 'tab').verdict, 'PASS', v('X04', 'tab').reason);
  assert.equal(v('X04', 'phone').verdict, 'PASS', v('X04', 'phone').reason);
  assert.deepEqual(r.summary, { boards: 3, states: 6, pass: 4, fail: 2, skipped: 0 });
  assert.ok(fs.existsSync(path.join(FX, '.out/board-diff/X01-diff.png')));
  // X01 is a multi-state board (one [data-view] unit per state): state two is taken from the shown unit
  assert.ok(fs.existsSync(path.join(FX, '.out/board-diff/X01--two-board.png')), 'state two measured from its own unit');
  assert.equal(r.states.length, 6);
  // the app is down: the run itself failed, so exit 2 (never a list of per-state FAILs)
  const down = [];
  assert.equal(await run(['http://127.0.0.1:9/', '--root', FX, '--only', 'X01', '--out', '.out/down'], 'check', l => down.push(l)), 2);
  assert.ok(down.some(l => /^FAIL run: .*X01: .*net::ERR_/.test(l)), down.join('\n'));
  console.log('canvas smoke: all green');
} finally { await s.close(); }
