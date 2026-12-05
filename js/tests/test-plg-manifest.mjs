// PLG-001: extension manifest validator, .solx package read / write and the local registry (in-memory backend in node).
//   node scripts/test-plg-manifest.mjs
import { validateManifest, parseManifest, SCOPES, PLACEMENTS, MAX_COMPONENT_BYTES, MANIFEST_FILE } from '../package/manifest.js';
import { readSolx, writeSolx } from '../package/solx.js';
import { openRegistry, memoryBackend } from '../package/localRegistry.js';
import { zipSync, strToU8 } from 'fflate';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const has = (errs, re, m) => ok(errs.some(e => re.test(e)), m + ' | got: ' + JSON.stringify(errs));
const clone = (o) => JSON.parse(JSON.stringify(o));
const enc = (s) => new TextEncoder().encode(s);

// the PRD 6.1 sample, minus the engine rule (that point needs no scope) and with its files present
const SAMPLE = {
  key: 'acme.lookahead', name: 'Three-week look-ahead', version: '1.2.0', apps: ['solvarium'], minApp: '2026.10',
  author: { name: 'Acme Planning', verified: false }, icon: 'calendar-range',
  scopes: ['schedule:read', 'ui:dialogs', 'files:export', 'storage:project'],
  windows: [{ id: 'board', entry: 'board/index.html', placements: [{ at: 'ribbon.group', tab: 'progress', openAs: 'window' }, { at: 'palette', hotkey: 'Ctrl+Alt+L' }] }],
  commands: [{ id: 'print', kind: 'spider-script', file: 'print.spd', placements: [{ at: 'palette' }] },
    { id: 'tag', kind: 'js', file: 'tag.js', placements: [{ at: 'gantt.rowMenu', when: { selected: 'activity' } }] }],
  engine: [{ id: 'trade-first', point: 'priority.rule', file: 'rules/tradeFirst.js' }],
  assets: { templates: ['packs/lookahead.json'], layouts: ['gantt/lookahead.layout.json'], fields: ['fields.json'] },
  agentTools: [{ id: 'lookahead_for', tier: 'T0', command: 'print' }],
  help: [{ topic: 'board', file: 'help/board.md' }],
  locales: { en: 'i18n/en.json', id: 'i18n/id.json' },
  notes: 'Adds the trade filter.',
};
const FILES = Object.fromEntries(['board/index.html', 'print.spd', 'tag.js', 'rules/tradeFirst.js', 'packs/lookahead.json', 'gantt/lookahead.layout.json',
  'fields.json', 'help/board.md', 'i18n/en.json', 'i18n/id.json'].map(p => [p, enc('// ' + p)]));

// ---------- valid ----------
{
  const r = validateManifest(SAMPLE, { files: FILES });
  ok(r.ok && r.errors.length === 0, 'the PRD 6.1 sample is valid | ' + JSON.stringify(r.errors));
  ok(validateManifest({ key: 'acme.pack', name: 'Data pack', version: '1.0.0', apps: ['solvarium'], assets: { calendars: ['cal/offshore.json'] } }, { files: { 'cal/offshore.json': enc('{}') } }).ok, 'a data-only pack with no scopes is valid');
  ok(SCOPES.includes('schedule:read') && SCOPES.includes('community:compose') && PLACEMENTS.includes('level.menu') && PLACEMENTS.includes('xl.ribbon'), 'scopes and placements tables of PRD 6.6 / 6.7');
  ok(validateManifest(SAMPLE).ok, 'valid without the files map (shape only)');
}

