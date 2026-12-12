// The page a scene gets: input and reading only (mouse, keyboard, locators, waits, file picks), so a PASS proves the
// click path. No URL loads (but see startUrls), no scripts, no storage, no init scripts. From Milestonium
// tools/board-states-core.mjs (FW.18), kept call-compatible with it: a scene library that wraps the page again
// (Milestonium scenes/_lib.mjs defineScene calls its own inputOnly on what it gets) works on this one too.
// Nothing a scene can reach returns a Playwright object (no Response, no Page, no Frame), the page and its parts are
// frozen, and the input count lives outside the scene's reach (inputsOf).

// a scene source that reaches past the input-only page is refused before it runs (comments may name the calls).
// With startUrls on, the scene may open its start URL itself (goto once, before any input), so goto( is allowed then.
// Also refused: reaching the app another way from Node (network, processes, dynamic code, file writes); reading files
// (node:fs readFileSync, path, url) stays allowed, as Milestonium's scenes/_lib.mjs reads its manifest and backups.
export const FORBIDDEN = /\b_frame\b|prototype|globalThis|\.evaluate\w*\(|\.\$\$?eval\(|\.goto\(|localStorage|sessionStorage|addInitScript|\.context\(|\.exposeFunction\(|\.route\(|\.setContent\(|\.addScriptTag\(|\.addStyleTag\(|\bfetch\(|\bimport\(|\brequire\(|child_process|worker_threads|node:(?:http|https|net|dgram|tls|vm)\b|XMLHttpRequest|WebSocket|\beval\(|\bFunction\(|\b(?:writeFile|appendFile|createWriteStream|copyFile|rename|unlink|rmSync|rm|rmdir|mkdir|truncate|symlink|cp)(?:Sync)?\(/;

// the code with comments and plain string literals ('..', "..") blanked; template literals are kept (they may hold code)
export function codeOnly(src) {
  const s = String(src); let out = '', i = 0;
  while (i < s.length) {
    const c = s[i], n = s[i + 1];
    if (c === '/' && n === '/') { while (i < s.length && s[i] !== '\n') i++; continue; }
    if (c === '/' && n === '*') { const e = s.indexOf('*/', i + 2); i = e < 0 ? s.length : e + 2; out += ' '; continue; }
    if (c === '\'' || c === '"') {
      i++; while (i < s.length && s[i] !== c && s[i] !== '\n') i += s[i] === '\\' ? 2 : 1;
      i++; out += c + c; continue;
    }
    out += c; i++;
  }
  return out;
}

export function sceneProblem(src, { startUrls = false } = {}) {
  let code = codeOnly(src);
  if (startUrls) code = code.replace(/\.goto\(/g, '');
  const bad = importsOf(src).find(x => BAD_MODULE.test(x));
  const m = bad ? [bad] : code.match(FORBIDDEN);
  return m ? 'scene uses ' + m[0].replace(/[.(]/g, '') + ': scenes get an input-only page (mouse, keyboard, locators, waits), no ' +
    'URL loads, scripts, storage, network or file writes' : '';
}

// modules a scene (or a helper in the scenes folder) may not import: network, processes, code loading
const BAD_MODULE = /^(?:node:)?(?:child_process|worker_threads|cluster|http|https|http2|net|dgram|tls|vm|inspector)(?:\/|$)/;
const importsOf = src => [...codeOnlyKeepStrings(src).matchAll(/\b(?:import|export)\b[^'"`;]*?\bfrom\s*(['"])([^'"]+)\1|\bimport\s*(['"])([^'"]+)\3/g)].map(m => m[2] || m[4]);

// the relative imports of a scene source ('./x.mjs', '../lib/y.js'), static ones only (dynamic import( is refused)
export const localImports = src => importsOf(src).filter(x => /^\.{1,2}\//.test(x));
// comments removed, strings kept (to read import specifiers); a // right after a quote or a colon is not a comment
const codeOnlyKeepStrings = src => String(src).replace(/\/\*[\s\S]*?\*\/|(^|[^:'"])\/\/[^\n]*/g, '$1');

const INPUT = ['click', 'dblclick', 'hover', 'fill', 'type', 'press', 'pressSequentially', 'check', 'uncheck', 'selectOption', 'dragTo', 'setInputFiles', 'focus', 'tap', 'clear', 'blur'];
const READ = ['waitFor', 'count', 'isVisible', 'isHidden', 'isEnabled', 'isDisabled', 'isChecked', 'textContent', 'innerText', 'getAttribute', 'inputValue', 'boundingBox', 'scrollIntoViewIfNeeded', 'allTextContents', 'allInnerTexts'];
const CHAIN = ['locator', 'getByRole', 'getByText', 'getByLabel', 'getByTitle', 'getByPlaceholder', 'getByTestId', 'getByAltText', 'first', 'last', 'nth', 'filter', 'and', 'or'];

const real = new WeakMap(); // wrapped locator -> the Playwright locator (so dragTo, and, or, filter({ has }) get real ones)
const unwrap = x => (x && typeof x === 'object' && real.has(x) ? real.get(x)
  : x && typeof x === 'object' && !Array.isArray(x) && (x.has || x.hasNot) ? { ...x, ...(x.has ? { has: unwrap(x.has) } : {}), ...(x.hasNot ? { hasNot: unwrap(x.hasNot) } : {}) } : x);
const counters = new WeakMap(); // input-only page -> its input counter (read by the checker, not by the scene)
const plain = async p => { await p; }; // an action resolves to nothing: never a Playwright object

// page: a Playwright page (or another input-only page); extra: { id, palette(n), startUrls, base }
export function inputOnly(page, extra = {}) {
  const c = { n: 0, started: '' };
  const wrapLoc = loc => {
    const p = new Proxy(loc, { get(t, k) {
      const v = t[k];
      if (k === 'then' || typeof k === 'symbol') return typeof v === 'function' ? v.bind(t) : undefined;
      if (typeof v !== 'function') throw new Error('scenes may not read locator.' + String(k));
      if (INPUT.includes(k)) return async (...x) => { await v.apply(t, x.map(unwrap)); c.n++; }; // counted once it went through
      if (CHAIN.includes(k)) return (...x) => wrapLoc(v.apply(t, x.map(unwrap)));
      if (k === 'all') return async () => (await v.apply(t)).map(wrapLoc);
      if (READ.includes(k)) return k === 'waitFor' || k === 'scrollIntoViewIfNeeded' ? (...x) => plain(v.apply(t, x)) : v.bind(t);
      throw new Error('scenes may not call locator.' + String(k) + ' (input and reading only)');
    } });
    real.set(p, real.get(loc) || loc);
    return p;
  };
  const count = f => async (...x) => { await f(...x); c.n++; }; // an input that throws (missing element, timeout) is not counted
  const kb = page.keyboard, ms = page.mouse;
  const s = {
    keyboard: Object.freeze({ press: count((...x) => kb.press(...x)), type: count((...x) => kb.type(...x)), insertText: count((...x) => kb.insertText(...x)), down: count((...x) => kb.down(...x)), up: (...x) => plain(kb.up(...x)) }),
    mouse: Object.freeze({ click: count((...x) => ms.click(...x)), dblclick: count((...x) => ms.dblclick(...x)), down: count((...x) => ms.down(...x)), up: (...x) => plain(ms.up(...x)), move: (...x) => plain(ms.move(...x)), wheel: count((...x) => ms.wheel(...x)) }),
    locator: (...x) => wrapLoc(page.locator(...x.map(unwrap))),
    getByRole: (...x) => wrapLoc(page.getByRole(...x)), getByText: (...x) => wrapLoc(page.getByText(...x)),
    getByLabel: (...x) => wrapLoc(page.getByLabel(...x)), getByTitle: (...x) => wrapLoc(page.getByTitle(...x)),
    getByPlaceholder: (...x) => wrapLoc(page.getByPlaceholder(...x)), getByTestId: (...x) => wrapLoc(page.getByTestId(...x)),
    getByAltText: (...x) => wrapLoc(page.getByAltText(...x)),
    wait: t => plain(page.waitForTimeout(t)),
    waitFor: (sel, o) => plain(page.waitForSelector(sel, o)),
    // the Playwright names, so a library that wraps this page again finds them
    waitForTimeout: t => plain(page.waitForTimeout(t)),
    waitForSelector: (sel, o) => plain(page.waitForSelector(sel, o)),
    url: () => page.url(),
    reload: () => plain(page.reload({ waitUntil: 'domcontentloaded' })), // the reader's F5: allowed, but not an input (it proves no click path)
    palette: async id => { await (extra.palette || page.palette)(id); c.n += 3; },
    id: extra.id,
    inputs: () => c.n,
  };
  // startUrls: the scene opens its own start URL (a deep link into the app), once, before any input, same origin
  if (extra.startUrls) {
    s.goto = async url => {
      if (c.n || c.started) throw new Error('goto after the scene has started is a URL shortcut: only the first step may open a start URL');
      const u = new URL(url, extra.base || page.url()), b = new URL(extra.base || page.url());
      if (u.origin !== b.origin) throw new Error('start URL ' + u.href + ' is not on the app (' + b.origin + ')');
      c.started = u.pathname + u.search + u.hash;
      await plain(page.goto(u.href, { waitUntil: 'domcontentloaded' }));
    };
  }
  Object.freeze(s);
  counters.set(s, c);
  return s;
}

// the checker's view of a page it handed out: { inputs, start } (the scene cannot change these)
export const inputsOf = s => { const c = counters.get(s); return c ? { inputs: c.n, start: c.started } : { inputs: 0, start: '' }; };
