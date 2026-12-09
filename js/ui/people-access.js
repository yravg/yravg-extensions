// People & Access panel (app-neutral view). The app passes its React and an adapter (see
// js/adapters/reference-access-feedback.js and docs/adopt-access-and-feedback.md); no JSX, no build step, no React
// dependency in this repo. Behaviour moved from Clausarium's People & Access screen (owner 02-Dec / 07-Dec-2026):
//   - admin only: anyone else sees one line saying so, and no buttons; the panel never calls the admin API for them;
//   - Segmented control: People <n> | Access log | the app's extra tabs;
//   - People table (Select all checkbox, row checkbox, Open button, never double-click only);
//   - Right pane (person form): resizable with a grip (pointer + ArrowLeft/ArrowRight/Home), collapsible, width kept
//     per viewer through the adapter's storage;
//   - Add person / Save / New passcode / Disable-Enable / Remove (second click confirms, no browser dialog);
//   - passcode box: the new passcode once, with Copy passcode and Copy invitation;
//   - Copy selected / Copy all: login lines from /users/credentials (passcode only where the app keeps an admin copy);
//   - Access log: newest first, filter by person.
// Class names start with `yx-`; colours and sizes come from the CSS variables in js/ui/access-feedback.css.
import {
  clampSideWidth, formatCredentialsCopy, inviteText, isAdmin, logLimit, SIDE_DEFAULT_WIDTH,
} from '../access/rules.js';
import {
  BLANK, DEFAULT_ACCESS_LABELS, aiText, allProjects, applyPreset, formFromUser, hiddenText, modelChoices, newId,
  projText, removeStep, saveBody, setAllProjects, toggleAiModel, toggleAiProvider, toggleHidden, toggleProject,
} from '../access/panel-model.js';
import { adminClient } from '../access/client.js';

export const NOT_ADMIN_TEXT = 'Only the admin can open People & Access.';

function readStore(adapter, key, fallback) {
  try {
    const v = adapter.storage && adapter.storage.get(key);
    return v == null ? fallback : v;
  } catch { return fallback; }
}
function writeStore(adapter, key, value) {
  try { if (adapter.storage) adapter.storage.set(key, value); } catch { /* per-viewer convenience only */ }
}

