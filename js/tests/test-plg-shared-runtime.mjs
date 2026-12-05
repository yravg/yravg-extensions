// PLG-061: the shared extension runtime (app/src/plugins/shared). One .solx with apps ["solvarium", "milestone"] is written and read
// once, and its code runs in two apps: through the Milestone
// reference adapter, each over a MessageChannel. Checked: runtime.info names the app; the app's own methods work; a method the manifest
// has no scope for is SCOPE_DENIED and an unknown method NOT_FOUND in both; a manifest that does not name the app, or asks for a scope the
// app does not grant, is refused; the core holds no app, product or engine name.
// Synthetic: "Acme Planning" is the demo author.
// Usage: npm run test:plg-shared-runtime
import { readFileSync } from 'node:fs';
import { writeSolx, readSolx } from '../package/solx.js';
import { validateCore, createRuntimeHost, connect, CORE_ERRORS } from '../runtime/core.js';
import { milestoneAdapter } from '../runtime/adapters/milestone.js';
const ERROR_CODES = ['SCOPE_DENIED','ROLE_DENIED','NOT_FOUND','VALIDATION','CONFLICT','VIEWER','READ_ONLY_PROJECT','RATE_LIMITED','TIMEOUT','QUOTA_EXCEEDED','INTERNAL'];
import { validateManifest } from '../package/manifest.js';

let fails = 0, passed = 0;
const ok = (c, m, extra) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || extra === undefined ? '' : ' | ' + JSON.stringify(extra))); if (c) passed++; else fails++; };
const memStore = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; }, key: i => Object.keys(m)[i] ?? null, get length() { return Object.keys(m).length; } }; };
globalThis.localStorage = memStore();

// the one package: its code branches on runtime.info, the rest is the app's own methods
const MAIN = `const info = await sdk.runtime.info();
const out = { app: info.app, key: info.key };
out.write = await sdk.milestones.add({ name: 'Hand-over', date: '2026-11-30' }).then(() => 'ok', e => e.code);
out.count = info.app === 'milestone' ? (await sdk.milestones.list()).length : (await sdk.activities.list()).length;
try { await sdk.nothing.here(); out.unknown = 'ok'; } catch (e) { out.unknown = e.code; }
return out;`;
const manifest = { key: 'acme.counter', name: 'Acme counter', version: '1.0.0', apps: ['solvarium', 'milestone'], author: { name: 'Acme Planning' },
  scopes: ['schedule:read'], appScopes: { milestone: ['milestones:read'] }, commands: [{ id: 'count', name: 'Count', kind: 'js', file: 'main.js', placements: [{ at: 'palette' }] }] };
const run = (code, sdk) => new Function('sdk', '"use strict"; return (async () => {\n' + code + '\n})();')(sdk);

try {
  console.log('one package');
  const solx = writeSolx(manifest, { 'main.js': new TextEncoder().encode(MAIN) });
  const pkg = readSolx(solx), both = pkg.manifest;
  ok(pkg.ok && both.apps.join() === 'solvarium,milestone' && both.appScopes.milestone.join() === 'milestones:read', 'the .solx names both apps, the milestone scopes under appScopes, and reads back', pkg.errors);
  const code = new TextDecoder().decode(pkg.files['main.js']);
  ok(validateManifest({ ...manifest, appScopes: { solvarium: ['x:y'] } }).errors.some(e => /another app/.test(e)) && validateManifest({ ...manifest, appScopes: { hub: ['cards:read'] } }).errors.some(e => /another app/.test(e)), 'appScopes may name only the other apps of apps');


  console.log('in Milestone');
  const store = { items: [{ id: 'M1', name: 'Kick-off', date: '2026-10-01', done: true }] };
  const msHost = createRuntimeHost(milestoneAdapter(store), both);
  const b = connect(msHost);
  const r2 = await run(code, b.sdk);
  ok(r2.app === 'milestone' && r2.key === 'acme.counter', 'runtime.info says milestone', r2);
  ok(r2.write === 'SCOPE_DENIED' && store.items.length === 1, 'milestones.add without milestones:write is SCOPE_DENIED, the store unchanged', r2);
  ok(r2.count === 1 && r2.unknown === 'NOT_FOUND', 'milestones.list reads the store; an unknown method is NOT_FOUND', r2);
  b.close();
  const rw = connect(createRuntimeHost(milestoneAdapter(store), { ...both, appScopes: { milestone: ['milestones:read', 'milestones:write'] } }));
  const r3 = await run(code, rw.sdk);
  ok(r3.count === 2 && r3.write === 'ok' && store.items.length === 2 && store.items[1].name === 'Hand-over', 'with milestones:write the same code adds its milestones', r3);
  let bad = null; try { await rw.sdk.milestones.add({ name: '', date: 'soon' }); } catch (e) { bad = e.code; }
  ok(bad === 'VALIDATION', 'the adapter\'s own checks answer with the core codes (VALIDATION)');
  rw.close();

  console.log('the core');
  const ms = milestoneAdapter();
  ok(validateCore({ ...both, apps: ['solvarium'] }, ms).errors.some(e => /does not include "milestone"/.test(e)), 'a manifest that does not name the app is refused');
  ok(validateCore({ ...both, appScopes: { milestone: ['cards:write'] } }, ms).errors.some(e => /not one milestone grants/.test(e)), 'a scope the app does not grant is refused');
  let thrown = null; try { createRuntimeHost(ms, { ...both, version: 'one' }); } catch (e) { thrown = e.code; }
  ok(thrown === 'VALIDATION', 'createRuntimeHost refuses an invalid manifest');
  ok((await msHost.call({ v: 2, id: 1, method: 'milestones.list' })).error.code === 'VALIDATION', 'a message that is not { v: 1, ... }: VALIDATION');
  ok((await msHost.call({ v: 1, id: 1, method: '__proto__' })).error.code === 'NOT_FOUND', '__proto__ is no method');
  ok(CORE_ERRORS.join() === ERROR_CODES.join(), 'the core codes are the shared error codes');
  const core = readFileSync(new URL('../runtime/core.js', import.meta.url), 'utf8');
  const names = core.match(/solvarium|spider|cpm|airl|milestone|\bhub\b|schedule|primavera|\bp6\b/gi);
  ok(!names, 'core.js holds no app, product or engine name', names);
  ok([...core.matchAll(/^import .* from '([^']+)'/gm)].map(m => m[1]).join() === '../sdk/sol.js', 'core.js imports only the SDK');
} catch (e) { fails++; console.error(e); }

console.log(`\n${passed} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
