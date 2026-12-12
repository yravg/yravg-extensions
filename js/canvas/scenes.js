// Scenes: scenes/<ID>.mjs drives the app from the start page into a board's states, by input only.
//   export default async (page, h) => { ... }   page: the input-only page (input-only.js); h: { id, state, palette(n),
//                                                project, show, base }; h.state is the state to reach (the first one too)
//   export const states = ['state-2', ...]       the later states it drives (the first state is driven by the default)
// A default export that carries .states (an object keyed by state, as Milestonium's scenes/_lib.mjs defineScene makes)
// drives exactly those states. A board state no scene drives is FAIL "no scene drives this state", never measured.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { sceneProblem, localImports } from './input-only.js';

// the scene file and the helper modules it imports from inside the scenes folder (e.g. _lib.mjs) are scanned;
// modules outside that folder (the app's or this package's) are not
function problemOf(dir, file, startUrls, seen = new Set()) {
  if (seen.has(file)) return '';
  seen.add(file);
  let src;
  try { src = fs.readFileSync(file, 'utf8'); } catch { return ''; } // a missing import fails at load, reported there
  const p = sceneProblem(src, { startUrls });
  if (p) return seen.size > 1 ? p + ' [in ' + path.relative(dir, file) + ']' : p;
  for (const rel of localImports(src)) {
    const f = path.resolve(path.dirname(file), rel);
    if (path.relative(dir, f).startsWith('..')) continue;
    const q = problemOf(dir, f, startUrls, seen);
    if (q) return q;
  }
  return '';
}

// { file, run, driven: [states], problem } or null when the board has no scene file
export async function loadScene(dir, id, firstState, { startUrls = false } = {}) {
  if (!dir) return null;
  const file = path.join(dir, id + '.mjs');
  if (!fs.existsSync(file)) return null;
  const problem = problemOf(path.resolve(dir), path.resolve(file), startUrls);
  if (problem) return { file, run: null, driven: [], problem };
  let m;
  try { m = await import(pathToFileURL(file).href); } catch (e) {
    return { file, run: null, driven: [], problem: 'scene does not load: ' + String((e && e.message) || e).split('\n')[0] };
  }
  const run = typeof m.default === 'function' ? m.default : null;
  if (!run) return { file, run: null, driven: [], problem: 'scene has no default export function (page, h)' };
  const driven = run.states && typeof run.states === 'object' && !Array.isArray(run.states)
    ? Object.keys(run.states)
    : [firstState].concat(Array.isArray(m.states) ? m.states : []).filter(Boolean);
  return { file, run, driven: [...new Set(driven)], problem: '' };
}

// { drivers: { <ID>: [driven states] }, problems: { <ID>: why its scene is refused } } for the manifest's boards
export async function sceneDrivers(dir, manifest, opts = {}) {
  const drivers = {}, problems = {};
  for (const b of manifest || []) {
    const s = await loadScene(dir, b.screen, b.states && b.states[0] && b.states[0].state, opts);
    if (!s) continue;
    drivers[b.screen] = s.driven;
    if (s.problem) problems[b.screen] = s.problem + ' (' + path.basename(s.file) + ')';
  }
  return { drivers, problems };
}
