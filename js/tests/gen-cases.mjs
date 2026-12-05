// Writes cases/core-cases.json: the JS answers the Rust crate yravg-ext-core must match (cargo test).
// Run after any change to js/runtime/core.js or the neutral rules of js/package/manifest.js.
import { writeFileSync } from 'node:fs';
import { isKey, isSemver, semverCmp, pathError, MAX_PACKAGE_BYTES, MAX_FILE_BYTES, MAX_COMPONENT_BYTES, MAX_ENTRIES } from '../package/manifest.js';
import { validateCore, CORE_ERRORS } from '../runtime/core.js';

const keys = ['acme.lookahead', 'a.b', 'a.b.c.d', 'a.b.c.d.e', 'acme', 'Acme.x', '-a.b', 'a-.b', '0a.1b', 'acme.look_ahead', 'acme..x', '', 'a.' + 'b'.repeat(40), 'a.' + 'b'.repeat(41), 'acme:x.y', 'acme.x '];
const semvers = ['1.2.0', '0.0.0', '01.2.3', '1.2', '1.2.3-beta.1', '1.2.3-', '1.2.3-' + 'a'.repeat(20), '1.2.3-' + 'a'.repeat(21), '99999.0.0', '100000.0.0', '1.2.3-rc_1', 'v1.2.3', '1.2.3+b', '1.2.3-a-b', ''];
const apps = ['solvarium', 'clausarium', 'milestone', 'hub-2', 'Hub', '2hub', 'a', 'a'.repeat(40), 'a'.repeat(41), 'a_b', ''];
const paths = ['main.js', 'win/index.html', '', 'a'.repeat(200), 'a'.repeat(201), 'a\\b', 'c:/x', 'http://x', '/abs', 'a//b', './a', 'a/../b', 'a/.', 'a<b', 'a\u0001b', 'q?', 'x*', '__proto__/a', 'a/constructor', 'prototype', 'ok-1.2/file_x.json', '1:2', 'é/ok'];
const pairs = [['1.0.0', '1.0.0'], ['1.0.0', '1.0.1'], ['2.0.0', '1.9.9'], ['1.0.0-rc.1', '1.0.0'], ['1.0.0-a', '1.0.0-b'], ['1.10.0', '1.9.0'], ['x', '0.0.0'], ['1.0.0-b', '1.0.0-a'], ['0.0.1', 'junk']];
const adapter = { app: 'milestone', scopes: ['milestones:read', 'milestones:write'] };
const base = { key: 'acme.counter', name: 'Counter', version: '1.0.0', apps: ['solvarium', 'milestone'], scopes: ['schedule:read'], appScopes: { milestone: ['milestones:read'] } };
const manifests = [
  base, null, 'text', [], {},
  { ...base, key: 'Bad' }, { ...base, name: '  ' }, { ...base, version: 'one' }, { ...base, apps: [] }, { ...base, apps: ['Solvarium'] },
  { ...base, apps: ['solvarium'] }, { ...base, appScopes: undefined }, { ...base, appScopes: { milestone: ['milestones:read', 'x:y'] } },
  { ...base, appScopes: { milestone: 'milestones:read' } }, { ...base, appScopes: { milestone: null }, scopes: ['milestones:write'] },
  { ...base, appScopes: { milestone: [1, 'milestones:write'] } }, { key: 'a.b', name: 'n', version: '1.0.0', apps: ['milestone'] },
];
const json = (v) => JSON.parse(JSON.stringify(v === undefined ? null : v));
const out = {
  key: keys.map(k => ({ in: k, out: isKey(k) })),
  semver: semvers.map(v => ({ in: v, out: isSemver(v) })),
  app: apps.map(a => ({ in: a, out: /^[a-z][a-z0-9-]{0,39}$/.test(a) })),
  path: paths.map(p => ({ in: p, out: pathError(p) })),
  cmp: pairs.map(([a, b]) => ({ a, b, out: semverCmp(a, b) })),
  core: manifests.map(m => ({ manifest: json(m), app: adapter.app, scopes: adapter.scopes, errors: validateCore(json(m), adapter).errors })),
  errorCodes: CORE_ERRORS,
  limits: { MAX_PACKAGE_BYTES, MAX_FILE_BYTES, MAX_COMPONENT_BYTES, MAX_ENTRIES },
};
writeFileSync(new URL('../../cases/core-cases.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
console.log('cases written:', Object.values(out).filter(Array.isArray).reduce((n, a) => n + a.length, 0));
