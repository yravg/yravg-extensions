// HTTP clients for the People & Access and Feedback routes (browser). Paths are the defaults the Rust cores document;
// an app that mounts them elsewhere passes `routes`. `fetchImpl` is injectable for tests.

export const DEFAULT_ROUTES = {
  status: '/api/share/status',
  login: '/api/share/login',
  logout: '/api/share/logout',
  admin: '/api/admin',
  feedback: '/api/feedback',
};

export const SIGNED_OUT_EVENT = 'yravg:signed-out';

async function call(fetchImpl, path, { method = 'GET', body, json = true, forbidden } = {}) {
  const r = await fetchImpl(path, {
    method, credentials: 'same-origin',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let d = {};
  try {
    const ct = (r.headers && r.headers.get && r.headers.get('content-type')) || '';
    d = json || ct.includes('json') ? await r.json() : { text: await r.text() };
  } catch { /* empty body */ }
  if (!r.ok) {
    const e = new Error(r.status === 403 && forbidden ? forbidden : (typeof d.detail === 'string' ? d.detail : 'HTTP ' + r.status));
    e.status = r.status;
    throw e;
  }
  return d;
}

export function sessionClient({ fetchImpl = globalThis.fetch, routes = DEFAULT_ROUTES } = {}) {
  let last = null;
  return {
    status: () => call(fetchImpl, routes.status).then(s => { last = s; return s; }),
    lastStatus: () => last,
    login: (email, passcode) => call(fetchImpl, routes.login, {
      method: 'POST', body: { email: String(email || '').trim(), passcode: String(passcode || '').trim() },
    }),
    logout: () => call(fetchImpl, routes.logout, { method: 'POST', body: {} }),
  };
}

// Call on every non-ok API answer: a 401 with the login flag tells the app to show the sign-in page.
export function noteUnauthorized(status, body, target = globalThis.window) {
  if (status === 401 && body && body.share_login && target && target.dispatchEvent && typeof CustomEvent !== 'undefined') {
    target.dispatchEvent(new CustomEvent(SIGNED_OUT_EVENT));
    return true;
  }
  return false;
}

export function adminClient({ fetchImpl = globalThis.fetch, routes = DEFAULT_ROUTES } = {}) {
  const a = (p, opts) => call(fetchImpl, routes.admin + p, opts);
  const id = s => encodeURIComponent(s);
  return {
    users: () => a('/users'),
    parts: () => a('/parts'),
    add: body => a('/users', { method: 'POST', body }),
    change: (uid, body) => a('/users/' + id(uid), { method: 'PATCH', body }),
    remove: uid => a('/users/' + id(uid), { method: 'DELETE' }),
    reset: uid => a('/users/' + id(uid) + '/reset', { method: 'POST' }),
    credentials: ids => a('/users/credentials' + (ids && ids.length ? '?ids=' + encodeURIComponent(ids.join(',')) : '')),
    log: (limit, who) => a('/log?limit=' + limit + (who ? '&who=' + encodeURIComponent(who) : '')),
  };
}

export function feedbackClient({ fetchImpl = globalThis.fetch, routes = DEFAULT_ROUTES, forbidden } = {}) {
  const f = routes.feedback;
  const no = forbidden || 'Only the owner can read the feedback inbox.';
  return {
    list: status => call(fetchImpl, f + (status ? '?status=' + status : ''), { forbidden: no }),
    md: id => call(fetchImpl, f + '/' + id + '/md', { json: false, forbidden: no }).then(d => d.text || ''),
    patch: (id, body) => call(fetchImpl, f + '/' + id, { method: 'PATCH', body, forbidden: no }),
    send: body => call(fetchImpl, f, { method: 'POST', body }),
  };
}
