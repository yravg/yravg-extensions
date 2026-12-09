// People & Access, Feedback inbox and Sign-in: rules, panel model, and the real click flows of the shared views
// (driven through a fake React and a fake server). Also: cases file current, no app names or private data in neutral code.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import * as R from '../access/rules.js';
import * as M from '../access/panel-model.js';
import { noteProblem, agentPrompt, rowMeta } from '../feedback/rules.js';
import { referenceAdapter, makeParts, SCREENS } from '../adapters/reference-access-feedback.js';
import { createFakeReact, byId, byIdPrefix, buttons, text, fire } from './lib/fake-react.mjs';

let pass = 0;
let fail = 0;
async function t(name, fn) {
  try { await fn(); pass++; } catch (e) { fail++; console.error('FAIL', name, '\n ', e && e.stack ? e.stack.split('\n').slice(0, 9).join('\n  ') : e); }
}

// ---- fake server -------------------------------------------------------------------------------------------------
function fakeServer() {
  const s = {
    calls: [],
    users: [{ id: 'ana', name: 'Ana', emails: ['ana@example.test'], access: 'admin', projects: ['*'], disabled: false, ai_providers: [], ai_models: [], hidden: [] }],
    log: [{ t: '2026-12-09 10:00:00', who: 'ana', method: 'GET', path: '/api/projects', status: 200, client: '10.0.0.1' }],
    fb: [
      { id: 'FB-20261209-100002-ab02', status: 'open', summary: 'Second', screen: 'X1', author: 'bo', created: '2026-12-09T10:00:02+07:00', items: 0 },
      { id: 'FB-20261209-100001-ab01', status: 'fixed', summary: 'First', screen: 'X2', author: 'ana', created: '2026-12-09T10:00:01+07:00', items: 2 },
    ],
    n: 0,
  };
  const res = (status, body, ct = 'application/json') => ({
    ok: status < 400, status, headers: { get: () => ct },
    json: async () => (typeof body === 'string' ? JSON.parse(body) : body), text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  });
  s.fetch = async (url, opts = {}) => {
    const method = opts.method || 'GET';
    const body = opts.body ? JSON.parse(opts.body) : undefined;
    s.calls.push({ url, method, body });
    const u = new URL(url, 'http://x');
    const p = u.pathname;
    if (p === '/api/admin/users' && method === 'GET') return res(200, { users: s.users, me: 'ana' });
    if (p === '/api/admin/parts') return res(200, { parts: [{ id: 'money', label: 'Money' }], presets: [{ id: 'buyer', label: 'Buyer', access: 'member', hidden: ['money'] }] });
    if (p === '/api/admin/users' && method === 'POST') {
      s.users.push({ id: body.id, name: body.name, emails: body.emails, access: body.access, projects: body.projects, disabled: false, ai_providers: [], ai_models: [], hidden: body.hidden });
      return res(200, { ok: true, passcode: 'newpass23456', users: s.users });
    }
    const m = p.match(/^\/api\/admin\/users\/([^/]+)(\/reset)?$/);
    if (p === '/api/admin/users/credentials') return res(200, { url: 'https://example.invalid/', credentials: s.users.map(x => ({ ...x, passcode: x.id === 'ana' ? 'anapass23456' : null })) });
    if (m && m[2]) return res(200, { ok: true, passcode: 'reset2345678', users: s.users });
    if (m && method === 'PATCH') { const x = s.users.find(y => y.id === m[1]); Object.assign(x, body); return res(200, { ok: true, passcode: null, users: s.users }); }
    if (m && method === 'DELETE') { s.users = s.users.filter(y => y.id !== m[1]); return res(200, { ok: true, passcode: null, users: s.users }); }
    if (p === '/api/admin/log') return res(200, { lines: s.log });
    if (p === '/api/feedback' && method === 'GET') {
      const st = u.searchParams.get('status');
      const counts = { open: 0, in_progress: 0, fixed: 0, wont_fix: 0 };
      s.fb.forEach(x => { counts[x.status]++; });
      return res(200, { items: s.fb.filter(x => !st || x.status === st), counts });
    }
    const f = p.match(/^\/api\/feedback\/(FB-[^/]+)(\/md)?$/);
    if (f && f[2]) return res(200, '# Design Feedback\n\n**Feedback:** ' + f[1], 'text/markdown');
    if (f && method === 'PATCH') { const x = s.fb.find(y => y.id === f[1]); x.status = body.status; return res(200, x); }
    if (p === '/api/share/login') {
      return body.passcode === 'goodpass2345' ? res(200, { role: 'member', user: { id: 'bo' } }) : res(401, { detail: 'Wrong e-mail or passcode.', share_login: true });
    }
    if (p === '/api/share/logout') return res(200, {});
    return res(404, { detail: 'not found' });
  };
  return s;
}

