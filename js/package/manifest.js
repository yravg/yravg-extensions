// PLG-001: the extension manifest (`solvarium-extension.json`, PRD 6.1) and its validator. Pure: no DOM, no storage, node tests import it.
//
//   parseManifest(text)                 -> { ok, manifest?, errors }   JSON text, size cap, prototype keys refused before anything reads it
//   validateManifest(m, { files, app }) -> { ok, errors }              shape, keys, paths, scopes, placements; with `files` ({ path: Uint8Array })
//                                                                        every named file must be in the package and under its size cap
//   SCOPES / PLACEMENTS / ENGINE_POINTS / ASSET_KINDS / scopeTier(scope)
//   MOD_POINTS / MOD_EVENTS / HOME_TABS / BUILTIN_SLASH   MOD-001 (home-hub PRD 5.4): `contributes` = the UI points of a SolvaMod
//
// Every error is one English sentence naming the field ("windows[0].entry: path ..."); the install dialog shows them as they are.
export const MANIFEST_FILE = 'solvarium-extension.json';
export const APP_ID = 'solvarium';
export const MAX_MANIFEST_BYTES = 64 * 1024;
export const MAX_COMPONENT_BYTES = 2 * 1024 * 1024;  // one window entry or code file (PRD 4: 2 MB per component)
export const MAX_FILE_BYTES = 8 * 1024 * 1024;       // one data asset
export const MAX_PACKAGE_BYTES = 32 * 1024 * 1024;   // the whole package, unpacked
export const MAX_ENTRIES = 2000;                    // files in one package
const MAX_ITEMS = 64;                                // windows, commands, engine rules, ... each
const MAX_TEXT = 4000;

// PRD 6.6: scope -> approval tier (agent/tiers.js T0 read, T1 propose, T2 commit, T3 leaves the app)
const SCOPE_TIER = {
  'project:read': 'T0', 'schedule:read': 'T0', 'reports:read': 'T0', 'ui:dialogs': 'T0', 'ui:views': 'T0', 'agent:ask': 'T0',
  'storage:device': 'T0', 'storage:user': 'T0', 'storage:org': 'T0', 'storage:project': 'T0',
  'schedule:propose': 'T1', 'engine:run': 'T1',
  'schedule:write': 'T2', 'calendars:write': 'T2', 'resources:write': 'T2', 'reports:write': 'T2',
  'files:export': 'T3', 'files:import': 'T3', 'community:compose': 'T3',
};
export const SCOPES = Object.keys(SCOPE_TIER);
// PLG-063: `connectors:<name>` lets a server-run JS command call the connector of that name an organisation owner set up (server/connectors.mjs);
// T3, data leaves the app. The connector is the only network an extension gets.
const CONNECTOR_RE = /^connectors:[a-z][a-z0-9-]{0,39}$/;
export const isConnectorScope = (s) => typeof s === 'string' && CONNECTOR_RE.test(s);
export const scopeTier = (s) => SCOPE_TIER[s] || (isConnectorScope(s) ? 'T3' : null);
// shortcut: no sol.* method writes calendars or resources yet, so a package cannot ask for these; open them when the methods land
const RESERVED_SCOPES = ['calendars:write', 'resources:write'];

// PRD 6.7: the surfaces an extension may place a window or a command on
export const PLACEMENTS = ['ribbon.group', 'main.tab', 'dock.right', 'dock.bottom', 'projectWindow.tile', 'palette', 'gantt.rowMenu', 'gantt.barMenu', 'link.menu',
  'resource.menu', 'wbs.menu', 'inspector.section', 'gantt.column', 'kpi.card', 'dashboard.tile', 'validation.check', 'level.menu', 'file.import', 'file.export',
  'report.export', 'xl.ribbon', 'agent.tool', 'project.opened', 'project.saved', 'cpm.solved', 'plan.levelled', 'progress.updated', 'routine.cadence'];