// ---------- invalid / unknown key ----------
{
  has(validateManifest({ ...SAMPLE, colour: 'red' }).errors, /unknown key "colour"/, 'unknown top-level key');
  const w = clone(SAMPLE); w.windows[0].frame = true; has(validateManifest(w).errors, /windows\[0\].*unknown key "frame"/, 'unknown key inside a window');
  const p = clone(SAMPLE); p.windows[0].placements[0].colour = 'x'; has(validateManifest(p).errors, /unknown key "colour"/, 'unknown key inside a placement');
  has(validateManifest({ ...SAMPLE, key: 'Acme Lookahead' }).errors, /key/, 'a key with spaces / capitals');
  has(validateManifest({ ...SAMPLE, key: 'acme:x' }).errors, /key/, 'a key with a colon (it would break x:<key>:<window>)');
  has(validateManifest({ ...SAMPLE, version: '1.2' }).errors, /version/, 'version must be semver');
  has(validateManifest({ ...SAMPLE, apps: ['hub'] }).errors, /apps/, 'an extension for another app only');
  has(validateManifest({ ...SAMPLE, scopes: ['schedule:read', 'internet:all'] }).errors, /unknown scope "internet:all"/, 'unknown scope');
  const c = clone(SAMPLE); c.commands[0].kind = 'python'; has(validateManifest(c).errors, /kind/, 'unknown command kind');
  const e = clone(SAMPLE); e.engine[0].point = 'engine.patch'; has(validateManifest(e).errors, /point/, 'unknown engine point');
  const a = clone(SAMPLE); a.agentTools[0].command = 'nope'; has(validateManifest(a).errors, /agentTools\[0\].*command/, 'an agent tool names a command that is not there');
  const t = clone(SAMPLE); t.agentTools[0].tier = 'T9'; has(validateManifest(t).errors, /tier/, 'unknown tier');
  const d = clone(SAMPLE); d.windows.push({ id: 'board', entry: 'board/index.html' }); has(validateManifest(d).errors, /duplicate id "board"/, 'duplicate window id');
  const h = clone(SAMPLE); h.windows[0].placements[1].hotkey = 'Hyper+Q'; has(validateManifest(h).errors, /hotkey/, 'bad hotkey');
  has(validateManifest({ ...SAMPLE, assets: { spells: ['a.json'] } }).errors, /assets.*unknown key "spells"/, 'unknown asset kind');
  has(validateManifest(null).errors, /object/, 'null is no manifest');
  has(validateManifest([]).errors, /object/, 'an array is no manifest');
  has(validateManifest({ ...SAMPLE, name: '' }).errors, /name/, 'name required');
}

// ---------- paths ----------
{
  for (const bad of ['../evil.js', 'board/../../x.html', '/etc/passwd', 'C:/x.js', 'C:x.js', '\\\\srv\\x.js', 'board\\index.html', 'https://cdn.example/x.js', '', 'a//b.js', './a.js']) {
    const m = clone(SAMPLE); m.windows[0].entry = bad;
    has(validateManifest(m).errors, /path/, 'path refused: ' + JSON.stringify(bad));
  }
  const m = clone(SAMPLE); m.assets.templates = ['../x.json']; has(validateManifest(m).errors, /path/, 'asset path with ..');
  has(validateManifest({ ...SAMPLE, locales: { en: '/abs.json' } }).errors, /path/, 'locale path absolute');
  has(validateManifest({ ...SAMPLE, locales: { english: 'i18n/en.json' } }).errors, /locale/, 'locale code');
  const f = { ...FILES }; delete f['tag.js'];
  has(validateManifest(SAMPLE, { files: f }).errors, /tag\.js.*not in the package/, 'a named file missing from the package');
}

// ---------- unknown placement ----------
{
  const m = clone(SAMPLE); m.windows[0].placements[0].at = 'toolbar.top'; has(validateManifest(m).errors, /unknown placement "toolbar.top"/, 'unknown placement');
  const o = clone(SAMPLE); o.windows[0].placements[0].openAs = 'tab'; has(validateManifest(o).errors, /openAs/, 'unknown openAs');
  const w = clone(SAMPLE); w.commands[1].placements[0].when = { selected: 'planet' }; has(validateManifest(w).errors, /when.selected/, 'unknown when.selected');
  const v = clone(SAMPLE); v.commands[1].placements[0].when = { profile: 'msp' }; has(validateManifest(v).errors, /when.profile/, 'unknown when.profile');
}

// ---------- scope not needed ----------
{
  has(validateManifest({ key: 'acme.pack', name: 'Data pack', version: '1.0.0', apps: ['solvarium'], scopes: ['schedule:write'], assets: { calendars: ['c.json'] } }).errors,
    /scope "schedule:write" is not needed/, 'a data-only pack asks for a write scope');
  has(validateManifest({ key: 'acme.rule', name: 'Rule', version: '1.0.0', apps: ['solvarium'], scopes: ['files:export'], engine: [{ id: 'r', point: 'priority.rule', file: 'r.js' }] }).errors,
    /scope "files:export" is not needed/, 'an engine rule is pure: no scope');
  has(validateManifest({ key: 'acme.s', name: 'S', version: '1.0.0', apps: ['solvarium'], scopes: ['ui:views'], commands: [{ id: 'p', kind: 'spider-script', file: 'p.spd' }] }).errors,
    /scope "ui:views" is not needed/, 'a Spider-script command cannot use ui:views');
  ok(validateManifest({ key: 'acme.s', name: 'S', version: '1.0.0', apps: ['solvarium'], scopes: ['schedule:read', 'schedule:write'], commands: [{ id: 'p', kind: 'spider-script', file: 'p.spd' }] }).ok, 'a Spider-script command may read and write the schedule');
  has(validateManifest({ ...SAMPLE, scopes: ['schedule:read', 'schedule:read'] }).errors, /duplicate scope/, 'duplicate scope');
}

