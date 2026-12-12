// One verdict per board state of a canvas-states.json manifest (written by spec-to-canvas lint_boards.mjs --manifest).
// From Milestonium tools/canvas-states-core.mjs (FW.17) and tools/board-states.mjs (FW.18). Every state, the first one
// included, passes only when a scene drives its Entry path in the app and the board diff measured it (result id
// <screen> for the first state, <screen>:<state> for a later one) within the rules; a state no scene drives is FAIL
// "no scene drives this state", never PASS. A board whose file hash changed since the manifest is FAIL in every state.

import { NUMBER_RE } from './screens.js';

// skip: ['<ID>:<state>'] states left out of the verdicts (listed by the caller as SKIP; never PASS)
// problems: { <ID>: why its scene is refused } (reported ahead of "no scene drives this state")
export function verdicts(manifest, hashes, diffResults, drivers, skip = [], problems = {}) {
  const byId = Object.fromEntries((diffResults || []).map(r => [r.id, r]));
  const out = [];
  for (const b of manifest) {
    const changed = hashes[b.board] !== b.hash;
    b.states.forEach((s, i) => {
      if (skip.includes(b.screen + ':' + s.state)) return;
      const v = { screen: b.screen, board: b.board, state: s.state, verdict: 'FAIL', reason: '' };
      const r = byId[i === 0 ? b.screen : b.screen + ':' + s.state];
      if (changed) v.reason = hashes[b.board] == null ? 'board file not found in the boards folder' : 'board changed since the manifest: rerun lint_boards.mjs --manifest';
      else if ((problems || {})[b.screen]) v.reason = problems[b.screen];
      else if (!((drivers || {})[b.screen] || []).includes(s.state)) v.reason = 'no scene drives this state';
      else if (!r) v.reason = 'not measured: run the board diff against the app';
      else if (r.textOnly) v.reason = 'no window drawn on the original board: pixel check not possible';
      else if (r.notBuilt) v.reason = 'app shows "Not built yet" (or a [data-todo] stand-in)';
      else if (r.extraLater) v.reason = r.extraLater + ' more data-later controls than the board marks as later';
      else if (r.pass && !(r.inputs > 0)) v.reason = 'not reached by input (no input count in the results: rerun the board diff)';
      else if (r.pass) { v.verdict = 'PASS'; v.reason = r.pct + '% pixels'; }
      else v.reason = r.why ? r.why + (r.pct != null ? ' (' + r.pct + '% pixels)' : '') : r.pct + '% pixels differ, ' + (r.missing || 0) + ' words missing' + (r.missingRuns && r.missingRuns.length ? ' in ' + r.missingRuns.length + (r.missingRuns.length > 7 ? '+' : '') + ' runs (' + r.missingRuns.slice(0, 3).map(x => x.slice(0, 4).join(' ')).join(' / ') + ')' : r.firstMissing && r.firstMissing.length ? ' (' + r.firstMissing.slice(0, 4).join(', ') + ')' : '') + (r.errors && r.errors.length ? ', ' + r.errors.length + ' page errors' : '');
      out.push(v);
    });
  }
  return out;
}

export function summary(v) {
  return { boards: new Set(v.map(x => x.board)).size, states: v.length, pass: v.filter(x => x.verdict === 'PASS').length, fail: v.filter(x => x.verdict !== 'PASS').length };
}

// the manifest's shape problems (one line each); empty = usable
export function manifestProblems(manifest) {
  if (!Array.isArray(manifest)) return ['manifest is not a list of boards (expected lint_boards.mjs --manifest output)'];
  const errs = [], seen = new Set();
  manifest.forEach((b, i) => {
    const at = b && b.board ? b.board : '#' + i;
    if (!b || typeof b.board !== 'string' || !b.board) errs.push(at + ': no board file name');
    if (!b || typeof b.hash !== 'string' || !b.hash) errs.push(at + ': no hash');
    if (!b || !NUMBER_RE.test(String(b.screen))) errs.push(at + ': screen ' + (b && b.screen) + ' is not a Screen number');
    else if (seen.has(b.screen)) errs.push(at + ': screen ' + b.screen + ' is on two boards');
    else seen.add(b.screen);
    if (!b || !Array.isArray(b.states) || !b.states.length) errs.push(at + ': no states');
    else {
      const names = new Set();
      b.states.forEach(s => {
        if (!s || !s.state) errs.push(at + ': a state without a name');
        else if (names.has(s.state)) errs.push(at + ': state ' + s.state + ' is listed twice');
        else names.add(s.state);
      });
    }
  });
  return errs;
}

// the text that fails a state outright: a screen that is a placeholder is not built
export const NOT_BUILT = /\bnot built yet\b/i;