const OPEN_AS = ['window', 'panel', 'dialog', 'popover'];
const WHEN_SELECTED = ['activity', 'milestone', 'link', 'resource', 'wbs'];
const WHEN_VIEW = ['gantt', 'network', 'table', 'histogram'];
const WHEN_PROFILE = ['day', 'spider', 'p6'];
// PRD 6.10
export const ENGINE_POINTS = ['priority.rule', 'duration.model', 'calendar.pack', 'check.pack', 'risk.model', 'cost.rule', 'field.calc', 'objective', 'import.format', 'export.format'];
// PRD 6.2, one key per store an asset installer writes into (PLG-010)
export const ASSET_KINDS = ['templates', 'jobs', 'calendars', 'codes', 'wbs', 'fields', 'layouts', 'reports', 'checks', 'risks', 'scripts', 'wiki', 'rates', 'workbooks', 'tour', 'dashboards'];
const COMMAND_KINDS = ['spider-script', 'js'];
const TIERS = ['T0', 'T1', 'T2', 'T3'];

// What content may use which scope ("scope not needed" = no part of the package could ever call it).
// Windows and JS commands reach the whole sol.* API; a Spider-script command runs registry commands on the schedule; engine rules, assets, help and locales are pure data.
export const SPIDER_SCRIPT_SCOPES = ['project:read', 'schedule:read', 'schedule:propose', 'schedule:write', 'engine:run', 'reports:read', 'reports:write', 'files:export'];

const TOP = ['key', 'name', 'version', 'apps', 'minApp', 'author', 'icon', 'scopes', 'windows', 'commands', 'engine', 'assets', 'agentTools', 'help', 'locales', 'notes', 'description', 'licence', 'homepage', 'appScopes', 'contributes'];
// MOD-001: the UI contribution points of a SolvaMod. Every point names a JS command of the manifest (`command`); its worker returns the view tree
// (plugins/viewTree.js) or { text } | { view } | { proposal }. Shapes:
//   homePanel    { id, title, command }                 a runtime window x:<key>:panel-<id>; on Home it opens in the work pane
//   band         { id, command, on? }                   a strip at the top of the Home page; refreshed on the hook events of `on`
//   statusItem   { id, command, on?, opens? }           an item in the status bar (the command returns { text }); opens = homePanel:<id>
//   slashCommand { name, description, command }         /name in the Home and Assist composers
//   homeMenuItem { tab, label, opens }                   an item in the From mods group of a Home menu tab; opens = homePanel:<id> | slash:<name>
export const MOD_POINTS = ['homePanel', 'band', 'statusItem', 'slashCommand', 'homeMenuItem'];
export const MOD_EVENTS = ['project.opened', 'cpm.solved', 'project.saved', 'plan.levelled', 'progress.updated'];
export const HOME_TABS = ['file', 'conn', 'skedy', 'view', 'help', 'quick']; // workspace/logic/homeMenu.js MENU ids (test:solvamods keeps them equal)
export const BUILTIN_SLASH = ['health', 'critical', 'summary'];          // Q4: the presets as built-in commands (plugins/modsCore.js)
const POINT_KEYS = { homePanel: ['id', 'title', 'command', 'icon'], band: ['id', 'command', 'on'], statusItem: ['id', 'command', 'on', 'opens'],
  slashCommand: ['name', 'description', 'command'], homeMenuItem: ['tab', 'label', 'opens'] };
const SLASH_RE = /^[a-z][a-z0-9-]{1,31}$/;
const AUTHOR = ['name', 'verified', 'url'];
const WINDOW = ['id', 'name', 'entry', 'placements', 'size', 'icon', 'help'];
const COMMAND = ['id', 'name', 'kind', 'file', 'placements', 'icon', 'help'];
const ENGINE = ['id', 'name', 'point', 'file'];
const TOOL = ['id', 'tier', 'command', 'description'];
const HELP = ['topic', 'file', 'title'];
const PLACEMENT = ['at', 'tab', 'openAs', 'position', 'when', 'label', 'icon', 'tooltip', 'help', 'hotkey', 'cadence', 'run'];
// routine.cadence run: 'app' (default, the open app takes the trigger, PLG-042) or 'server' (a JS command the server runs in its sandbox, PLG-063)
export const RUN_AT = ['app', 'server'];
/** the placement that makes this command a scheduled server run, or null */
export const serverRunOf = (c) => (c && c.kind === 'js' && (c.placements || []).find(p => p && p.at === 'routine.cadence' && p.run === 'server')) || null;
export const CADENCES = ['hourly', 'daily', 'weekly', 'monthly']; // routine.cadence (PLG-042), the cadences of logic/routines.js
const WHEN = ['selected', 'view', 'profile'];
const SIZE = ['w', 'h'];

