// PLG-020 / PLG-021: the `sol` SDK an extension's code calls (PRD 6.4). One file, no imports, under 6 KB (test:plg-bridge holds the size):
// the window frame gets it inlined by plugins/runtime.js frameDoc (the `export` words dropped, then installFrameSol(window, cfg)), the JS
// command worker imports makeSol (workspace/logic/skillWorkerCore.js). Every call is async and travels as { v: 1, id, method, args };
// the host answers { v: 1, id, ok, data | error: { code, message } } and pushes events as { v: 1, event, data }.
//
//   const sol = makeSol(send, { timeoutMs })   send(msg) posts to the host; sol._receive(msg) takes the host's messages; sol._close() rejects all
//   await sol.activities.list({ wbs: 'Envelope' })   any schema method by its dotted name (plugins/schema.js METHODS)
//   sol.on('selection.changed', fn) -> off      sol.context() -> the init context      sol.theme -> the host's theme tokens
//   await sol.changes.transaction(label, async (tx) => { tx.fields.set(id, key, v) })   the ops are recorded, then sent as one call
//   sol.storage.collection(name).insert(doc)
export class SolError extends Error { constructor(code, message) { super(message); this.code = code; } }

const LONG = /^(ui\.(confirm|prompt)|files\.pick)$/; // these wait for the user, not for the host

export function makeSol(send, o = {}) {
  const pending = new Map(), subs = new Map(), wait = o.timeoutMs || 30000;
  let seq = 0, closed = false, info = null, ready;
  const isReady = new Promise((r) => { ready = r; });
  const call = (method, args) => new Promise((resolve, reject) => {
    if (closed) { reject(new SolError('INTERNAL', 'the extension is disconnected')); return; }
    const id = ++seq, t = setTimeout(() => { pending.delete(id); reject(new SolError('TIMEOUT', method + ' took longer than ' + wait + ' ms')); }, LONG.test(method) ? 600000 : wait);
    pending.set(id, { resolve, reject, t });
    try { send({ v: 1, id, method, args }); } catch (e) { clearTimeout(t); pending.delete(id); reject(new SolError('VALIDATION', 'the arguments cannot be sent: ' + (e && e.message))); }
  });
  const txOf = (ops) => {
    const op = (name) => (...a) => { ops.push([name, ...a]); };
    return { fields: { set: op('fields.set') }, activities: { update: op('activities.update') }, links: { add: op('links.add'), remove: op('links.remove') } };
  };
  const special = {
    'changes.transaction': async (label, fn) => {
      if (typeof fn !== 'function') throw new SolError('VALIDATION', 'a transaction needs a callback');
      const ops = []; await fn(txOf(ops)); // a throw here sends nothing, so nothing is written
      return call('changes.transaction', [label, ops]);
    },
    'storage.collection': (name) => Object.fromEntries(['insert', 'get', 'update', 'remove', 'find'].map(k => [k, (...a) => call('storage.collection', [name, k, ...a])])),
  };
  const ns = (path) => new Proxy(() => {}, {
    get: (_, k) => (typeof k !== 'string' || k === 'then' ? undefined : special[path + '.' + k] || ns(path + '.' + k)),
    apply: (_, __, a) => call(path, a),
  });
  const root = {
    on(event, fn) { if (!subs.has(event)) subs.set(event, new Set()); subs.get(event).add(fn); return () => subs.get(event).delete(fn); },
    context: () => isReady.then(() => info.context),
    get theme() { return (info && info.theme) || {}; },
    ready: isReady,
    _receive(m) {
      if (!m || m.v !== 1) return;
      if (m.init) { info = m.init; ready(info); return; }
      if (m.event) { for (const fn of subs.get(m.event) || []) { try { fn(m.data); } catch (e) { if (o.onError) o.onError(e); } } return; }
      const p = pending.get(m.id); if (!p) return;
      pending.delete(m.id); clearTimeout(p.t);
      if (m.ok) p.resolve(m.data); else p.reject(new SolError((m.error && m.error.code) || 'INTERNAL', (m.error && m.error.message) || 'refused'));
    },
    _close() { closed = true; for (const [, p] of pending) { clearTimeout(p.t); p.reject(new SolError('INTERNAL', 'the extension is disconnected')); } pending.clear(); },
    _pending: () => pending.size,
  };
  return new Proxy(root, { get: (t, k) => (k in t ? t[k] : typeof k === 'string' && k !== 'then' ? ns(k) : undefined) });
}

// The frame side: handshake with the host, heartbeat, crash reports. cfg = { key, component, token } written by the host into the srcdoc.
export function installFrameSol(w, cfg) {
  const ch = new MessageChannel(), port = ch.port1;
  const sol = makeSol((m) => port.postMessage(m), { onError: (e) => report(e) });
  const report = (e) => port.postMessage({ v: 1, crash: 'error', message: String((e && (e.message || e.reason)) || e).slice(0, 300) }); // a closed port drops it
  port.onmessage = (e) => { const m = e.data; if (m && m.closed) sol._close(); else sol._receive(m); };
  w.addEventListener('error', (e) => report(e.error || e.message));
  w.addEventListener('unhandledrejection', (e) => report(e.reason));
  setInterval(() => port.postMessage({ v: 1, ping: 1 }), 2000);
  // no peer-to-peer channel out of the frame (connect-src does not cover WebRTC)
  for (const k of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel', 'RTCSessionDescription']) Reflect.defineProperty(w, k, { value: undefined }); // false, not a throw, when not configurable
  Object.defineProperty(w, 'sol', { value: sol, enumerable: true });
  w.parent.postMessage({ sol: 1, ready: true, key: cfg.key, component: cfg.component, token: cfg.token }, '*', [ch.port2]);
  return sol;
}
