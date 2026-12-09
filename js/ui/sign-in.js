// Sign-in page and the user chip (app-neutral views). Moved from Clausarium's LoginPage / UserChip (owner 02-Dec-2026).
// The sign-in page shows instead of the app when sign-in is on, the browser is not on the server machine and nobody
// is signed in (rules.needsLogin). E-mail + personal passcode; the passcode field is type=password and its value never
// leaves the login request.
import { whoLabel } from '../access/rules.js';
import { sessionClient } from '../access/client.js';

export function makeSignInPage(React) {
  const h = React.createElement;
  const { useState, useMemo } = React;
  return function SignInPage({ adapter, onSignedIn, expired }) {
    const api = useMemo(() => adapter.sessionApi || sessionClient({ fetchImpl: adapter.fetchImpl, routes: adapter.routes }), [adapter]);
    const [email, setEmail] = useState('');
    const [pass, setPass] = useState('');
    const [err, setErr] = useState('');
    const [busy, setBusy] = useState(false);
    const submit = async (e) => {
      if (e && e.preventDefault) e.preventDefault();
      if (!pass.trim()) { setErr(email.trim() ? 'Enter your passcode.' : 'Enter your e-mail and passcode.'); return; }
      setBusy(true); setErr('');
      try {
        const st = await api.login(email, pass);
        setPass('');
        if (onSignedIn) onSignedIn(st);
      } catch (x) { setErr(String(x.message || x)); setBusy(false); }
    };
    return h('main', { className: 'yx-login', 'data-testid': 'sign-in' },
      h('form', { className: 'yx-card', onSubmit: submit, noValidate: true },
        h('div', { className: 'yx-brand' },
          h('span', { className: 'yx-mark', 'aria-hidden': 'true' }, adapter.mark || String(adapter.appName || 'A').slice(0, 1)),
          h('h1', { className: 'yx-title' }, adapter.appName || 'Sign in')),
        h('p', { className: 'yx-sub' }, expired ? 'Your session ended. Sign in again to continue.' : 'Sign in with your work e-mail and the passcode the admin gave you.'),
        h('label', { className: 'yx-field' }, 'E-mail',
          h('input', { className: 'yx-input', type: 'email', name: 'email', autoComplete: 'username', 'data-testid': 'sign-in-email', value: email, onChange: e => setEmail(e.target.value), autoFocus: true })),
        h('label', { className: 'yx-field' }, 'Passcode',
          h('input', { className: 'yx-input', type: 'password', name: 'passcode', autoComplete: 'current-password', 'data-testid': 'sign-in-pass', value: pass, onChange: e => setPass(e.target.value) })),
        err ? h('div', { className: 'yx-err', role: 'alert', 'data-testid': 'sign-in-err' }, err) : null,
        h('button', { type: 'submit', className: 'yx-btn primary', 'data-testid': 'sign-in-submit', disabled: busy }, busy ? 'Signing in…' : 'Sign in'),
        h('p', { className: 'yx-sub' }, 'No passcode, or lost it? Ask the admin to send you one.')));
  };
}

// Who is signed in, with Sign out (not shown on the server machine itself, where there is no session to end).
export function makeUserChip(React) {
  const h = React.createElement;
  const { useMemo } = React;
  return function UserChip({ adapter, status, onSignedOut }) {
    const api = useMemo(() => adapter.sessionApi || sessionClient({ fetchImpl: adapter.fetchImpl, routes: adapter.routes }), [adapter]);
    const text = whoLabel(status, adapter.whoLabels);
    if (!text) return null;
    return h('span', { className: 'yx-chip-user', 'data-testid': 'user-chip' },
      h('span', null, text),
      status && !status.local ? h('button', { type: 'button', className: 'yx-btn', 'data-testid': 'user-chip-out',
        onClick: () => api.logout().then(() => onSignedOut && onSignedOut()) }, 'Sign out') : null);
  };
}