const KEY_RE = /^[a-z0-9][a-z0-9-]{0,39}(\.[a-z0-9][a-z0-9-]{0,39}){1,3}$/; // reverse-domain, no colon: it is the middle of x:<key>:<window>
const ID_RE = /^[a-z][a-z0-9_-]{0,39}$/;
const SEMVER_RE = /^(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})(-[0-9A-Za-z.-]{1,20})?$/;
const APP_VER_RE = /^\d{4}\.\d{1,2}(\.\d{1,3})?$/;
const LOCALE_RE = /^[a-z]{2}(-[A-Z]{2})?$/;
// the hotkey grammar of workspace/registry.js validateFeature
export const HOTKEY_RE = /^((Ctrl|Alt|Shift|Meta)\+)*([A-Za-z0-9]|F\d{1,2}|Enter|Esc|Tab|Space|Delete|\/|\.|,|\[|\])$/;
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
export const isKey = (k) => typeof k === 'string' && KEY_RE.test(k);
export const isSemver = (v) => typeof v === 'string' && SEMVER_RE.test(v);
/** a < b: -1, equal: 0, a > b: 1 (a pre-release sorts before its release; two pre-releases of one version compare as text) */
export function semverCmp(a, b) {
  const p = (v) => { const m = /^(\d+)\.(\d+)\.(\d+)(?:-(.+))?$/.exec(String(v)) || [0, 0, 0, 0]; return [+m[1], +m[2], +m[3], m[4] == null ? 1 : 0, m[4] || '']; };
  const x = p(a), y = p(b);
  for (let i = 0; i < 5; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v, max = 200) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

/** Package-relative path: forward slashes, no '.', '..', empty segment, drive, scheme or leading slash. */
export function pathError(p) {
  if (typeof p !== 'string' || !p) return 'path must be a non-empty string';
  if (p.length > 200) return 'path is over 200 characters';
  if (p.includes('\\')) return 'path uses a backslash';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(p)) return 'path has a drive or a scheme';
  if (p.startsWith('/')) return 'path is absolute';
  if (p.split('/').some(s => s === '' || s === '.' || s === '..')) return 'path has an empty, "." or ".." segment';
  if (/[\u0000-\u001f<>|"?*]/.test(p)) return 'path has a character that is not allowed';
  if (p.split('/').some(s => BAD_KEYS.has(s))) return 'path has a segment named __proto__, constructor or prototype';
  return null;
}

/** The files map of a package given as an object ({ path: Uint8Array }): the same path and count checks a .solx read makes. */
export function filesError(files) {
  if (!isObj(files)) return ['files must be an object of path -> bytes'];
  const e = [], names = Object.getOwnPropertyNames(files);
  if (names.length > MAX_ENTRIES) e.push('the package has more than ' + MAX_ENTRIES + ' files');
  for (const p of names) { const pe = pathError(p); if (pe) e.push(p + ': ' + pe); else if (!(files[p] instanceof Uint8Array)) e.push(p + ': the file must be bytes (Uint8Array)'); }
  return e;
}

/** Keys named __proto__ / constructor / prototype anywhere in a parsed value: their paths. */
function protoKeys(v, at, out) {
  if (Array.isArray(v)) v.forEach((x, i) => protoKeys(x, at + '[' + i + ']', out));
  else if (v && typeof v === 'object') for (const k of Object.keys(v)) { if (BAD_KEYS.has(k)) out.push(at + '.' + k); else protoKeys(v[k], at + '.' + k, out); }
  return out;
}

export function parseManifest(text) {
  const s = typeof text === 'string' ? text : new TextDecoder().decode(text);
  if (new TextEncoder().encode(s).length > MAX_MANIFEST_BYTES) return { ok: false, errors: [MANIFEST_FILE + ' is over ' + MAX_MANIFEST_BYTES / 1024 + ' KB'] };
  let m;
  try { m = JSON.parse(s); } catch (e) { return { ok: false, errors: [MANIFEST_FILE + ' is not valid JSON: ' + e.message] }; }
  const bad = protoKeys(m, 'manifest', []);
  if (bad.length) return { ok: false, errors: bad.map(p => p + ': the key "' + p.split('.').pop() + '" is not allowed') };
  const r = validateManifest(m);
  return r.ok ? { ok: true, manifest: m, errors: [] } : { ok: false, manifest: m, errors: r.errors };
}

/** MOD-001: the errors of `contributes` (pushed to e). Each point is a list of objects; ids unique per point; command = a JS command of the manifest. */
function contributesErrors(c, commands, windows, e) {
  if (!isObj(c)) { e.push('contributes must be an object of contribution points'); return; }
  for (const k of Object.keys(c)) if (!MOD_POINTS.includes(k)) e.push('contributes: unknown contribution point "' + k + '" (one of ' + MOD_POINTS.join(', ') + ')');
  const js = new Set(commands.filter(x => isObj(x) && x.kind === 'js').map(x => x.id)), taken = new Set([...windows, ...commands].filter(isObj).map(x => x.id));
  const of = (point) => { const v = c[point]; if (v == null) return []; if (!Array.isArray(v)) { e.push('contributes.' + point + ' must be an array'); return []; } if (v.length > 16) e.push('contributes.' + point + ': at most 16 entries'); return v; };
  const panels = new Set(of('homePanel').filter(isObj).map(p => p.id)), slashes = new Set(of('slashCommand').filter(isObj).map(p => p.name));
  const opens = (v, at, slashOk) => {
    const [kind, id] = typeof v === 'string' ? v.split(':') : [];
    if (kind === 'homePanel' && panels.has(id)) return;
    if (slashOk && kind === 'slash' && slashes.has(id)) return;
    e.push(at + '.opens must name a homePanel of this manifest (homePanel:<id>)' + (slashOk ? ' or a slashCommand (slash:<name>)' : ''));
  };
  for (const point of MOD_POINTS) {
    const seen = new Set();
    of(point).forEach((p, i) => {
      const at = 'contributes.' + point + '[' + i + ']';
      if (!isObj(p)) { e.push(at + ' must be an object'); return; }
      keysErr(p, POINT_KEYS[point], at, e);
      if (point !== 'homeMenuItem') {
        if (!js.has(p.command)) e.push(at + '.command must name a JS command (kind "js") of this manifest');
      }
      if (point === 'slashCommand') {
        if (!SLASH_RE.test(p.name || '')) e.push(at + '.name must be 2 to 32 lower-case letters, digits or -, starting with a letter (typed as /name)');
        else if (BUILTIN_SLASH.includes(p.name)) e.push(at + '.name "' + p.name + '" is a built-in command');
        else if (seen.has(p.name)) e.push('contributes.' + point + ': duplicate name "' + p.name + '"'); else seen.add(p.name);
        if (!str(p.description, 120)) e.push(at + '.description is required (at most 120 characters)');
      } else if (point === 'homeMenuItem') {
        if (!HOME_TABS.includes(p.tab)) e.push(at + '.tab must be one of ' + HOME_TABS.join(', '));
        if (!str(p.label, 60)) e.push(at + '.label is required (at most 60 characters)');
        opens(p.opens, at, true);
      } else {
        if (!ID_RE.test(p.id || '')) e.push(at + '.id must be lower-case letters, digits, _ or -, starting with a letter');
        else if (seen.has(p.id)) e.push('contributes.' + point + ': duplicate id "' + p.id + '"'); else seen.add(p.id);
        if (point === 'homePanel') {
          if (!str(p.title, 60)) e.push(at + '.title is required (at most 60 characters)');
          if (taken.has('panel-' + p.id)) e.push(at + '.id: "panel-' + p.id + '" is already a window or command id');
          if (p.icon != null && !str(p.icon)) e.push(at + '.icon must be a short text');
        }
        if (p.on != null && !(Array.isArray(p.on) && p.on.every(x => MOD_EVENTS.includes(x)))) e.push(at + '.on must list events of ' + MOD_EVENTS.join(', '));
        if (p.opens != null) opens(p.opens, at, false);
      }
    });
  }
}
const keysErr = (o, allowed, at, e) => { for (const k of Object.keys(o)) if (!allowed.includes(k)) e.push(at + ': unknown key "' + k + '"'); };

export function validateManifest(m, opts = {}) {
  const e = [], app = opts.app || APP_ID, files = opts.files || null;
  if (!isObj(m)) return { ok: false, errors: ['the manifest must be a JSON object'] };
  const bad = protoKeys(m, 'manifest', []);
  if (bad.length) return { ok: false, errors: bad.map(p => p + ': the key "' + p.split('.').pop() + '" is not allowed') };
  const keys = (o, allowed, at) => { for (const k of Object.keys(o)) if (!allowed.includes(k)) e.push(at + ': unknown key "' + k + '"'); };
  const list = (v, at) => { if (v == null) return []; if (!Array.isArray(v)) { e.push(at + ' must be an array'); return []; } if (v.length > MAX_ITEMS) e.push(at + ': at most ' + MAX_ITEMS + ' entries'); return v; };
  const used = new Map(); // path -> cap
  const file = (p, at, cap) => { const pe = pathError(p); if (pe) { e.push(at + ': ' + pe); return; } used.set(p, Math.min(used.get(p) || Infinity, cap)); };
  const ids = (arr, at) => { const seen = new Set(); arr.forEach((x, i) => { if (!isObj(x)) return; if (!ID_RE.test(x.id || '')) e.push(at + '[' + i + '].id must be lower-case letters, digits, _ or -, starting with a letter'); else if (seen.has(x.id)) e.push(at + ': duplicate id "' + x.id + '"'); else seen.add(x.id); }); };
  const placements = (v, at) => list(v, at).forEach((p, i) => {
    const pa = at + '[' + i + ']';
    if (!isObj(p)) { e.push(pa + ' must be an object'); return; }
    keys(p, PLACEMENT, pa);
    if (!PLACEMENTS.includes(p.at)) e.push(pa + ': unknown placement "' + p.at + '"');
    if (p.openAs != null && !OPEN_AS.includes(p.openAs)) e.push(pa + '.openAs must be one of ' + OPEN_AS.join(', '));
    if (p.hotkey != null && !HOTKEY_RE.test(p.hotkey)) e.push(pa + '.hotkey format: Ctrl+Shift+K');
    if (p.at === 'routine.cadence' ? !CADENCES.includes(p.cadence) : p.cadence != null) e.push(pa + '.cadence ' + (p.at === 'routine.cadence' ? 'must be one of ' + CADENCES.join(', ') : 'belongs to routine.cadence only'));
    if (p.run != null && (p.at !== 'routine.cadence' || !RUN_AT.includes(p.run))) e.push(pa + '.run ' + (p.at === 'routine.cadence' ? 'must be one of ' + RUN_AT.join(', ') : 'belongs to routine.cadence only'));
    for (const k of ['tab', 'position', 'label', 'icon', 'tooltip', 'help']) if (p[k] != null && !str(p[k])) e.push(pa + '.' + k + ' must be a short text');
    if (p.when != null) {
      if (!isObj(p.when)) e.push(pa + '.when must be an object');
      else {
        keys(p.when, WHEN, pa + '.when');
        if (p.when.selected != null && !WHEN_SELECTED.includes(p.when.selected)) e.push(pa + '.when.selected must be one of ' + WHEN_SELECTED.join(', '));
        if (p.when.view != null && !WHEN_VIEW.includes(p.when.view)) e.push(pa + '.when.view must be one of ' + WHEN_VIEW.join(', '));
        if (p.when.profile != null && !WHEN_PROFILE.includes(p.when.profile)) e.push(pa + '.when.profile must be one of ' + WHEN_PROFILE.join(', '));
      }
    }
  });

  keys(m, TOP, 'manifest');
  if (typeof m.key !== 'string' || !KEY_RE.test(m.key)) e.push('key must be reverse-domain lower case, like acme.lookahead');
  if (!str(m.name, 80)) e.push('name is required (at most 80 characters)');
  if (typeof m.version !== 'string' || !SEMVER_RE.test(m.version)) e.push('version must be semver, like 1.2.0');
  if (!Array.isArray(m.apps) || !m.apps.length || !m.apps.every(a => typeof a === 'string' && ID_RE.test(a))) e.push('apps must list the apps it runs in, like ["solvarium"]');
  else if (!m.apps.includes(app)) e.push('apps does not include "' + app + '"');
  // PLG-061: the scopes of the other apps the package runs in (shared runtime, plugins/shared/core.js); this app reads only its own `scopes`
  if (m.appScopes != null) {
    if (!isObj(m.appScopes)) e.push('appScopes must be an object { app: [scope] }');
    else for (const [k, v] of Object.entries(m.appScopes)) {
      if (k === app || !Array.isArray(m.apps) || !m.apps.includes(k)) e.push('appScopes.' + k + ' must name another app of apps');
      else if (!Array.isArray(v) || v.length > MAX_ITEMS || !v.every(s => typeof s === 'string' && /^[a-z][a-z0-9-]{0,39}:[a-z][a-z0-9:-]{0,59}$/.test(s))) e.push('appScopes.' + k + ' must be a list of scopes like cards:read');
    }
  }
  if (m.minApp != null && !(typeof m.minApp === 'string' && APP_VER_RE.test(m.minApp))) e.push('minApp must look like 2026.10');
  if (m.author != null) { if (!isObj(m.author)) e.push('author must be an object'); else { keys(m.author, AUTHOR, 'author'); if (!str(m.author.name, 80)) e.push('author.name is required'); if (m.author.verified != null && typeof m.author.verified !== 'boolean') e.push('author.verified must be true or false'); } }
  for (const k of ['icon', 'licence', 'homepage']) if (m[k] != null && !str(m[k])) e.push(k + ' must be a short text');
  for (const k of ['notes', 'description']) if (m[k] != null && !(typeof m[k] === 'string' && m[k].length <= MAX_TEXT)) e.push(k + ' must be text of at most ' + MAX_TEXT + ' characters');

  const windows = list(m.windows, 'windows'), commands = list(m.commands, 'commands'), engine = list(m.engine, 'engine');
  const tools = list(m.agentTools, 'agentTools'), help = list(m.help, 'help');
  ids(windows, 'windows'); ids(commands, 'commands'); ids(engine, 'engine'); ids(tools, 'agentTools');
  windows.forEach((w, i) => {
    const at = 'windows[' + i + ']'; if (!isObj(w)) { e.push(at + ' must be an object'); return; }
    keys(w, WINDOW, at); file(w.entry, at + '.entry', MAX_COMPONENT_BYTES); placements(w.placements, at + '.placements');
    if (w.name != null && !str(w.name, 80)) e.push(at + '.name must be a short text');
    if (w.size != null) { if (!isObj(w.size)) e.push(at + '.size must be { w, h }'); else { keys(w.size, SIZE, at + '.size'); for (const k of SIZE) if (!(Number.isInteger(w.size[k]) && w.size[k] >= 200 && w.size[k] <= 4000)) e.push(at + '.size.' + k + ' must be 200..4000'); } }
  });
  commands.forEach((c, i) => {
    const at = 'commands[' + i + ']'; if (!isObj(c)) { e.push(at + ' must be an object'); return; }
    keys(c, COMMAND, at); if (!COMMAND_KINDS.includes(c.kind)) e.push(at + '.kind must be one of ' + COMMAND_KINDS.join(', '));
    file(c.file, at + '.file', MAX_COMPONENT_BYTES); placements(c.placements, at + '.placements');
    if (c.kind !== 'js' && Array.isArray(c.placements) && c.placements.some(p => isObj(p) && p.run === 'server')) e.push(at + ': only a JS command runs on the server');
  });
  engine.forEach((r, i) => {
    const at = 'engine[' + i + ']'; if (!isObj(r)) { e.push(at + ' must be an object'); return; }
    keys(r, ENGINE, at); if (!ENGINE_POINTS.includes(r.point)) e.push(at + '.point must be one of ' + ENGINE_POINTS.join(', '));
    file(r.file, at + '.file', MAX_COMPONENT_BYTES);
    if (typeof r.file === 'string' && /\.wasm$/i.test(r.file) && r.point !== 'priority.rule') e.push(at + ': a .wasm rule is a priority.rule only');
  });
  const cmdIds = new Set(commands.filter(isObj).map(c => c.id));
  tools.forEach((t, i) => {
    const at = 'agentTools[' + i + ']'; if (!isObj(t)) { e.push(at + ' must be an object'); return; }
    keys(t, TOOL, at); if (!TIERS.includes(t.tier)) e.push(at + '.tier must be one of ' + TIERS.join(', '));
    if (!cmdIds.has(t.command)) e.push(at + '.command must name one of the commands of this manifest');
  });
  help.forEach((h, i) => { const at = 'help[' + i + ']'; if (!isObj(h)) { e.push(at + ' must be an object'); return; } keys(h, HELP, at); if (!ID_RE.test(h.topic || '')) e.push(at + '.topic must be an id'); file(h.file, at + '.file', MAX_FILE_BYTES); });
  if (m.assets != null) {
    if (!isObj(m.assets)) e.push('assets must be an object');
    else { keys(m.assets, ASSET_KINDS, 'assets'); for (const k of ASSET_KINDS) list(m.assets[k], 'assets.' + k).forEach((p, i) => file(p, 'assets.' + k + '[' + i + ']', MAX_FILE_BYTES)); }
  }
  if (m.locales != null) {
    if (!isObj(m.locales)) e.push('locales must be an object');
    else for (const [lang, p] of Object.entries(m.locales)) { if (!LOCALE_RE.test(lang)) e.push('locales: "' + lang + '" is not a locale code like en or pt-BR'); file(p, 'locales.' + lang, MAX_FILE_BYTES); }
  }

  if (m.contributes != null) contributesErrors(m.contributes, commands, windows, e);

  // scopes: known, no duplicates, and needed by some content of the package
  const scopes = list(m.scopes, 'scopes');
  const reach = new Set();
  if (windows.length || commands.some(c => isObj(c) && c.kind === 'js')) SCOPES.forEach(s => reach.add(s));
  if (commands.some(c => isObj(c) && c.kind === 'spider-script')) SPIDER_SCRIPT_SCOPES.forEach(s => reach.add(s));
  const seenScope = new Set();
  const serverRun = commands.some(c => isObj(c) && serverRunOf(c));
  for (const s of scopes) {
    if (!SCOPES.includes(s) && !isConnectorScope(s)) { e.push('unknown scope "' + s + '"'); continue; }
    if (seenScope.has(s)) { e.push('duplicate scope "' + s + '"'); continue; }
    seenScope.add(s);
    if (isConnectorScope(s)) { if (!serverRun) e.push('scope "' + s + '" is not needed: only a JS command placed on routine.cadence with run "server" can call a connector'); continue; }
    if (RESERVED_SCOPES.includes(s)) e.push('scope "' + s + '" is reserved: no sol.* method uses it yet');
    else if (!reach.has(s)) e.push('scope "' + s + '" is not needed: no window, JS command or Spider-script command of this package can use it');
  }

  if (files) {
    let total = 0;
    for (const [p, b] of Object.entries(files)) total += (b && b.length) || 0;
    if (total > MAX_PACKAGE_BYTES) e.push('the package is over ' + MAX_PACKAGE_BYTES / 1048576 + ' MB unpacked');
    for (const [p, cap] of used) {
      const b = Object.prototype.hasOwnProperty.call(files, p) ? files[p] : null;
      if (!b) e.push(p + ' is named in the manifest but not in the package');
      else if (b.length > cap) e.push(p + ' is over ' + (cap / 1048576) + ' MB');
    }
  }
  return { ok: e.length === 0, errors: e };
}
