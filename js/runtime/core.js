// PLG-061: the shared extension runtime (the `@yr/plugin-runtime` shape, README.md beside this file). App-neutral: no app, product or
// engine name appears in this file (test:plg-shared-runtime greps for them). An app joins by writing one adapter:
//
//   adapter = { app: 'myapp', scopes: ['things:read', ...], methods: { 'things.list': { scope: 'things:read' }, ... },
//               run(method, args, { key, version }) -> data | Promise<data>   (throw { code, message } with a code of CORE_ERRORS) }
//
//   scopesOf(manifest, app)                -> the scopes the package asks of that app: appScopes[app] when given, else scopes
//   validateCore(manifest, adapter)        -> { ok, errors }   key, name, version, apps (must name adapter.app), scopes (the adapter's only)
//   createRuntimeHost(adapter, manifest)   -> { call(msg) }    msg { v: 1, id, method, args } -> { v: 1, id, ok, data | error: { code, message } }
//   connect(host)                          -> sdk              a MessageChannel pair: the sdk side posts, the host side answers
//   createSdk(send, opts)                  -> sdk              the extension side (plugins/sdk/sol.js makeSol): sdk.things.list(...)
// Built in for every app: `runtime.info` -> { app, key, version, scopes } (no scope needed), so one package can branch per app.
import { makeSol } from '../sdk/sol.js';

export const createSdk = makeSol;
export const CORE_ERRORS = ['SCOPE_DENIED', 'ROLE_DENIED', 'NOT_FOUND', 'VALIDATION', 'CONFLICT', 'VIEWER', 'READ_ONLY_PROJECT', 'RATE_LIMITED', 'TIMEOUT', 'QUOTA_EXCEEDED', 'INTERNAL'];
const KEY_RE = /^[a-z0-9][a-z0-9-]{0,39}(\.[a-z0-9][a-z0-9-]{0,39}){1,3}$/;
const SEMVER_RE = /^(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})(-[0-9A-Za-z.-]{1,20})?$/;
const APP_RE = /^[a-z][a-z0-9-]{0,39}$/;

export const scopesOf = (m, app) => (m.appScopes && Object.prototype.hasOwnProperty.call(m.appScopes, app) ? m.appScopes[app] : m.scopes) || [];

export function validateCore(m, adapter) {
  const e = [];
  if (!m || typeof m !== 'object') return { ok: false, errors: ['the manifest must be an object'] };
  if (typeof m.key !== 'string' || !KEY_RE.test(m.key)) e.push('key must be reverse-domain lower case, like acme.lookahead');
  if (typeof m.name !== 'string' || !m.name.trim()) e.push('name is required');
  if (typeof m.version !== 'string' || !SEMVER_RE.test(m.version)) e.push('version must be semver, like 1.2.0');
  if (!Array.isArray(m.apps) || !m.apps.length || !m.apps.every(a => typeof a === 'string' && APP_RE.test(a))) e.push('apps must list the apps it runs in');
  else if (!m.apps.includes(adapter.app)) e.push('apps does not include "' + adapter.app + '"');
  const known = new Set(adapter.scopes || []);
  const asked = scopesOf(m, adapter.app);
  if (!Array.isArray(asked)) e.push('scopes must be a list');
  else for (const s of asked) if (!known.has(s)) e.push('scope "' + s + '" is not one ' + adapter.app + ' grants');
  return { ok: !e.length, errors: e };
}

export function createRuntimeHost(adapter, manifest) {
  const v = validateCore(manifest, adapter);
  if (!v.ok) throw Object.assign(new Error(v.errors.join('; ')), { code: 'VALIDATION', errors: v.errors });
  const scopes = new Set(scopesOf(manifest, adapter.app)), who = { key: manifest.key, version: manifest.version };
  const fail = (code, message) => { throw { code, message }; };
  async function call(msg) {
    const id = msg && msg.id, method = msg && msg.method;
    try {
      if (!msg || msg.v !== 1 || typeof method !== 'string') fail('VALIDATION', 'a message is { v: 1, id, method, args }');
      const args = Array.isArray(msg.args) ? msg.args : [];
      if (method === 'runtime.info') return { v: 1, id, ok: true, data: { app: adapter.app, ...who, scopes: [...scopes] } };
      const row = Object.prototype.hasOwnProperty.call(adapter.methods, method) ? adapter.methods[method] : null;
      if (!row) fail('NOT_FOUND', 'no method ' + method + ' in ' + adapter.app);
      if (row.scope && !scopes.has(row.scope)) fail('SCOPE_DENIED', 'the manifest does not ask for ' + row.scope);
      return { v: 1, id, ok: true, data: await adapter.run(method, args, who) };
    } catch (e) {
      const code = e && CORE_ERRORS.includes(e.code) ? e.code : 'INTERNAL';
      return { v: 1, id, ok: false, error: { code, message: String((e && e.message) || e) } };
    }
  }
  return { call, app: adapter.app };
}

export function connect(host, opts = {}) {
  const ch = new MessageChannel();
  ch.port2.onmessage = async (e) => { ch.port2.postMessage(await host.call(e.data)); };
  const sdk = createSdk((m) => ch.port1.postMessage(m), opts);
  ch.port1.onmessage = (e) => sdk._receive(e.data);
  sdk._receive({ v: 1, init: { context: { app: host.app } } });
  return { sdk, close: () => { sdk._close(); ch.port1.close(); ch.port2.close(); } };
}