// ---------- oversize ----------
{
  const big = { ...FILES, 'board/index.html': new Uint8Array(MAX_COMPONENT_BYTES + 1) };
  has(validateManifest(SAMPLE, { files: big }).errors, /board\/index\.html.*over/, 'a component over 2 MB');
  has(validateManifest({ ...SAMPLE, notes: 'x'.repeat(5000) }).errors, /notes/, 'notes over 4,000 characters');
  const many = clone(SAMPLE); many.windows = Array.from({ length: 70 }, (_, i) => ({ id: 'w' + i, entry: 'board/index.html' }));
  has(validateManifest(many).errors, /windows.*at most/, 'too many windows');
  has(parseManifest('{"key":"' + 'a'.repeat(70000) + '"}').errors, /over/, 'a manifest file over 64 KB');
}

// ---------- prototype keys ----------
{
  has(parseManifest('{"key":"acme.x","__proto__":{"admin":true}}').errors, /__proto__/, '__proto__ at the top');
  has(parseManifest(JSON.stringify(SAMPLE).replace('"verified":false', '"verified":false,"constructor":{"prototype":{"x":1}}')).errors, /constructor/, 'constructor nested');
  has(parseManifest(JSON.stringify({ ...SAMPLE, windows: [{ id: 'b', entry: 'b.html', placements: [{ at: 'palette', when: JSON.parse('{"__proto__":{"a":1}}') }] }] })).errors, /__proto__/, '__proto__ deep inside a placement');
  ok(({}).admin === undefined && Object.prototype.admin === undefined, 'nothing reached Object.prototype');
  has(parseManifest('not json').errors, /JSON/, 'bad JSON');
}

// ---------- .solx round trip ----------
{
  const bytes = writeSolx(SAMPLE, FILES);
  ok(bytes instanceof Uint8Array && bytes.length > 0, 'writeSolx gives bytes');
  const r = readSolx(bytes);
  ok(r.ok, 'readSolx reads its own package | ' + JSON.stringify(r.errors));
  ok(JSON.stringify(r.manifest) === JSON.stringify(SAMPLE), 'round trip: manifest equal');
  ok(Object.keys(r.files).sort().join() === Object.keys(FILES).sort().join() && Object.keys(FILES).every(k => Buffer.from(r.files[k]).equals(Buffer.from(FILES[k]))), 'round trip: every file byte-equal');
  const again = writeSolx(r.manifest, r.files);
  ok(Buffer.from(again).equals(Buffer.from(bytes)), 'write -> read -> write gives the same bytes (deterministic zip)');
  ok(!readSolx(zipSync({ 'x.txt': strToU8('hi') })).ok, 'a zip without ' + MANIFEST_FILE + ' is refused');
  const evil = readSolx(zipSync({ [MANIFEST_FILE]: strToU8(JSON.stringify(SAMPLE)), ...FILES, '../escape.js': strToU8('x') }));
  ok(!evil.ok && evil.errors.some(e => /escape\.js/.test(e)), 'a zip entry outside the package root is refused | ' + JSON.stringify(evil.errors));
  const extra = readSolx(zipSync({ [MANIFEST_FILE]: strToU8(JSON.stringify({ ...SAMPLE, colour: 1 })), ...FILES }));
  ok(!extra.ok, 'readSolx validates the manifest');
  ok(!readSolx(new Uint8Array([1, 2, 3])).ok, 'not a zip');
  let threw = false; try { writeSolx({ ...SAMPLE, colour: 1 }, FILES); } catch { threw = true; }
  ok(threw, 'writeSolx refuses an invalid manifest');
}