export function makePeopleAccessPanel(React) {
  const h = React.createElement;
  const { useState, useEffect, useCallback, useMemo, useRef } = React;

  return function PeopleAccessPanel({ adapter }) {
    const admin = isAdmin(adapter.session);
    const api = useMemo(() => adapter.adminApi || adminClient({ fetchImpl: adapter.fetchImpl, routes: adapter.routes }), [adapter]);
    const keys = adapter.storageKeys || { sideWidth: 'yx.access.sideWidth', sideCollapsed: 'yx.access.sideCollapsed' };
    const labels = adapter.accessLabels || DEFAULT_ACCESS_LABELS;
    const ai = adapter.ai || null; // {localId, localLabel, providers(), models()} or null = no AI section
    const extraTabs = adapter.extraTabs || [];
    const [tab, setTab] = useState('people');
    const [users, setUsers] = useState([]);
    const [projects, setProjects] = useState([]);
    const [providers, setProviders] = useState([]);
    const [modelsMap, setModelsMap] = useState({});
    const [catalog, setCatalog] = useState({ parts: [], presets: [] });
    const [err, setErr] = useState('');
    const [msg, setMsg] = useState('');
    const [sel, setSel] = useState(null); // id being edited, '' = new person, null = none
    const [form, setForm] = useState(BLANK);
    const [pass, setPass] = useState(null); // {id, passcode}, shown once
    const [armed, setArmed] = useState('');
    const [checked, setChecked] = useState([]);
    const [log, setLog] = useState([]);
    const [logWho, setLogWho] = useState('');
    const [sideWidth, setSideWidth] = useState(() => clampSideWidth(readStore(adapter, keys.sideWidth, SIDE_DEFAULT_WIDTH)));
    const [collapsed, setCollapsed] = useState(() => String(readStore(adapter, keys.sideCollapsed, '0')) === '1');
    const splitRef = useRef(null);

    useEffect(() => { writeStore(adapter, keys.sideWidth, String(sideWidth)); }, [sideWidth]);
    useEffect(() => { writeStore(adapter, keys.sideCollapsed, collapsed ? '1' : '0'); }, [collapsed]);

    const load = useCallback(async () => {
      if (!admin) return;
      setErr('');
      try { setUsers((await api.users()).users || []); } catch (e) { setErr(String(e.message || e)); }
    }, [admin, api]);
    useEffect(() => { load(); }, [load]);
    useEffect(() => {
      if (!admin) return;
      api.parts().then(d => setCatalog({ parts: d.parts || [], presets: d.presets || [] })).catch(() => {});
      Promise.resolve(adapter.projects ? adapter.projects() : []).then(p => setProjects(p || [])).catch(() => {});
      if (ai) {
        Promise.resolve(ai.providers ? ai.providers() : []).then(p => setProviders(p || [])).catch(() => {});
        Promise.resolve(ai.models ? ai.models() : {}).then(m => setModelsMap(m || {})).catch(() => {});
      }
    }, [admin]);
    const loadLog = useCallback(async () => {
      try { setLog((await api.log(logLimit(300), logWho)).lines || []); } catch (e) { setErr(String(e.message || e)); }
    }, [api, logWho]);
    useEffect(() => { if (admin && tab === 'log') loadLog(); }, [admin, tab, loadLog]);

    const label = useMemo(() => Object.fromEntries(projects.map(p => [p.id, p.label])), [projects]);
    const provLabel = useMemo(() => Object.fromEntries(providers.map(p => [p.id, p.label])), [providers]);
    const partLabel = useMemo(() => Object.fromEntries(catalog.parts.map(p => [p.id, p.label])), [catalog.parts]);

    if (!admin) {
      return h('div', { className: 'yx-pa', 'data-testid': 'people-access' },
        h('p', { className: 'yx-note', role: 'status', 'data-testid': 'pa-not-admin' }, NOT_ADMIN_TEXT));
    }

    const edit = (u) => {
      setSel(u ? u.id : ''); setPass(null); setMsg(''); setArmed(''); setCollapsed(false);
      setForm(formFromUser(u));
    };
    const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
    const run = async (fn, okText) => {
      setErr(''); setMsg('');
      try {
        const d = await fn();
        if (d.users) setUsers(d.users);
        setMsg(okText);
        return d;
      } catch (e) { setErr(String(e.message || e)); return null; }
    };
    const save = async () => {
      const body = saveBody(form);
      if (sel === '') {
        const id = newId(form, body);
        const d = await run(() => api.add({ ...body, id, preset: form.preset || undefined }), 'Added ' + id + '. Send them the passcode below.');
        if (d) { setPass({ id, passcode: d.passcode }); setSel(id); setForm(f => ({ ...f, id })); }
      } else {
        await run(() => api.change(sel, body), 'Saved ' + sel + '.');
      }
    };
    const reset = id => run(() => api.reset(id), 'New passcode for ' + id + ': the old one no longer works.')
      .then(d => { if (d) setPass({ id, passcode: d.passcode }); });
    const able = u => run(() => api.change(u.id, { disabled: !u.disabled }), (u.disabled ? 'Enabled ' : 'Disabled ') + u.id + '.');
    const remove = (id) => {
      const step = removeStep(armed, id);
      setArmed(step.armed);
      if (!step.confirm) { setMsg(step.msg); return; }
      run(() => api.remove(id), 'Removed ' + id + '.').then(d => { if (d) { setSel(null); setForm(BLANK); } });
    };
    const copyAccounts = async (ids, what) => {
      setErr(''); setMsg('');
      try {
        const d = await api.credentials(ids);
        const list = Array.isArray(d.credentials) ? d.credentials : [];
        if (!list.length) { setErr('No matching accounts to copy.'); return; }
        await adapter.copyText(formatCredentialsCopy(list, d.url || adapter.url, adapter.appName));
        const missing = list.filter(u => !u.passcode).length;
        setMsg('Copied ' + what + (missing ? ' (' + missing + ' without saved passcode - use New passcode)' : '') + '.');
      } catch (e) { setErr(String(e.message || e)); }
    };
    const toggleChecked = id => setChecked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));
    const allChecked = users.length > 0 && users.every(u => checked.includes(u.id));

    const hostWidth = () => (splitRef.current && splitRef.current.getBoundingClientRect ? splitRef.current.getBoundingClientRect().width : 0);
    const startResize = (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      const startX = e.clientX; const startW = sideWidth; const hostW = hostWidth();
      const onMove = ev => setSideWidth(clampSideWidth(startW + (startX - ev.clientX), hostW));
      const onUp = () => { ['pointermove', 'pointerup', 'pointercancel'].forEach((t, i) => window.removeEventListener(t, i ? onUp : onMove)); };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    };
    const onGripKey = (e) => {
      const hostW = hostWidth();
      if (e.key === 'ArrowLeft') { e.preventDefault(); setSideWidth(w => clampSideWidth(w + 24, hostW)); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); setSideWidth(w => clampSideWidth(w - 24, hostW)); }
      else if (e.key === 'Home') { e.preventDefault(); setSideWidth(clampSideWidth(SIDE_DEFAULT_WIDTH, hostW)); }
    };

    const btn = (props, text) => h('button', { type: 'button', className: 'yx-btn' + (props.primary ? ' primary' : ''), ...props, primary: undefined }, text);
    const tabs = [['people', 'People ' + users.length], ['log', 'Access log'], ...extraTabs.map(t => [t.id, t.label])];
    const localId = ai ? ai.localId : 'local';
    const choices = ai ? modelChoices(form, modelsMap, localId) : [];
    const hiddenProjects = form.access === 'member' && !allProjects(form) ? projects.filter(p => form.projects.includes(p.id)) : projects;

    const bar = h('div', { className: 'yx-bar' },
      h('div', { className: 'yx-seg', role: 'group', 'aria-label': 'People & Access view' },
        tabs.map(([id, text]) => h('button', {
          key: id, type: 'button', className: 'yx-btn' + (tab === id ? ' on' : ''), 'aria-pressed': tab === id ? 'true' : 'false',
          'data-testid': 'pa-tab-' + id, onClick: () => setTab(id),
        }, text))),
      h('span', { className: 'yx-sp' }),
      tab === 'people' ? [
        btn({ key: 'cs', 'data-testid': 'pa-copy-selected', disabled: !checked.length,
          title: checked.length ? 'Copy e-mail and passcode for ' + checked.length + ' selected account(s)' : 'Tick one or more accounts to copy',
          onClick: () => copyAccounts(checked, checked.length + ' selected account' + (checked.length === 1 ? '' : 's')) }, 'Copy selected'),
        btn({ key: 'ca', 'data-testid': 'pa-copy-all', disabled: !users.length, title: users.length ? 'Copy every login' : 'Nobody to copy yet',
          onClick: () => copyAccounts([], 'all accounts') }, 'Copy all'),
        btn({ key: 'add', primary: true, 'data-testid': 'pa-add', onClick: () => edit(null) }, 'Add person'),
      ] : null,
      tab === 'log' ? [
        h('select', { key: 'who', className: 'yx-input', 'aria-label': 'Person', 'data-testid': 'pa-log-who', value: logWho, onChange: e => setLogWho(e.target.value) },
          h('option', { value: '' }, 'Everyone'), users.map(u => h('option', { key: u.id, value: u.id }, u.name || u.id))),
        btn({ key: 'rf', onClick: loadLog, 'data-testid': 'pa-log-refresh' }, 'Refresh'),
      ] : null);

    const status = [
      err ? h('div', { key: 'e', className: 'yx-err', role: 'alert', 'data-testid': 'pa-err' }, err) : null,
      msg ? h('div', { key: 'm', className: 'yx-msg', role: 'status', 'data-testid': 'pa-msg' }, msg) : null,
    ];

    const table = h('table', { className: 'yx-table', 'data-testid': 'pa-table' },
      h('thead', null, h('tr', null,
        h('th', null, h('input', { type: 'checkbox', 'aria-label': 'Select all accounts', 'data-testid': 'pa-sel-all', checked: allChecked,
          onChange: () => setChecked(allChecked ? [] : users.map(u => u.id)) })),
        ['Person', 'Access', 'Projects', ai ? 'AI' : null, catalog.parts.length ? 'Hidden' : null, ''].filter(x => x !== null)
          .map((t, i) => h('th', { key: i }, t)))),
      h('tbody', null, users.map(u => h('tr', { key: u.id, className: (sel === u.id ? 'on' : '') + (u.disabled ? ' off' : ''), 'data-testid': 'pa-row' },
        h('td', null, h('input', { type: 'checkbox', 'aria-label': 'Select ' + u.id, 'data-testid': 'pa-sel-' + u.id,
          checked: checked.includes(u.id), onChange: () => toggleChecked(u.id) })),
        h('td', null, h('b', null, u.name || u.id), h('div', { className: 'yx-sub' }, u.emails.join(', ') + (u.disabled ? ' · disabled' : ''))),
        h('td', null, u.access),
        h('td', null, projText(u, label)),
        ai ? h('td', null, aiText(u, provLabel, ai.localLabel)) : null,
        catalog.parts.length ? h('td', null, hiddenText(u, partLabel, label)) : null,
        h('td', null, btn({ 'data-testid': 'pa-edit-' + u.id, onClick: () => edit(u) }, 'Open'))))));

    const passBox = pass && pass.passcode ? h('div', { className: 'yx-pass', 'data-testid': 'pa-pass-box' },
      h('div', null, 'Passcode for ', h('b', null, pass.id), ' (shown once; it is not stored in clear):'),
      h('code', { 'data-testid': 'pa-pass' }, pass.passcode),
      h('div', { className: 'yx-bar' },
        btn({ 'data-testid': 'pa-copy-pass', onClick: () => adapter.copyText(pass.passcode).then(() => setMsg('Passcode copied.')) }, 'Copy passcode'),
        btn({ 'data-testid': 'pa-copy-invite', onClick: () => adapter.copyText(inviteText(adapter.appName, adapter.url, pass.passcode)).then(() => setMsg('Invitation copied.')) }, 'Copy invitation'))) : null;

    const current = users.find(u => u.id === sel);
    const formPane = sel === null
      ? h('p', { className: 'yx-sub' }, 'Open a person to change their access, or Add person.')
      : h('div', { className: 'yx-form', 'data-testid': 'pa-form' },
        h('h3', null, sel === '' ? 'Add person' : 'Person ' + sel),
        sel === '' ? h('label', { className: 'yx-field' }, 'Id (optional; letters, digits, -)',
          h('input', { className: 'yx-input', 'data-testid': 'pa-id', value: form.id, onChange: e => set('id', e.target.value) })) : null,
        h('label', { className: 'yx-field' }, 'Name and role',
          h('input', { className: 'yx-input', 'data-testid': 'pa-name', placeholder: 'e.g. Project Engineer', value: form.name, onChange: e => set('name', e.target.value) })),
        h('label', { className: 'yx-field' }, 'E-mails (same person; comma between)',
          h('input', { className: 'yx-input', 'data-testid': 'pa-emails', placeholder: 'name@company.com', value: form.emails, onChange: e => set('emails', e.target.value) })),
        catalog.presets.length ? h('label', { className: 'yx-field' }, 'Template',
          h('select', { className: 'yx-input', 'data-testid': 'pa-preset', value: form.preset, onChange: e => setForm(f => applyPreset(f, catalog.presets, e.target.value)) },
            h('option', { value: '' }, 'No template'), catalog.presets.map(p => h('option', { key: p.id, value: p.id }, p.label || p.id)))) : null,
        h('label', { className: 'yx-field' }, 'Access',
          h('select', { className: 'yx-input', 'data-testid': 'pa-access', value: form.access, onChange: e => set('access', e.target.value) },
            ['admin', 'top', 'member'].map(a => h('option', { key: a, value: a }, labels[a] || a)))),
        form.access === 'member' ? h('fieldset', { className: 'yx-box', 'data-testid': 'pa-projects' },
          h('legend', null, 'Projects'),
          h('label', null, h('input', { type: 'checkbox', 'data-testid': 'pa-proj-all', checked: allProjects(form), onChange: e => setForm(f => setAllProjects(f, e.target.checked)) }), ' All projects'),
          allProjects(form) ? null : projects.map(p => h('label', { key: p.id }, h('input', { type: 'checkbox', 'data-testid': 'pa-proj-' + p.id,
            checked: form.projects.includes(p.id), onChange: () => setForm(f => toggleProject(f, p.id)) }), ' ' + p.label))) : null,
        ai && form.access !== 'admin' ? h('fieldset', { className: 'yx-box', 'data-testid': 'pa-ai-box' },
          h('legend', null, 'AI providers'),
          !form.ai_providers.length ? h('div', { className: 'yx-sub', 'data-testid': 'pa-ai-local-only' }, ai.localLabel + ' only') : null,
          [{ id: localId, label: ai.localLabel }, ...providers.filter(p => p.id !== localId)].map(p => h('label', { key: p.id },
            h('input', { type: 'checkbox', 'data-testid': 'pa-ai-prov-' + p.id, checked: (form.ai_providers.length ? form.ai_providers : [localId]).includes(p.id),
              onChange: () => setForm(f => toggleAiProvider(f, p.id, localId)) }), ' ' + p.label)),
          choices.length ? h('div', { 'data-testid': 'pa-ai-models' }, h('div', { className: 'yx-sub' }, form.ai_models.length ? 'AI models' : 'All models on enabled providers'),
            choices.map(m => h('label', { key: m.id }, h('input', { type: 'checkbox', 'data-testid': 'pa-ai-model-' + m.id, checked: form.ai_models.includes(m.id),
              onChange: () => setForm(f => toggleAiModel(f, m.id)) }), ' ' + m.label))) : null) : null,
        ai && form.access === 'admin' ? h('p', { className: 'yx-sub' }, 'Can use every AI provider and model.') : null,
        catalog.parts.length && form.access !== 'admin' ? h('fieldset', { className: 'yx-box', 'data-testid': 'pa-hidden-box' },
          h('legend', null, 'Hidden parts (ticked = hidden from this person)'),
          h('table', { className: 'yx-table', 'data-testid': 'pa-hidden-grid' },
            h('thead', null, h('tr', null, h('th', null, 'Part'), h('th', null, 'Every project'), hiddenProjects.map(p => h('th', { key: p.id }, p.label)))),
            h('tbody', null, catalog.parts.map(part => h('tr', { key: part.id },
              h('td', null, part.label || part.id),
              h('td', null, h('input', { type: 'checkbox', 'aria-label': 'Hide ' + (part.label || part.id), 'data-testid': 'pa-hide-' + part.id,
                checked: form.hidden.includes(part.id), onChange: () => setForm(f => toggleHidden(f, part.id)) })),
              hiddenProjects.map(p => h('td', { key: p.id }, h('input', { type: 'checkbox', 'aria-label': 'Hide ' + (part.label || part.id) + ' on ' + p.label,
                'data-testid': 'pa-hide-' + part.id + '@' + p.id, disabled: form.hidden.includes(part.id),
                checked: form.hidden.includes(part.id) || form.hidden.includes(part.id + '@' + p.id),
                onChange: () => setForm(f => toggleHidden(f, part.id + '@' + p.id)) })))))))) : null,
        h('div', { className: 'yx-bar' },
          btn({ primary: true, 'data-testid': 'pa-save', onClick: save }, sel === '' ? 'Add person' : 'Save'),
          sel !== '' ? btn({ 'data-testid': 'pa-reset', onClick: () => reset(sel) }, 'New passcode') : null,
          sel !== '' && current ? btn({ 'data-testid': 'pa-able', onClick: () => able(current) }, current.disabled ? 'Enable' : 'Disable') : null,
          sel !== '' ? btn({ 'data-testid': 'pa-remove', className: 'yx-btn danger', onClick: () => remove(sel) }, armed === sel ? 'Remove: click to confirm' : 'Remove') : null,
          btn({ 'data-testid': 'pa-close', onClick: () => { setSel(null); setPass(null); } }, 'Close')),
        passBox);

    const people = h('div', { className: 'yx-split', ref: splitRef, 'data-testid': 'pa-split' },
      h('div', { className: 'yx-list' }, users.length ? table : h('p', { className: 'yx-sub' }, 'Nobody yet. Add person gives them a passcode to sign in.')),
      collapsed
        ? btn({ className: 'yx-btn yx-side-toggle', 'data-testid': 'pa-side-toggle', 'aria-label': 'Show person details', onClick: () => setCollapsed(false) }, 'Person')
        : [
          h('div', { key: 'grip', className: 'yx-grip', role: 'separator', tabIndex: 0, 'aria-orientation': 'vertical', 'aria-label': 'Resize person details pane',
            'aria-valuenow': sideWidth, 'data-testid': 'pa-grip', onPointerDown: startResize, onKeyDown: onGripKey }),
          h('aside', { key: 'side', className: 'yx-side', style: { width: sideWidth + 'px' }, 'data-testid': 'pa-side' },
            h('div', { className: 'yx-bar' }, h('span', { className: 'yx-sp' }),
              btn({ 'data-testid': 'pa-side-collapse', 'aria-label': 'Collapse person details', onClick: () => setCollapsed(true) }, 'Collapse')),
            formPane),
        ]);

    const logView = h('div', { className: 'yx-list', 'data-testid': 'pa-log' },
      h('p', { className: 'yx-sub' }, 'Requests from outside this computer, newest first.'),
      log.length ? h('table', { className: 'yx-table' },
        h('thead', null, h('tr', null, ['When', 'Person', 'Request', 'Result', 'From'].map(t => h('th', { key: t }, t)))),
        h('tbody', null, log.map((l, i) => h('tr', { key: i }, h('td', null, l.t), h('td', null, l.who), h('td', null, l.method + ' ' + l.path),
          h('td', null, String(l.status)), h('td', null, l.client)))))
        : h('p', { className: 'yx-sub' }, 'No requests from outside this computer yet.'));

    const extra = extraTabs.find(t => t.id === tab);
    return h('div', { className: 'yx-pa', 'data-testid': 'people-access' },
      bar, status, tab === 'people' ? people : tab === 'log' ? logView : extra ? extra.render() : null);
  };
}
