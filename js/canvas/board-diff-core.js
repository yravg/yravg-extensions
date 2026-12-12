// The pure parts of the board diff (js/canvas/board-diff.js). From Milestonium tools/board-diff-core.mjs (FW.14).

// the words a reader sees, in order
export const words = t => String(t).replace(/[ \s]+/g, ' ').trim().split(' ').filter(Boolean);

// the board's words that the app is missing, in board order. The board's words must appear in the app in the same
// order (a subsequence); the missing ones are those outside the longest common subsequence, so one absent or misplaced
// word is reported alone instead of every board word after it (a greedy scan that jumps ahead to a later match of a
// common word loses the rest). Very long texts (> 20 M word pairs) fall back to a greedy scan that re-syncs.
const LCS_CELLS = 2e7;
function keptByLcs(b, a) {
  const n = b.length, m = a.length, W = m + 1, L = new Uint32Array((n + 1) * W);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    L[i * W + j] = b[i] === a[j] ? L[(i + 1) * W + j + 1] + 1 : Math.max(L[(i + 1) * W + j], L[i * W + j + 1]);
  const keep = new Array(n).fill(false); let i = 0, j = 0;
  while (i < n && j < m) {
    if (b[i] === a[j] && L[i * W + j] === L[(i + 1) * W + j + 1] + 1) { keep[i] = true; i++; j++; }
    else if (L[(i + 1) * W + j] >= L[i * W + j + 1]) i++; else j++;
  }
  return keep;
}
function keptGreedy(b, a) {
  const keep = new Array(b.length).fill(false); let j = 0;
  b.forEach((w, i) => { let k = j; while (k < a.length && a[k] !== w) k++; if (k < a.length) { keep[i] = true; j = k + 1; } });
  return keep;
}
export function keptWords(boardW, appW) {
  return boardW.length * appW.length <= LCS_CELLS ? keptByLcs(boardW, appW) : keptGreedy(boardW, appW);
}
export function missingInOrder(boardW, appW) {
  const keep = keptWords(boardW, appW);
  return boardW.filter((w, i) => !keep[i]);
}
// the missing words as runs (each run: consecutive board words the app does not have there), for reports
export function missingRuns(boardW, appW) {
  const keep = keptWords(boardW, appW), runs = []; let cur = null;
  boardW.forEach((w, i) => { if (keep[i]) cur = null; else { if (!cur) runs.push(cur = []); cur.push(w); } });
  return runs;
}

// a board variant (samples/variants/<ID>.json) over the demo: JSON merge patch, items matched by id
export function mergePatch(t, p) {
  for (const [k, v] of Object.entries(p)) {
    if (k === 'items' && Array.isArray(v)) { v.forEach(pi => { const x = (t.items || []).find(i => i.id === pi.id); if (x) mergePatch(x, pi); else (t.items = t.items || []).push(pi); }); continue; }
    if (v === null) delete t[k];
    else if (v && typeof v === 'object' && !Array.isArray(v) && t[k] && typeof t[k] === 'object' && !Array.isArray(t[k])) mergePatch(t[k], v);
    else t[k] = v;
  }
  return t;
}

// a board's variant file (samples/variants/<ID>.json, written by docs/design/feature-windows-canvas/demo/build.mjs):
// { items: { <id>: merge patch | null (removes) | new id (adds) }, project: merge patch, show: values the board prints
// that the engine derives }. Applies it to the project in place and returns show (for the scene to display).
export function applyVariant(P, v) {
  if (!v) return {};
  P.items = P.items || [];
  for (const [id, patch] of Object.entries(v.items || {})) {
    const k = P.items.findIndex(i => i.id === id);
    if (patch === null) { if (k >= 0) P.items.splice(k, 1); }
    else if (k >= 0) mergePatch(P.items[k], patch);
    else P.items.push(Object.assign({ id }, patch));
  }
  if (v.project) mergePatch(P, v.project);
  return v.show || {};
}