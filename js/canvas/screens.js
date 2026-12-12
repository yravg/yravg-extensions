// The screen registry rules every yravg app with canvas boards shares (docs/standards/canvas-boards.md).
// A screen is one canvas board made real: { n, en | name, names?: { <lang>: name }, kw, open, after?, proj? }.
// n is its permanent Screen number (letter + two or three digits: F08, H01, R11, U04, C123); after: true marks a screen
// built after the canvas. The app keeps its own SCREENS list and how it opens each one (open); these rules are pure so
// node tests and the Rust twin (crates/yravg-screens-core, cases/screens-cases.json) answer the same.

// canonical only: F01-F09, F10-F999 (no F00, F001, F010: they would be a second spelling of a number)
export const NUMBER_RE = /^[A-Z](?:0[1-9]|[1-9]\d{1,2})$/;

// a typed number in any spelling people use (F8, f08, " u4 ", C123) -> its canonical form, else ''
export function normNumber(q) {
  const m = String(q == null ? '' : q).trim().match(/^([a-z])\s*0*(\d{1,3})$/i);
  if (!m) return '';
  const n = m[1].toUpperCase() + m[2].padStart(2, '0');
  return NUMBER_RE.test(n) ? n : '';
}

export const nameOf = (s, lang) => (lang && lang !== 'en' && ((s.names && s.names[lang]) || (typeof s[lang] === 'string' && s[lang]))) || s.name || s.en || '';
export const byNumber = (screens, n) => screens.find(s => s.n === String(n || '').toUpperCase()) || null;
// a palette query that is a Screen number resolves to that screen (null when it is not one, or not registered)
export const exactNumber = (screens, q) => { const n = normNumber(q); return n ? byNumber(screens, n) : null; };

// the words the Command palette matches for a screen: the number in every spelling (F08, F8, 8), names, keywords
export function searchText(s, lang) {
  const num = +s.n.slice(1);
  return [s.n, s.n[0] + num, String(num), nameOf(s, 'en'), nameOf(s, lang), s.kw || ''].join(' ').toLowerCase();
}

const lockMap = lock => (lock && lock.screens && typeof lock.screens === 'object' ? lock.screens : lock || {});

// the next free number in a series: one above the highest ever used in the registry or the lock (never reused);
// '' when the series is full (past 999)
export function nextFree(screens, letter, lock = {}) {
  const L = String(letter).toUpperCase();
  const used = screens.map(s => String(s.n)).concat(Object.keys(lockMap(lock))).filter(n => n[0] === L && NUMBER_RE.test(n)).map(n => +n.slice(1));
  const n = L + String((used.length ? Math.max(...used) : 0) + 1).padStart(2, '0');
  return NUMBER_RE.test(n) ? n : '';
}

// The lock check: every problem as one line, in a fixed order. Empty list = pass.
//   lock:   the lock file ({ screens: { n: name } }) or its map
//   canvas: the canvas boards ([{ screen, title? }], e.g. from canvas-states.json): each needs its screen, with the
//           board title when given; a screen not on the canvas must say after: true (a screen numbered after the
//           canvas and drawn onto it later keeps its after: true: the flag is history)
//   contiguous (default true): each series runs 01, 02, 03 ... with no gap (the first gap is reported)
export function checkLock(screens, lock, { canvas = null, contiguous = true } = {}) {
  const errs = [], L = lockMap(lock), seen = new Set();
  for (const s of screens) {
    if (!NUMBER_RE.test(String(s.n))) errs.push('bad number ' + s.n);
    else if (seen.has(s.n)) errs.push('duplicate ' + s.n);
    seen.add(s.n);
    if (!nameOf(s, 'en')) errs.push(s.n + ' has no name');
  }
  for (const n of Object.keys(L).sort()) {
    const s = byNumber(screens, n);
    if (!s) errs.push(n + ' was removed (a locked number stays)');
    else if (nameOf(s, 'en') !== L[n]) errs.push(n + ' was renamed (lock: ' + L[n] + ')');
  }
  for (const s of screens) if (NUMBER_RE.test(String(s.n)) && !Object.prototype.hasOwnProperty.call(L, s.n)) errs.push(s.n + ' is not in the lock file');
  if (contiguous) {
    const ok = screens.map(s => String(s.n)).filter(n => NUMBER_RE.test(n));
    for (const g of [...new Set(ok.map(n => n[0]))].sort()) {
      const nums = [...new Set(ok.filter(n => n[0] === g).map(n => +n.slice(1)))].sort((a, b) => a - b);
      const i = nums.findIndex((v, k) => v !== k + 1);
      if (i >= 0) errs.push(g + ' series has a gap at ' + g + String(i + 1).padStart(2, '0'));
    }
  }
  if (canvas) {
    const on = new Set();
    for (const b of canvas) {
      on.add(b.screen);
      const s = byNumber(screens, b.screen);
      if (!s) { errs.push(b.screen + ' is a canvas board with no screen'); continue; }
      if (b.title != null && nameOf(s, 'en') !== b.title) errs.push(b.screen + ' name differs from its board (board: ' + b.title + ')');
    }
    for (const s of screens) if (!on.has(s.n) && !s.after) errs.push(s.n + ' is not on the canvas: mark it after: true');
  }
  return errs;
}

// the lock file for a registry, keeping every number the old lock had (write with JSON.stringify(x, null, 1))
export function lockFrom(screens, old = {}, note = 'Permanent Screen numbers. Never remove, renumber or reuse an entry; a new screen takes the next free number in its series and is added here.') {
  const map = { ...lockMap(old) };
  for (const s of screens) if (!Object.prototype.hasOwnProperty.call(map, s.n)) map[s.n] = nameOf(s, 'en');
  return { note, screens: map };
}