// ---------- local registry (in-memory backend) ----------
{
  const reg = openRegistry({ backend: memoryBackend() });
  const seen = [];
  const off = reg.onChange((ev) => seen.push(ev.type + ':' + ev.key));
  ok((await reg.list()).length === 0, 'empty registry');
  const rec = await reg.install(writeSolx(SAMPLE, FILES), { now: 1000 });
  ok(rec.ok && rec.record.key === 'acme.lookahead' && rec.record.version === '1.2.0', 'install from .solx bytes');
  ok((await reg.list()).map(r => r.key).join() === 'acme.lookahead', 'list shows it');
  const got = await reg.get('acme.lookahead');
  ok(got && got.installedAt === 1000 && got.enabled === true && Buffer.from(got.files['print.spd']).equals(Buffer.from(FILES['print.spd'])), 'get returns manifest + files');
  const bad = await reg.install(zipSync({ x: strToU8('x') }));
  ok(!bad.ok && (await reg.list()).length === 1, 'an invalid package does not install');
  const up = await reg.install(writeSolx({ ...SAMPLE, version: '1.3.0' }, FILES), { now: 2000 });
  ok(up.ok && up.previous === '1.2.0' && (await reg.list()).length === 1 && (await reg.get('acme.lookahead')).version === '1.3.0', 'install of a newer version replaces it (one per key)');
  ok((await reg.setEnabled('acme.lookahead', false)) && (await reg.get('acme.lookahead')).enabled === false, 'disable');
  ok(await reg.uninstall('acme.lookahead') && (await reg.list()).length === 0 && !(await reg.uninstall('acme.lookahead')), 'uninstall, second uninstall false');
  ok(seen.join() === 'install:acme.lookahead,update:acme.lookahead,enable:acme.lookahead,uninstall:acme.lookahead', 'change events | ' + seen.join());
  off();
  const m = (await reg.get('nope')); ok(m === null, 'get of an unknown key is null');
  // records are copies: a caller cannot change the stored manifest
  await reg.install(writeSolx(SAMPLE, FILES));
  const a = await reg.get('acme.lookahead'); a.manifest.name = 'hacked';
  ok((await reg.get('acme.lookahead')).manifest.name === SAMPLE.name, 'records are copies');
  // the object path checks file paths and bytes like a .solx read
  const evil = await reg.install({ manifest: { ...SAMPLE, key: 'acme.evil' }, files: { ...FILES, '../../evil.js': enc('x') } });
  ok(!evil.ok && evil.errors.some(e => /evil.js/.test(e)) && !(await reg.get('acme.evil')), 'object install: a ../ file path is refused');
  ok(!(await reg.install({ manifest: { ...SAMPLE, key: 'acme.evil' }, files: { ...FILES, b: 'notbytes' } })).ok, 'object install: a file that is not bytes is refused');
  const pf = { ...FILES }; Object.defineProperty(pf, '__proto__', { value: enc('x'), enumerable: true });
  ok(!(await reg.install({ manifest: { ...SAMPLE, key: 'acme.evil' }, files: pf })).ok, 'object install: an own __proto__ file is refused');
  ok((await reg.install({ manifest: SAMPLE, files: FILES })).ok, 'object install: a clean package installs');
  // update keeps the on / off switch; a downgrade needs allowDowngrade
  await reg.setEnabled('acme.lookahead', false);
  const u2 = await reg.install({ manifest: { ...SAMPLE, version: '1.2.1' }, files: FILES });
  ok(u2.ok && u2.record.enabled === false, 'an update of a disabled extension stays disabled');
  const dn = await reg.install({ manifest: { ...SAMPLE, version: '0.9.0' }, files: FILES });
  ok(!dn.ok && /older/.test(dn.errors[0]) && (await reg.get('acme.lookahead')).version === '1.2.1', 'a downgrade is refused');
  ok(!(await reg.install({ manifest: { ...SAMPLE, version: '1.2.1-beta' }, files: FILES })).ok, 'a pre-release of the installed version is older');
  ok((await reg.install({ manifest: { ...SAMPLE, version: '0.9.0' }, files: FILES }, { allowDowngrade: true })).ok, 'allowDowngrade installs an older version');
  has(validateManifest({ ...SAMPLE, scopes: [...SAMPLE.scopes, 'calendars:write'] }).errors, /calendars:write.*reserved/, 'calendars:write is reserved until a method uses it');
  const def = openRegistry(); ok(typeof def.list === 'function' && (await def.list()).length === 0, 'node without indexedDB falls back to memory');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
