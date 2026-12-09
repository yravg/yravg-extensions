// People & Access rules that run in the browser (app-neutral). The server twin is crates/yravg-access-core; every
// rule that exists in both is in cases/access-feedback-cases.json (generated from this file) and Rust must match.
// Moved from Clausarium's share-session.js / ShareAdminWindow.jsx on 09-Dec-2026.

export const ACCESS_LEVELS = ['admin', 'top', 'member'];
export const PASSCODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
export const PASSCODE_LEN = 12;
export const LOG_DEFAULT_LIMIT = 300;
export const LOG_MAX_LIMIT = 2000;

// Person ids go into the session cookie unescaped: [a-z0-9-], 1..32.
export function validUserId(id) {
  return typeof id === 'string' && /^[a-z0-9-]{1,32}$/.test(id);
}

// A suggested id from an e-mail or name ("Ana Lee <ana@x>" -> "ana").
export function slug(s) {
  return String(s || '').toLowerCase().replace(/@.*$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
}

export function validEmail(e) {
  return typeof e === 'string' && e.includes('@') && e.length <= 254 && !/\s/.test(e);
}

// Trim, lowercase, drop empties; {ok:true, emails} or {ok:false, error}. Same answer as Rust store::norm_emails.
export function normEmails(list) {
  const emails = (Array.isArray(list) ? list : []).map(e => String(e).trim().toLowerCase()).filter(Boolean);
  if (emails.some(e => !validEmail(e))) return { ok: false, error: 'every e-mail needs an @' };
  return { ok: true, emails };
}

// The e-mail box text ("a@x, b@y; c@z") as a list.
export function splitEmails(text) {
  return String(text || '').split(/[\s,;]+/).map(s => s.trim()).filter(Boolean);
}

// Admin and top see every project; a member sees '*' or the listed ids (case ignored).
export function seesProject(access, projects, id) {
  if (access !== 'member') return true;
  const want = String(id).toLowerCase();
  return (projects || []).some(p => p === '*' || String(p).toLowerCase() === want);
}

export function isPasscodeShape(s) {
  return typeof s === 'string' && s.length === PASSCODE_LEN && [...s].every(c => PASSCODE_ALPHABET.includes(c));
}

// `?limit=` for the access log: default 300, clamped 1..2000. Same as Rust log::log_limit.
export function logLimit(raw) {
  const t = raw == null ? '' : String(raw).trim();
  const n = /^\d+$/.test(t) ? Number(t) : LOG_DEFAULT_LIMIT;
  return Math.max(1, Math.min(LOG_MAX_LIMIT, n));
}

export function under(path, p) {
  return path === p || (path.startsWith(p) && path.slice(p.length).startsWith('/'));
}

// What the view-only guest passcode may do: GET/HEAD under the read prefixes, POST to the exact paths (feedback).
export function guestAllows(rules, method, path) {
  const m = String(method).toUpperCase();
  if (m === 'POST' && (rules.post_exact || []).includes(path)) return true;
  return (m === 'GET' || m === 'HEAD') && (rules.get_prefixes || []).some(p => under(path, p));
}

// Routes top and member people may not use.
export function adminOnly(rules, method, path) {
  if ((rules.exempt || []).includes(path)) return false;
  return (rules.prefixes || []).some(p => under(path, p))
    || (String(method).toUpperCase() !== 'GET' && (rules.write_prefixes || []).some(p => under(path, p)));
}

// `part` or `part@project`, lowercased and de-duplicated; `part@x` dropped when plain `part` is there.
// {ok, hidden} or {ok:false, error}. Same as Rust policy::clean_hidden_basic.
export function cleanHidden(list, known) {
  const tok = s => /^[a-z0-9_-]{1,40}$/.test(s);
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const h = String(raw).trim().toLowerCase();
    if (!h || h === 'none') continue;
    const at = h.indexOf('@');
    const part = at < 0 ? h : h.slice(0, at);
    const proj = at < 0 ? null : h.slice(at + 1);
    if (!tok(part) || (proj !== null && !tok(proj))) return { ok: false, error: 'bad hidden part ' + JSON.stringify(h) + ': use part or part@project' };
    if (known && known.length && !known.includes(part)) return { ok: false, error: 'unknown hidden part ' + JSON.stringify(part) };
    if (!out.includes(h)) out.push(h);
  }
  const plain = out.filter(h => !h.includes('@'));
  return { ok: true, hidden: out.filter(h => !h.includes('@') || !plain.includes(h.split('@')[0])) };
}

// Session status helpers. Status = {enabled, local, role, user}.
export function needsLogin(st) {
  return !!(st && st.enabled && !st.local && !st.role);
}

// Admin = the owner (on the server machine or owner passcode) or a person with access admin. Sign-in off = admin.
export function isAdmin(st) {
  if (!st) return false;
  if (!st.enabled) return true;
  return st.role === 'owner' || st.role === 'admin';
}

// Guests (the shared view-only passcode) may send feedback but never see edit buttons.
export function isGuest(st) {
  return !!(st && st.enabled && st.role === 'guest');
}

// "Ana · admin", "Guest · view only", "This computer · owner".
export function whoLabel(st, labels = {}) {
  if (!st || !st.enabled) return '';
  const u = st.user;
  if (u) return (u.name || u.email || u.id) + ' · ' + u.access;
  if (st.local) return (labels.local || 'This computer') + ' · owner';
  return st.role === 'guest' ? 'Guest · view only' : st.role === 'owner' ? 'Owner' : '';
}

// The text the Copy login / Copy all buttons put on the clipboard.
export function formatCredentialsCopy(rows, url, appName) {
  const list = (Array.isArray(rows) ? rows : []).filter(Boolean);
  if (!list.length) return '';
  const blocks = list.map((u) => {
    const name = u.name || u.id || '';
    const emails = Array.isArray(u.emails) ? u.emails.join(', ') : String(u.email || '');
    const lines = [];
    if (name) lines.push('Name: ' + name + (u.access ? ' (' + u.access + ')' : ''));
    lines.push('E-mail: ' + emails);
    lines.push('Passcode: ' + (u.passcode || '(not saved - click New passcode)'));
    return lines.join('\n');
  });
  return (appName || 'App') + ': ' + String(url || '').trim() + '\n\n' + blocks.join('\n\n');
}

// The invitation after Add person / New passcode (passcode shown once).
export function inviteText(appName, url, passcode) {
  return passcode ? (appName || 'App') + ': ' + url + '\nE-mail: the work e-mail you gave us\nPasscode: ' + passcode : '';
}

// Right-pane (person form) width: resizable and collapsible, kept per viewer.
export const SIDE_MIN_WIDTH = 260;
export const SIDE_MAX_WIDTH = 760;
export const SIDE_DEFAULT_WIDTH = 400;
export const LIST_MIN_WIDTH = 260;

export function clampSideWidth(width, containerWidth) {
  const cap = Number.isFinite(containerWidth) && containerWidth > 0
    ? Math.max(SIDE_MIN_WIDTH, Math.min(SIDE_MAX_WIDTH, Math.floor(containerWidth - LIST_MIN_WIDTH)))
    : SIDE_MAX_WIDTH;
  const n = Number(width);
  const base = Number.isFinite(n) && n > 0 ? Math.round(n) : SIDE_DEFAULT_WIDTH;
  return Math.max(SIDE_MIN_WIDTH, Math.min(cap, base));
}
