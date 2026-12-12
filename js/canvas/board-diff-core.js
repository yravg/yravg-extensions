// The pure parts of the board diff (js/canvas/board-diff.js). From Milestonium tools/board-diff-core.mjs (FW.14).

// the words a reader sees, in order
export const words = t => String(t).replace(/[ \s]+/g, ' ').trim().split(' ').filter(Boolean);

// the board's words that the app is missing, in order: one pass over the app's words (a subsequence match)
export function missingInOrder(boardW, appW) {
  const miss = []; let j = 0;
  for (const w of boardW) { let k = j; while (k < appW.length && appW[k] !== w) k++; if (k < appW.length) j = k + 1; else miss.push(w); }
  return miss;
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