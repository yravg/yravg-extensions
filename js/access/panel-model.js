// Pure state helpers for the People & Access panel (no React, no DOM): the person form, its toggles and the table text.
// Kept apart from the view so they are tested directly (js/tests/test-access-feedback.mjs).
import { slug, splitEmails } from './rules.js';

export const BLANK = Object.freeze({
  id: '', name: '', emails: '', access: 'member', projects: [], ai_providers: [], ai_models: [], hidden: [], preset: '',
});

export const DEFAULT_ACCESS_LABELS = {
  admin: 'Admin: everything, every project, this screen',
  top: 'Top management: every feature, every project; AI on the local model',
  member: 'Member: every feature on the ticked projects; AI on the local model',
};

const arr = v => (Array.isArray(v) ? v : []);

export function formFromUser(u) {
  if (!u) return { ...BLANK };
  return {
    id: u.id, name: u.name || '', emails: arr(u.emails).join(', '), access: u.access, projects: arr(u.projects),
    ai_providers: arr(u.ai_providers), ai_models: arr(u.ai_models), hidden: arr(u.hidden), preset: '',
  };
}

export const allProjects = form => arr(form.projects).includes('*');

// The body Save sends: admin gets every project and no limits; top every project; member the ticked ones.
export function saveBody(form) {
  const admin = form.access === 'admin';
  return {
    name: String(form.name || '').trim(),
    emails: splitEmails(form.emails),
    access: form.access,
    projects: form.access === 'member' ? (allProjects(form) ? ['*'] : arr(form.projects)) : ['*'],
    ai_providers: admin ? [] : arr(form.ai_providers),
    ai_models: admin ? [] : arr(form.ai_models),
    hidden: admin ? [] : arr(form.hidden),
  };
}

// Id for a new person: typed id, else from the first e-mail, else from the name.
export function newId(form, body) {
  return String(form.id || '').trim() || slug(body.emails[0] || body.name);
}

export function toggleProject(form, id) {
  const cur = arr(form.projects).filter(p => p !== '*');
  return { ...form, projects: cur.includes(id) ? cur.filter(p => p !== id) : [...cur, id] };
}

export function setAllProjects(form, on) {
  return { ...form, projects: on ? ['*'] : [] };
}

// `part` = every project, `part@project` = one project; ticking `part` clears its per-project ticks.
export function toggleHidden(form, key) {
  const cur = arr(form.hidden);
  let next = cur.includes(key) ? cur.filter(x => x !== key) : [...cur, key];
  if (!key.includes('@') && next.includes(key)) next = next.filter(x => !x.startsWith(key + '@'));
  return { ...form, hidden: next, preset: '' };
}

export function applyPreset(form, presets, id) {
  const p = arr(presets).find(x => x.id === id);
  return p ? { ...form, preset: id, access: p.access, hidden: [...arr(p.hidden)] } : { ...form, preset: '' };
}

// No providers ticked = the local provider only; the first tick starts from the local one.
export function toggleAiProvider(form, id, localAi) {
  const base = arr(form.ai_providers).length ? arr(form.ai_providers) : [localAi];
  return { ...form, ai_providers: base.includes(id) ? base.filter(x => x !== id) : [...base, id] };
}

export function toggleAiModel(form, id) {
  const cur = arr(form.ai_models);
  return { ...form, ai_models: cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id] };
}

export function effectiveProviders(form, localAi) {
  return arr(form.ai_providers).length ? arr(form.ai_providers) : [localAi];
}

// Models offered for the ticked providers, plus any already chosen that no provider lists now.
export function modelChoices(form, modelsMap, localAi) {
  const seen = new Set();
  const out = [];
  for (const pid of effectiveProviders(form, localAi)) {
    for (const m of arr(modelsMap && modelsMap[pid])) {
      const id = typeof m === 'string' ? m : (m && m.id);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push({ id, provider: pid, label: (m && m.short) || id });
    }
  }
  for (const id of arr(form.ai_models)) if (id && !seen.has(id)) { seen.add(id); out.push({ id, provider: '', label: id }); }
  return out;
}

export function projText(u, label = {}) {
  if (u.access !== 'member' || arr(u.projects).includes('*')) return 'All projects';
  return arr(u.projects).map(p => label[p] || p).join(', ') || 'None';
}

export function aiText(u, provLabel = {}, localLabel = 'Local model') {
  if (u.access === 'admin') return 'All';
  const ps = arr(u.ai_providers);
  const ms = arr(u.ai_models);
  const base = !ps.length ? localLabel : ps.map(id => provLabel[id] || id).join(', ');
  return ms.length ? base + ' (' + ms.length + ' model' + (ms.length === 1 ? '' : 's') + ')' : base;
}

export function hiddenText(u, partLabel = {}, projLabel = {}) {
  if (u.access === 'admin' || !arr(u.hidden).length) return 'Nothing';
  return u.hidden.map((h) => {
    const [pid, proj] = h.split('@');
    return (partLabel[pid] || pid) + (proj ? ' (' + (projLabel[proj] || proj) + ')' : '');
  }).join(', ');
}

// Remove needs a second click on the same person (no browser dialog).
export function removeStep(armed, id) {
  return armed === id ? { confirm: true, armed: '' } : { confirm: false, armed: id, msg: 'Click Remove again to remove ' + id + '.' };
}
