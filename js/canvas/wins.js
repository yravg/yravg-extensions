// Floating windows as Solvarium's workspace (from Milestonium app/src/workspace/wins.js; its localStorage store stays in
// the app). Each window has a Screen number, a place and a mode (float, max, min, dock); the front window is the one the
// link carries as r=<number>; favourites are the starred numbers (the Favourite star in a window title, listed under
// Favourites in the Navigation and first in the Command palette). Pure functions over a plain state.
export const MIN_W = 320, MIN_H = 200, NARROW = 760, TITLE_H = 36;

export const empty = () => ({ wins: {}, favs: [], z: 0 });

const topZ = s => Object.entries(s.wins).filter(([, w]) => w.mode !== 'min').sort((a, b) => b[1].z - a[1].z)[0];
export const frontOf = s => { const t = topZ(s); return t ? t[0] : null; };
// the stacking layer of a window: 40-48 by its order, under the overlays (50: palette, dialogs, sheets) and toasts (60)
export const layerOf = (s, n) => 40 + Math.min(8, Object.values(s.wins).filter(w => w.z < (s.wins[n] || { z: 0 }).z).length);

// keep the title bar on screen so a window can always be dragged back
export function clamp(w, view) {
  const W = Math.max(MIN_W, Math.min(w.w, view.w - 16)), H = Math.max(MIN_H, Math.min(w.h, view.h - 16));
  const x = Math.max(8 - W + 120, Math.min(w.x, view.w - 120)), y = Math.max(8, Math.min(w.y, view.h - TITLE_H - 8));
  return { ...w, w: W, h: H, x, y };
}

export function openWin(s, n, view, size = {}) {
  const z = s.z + 1, cur = s.wins[n];
  if (cur) return { ...s, z, wins: { ...s.wins, [n]: { ...cur, mode: cur.mode === 'min' ? cur.prev || 'float' : cur.mode, z } } };
  const k = Object.keys(s.wins).length % 6;
  const w = clamp({ x: size.x != null ? size.x : 96 + 28 * k, y: size.y != null ? size.y : 72 + 28 * k, w: size.w || 760, h: size.h || 560, mode: view.w <= NARROW ? 'max' : 'float', z }, view);
  return { ...s, z, wins: { ...s.wins, [n]: w } };
}

export function closeWin(s, n) { const wins = { ...s.wins }; delete wins[n]; return { ...s, wins }; }
export function focusWin(s, n) { if (!s.wins[n]) return s; const z = s.z + 1; return { ...s, z, wins: { ...s.wins, [n]: { ...s.wins[n], z } } }; }
export function moveWin(s, n, x, y, view) { const w = s.wins[n]; if (!w || w.mode !== 'float') return s; return { ...s, wins: { ...s.wins, [n]: clamp({ ...w, x, y }, view) } }; }
export function resizeWin(s, n, W, H, view) { const w = s.wins[n]; if (!w || w.mode !== 'float') return s; return { ...s, wins: { ...s.wins, [n]: clamp({ ...w, w: W, h: H }, view) } }; }
const setMode = (s, n, mode) => { const w = s.wins[n]; if (!w) return s; return { ...s, wins: { ...s.wins, [n]: { ...w, mode, prev: w.mode === 'min' ? w.prev : w.mode } } }; };
export const toggleMax = (s, n) => setMode(s, n, s.wins[n] && s.wins[n].mode === 'max' ? 'float' : 'max');
export const minimise = (s, n) => setMode(s, n, 'min');
export const restore = (s, n) => (s.wins[n] && s.wins[n].mode === 'min' ? focusWin(setMode(s, n, s.wins[n].prev || 'float'), n) : focusWin(s, n));
export const toggleDock = (s, n) => setMode(s, n, s.wins[n] && s.wins[n].mode === 'dock' ? 'float' : 'dock');
export const isFav = (s, n) => s.favs.includes(n);
export const toggleFav = (s, n) => ({ ...s, favs: isFav(s, n) ? s.favs.filter(x => x !== n) : s.favs.concat(n) });
