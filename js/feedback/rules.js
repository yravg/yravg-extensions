// Feedback inbox rules that run in the browser (app-neutral). Server twin: crates/yravg-feedback-core; shared rules are
// in cases/access-feedback-cases.json and Rust must match. Moved from Clausarium (FeedbackWindow.jsx, feedback.rs).

export const STATUSES = ['open', 'in_progress', 'fixed', 'wont_fix'];
export const LABEL = { open: 'Open', in_progress: 'In progress', fixed: 'Fixed', wont_fix: "Won't fix" };
export const MAX_MD = 256 * 1024;
export const MAX_ITEMS = 30;
export const MAX_CONSOLE = 50;

// FB-YYYYMMDD-HHMMSS-xxxx exactly.
export function validId(id) {
  return typeof id === 'string' && /^FB-\d{8}-\d{6}-[0-9a-f]{4}$/.test(id);
}

export function validStatus(s) {
  return STATUSES.includes(s);
}

// Empty, or 7-40 hex characters.
export function validCommit(c) {
  return c === '' || (typeof c === 'string' && /^[0-9a-fA-F]{7,40}$/.test(c));
}

// At most n characters (code points); a cut string ends with an ellipsis.
export function clip(s, n) {
  const cs = [...String(s)];
  if (cs.length <= n) return String(s);
  return cs.slice(0, Math.max(0, n - 1)).join('') + '…';
}

// The first "**Feedback:**" line, else the first line that is not a heading or a bold label; 140 characters.
export function summaryOf(md) {
  const lines = String(md).split(/\r?\n/);
  for (const l of lines) {
    const t = l.trim();
    if (t.startsWith('**Feedback:**')) {
      const rest = t.slice('**Feedback:**'.length).trim();
      if (rest) return clip(rest, 140);
      break;
    }
  }
  const found = lines.map(l => l.trim()).find(l => l && !l.startsWith('#') && !l.startsWith('**')) || '';
  return clip(found, 140);
}

// What a body would be refused for, before sending (same limits as the server). '' = fine.
export function noteProblem(body) {
  const md = String((body && body.markdown) || '').trim();
  if (!md) return 'markdown is required';
  if (new TextEncoder().encode(md).length > MAX_MD) return 'markdown is over 256 KB';
  if (body.items != null && !Array.isArray(body.items)) return 'items must be a list';
  if (Array.isArray(body.items) && body.items.length > MAX_ITEMS) return 'more than 30 items';
  const con = body.meta && body.meta.console;
  if (Array.isArray(con) && con.length > MAX_CONSOLE) return 'more than 50 console lines';
  return '';
}

// "Copy agent prompt" text. `tpl` comes from the app adapter: {app, repo, handoff, cli}.
export function agentPrompt(id, apiBase, tpl = {}) {
  const app = tpl.app || 'App';
  const cli = tpl.cli || 'bash tools/feedback.sh';
  return [
    'Fix ' + app + ' feedback ' + id + '.',
    'Repo ' + (tpl.repo || '<repo>') + ' (branch main). Read AGENTS.md, then ' + (tpl.handoff || 'the feedback handoff') + '.',
    'Get the note: ' + cli + ' show ' + id + '   (or curl ' + apiBase + '/api/feedback/' + id + '/md)',
    'Claim it: ' + cli + ' claim ' + id + ' "<your agent name>"',
    'Fix it with the Fix & Verify rule (gates + live proof), push, deploy, then: ' + cli + ' fixed ' + id + ' <commit> "<what changed>"',
  ].join('\n');
}

// One list row's grey line: screen · author · created (minutes) · items.
export function rowMeta(it) {
  return [it.screen, it.author, String(it.created || '').replace('T', ' ').slice(0, 16), it.items ? it.items + ' item(s)' : '']
    .filter(Boolean).join(' · ');
}