function adapterFor(session, server, extra = {}) {
  const copied = [];
  const store = new Map();
  const a = referenceAdapter({
    session, fetchImpl: server.fetch, copyText: async (x) => { copied.push(x); },
    storage: { get: k => store.get(k) ?? null, set: (k, v) => store.set(k, v) },
    projects: async () => [{ id: 'p1', label: 'Project One' }, { id: 'p2', label: 'Project Two' }],
    ...extra,
  });
  return { a, copied, store };
}

const OWNER = { enabled: true, local: true, role: 'owner', user: null };
const MEMBER = { enabled: true, local: false, role: 'member', user: { id: 'bo', access: 'member' } };
const GUEST = { enabled: true, local: false, role: 'guest', user: null };

// ---- rules -------------------------------------------------------------------------------------------------------
await t('session status helpers', () => {
  assert.equal(R.needsLogin({ enabled: true, local: false, role: null }), true);
  assert.equal(R.needsLogin({ enabled: true, local: true, role: null }), false);
  assert.equal(R.needsLogin({ enabled: false }), false);
  assert.equal(R.isAdmin({ enabled: false }), true);
  assert.equal(R.isAdmin(OWNER), true);
  assert.equal(R.isAdmin({ enabled: true, role: 'admin' }), true);
  assert.equal(R.isAdmin(MEMBER), false);
  assert.equal(R.isAdmin(GUEST), false);
  assert.equal(R.isAdmin(null), false);
  assert.equal(R.isGuest(GUEST), true);
  assert.equal(R.whoLabel({ enabled: true, user: { name: 'Ana', access: 'admin' } }), 'Ana · admin');
  assert.equal(R.whoLabel(GUEST), 'Guest · view only');
  assert.equal(R.whoLabel({ enabled: true, local: true }, { local: 'This server' }), 'This server · owner');
  assert.equal(R.whoLabel({ enabled: false }), '');
});

