// Shared by the canvas CLIs (check.mjs, board-diff.mjs, states-check.mjs): flags, config, Playwright, board files.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

// on / off flags never take a value; a value flag takes the next word (a URL too: --boards-url <url>); --k=v works
export const SWITCHES = new Set(['help', 'board-only']);
export function parseArgs(argv) {
  const flags = {}, pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { pos.push(a); continue; }
    const eq = a.indexOf('=');
    if (eq > 2) { flags[a.slice(2, eq)] = a.slice(eq + 1); continue; }
    const k = a.slice(2), nx = argv[i + 1];
    if (!SWITCHES.has(k) && nx != null && !nx.startsWith('--')) { flags[k] = nx; i++; } else flags[k] = true;
  }
  return { flags, pos, url: pos.find(a => /^https?:/.test(a)) || null };
}

// What differs between apps, with defaults that suit a board drawn by spec-to-canvas. An app sets its own in
// canvas-check.config.mjs (export default { ... }) at its root, or passes --config <file>.
export const DEFAULTS = {
  start: '',                       // hash the app starts on, e.g. '#/home'
  ready: 'body',                   // selector that shows the app has drawn
  overlay: '',                     // selector of a first-run dialog to close with Escape (up to twice)
  paletteKey: 'ControlOrMeta+k',   // opens the Command palette
  paletteInput: '.pal input, [role="dialog"] input',
  boardWindow: '.win, .rwin',      // the drawn app window on a board
  boardNotes: '.note, .newtag, .parttag, .latertag', // reader marks on a board: hidden, never compared
  boardMarks: '.new, .part, .isnew', // NEW / PARTIAL outlines on a board: their outline removed before the capture
  boardInset: 1,                   // px cut from each side of the board window (its border, drawn on the board only); 0 = no border
  frames: null,                    // device-frame boards: { selector, hide?, others?, of(screen, state) -> frame index | null } (section 6)
  startUrls: false,                // true: a scene may open one same-origin URL before any input (a deep-link start), reported
  appHidden: '[aria-hidden="true"], .sr-only',      // app text left out of the word check (what a reader does not see)
  boardViewport: { width: 1640, height: 1500 }, // as Milestonium's state gate (tools/board-states.mjs)
  demo: '',                        // shared demo project (JSON), handed to seed()
  variants: '',                    // folder of per-board variants <ID>.json (applied over the demo)
  scenes: '',                      // folder of scenes <ID>.mjs (scenes.js): drive the app into each state through an input-only page
  skip: [],                        // ['<ID>:<state>'] states left out, listed as SKIP (e.g. live-only states)
  boardsUrl: '',                   // serve the boards from here instead of loading them from disk
  seed: null,                      // (arg: { project, id }) => void, run in the page before the app loads (Playwright init script)
};

export async function loadConfig(root, file) {
  const f = file ? path.resolve(root, file) : path.join(root, 'canvas-check.config.mjs');
  if (!fs.existsSync(f)) { if (file) throw new Error('config not found: ' + f); return { ...DEFAULTS }; }
  const m = await import(pathToFileURL(f).href);
  return { ...DEFAULTS, ...(m.default || m.config || {}) };
}

// Playwright from PLAYWRIGHT_MODULE, this package, or the app (cwd). Not a dependency of this repo.
// The CommonJS entry (index.js, what require.resolve finds) puts chromium under default when imported: both are read.
const pw = m => (m && m.chromium ? m : m && m.default && m.default.chromium ? m.default : null);
export async function loadPlaywright(root) {
  if (process.env.PLAYWRIGHT_MODULE) {
    const m = pw(await import(pathToFileURL(path.resolve(process.env.PLAYWRIGHT_MODULE)).href));
    if (m) return m;
    throw new Error('PLAYWRIGHT_MODULE has no chromium: ' + process.env.PLAYWRIGHT_MODULE);
  }
  try { const m = pw(await import('playwright')); if (m) return m; } catch { /* not next to this package: try the app */ }
  try { const m = pw(await import(pathToFileURL(createRequire(path.join(root, 'noop.js')).resolve('playwright')).href)); if (m) return m; } catch { /* none */ }
  throw new Error('Playwright not found: npm i -D playwright in the app, or set PLAYWRIGHT_MODULE=<path to playwright/index.mjs>');
}

// the hash lint_boards.mjs writes: sha256 of the file text, first 16 hex
export const boardHash = text => createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 16);
export function boardHashes(manifest, dir) {
  return Object.fromEntries(manifest.map(b => { const f = path.join(dir, b.board); return [b.board, fs.existsSync(f) ? boardHash(fs.readFileSync(f, 'utf8')) : null]; }));
}


// a settings file problem (missing, unreadable, not JSON): the CLI prints the message and exits 2
export class SettingError extends Error {}
export function readJson(f) {
  let t;
  try { t = fs.readFileSync(f, 'utf8'); } catch { throw new SettingError('file not found: ' + f); }
  try { return JSON.parse(t); } catch (e) { throw new SettingError('not JSON: ' + f + ' (' + e.message + ')'); }
}
