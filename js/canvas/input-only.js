// The page a scene gets: input and reading only (mouse, keyboard, locators, waits, file picks), so a PASS proves the
// click path. No URL loads, no scripts, no storage, no init scripts. From Milestonium tools/board-states-core.mjs
// (FW.18), kept call-compatible with it: a scene library that wraps the page again (Milestonium scenes/_lib.mjs
// defineScene calls its own inputOnly on what it gets) works on this one too. Counts input events.

// a scene source that reaches past the input-only page is refused before it runs
export const FORBIDDEN = /\b_frame\b|prototype|globalThis|\.evaluate\w*\(|\.\$eval\(|\.\$\$eval\(|\.goto\(|localStorage|sessionStorage|addInitScript|\.context\(|\.exposeFunction\(|\.route\(/;
export function sceneProblem(src) {
  const m = String(src).replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '').match(FORBIDDEN); // comments may name them
  return m ? 'scene uses ' + m[0].replace(/[.(]/g, '') + ': scenes get an input-only page (mouse, keyboard, locators, waits), no ' +
    'URL loads, scripts or storage' : '';
}

const INPUT = ['click', 'dblclick', 'hover', 'fill', 'type', 'press', 'pressSequentially', 'check', 'uncheck', 'selectOption', 'dragTo', 'setInputFiles', 'focus', 'tap', 'clear', 'blur'];
const READ = ['waitFor', 'count', 'isVisible', 'isHidden', 'isEnabled', 'isDisabled', 'isChecked', 'textContent', 'innerText', 'getAttribute', 'inputValue', 'boundingBox', 'scrollIntoViewIfNeeded'];
const CHAIN = ['locator', 'getByRole', 'getByText', 'getByLabel', 'getByTitle', 'getByPlaceholder', 'getByTestId', 'getByAltText', 'first', 'last', 'nth', 'filter', 'and', 'or'];

// page: a Playwright page (or another input-only page); extra: { id, palette(n) }
export function inputOnly(page, extra = {}) {
  let n = 0;
  const wrapLoc = loc => new Proxy(loc, { get(t, k) {
    const v = t[k];
    if (k === 'then' || typeof k === 'symbol') return typeof v === 'function' ? v.bind(t) : undefined;
    if (typeof v !== 'function') throw new Error('scenes may not read locator.' + String(k));
    if (INPUT.includes(k)) return (...x) => { n++; return v.apply(t, x); };
    if (CHAIN.includes(k)) return (...x) => wrapLoc(v.apply(t, x));
    if (k === 'all') return async () => (await v.apply(t)).map(wrapLoc);
    if (READ.includes(k)) return v.bind(t);
    throw new Error('scenes may not call locator.' + String(k) + ' (input and reading only)');
  } });
  const count = f => (...x) => { n++; return f(...x); };
  const kb = page.keyboard, ms = page.mouse;
  const s = {
    keyboard: { press: count((...x) => kb.press(...x)), type: count((...x) => kb.type(...x)), insertText: count((...x) => kb.insertText(...x)), down: count((...x) => kb.down(...x)), up: (...x) => kb.up(...x) },
    mouse: { click: count((...x) => ms.click(...x)), dblclick: count((...x) => ms.dblclick(...x)), down: count((...x) => ms.down(...x)), up: (...x) => ms.up(...x), move: (...x) => ms.move(...x), wheel: count((...x) => ms.wheel(...x)) },
    locator: (...x) => wrapLoc(page.locator(...x)),
    getByRole: (...x) => wrapLoc(page.getByRole(...x)), getByText: (...x) => wrapLoc(page.getByText(...x)),
    getByLabel: (...x) => wrapLoc(page.getByLabel(...x)), getByTitle: (...x) => wrapLoc(page.getByTitle(...x)),
    getByPlaceholder: (...x) => wrapLoc(page.getByPlaceholder(...x)), getByTestId: (...x) => wrapLoc(page.getByTestId(...x)),
    getByAltText: (...x) => wrapLoc(page.getByAltText(...x)),
    wait: ms2 => page.waitForTimeout(ms2),
    waitFor: (sel, o) => page.waitForSelector(sel, o).then(() => undefined),
    // the Playwright names, so a library that wraps this page again finds them
    waitForTimeout: ms2 => page.waitForTimeout(ms2),
    waitForSelector: (sel, o) => page.waitForSelector(sel, o).then(() => undefined),
    url: () => page.url(),
    reload: count(() => page.reload({ waitUntil: 'domcontentloaded' })), // the reader's F5
    palette: async id => { n += 3; await (extra.palette || page.palette)(id); },
    id: extra.id,
    inputs: () => n,
  };
  return s;
}
