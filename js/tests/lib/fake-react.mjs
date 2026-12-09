// A tiny React stand-in for node tests: createElement trees, useState / useEffect / useMemo / useCallback / useRef with
// deps, re-render until settled. Enough to drive the shared views' real click flows without a DOM or a React install.
export function createFakeReact() {
  let slots = [];
  let i = 0;
  let dirty = false;
  let pendingEffects = [];
  const same = (a, b) => a && b && a.length === b.length && a.every((x, k) => Object.is(x, b[k]));
  const React = {
    createElement(type, props, ...children) {
      const flat = children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false && c !== true);
      return { type, props: { ...(props || {}), children: flat } };
    },
    useState(init) {
      const k = i++;
      if (!(k in slots)) slots[k] = { v: typeof init === 'function' ? init() : init };
      const s = slots[k];
      return [s.v, (nv) => { const next = typeof nv === 'function' ? nv(s.v) : nv; if (!Object.is(next, s.v)) { s.v = next; dirty = true; } }];
    },
    useRef(init = null) {
      const k = i++;
      if (!(k in slots)) slots[k] = { current: init };
      return slots[k];
    },
    useMemo(fn, deps) {
      const k = i++;
      if (!(k in slots) || !same(slots[k].deps, deps)) slots[k] = { v: fn(), deps };
      return slots[k].v;
    },
    useCallback(fn, deps) { return React.useMemo(() => fn, deps); },
    useEffect(fn, deps) {
      const k = i++;
      if (!(k in slots) || !deps || !same(slots[k].deps, deps)) { slots[k] = { deps }; pendingEffects.push(fn); }
    },
  };
  let tree = null;
  async function render(Comp, props) {
    for (let round = 0; round < 50; round++) {
      i = 0; dirty = false; pendingEffects = [];
      tree = Comp(props);
      const fx = pendingEffects;
      fx.forEach(f => f());
      for (let t = 0; t < 10; t++) await new Promise(r => setTimeout(r, 0));
      if (!dirty && !fx.length) return tree;
    }
    throw new Error('render did not settle');
  }
  return { React, render, tree: () => tree };
}

export function walk(node, fn) {
  if (!node || typeof node !== 'object') return;
  fn(node);
  for (const c of node.props.children || []) walk(c, fn);
}

export function all(tree, pred) {
  const out = [];
  walk(tree, n => { if (pred(n)) out.push(n); });
  return out;
}

export const byId = (tree, id) => all(tree, n => n.props['data-testid'] === id)[0] || null;
export const byIdPrefix = (tree, p) => all(tree, n => String(n.props['data-testid'] || '').startsWith(p));
export const buttons = tree => all(tree, n => n.type === 'button');

export function text(node) {
  if (node === null || node === undefined) return '';
  if (typeof node !== 'object') return String(node);
  return (node.props.children || []).map(text).join('');
}

export function fire(tree, id, handler, arg = {}) {
  const n = byId(tree, id);
  if (!n) throw new Error('no element ' + id);
  if (typeof n.props[handler] !== 'function') throw new Error(id + ' has no ' + handler);
  return n.props[handler]({ preventDefault() {}, ...arg });
}
