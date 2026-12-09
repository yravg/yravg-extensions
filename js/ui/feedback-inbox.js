// Feedback inbox panel (app-neutral view). Behaviour moved from Clausarium's Feedback inbox screen (owner 01-Dec-2026):
// every note sent from the app's Status bar Feedback button, newest first, with its state. Filter chips with counts
// (Open, In progress, Fixed, Won't fix, All), Refresh, a list with an Open button per row, and a detail pane: the note's
// Markdown, Copy note, Copy agent prompt, a status note + fix commit, and Mark <state> buttons.
// A guest (view-only passcode) may send feedback but not read the inbox: the panel shows one line and no buttons, and
// never calls the inbox API for them. If the server still answers 403, the error line says so.
import { LABEL, STATUSES, agentPrompt, rowMeta } from '../feedback/rules.js';
import { feedbackClient } from '../access/client.js';
import { isGuest } from '../access/rules.js';

export const GUEST_TEXT = 'Only the owner can read the feedback inbox.';

export function makeFeedbackInbox(React) {
  const h = React.createElement;
  const { useState, useEffect, useCallback, useMemo } = React;

  return function FeedbackInbox({ adapter }) {
    const guest = isGuest(adapter.session);
    const canTriage = !guest && (adapter.canTriage ? adapter.canTriage(adapter.session) : true);
    const api = useMemo(() => adapter.feedbackApi || feedbackClient({ fetchImpl: adapter.fetchImpl, routes: adapter.routes, forbidden: GUEST_TEXT }), [adapter]);
    const fb = adapter.feedback || {};
    const [filter, setFilter] = useState('open');
    const [list, setList] = useState({ items: [], counts: {} });
    const [sel, setSel] = useState(null);
    const [md, setMd] = useState('');
    const [err, setErr] = useState('');
    const [note, setNote] = useState('');
    const [commit, setCommit] = useState('');
    const [msg, setMsg] = useState('');

    const load = useCallback(async () => {
      if (guest) return;
      setErr('');
      try { setList(await api.list(filter)); } catch (e) { setErr(String(e.message || e)); }
    }, [guest, api, filter]);
    useEffect(() => { load(); }, [load]);

    if (guest) {
      return h('div', { className: 'yx-fb', 'data-testid': 'feedback-inbox' },
        h('p', { className: 'yx-note', role: 'status', 'data-testid': 'fb-guest' }, GUEST_TEXT));
    }

    // keep = true after a Mark: re-read the note but keep the "Marked ..." line (Clausarium cleared it at once).
    const open = async (id, keep = false) => {
      setSel(id); setMd(''); setNote(''); setCommit('');
      if (!keep) setMsg('');
      try { setMd(await api.md(id)); } catch (e) { setErr(String(e.message || e)); }
    };
    const setStatus = async (status) => {
      try {
        await api.patch(sel, { status, note, commit: commit.trim(), by: fb.by || 'owner' });
        setMsg('Marked ' + LABEL[status] + '.');
        await load();
        await open(sel, true);
      } catch (e) { setMsg(String(e.message || e)); }
    };
    const btn = (props, text) => h('button', { type: 'button', className: 'yx-btn', ...props }, text);
    const c = list.counts || {};

    return h('div', { className: 'yx-fb', 'data-testid': 'feedback-inbox' },
      h('div', { className: 'yx-bar' },
        h('div', { className: 'yx-chips', role: 'group', 'aria-label': 'Filter by state' },
          [...STATUSES, ''].map(s => h('button', {
            key: s || 'all', type: 'button', className: 'yx-chip' + (filter === s ? ' on' : ''), 'aria-pressed': filter === s ? 'true' : 'false',
            'data-testid': 'fb-filter-' + (s || 'all'), onClick: () => { setFilter(s); setSel(null); },
          }, s ? LABEL[s] + ' ' + (c[s] || 0) : 'All'))),
        h('span', { className: 'yx-sp' }),
        btn({ 'data-testid': 'fb-refresh', onClick: load }, 'Refresh')),
      err ? h('div', { className: 'yx-err', role: 'alert', 'data-testid': 'fb-err' }, err) : null,
      h('div', { className: 'yx-split' },
        h('div', { className: 'yx-list' },
          !list.items.length ? h('p', { className: 'yx-sub' }, fb.emptyText || 'Nothing here. Use the Feedback button in the status bar to send a note.') : null,
          list.items.map(it => h('div', { key: it.id, className: 'yx-row' + (sel === it.id ? ' on' : ''), 'data-testid': 'fb-row' },
            h('div', { className: 'yx-row-hd' }, h('b', null, it.id), h('span', { className: 'yx-pill ' + it.status }, LABEL[it.status] || it.status)),
            h('div', null, it.summary || '(no text)'),
            h('div', { className: 'yx-sub' }, rowMeta(it)),
            btn({ 'data-testid': 'fb-open-' + it.id, onClick: () => open(it.id) }, 'Open')))),
        h('div', { className: 'yx-side' },
          !sel ? h('p', { className: 'yx-sub' }, 'Open a note to read it, copy it for an agent, or change its state.') : [
            h('div', { key: 'hd', className: 'yx-bar' }, h('b', null, sel), h('span', { className: 'yx-sp' }),
              btn({ 'data-testid': 'fb-copy-note', onClick: () => adapter.copyText(md).then(() => setMsg('Note copied.')) }, 'Copy note'),
              btn({ 'data-testid': 'fb-copy-prompt', onClick: () => adapter.copyText(agentPrompt(sel, fb.apiBase || '', fb.prompt || {})).then(() => setMsg('Agent prompt copied.')) }, 'Copy agent prompt')),
            h('pre', { key: 'md', className: 'yx-md', 'data-testid': 'fb-md' }, md || 'Loading…'),
            canTriage ? h('div', { key: 'in', className: 'yx-bar' },
              h('input', { className: 'yx-input', value: note, placeholder: 'Note (what changed / why)', 'aria-label': 'Status note', 'data-testid': 'fb-note', onChange: e => setNote(e.target.value) }),
              h('input', { className: 'yx-input', value: commit, placeholder: 'Commit (optional)', 'aria-label': 'Fix commit', 'data-testid': 'fb-commit', onChange: e => setCommit(e.target.value) })) : null,
            canTriage ? h('div', { key: 'set', className: 'yx-bar' },
              ['in_progress', 'fixed', 'wont_fix', 'open'].map(s => btn({ key: s, 'data-testid': 'fb-set-' + s, onClick: () => setStatus(s) }, 'Mark ' + LABEL[s]))) : null,
            msg ? h('div', { key: 'msg', className: 'yx-msg', role: 'status', 'data-testid': 'fb-msg' }, msg) : null,
          ])));
  };
}