await t('ids, e-mails, widths, copy texts', () => {
  assert.equal(R.slug('Ana.Lee@x.test'), 'ana-lee');
  assert.deepEqual(R.splitEmails('a@x, b@y; c@z  d@w'), ['a@x', 'b@y', 'c@z', 'd@w']);
  assert.equal(R.clampSideWidth(9999, 800), 540);
  assert.equal(R.clampSideWidth('x', 0), R.SIDE_DEFAULT_WIDTH);
  assert.equal(R.clampSideWidth(10, 0), R.SIDE_MIN_WIDTH);
  const c = R.formatCredentialsCopy([{ id: 'ana', name: 'Ana', emails: ['a@x'], access: 'admin', passcode: 'p' }, { id: 'bo', emails: ['b@x'] }], 'https://e.invalid/', 'Example');
  assert.match(c, /^Example: https:\/\/e\.invalid\/\n\nName: Ana \(admin\)\nE-mail: a@x\nPasscode: p\n\nName: bo\nE-mail: b@x\nPasscode: \(not saved/);
  assert.equal(R.formatCredentialsCopy([], 'u', 'A'), '');
  assert.equal(R.inviteText('Example', 'https://e.invalid/', ''), '');
  assert.match(R.inviteText('Example', 'https://e.invalid/', 'abc'), /Passcode: abc$/);
});

await t('feedback helpers', () => {
  assert.equal(noteProblem({ markdown: ' ' }), 'markdown is required');
  assert.equal(noteProblem({ markdown: 'x', items: 'no' }), 'items must be a list');
  assert.equal(noteProblem({ markdown: 'x', items: new Array(31).fill(1) }), 'more than 30 items');
  assert.equal(noteProblem({ markdown: 'x', meta: { console: new Array(51).fill('e') } }), 'more than 50 console lines');
  assert.equal(noteProblem({ markdown: 'x'.repeat(256 * 1024 + 1) }), 'markdown is over 256 KB');
  assert.equal(noteProblem({ markdown: 'ok' }), '');
  const p = agentPrompt('FB-1', 'http://127.0.0.1:9', { app: 'Example', repo: 'github.com/o/a', handoff: 'docs/fb.md', cli: 'fb' });
  assert.match(p, /^Fix Example feedback FB-1\.\nRepo github\.com\/o\/a .*docs\/fb\.md\.\nGet the note: fb show FB-1 {3}\(or curl http:\/\/127\.0\.0\.1:9\/api\/feedback\/FB-1\/md\)/);
  assert.equal(rowMeta({ screen: 'X1', author: 'a', created: '2026-12-09T10:00:02+07:00', items: 2 }), 'X1 · a · 2026-12-09 10:00 · 2 item(s)');
});

// ---- panel model -------------------------------------------------------------------------------------------------
await t('panel model: save body, toggles, texts', () => {
  const f = { ...M.BLANK, name: ' Bo ', emails: 'bo@x, b2@x', access: 'member', projects: ['p1'], hidden: ['money'], ai_providers: ['cloud'] };
  assert.deepEqual(M.saveBody(f), { name: 'Bo', emails: ['bo@x', 'b2@x'], access: 'member', projects: ['p1'], ai_providers: ['cloud'], ai_models: [], hidden: ['money'] });
  assert.deepEqual(M.saveBody({ ...f, access: 'admin' }).hidden, []);
  assert.deepEqual(M.saveBody({ ...f, access: 'admin' }).ai_providers, []);
  assert.deepEqual(M.saveBody({ ...f, access: 'top' }).projects, ['*']);
  assert.deepEqual(M.saveBody({ ...f, projects: ['*'] }).projects, ['*']);
  assert.equal(M.newId({ id: '' }, { emails: ['Bo.X@y'], name: '' }), 'bo-x');
  assert.deepEqual(M.toggleProject({ projects: ['*'] }, 'p1').projects, ['p1']);
  assert.deepEqual(M.toggleProject({ projects: ['p1'] }, 'p1').projects, []);
  assert.deepEqual(M.toggleHidden({ hidden: ['money@p1', 'money@p2'] }, 'money').hidden, ['money']);
  assert.deepEqual(M.toggleHidden({ hidden: ['money'] }, 'money').hidden, []);
  assert.deepEqual(M.applyPreset({ ...M.BLANK, access: 'top' }, [{ id: 'buyer', access: 'member', hidden: ['money'] }], 'buyer'), { ...M.BLANK, preset: 'buyer', access: 'member', hidden: ['money'] });
  assert.deepEqual(M.toggleAiProvider({ ai_providers: [] }, 'cloud', 'local').ai_providers, ['local', 'cloud']);
  assert.deepEqual(M.toggleAiProvider({ ai_providers: ['local', 'cloud'] }, 'cloud', 'local').ai_providers, ['local']);
  assert.deepEqual(M.modelChoices({ ai_providers: [], ai_models: ['old'] }, { local: ['m1', { id: 'm2', short: 'M2' }] }, 'local').map(m => m.label), ['m1', 'M2', 'old']);
  assert.equal(M.projText({ access: 'member', projects: ['p1'] }, { p1: 'One' }), 'One');
  assert.equal(M.projText({ access: 'top', projects: [] }), 'All projects');
  assert.equal(M.projText({ access: 'member', projects: [] }), 'None');
  assert.equal(M.aiText({ access: 'member', ai_providers: [], ai_models: ['a', 'b'] }, {}, 'Local'), 'Local (2 models)');
  assert.equal(M.aiText({ access: 'admin' }), 'All');
  assert.equal(M.hiddenText({ access: 'member', hidden: ['money@p1'] }, { money: 'Money' }, { p1: 'One' }), 'Money (One)');
  assert.deepEqual(M.removeStep('', 'bo'), { confirm: false, armed: 'bo', msg: 'Click Remove again to remove bo.' });
  assert.deepEqual(M.removeStep('bo', 'bo'), { confirm: true, armed: '' });
});

// ---- People & Access view ----------------------------------------------------------------------------------------
await t('People & Access: member and guest see one line, no buttons, no admin calls', async () => {
  for (const st of [MEMBER, GUEST, null]) {
    const srv = fakeServer();
    const f = createFakeReact();
    const { PeopleAccessPanel } = makeParts(f.React);
    const { a } = adapterFor(st, srv);
    const tree = await f.render(PeopleAccessPanel, { adapter: a });
    assert.ok(byId(tree, 'pa-not-admin'));
    assert.equal(buttons(tree).length, 0, 'no edit buttons');
    assert.equal(srv.calls.length, 0, 'never calls the admin API');
  }
});

await t('People & Access: admin flow add -> passcode once -> invite -> reset -> disable -> remove (2 clicks) -> log', async () => {
  const srv = fakeServer();
  const f = createFakeReact();
  const { PeopleAccessPanel } = makeParts(f.React);
  const { a, copied, store } = adapterFor(OWNER, srv);
  const P = { adapter: a };
  let tree = await f.render(PeopleAccessPanel, P);
  assert.equal(byIdPrefix(tree, 'pa-row').length, 1);
  assert.equal(text(byId(tree, 'pa-tab-people')), 'People 1');
  assert.equal(byId(tree, 'pa-tab-people').props['aria-pressed'], 'true');
  assert.equal(byId(tree, 'pa-copy-selected').props.disabled, true, 'Copy selected waits for a tick');
  fire(tree, 'pa-add', 'onClick');
  tree = await f.render(PeopleAccessPanel, P);
  assert.ok(byId(tree, 'pa-form'));
  fire(tree, 'pa-preset', 'onChange', { target: { value: 'buyer' } });
  fire(tree, 'pa-name', 'onChange', { target: { value: 'Bo Buyer' } });
  fire(tree, 'pa-emails', 'onChange', { target: { value: 'Bo@x.test' } });
  tree = await f.render(PeopleAccessPanel, P);
  assert.equal(byId(tree, 'pa-access').props.value, 'member', 'preset set access');
  assert.equal(byId(tree, 'pa-hide-money').props.checked, true, 'preset ticked the hidden part');
  fire(tree, 'pa-proj-p1', 'onChange');
  tree = await f.render(PeopleAccessPanel, P);
  await fire(tree, 'pa-save', 'onClick');
  tree = await f.render(PeopleAccessPanel, P);
  const post = srv.calls.find(c => c.method === 'POST' && c.url === '/api/admin/users');
  assert.deepEqual(post.body, { name: 'Bo Buyer', emails: ['Bo@x.test'], access: 'member', projects: ['p1'], ai_providers: [], ai_models: [], hidden: ['money'], id: 'bo', preset: 'buyer' });
  assert.equal(text(byId(tree, 'pa-pass')), 'newpass23456');
  assert.match(text(byId(tree, 'pa-msg')), /^Added bo\./);
  await fire(tree, 'pa-copy-invite', 'onClick');
  assert.match(copied.at(-1), /^Example: https:\/\/example\.invalid\/\nE-mail: .*\nPasscode: newpass23456$/);
  fire(tree, 'pa-close', 'onClick');
  tree = await f.render(PeopleAccessPanel, P);
  assert.equal(byId(tree, 'pa-pass-box'), null, 'passcode gone after Close: shown once');
  fire(tree, 'pa-edit-bo', 'onClick');
  tree = await f.render(PeopleAccessPanel, P);
  await fire(tree, 'pa-reset', 'onClick');
  tree = await f.render(PeopleAccessPanel, P);
  assert.equal(text(byId(tree, 'pa-pass')), 'reset2345678');
  await fire(tree, 'pa-able', 'onClick');
  tree = await f.render(PeopleAccessPanel, P);
  assert.deepEqual(srv.calls.filter(c => c.method === 'PATCH').at(-1).body, { disabled: true });
  assert.equal(text(byId(tree, 'pa-able')), 'Enable');
  fire(tree, 'pa-remove', 'onClick');
  tree = await f.render(PeopleAccessPanel, P);
  assert.equal(srv.calls.filter(c => c.method === 'DELETE').length, 0, 'first Remove only arms');
  assert.equal(text(byId(tree, 'pa-remove')), 'Remove: click to confirm');
  await fire(tree, 'pa-remove', 'onClick');
  tree = await f.render(PeopleAccessPanel, P);
  assert.equal(srv.calls.filter(c => c.method === 'DELETE').length, 1);
  assert.equal(byIdPrefix(tree, 'pa-row').length, 1);
  fire(tree, 'pa-sel-ana', 'onChange');
  tree = await f.render(PeopleAccessPanel, P);
  assert.equal(byId(tree, 'pa-copy-selected').props.disabled, false);
  await fire(tree, 'pa-copy-selected', 'onClick');
  assert.ok(srv.calls.some(c => c.url === '/api/admin/users/credentials?ids=ana'));
  assert.match(copied.at(-1), /Passcode: anapass23456/);
  // Right pane grip: keyboard resize is kept per viewer.
  const w0 = byId(tree, 'pa-side').props.style.width;
  fire(tree, 'pa-grip', 'onKeyDown', { key: 'ArrowLeft' });
  tree = await f.render(PeopleAccessPanel, P);
  assert.equal(parseInt(byId(tree, 'pa-side').props.style.width, 10), parseInt(w0, 10) + 24);
  assert.equal(store.get('example.access.sideWidth'), String(parseInt(w0, 10) + 24));
  fire(tree, 'pa-side-collapse', 'onClick');
  tree = await f.render(PeopleAccessPanel, P);
  assert.ok(byId(tree, 'pa-side-toggle') && !byId(tree, 'pa-side'));
  assert.equal(store.get('example.access.sideCollapsed'), '1');
  fire(tree, 'pa-tab-log', 'onClick');
  tree = await f.render(PeopleAccessPanel, P);
  assert.ok(srv.calls.some(c => c.url === '/api/admin/log?limit=300'));
  assert.match(text(byId(tree, 'pa-log')), /GET \/api\/projects/);
  const all = JSON.stringify(srv.calls);
  assert.ok(!/passcode"\s*:\s*"/.test(all), 'the browser never sends a passcode to the admin API');
});

await t('People & Access: server refusal shows the error line', async () => {
  const srv = fakeServer();
  const inner = srv.fetch;
  srv.fetch = async (u, o) => (u === '/api/admin/users' && (!o || !o.method || o.method === 'GET')
    ? { ok: false, status: 403, headers: { get: () => 'application/json' }, json: async () => ({ detail: 'Only the admin can open People & Access.' }) }
    : inner(u, o));
  const f = createFakeReact();
  const { PeopleAccessPanel } = makeParts(f.React);
  const { a } = adapterFor({ enabled: true, local: false, role: 'admin', user: { id: 'x', access: 'admin' } }, srv);
  const tree = await f.render(PeopleAccessPanel, { adapter: a });
  assert.equal(text(byId(tree, 'pa-err')), 'Only the admin can open People & Access.');
});

// ---- Feedback inbox view -----------------------------------------------------------------------------------------
await t('Feedback inbox: guest sees one line, no buttons, no inbox calls', async () => {
  const srv = fakeServer();
  const f = createFakeReact();
  const { FeedbackInbox } = makeParts(f.React);
  const { a } = adapterFor(GUEST, srv);
  const tree = await f.render(FeedbackInbox, { adapter: a });
  assert.ok(byId(tree, 'fb-guest'));
  assert.equal(buttons(tree).length, 0);
  assert.equal(srv.calls.length, 0);
});

await t('Feedback inbox: filter chips, open, copy, mark fixed with commit', async () => {
  const srv = fakeServer();
  const f = createFakeReact();
  const { FeedbackInbox } = makeParts(f.React);
  const { a, copied } = adapterFor(OWNER, srv);
  const P = { adapter: a };
  let tree = await f.render(FeedbackInbox, P);
  assert.equal(srv.calls[0].url, '/api/feedback?status=open', 'starts on Open');
  assert.equal(byIdPrefix(tree, 'fb-row').length, 1);
  assert.equal(text(byId(tree, 'fb-filter-open')), 'Open 1');
  assert.equal(text(byId(tree, 'fb-filter-fixed')), 'Fixed 1');
  fire(tree, 'fb-filter-all', 'onClick');
  tree = await f.render(FeedbackInbox, P);
  assert.equal(byIdPrefix(tree, 'fb-row').length, 2);
  assert.equal(byId(tree, 'fb-filter-all').props['aria-pressed'], 'true');
  await fire(tree, 'fb-open-FB-20261209-100002-ab02', 'onClick');
  tree = await f.render(FeedbackInbox, P);
  assert.match(text(byId(tree, 'fb-md')), /Feedback:\*\* FB-20261209-100002-ab02/);
  await fire(tree, 'fb-copy-prompt', 'onClick');
  assert.match(copied.at(-1), /^Fix Example feedback FB-20261209-100002-ab02\./);
  fire(tree, 'fb-note', 'onChange', { target: { value: 'done' } });
  fire(tree, 'fb-commit', 'onChange', { target: { value: ' abc1234 ' } });
  tree = await f.render(FeedbackInbox, P);
  await fire(tree, 'fb-set-fixed', 'onClick');
  tree = await f.render(FeedbackInbox, P);
  assert.deepEqual(srv.calls.find(c => c.method === 'PATCH').body, { status: 'fixed', note: 'done', commit: 'abc1234', by: 'owner' });
  assert.equal(text(byId(tree, 'fb-msg')), 'Marked Fixed.');
});

await t('Feedback inbox: no triage rights = no Mark buttons', async () => {
  const srv = fakeServer();
  const f = createFakeReact();
  const { FeedbackInbox } = makeParts(f.React);
  const { a } = adapterFor(MEMBER, srv);
  a.canTriage = () => false;
  let tree = await f.render(FeedbackInbox, { adapter: a });
  await fire(tree, 'fb-open-FB-20261209-100002-ab02', 'onClick');
  tree = await f.render(FeedbackInbox, { adapter: a });
  assert.equal(byIdPrefix(tree, 'fb-set-').length, 0);
  assert.ok(byId(tree, 'fb-copy-note'));
});

// ---- Sign-in -----------------------------------------------------------------------------------------------------
await t('Sign-in page and user chip', async () => {
  const srv = fakeServer();
  const f = createFakeReact();
  const { SignInPage, UserChip } = makeParts(f.React);
  const { a } = adapterFor(null, srv);
  let got = null;
  const P = { adapter: a, onSignedIn: st => { got = st; } };
  let tree = await f.render(SignInPage, P);
  assert.equal(byId(tree, 'sign-in-pass').props.type, 'password');
  const form = tree.props.children[0];
  await form.props.onSubmit({ preventDefault() {} });
  tree = await f.render(SignInPage, P);
  assert.equal(text(byId(tree, 'sign-in-err')), 'Enter your e-mail and passcode.');
  fire(tree, 'sign-in-email', 'onChange', { target: { value: 'bo@x.test' } });
  fire(tree, 'sign-in-pass', 'onChange', { target: { value: 'wrong' } });
  tree = await f.render(SignInPage, P);
  await tree.props.children[0].props.onSubmit({ preventDefault() {} });
  tree = await f.render(SignInPage, P);
  assert.equal(text(byId(tree, 'sign-in-err')), 'Wrong e-mail or passcode.');
  fire(tree, 'sign-in-pass', 'onChange', { target: { value: 'goodpass2345' } });
  tree = await f.render(SignInPage, P);
  await tree.props.children[0].props.onSubmit({ preventDefault() {} });
  tree = await f.render(SignInPage, P);
  assert.equal(got.role, 'member');
  assert.equal(byId(tree, 'sign-in-pass').props.value, '', 'passcode cleared after sign-in');
  const f2 = createFakeReact();
  const parts2 = makeParts(f2.React);
  const chip = await f2.render(parts2.UserChip, { adapter: a, status: { enabled: true, local: false, user: { name: 'Bo', access: 'member' } } });
  assert.equal(text(chip).startsWith('Bo · member'), true);
  assert.ok(byId(chip, 'user-chip-out'));
  const local = await createFakeReact().render(makeParts(createFakeReact().React).UserChip, { adapter: a, status: { enabled: false } });
  assert.equal(local, null);
  void UserChip;
});

// ---- repo guards -------------------------------------------------------------------------------------------------
await t('cases/access-feedback-cases.json is current', () => {
  const f = new URL('../../cases/access-feedback-cases.json', import.meta.url);
  const before = readFileSync(f, 'utf8');
  execFileSync(process.execPath, [new URL('./gen-access-feedback-cases.mjs', import.meta.url).pathname], { stdio: 'pipe' });
  assert.equal(readFileSync(f, 'utf8'), before, 'stale: regenerate with node js/tests/gen-access-feedback-cases.mjs and commit');
});

await t('no app names, hosts or private data in neutral code (comments may name the source app)', () => {
  const root = new URL('../../', import.meta.url).pathname;
  const dirs = ['js/access', 'js/feedback', 'js/ui', 'crates/yravg-access-core/src', 'crates/yravg-feedback-core/src'];
  const bad = /clausarium|solvarium|hermes|tail[0-9a-f]+\.ts\.net|ts\.net|bun[34]|z1[de]|pttep|ricod|enrico|@gmail/i;
  const hits = [];
  for (const d of dirs) {
    for (const name of readdirSync(join(root, d))) {
      const p = join(root, d, name);
      if (statSync(p).isDirectory()) continue;
      readFileSync(p, 'utf8').split('\n').forEach((line, n) => {
        const code = line.trim();
        if (code.startsWith('//') || code.startsWith('*') || code.startsWith('/*')) return;
        if (bad.test(code)) hits.push(d + '/' + name + ':' + (n + 1) + ' ' + code.slice(0, 80));
      });
    }
  }
  assert.deepEqual(hits, []);
  assert.equal(SCREENS.access.number, 'X110', 'screen numbers live in the adapter');
});

await t('CSS uses tokens only: no raw hex, no px font sizes', () => {
  const css = readFileSync(new URL('../ui/access-feedback.css', import.meta.url), 'utf8');
  assert.equal(/#[0-9a-f]{3,8}\b/i.test(css), false);
  assert.equal(/font-size:\s*\d+px/.test(css), false);
});

console.log(`access-feedback: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
