// The canvas check, used by check.mjs (the gate), board-diff.mjs and states-check.mjs (Milestonium-compatible tools).
// Settings come from flags, then canvas-check.config.mjs at the app root (or --config), then the defaults in cli.js.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs, loadConfig, boardHashes, readJson, SettingError, SWITCHES } from './cli.js';
import { runBoardDiff } from './board-diff.js';
import { verdicts, summary, manifestProblems } from './states-core.js';
import { checkLock, normNumber } from './screens.js';
import { sceneDrivers } from './scenes.js';

export const USAGE = `usage: yravg-canvas-check <app-url> [flags]     (node js/canvas/check.mjs)
  --manifest <canvas-states.json>   spec-to-canvas lint_boards.mjs --manifest output (config: manifest)
  --boards <dir>                    folder with the manifest's board files (config: boards)
  --registry <screens.js> --lock <screens.lock.json>   also run the lock check (config: registry, lock)
  --only F04,F19   --tol 24   --max 1   --out .checkpoints/board-diff   --board-only   --boards-url <url>
  --diff <results.json>             use an earlier board-diff run, no browser
  --skip S49:live,S50:offline       leave these board states out, listed as SKIP (config: skip)
  --json <file>                     write { summary, lock, states } as JSON
  --config <file>                   default: canvas-check.config.mjs in the current folder
Board files load from disk (file://) unless --boards-url serves them. Prints PASS / FAIL per board state;
exit 1 when anything fails, 2 when a setting is missing.`;

const list = v => (v && v !== true ? String(v).split(',').map(s => s.trim()).filter(Boolean) : null);

// mode 'check' (the gate) exits 1 on any FAIL; 'board-diff' and 'states' (Milestonium's single steps) exit 0 after a
// run, as Milestonium's tools did. Every mode exits 1 on a bad manifest and 2 when a setting is missing.
export async function run(argv, mode = 'check', log = l => console.log(l)) {
  try { return await runChecked(argv, mode, log); } catch (e) {
    if (e instanceof SettingError) { log(e.message); return 2; }
    log('FAIL run: ' + String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ')); return 2; // a crash is never a verdict
  }
}

async function runChecked(argv, mode, log) {
  const { flags, url } = parseArgs(argv);
  if (flags.help) { log(USAGE); return 0; }
  const bare = Object.keys(flags).filter(k => flags[k] === true && !SWITCHES.has(k));
  if (bare.length) { log('no value for ' + bare.map(k => '--' + k).join(', ')); return 2; }
  const root = path.resolve(flags.root && flags.root !== true ? flags.root : process.cwd());
  const cfg = await loadConfig(root, flags.config && flags.config !== true ? flags.config : '');
  const pick = k => (flags[k] && flags[k] !== true ? flags[k] : cfg[k] || '');
  const manifestFile = pick('manifest'), boardsDir = pick('boards') ? path.resolve(root, pick('boards')) : '';
  const out = path.resolve(root, pick('out') || '.checkpoints/board-diff');
  const manifest = manifestFile ? readJson(path.resolve(root, manifestFile)) : null;
  let failed = 0;

  if (manifest) {
    const p = manifestProblems(manifest);
    p.forEach(e => log('FAIL manifest  ' + e));
    failed += p.length;
    if (p.length) return 1;
  }

  // the lock check (Screen numbers never change or get reused; every canvas board has its screen)
  let lock = null;
  if (mode === 'check' && pick('registry') && pick('lock')) {
    const mod = await import(pathToFileURL(path.resolve(root, pick('registry'))).href);
    const screens = mod[cfg.registryExport || 'SCREENS'];
    if (!Array.isArray(screens)) throw new Error(pick('registry') + ' does not export ' + (cfg.registryExport || 'SCREENS'));
    const canvas = manifest ? manifest.map(b => ({ screen: b.screen, ...(b.title != null ? { title: b.title } : {}) })) : null;
    lock = checkLock(screens, readJson(path.resolve(root, pick('lock'))), { canvas, contiguous: cfg.contiguous !== false });
    lock.forEach(e => log('FAIL lock  ' + e));
    log('lock: ' + screens.length + ' screens, ' + (lock.length ? lock.length + ' problems' : 'PASS'));
    failed += lock.length;
  }

  // --only names whole boards, in any spelling of their number; a name not in the manifest is a setting error
  const only = list(flags.only) && list(flags.only).map(n => normNumber(n) || n);
  if (only && manifest) {
    const unknown = only.filter(n => !manifest.some(b => b.screen === n));
    if (unknown.length) { log('--only names no board in the manifest: ' + unknown.join(', ')); return 2; }
  }
  if (mode !== 'board-diff' && !flags['board-only'] && !manifest) { log('no manifest: --manifest <canvas-states.json> or manifest in canvas-check.config.mjs'); return 2; }
  const skip = list(flags.skip) || (Array.isArray(cfg.skip) ? cfg.skip : []);
  const { drivers, problems } = await sceneDrivers(cfg.scenes ? path.resolve(root, cfg.scenes) : '', manifest, { startUrls: !!cfg.startUrls });
  let results;
  if (mode !== 'board-diff' && flags.diff) results = readJson(path.resolve(root, flags.diff));
  else if (mode === 'states') results = fs.existsSync(path.join(out, 'results.json')) ? readJson(path.join(out, 'results.json')) : [];
  else {
    if (!url) { log(USAGE); return 2; }
    if (!boardsDir) { log('no boards folder: --boards <dir> or boards in canvas-check.config.mjs'); return 2; }
    const tol = +(flags.tol && flags.tol !== true ? flags.tol : 24), max = +(flags.max && flags.max !== true ? flags.max : 1);
    results = await runBoardDiff({ base: url.replace(/\/?$/, '/'), root, boardsDir, boardsUrl: pick('boards-url') || cfg.boardsUrl || '', manifest, only, skip, tol, max, out, boardOnly: !!flags['board-only'], drivers, cfg, log });
  }
  if (mode === 'board-diff' || flags['board-only']) return mode === 'check' && failed ? 1 : 0;
  if (!manifest) { log('no manifest: --manifest <canvas-states.json> or manifest in canvas-check.config.mjs'); return 2; }
  if (!boardsDir) { log('no boards folder: --boards <dir> or boards in canvas-check.config.mjs'); return 2; }

  const scope = only ? manifest.filter(b => only.includes(b.screen)) : manifest;
  const skipped = scope.flatMap(b => b.states.map(st => b.screen + ':' + st.state)).filter(k => skip.includes(k));
  const v = verdicts(scope, boardHashes(scope, boardsDir), results, drivers, skip, problems);
  for (const k of skipped) log('SKIP ' + k.replace(':', ' ') + '  left out (--skip)');
  for (const x of v) log((x.verdict + '   ').slice(0, 5) + x.screen + ' ' + x.state + '  ' + x.reason);
  const s = { ...summary(v), skipped: skipped.length };
  if (!v.length) { log('FAIL nothing checked: every state is skipped or out of scope'); failed++; }
  log('canvas-states: ' + s.boards + ' boards, ' + s.states + ' states, ' + s.pass + ' PASS, ' + s.fail + ' FAIL' + (skipped.length ? ', ' + skipped.length + ' SKIP' : ''));
  if (flags.json && flags.json !== true) fs.writeFileSync(path.resolve(root, flags.json), JSON.stringify({ summary: s, lock, states: v }, null, 1));
  failed += s.fail;
  return mode === 'check' && failed ? 1 : 0;
}
