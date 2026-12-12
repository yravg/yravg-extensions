// Command palette (Cmd/Ctrl+K) entries for registered screens: data only, each app renders them with its own UI.
// A typed Screen number puts that screen first; starred screens (Favourite star) group as Favourites.
import { nameOf, searchText, exactNumber } from './screens.js';

export const screenId = n => 'scr:' + n;

// one entry per screen: { id: 'scr:F08', kind: 'screen', n, label: 'F08 · Grid tab', keywords, fav }
export function paletteEntries(screens, { lang = 'en', favs = [] } = {}) {
  return screens.map(s => ({ id: screenId(s.n), kind: 'screen', n: s.n, label: s.n + ' · ' + nameOf(s, lang), keywords: searchText(s, lang), fav: favs.includes(s.n) }));
}

// the entry id a query names exactly ("f8" -> 'scr:F08'), else null
export const exactId = (screens, q) => { const s = exactNumber(screens, q); return s ? screenId(s.n) : null; };

const fold = t => String(t || '').normalize('NFD').replace(/[\u{300}-\u{36f}]/gu, '').toLowerCase();
const esc = w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// default ranking: every word of the query must match label or keywords; label prefix first, then word start, then anywhere
export function rankEntries(entries, q) {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) return entries.slice();
  const score = e => {
    const label = fold(e.label), all = label + ' ' + fold(e.keywords);
    if (!words.every(w => all.includes(w))) return -1;
    return label.startsWith(words[0]) ? 0 : new RegExp('(^|[^a-z0-9])' + esc(words[0])).test(all) ? 1 : 2;
  };
  return entries.map((e, i) => [e, score(e), i]).filter(x => x[1] >= 0).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(x => x[0]);
}

// rank, then recently used first (most recent first), then the exact number on top
export function rankPalette(entries, q, recent = [], rank = rankEntries, exact = null) {
  const at = id => { const i = recent.indexOf(id); return i < 0 ? Infinity : i; };
  const out = rank(entries, q).map((e, i) => [e, i]).sort((a, b) => (at(a[0].id) - at(b[0].id)) || a[1] - b[1]).map(x => x[0]);
  const hit = exact ? entries.find(e => e.id === exact) : null;
  return hit ? [hit].concat(out.filter(e => e !== hit)) : out;
}

export const KINDS = ['favourite', 'screen', 'item', 'command', 'project', 'setting'];
export const groupKey = e => (e.kind === 'screen' && e.fav ? 'favourite' : e.kind);
// [[group, entries]] in display order: exact, recent, then KINDS (other kinds after, first seen first); empty groups dropped
export function groupPalette(ranked, recent = [], exact = null) {
  const isRecent = e => recent.includes(e.id) && e.id !== exact;
  const rest = ranked.filter(e => !isRecent(e) && e.id !== exact);
  const kinds = KINDS.concat([...new Set(rest.map(groupKey))].filter(k => !KINDS.includes(k)));
  return [['exact', exact ? ranked.filter(e => e.id === exact) : []], ['recent', ranked.filter(isRecent)]]
    .concat(kinds.map(k => [k, rest.filter(e => groupKey(e) === k)])).filter(g => g[1].length);
}

export const pushRecent = (recent, id, max = 8) => [id].concat((recent || []).filter(x => x !== id)).slice(0, max);
