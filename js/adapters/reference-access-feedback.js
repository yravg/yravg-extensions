// Reference adapter: how an app wires the People & Access, Feedback inbox and Sign-in parts. Copy it into the app,
// rename, and fill the app's own values. Everything app-specific lives here, never in js/access, js/feedback or js/ui:
// screen numbers, labels, the project list, the AI providers, the canonical URL, the storage keys, the agent prompt.
//
// Example app "Example": screens X109 (Feedback inbox) and X110 (People & Access). A real app takes the next free
// number from its own screen-number lock file and keeps its window rules (floating window, favourite star, r=<number>
// link): those stay in the app's workspace code.
import { makePeopleAccessPanel } from '../ui/people-access.js';
import { makeFeedbackInbox } from '../ui/feedback-inbox.js';
import { makeSignInPage, makeUserChip } from '../ui/sign-in.js';
import { DEFAULT_ROUTES } from '../access/client.js';

export const SCREENS = {
  feedback: { number: 'X109', id: 'feedback', title: 'Feedback inbox' },
  access: { number: 'X110', id: 'people-access', title: 'People & Access' },
};

/**
 * Build the adapter. `deps` are the app's own services:
 *   session     the last GET /status answer ({enabled, local, role, user})
 *   fetchImpl   fetch (default: global fetch)
 *   copyText    (text) => Promise; must work on plain HTTP too (textarea + execCommand fallback)
 *   storage     {get(key), set(key, value)} for per-viewer conveniences (Right pane width); may throw
 *   projects    () => Promise<[{id, label}]>  the projects a member can be given
 *   ai          null, or {localId, localLabel, providers(), models()} when the app has AI providers
 *   extraTabs   [{id, label, render()}] more People & Access tabs (Clausarium: Skills health)
 */
export function referenceAdapter(deps = {}) {
  return {
    appName: 'Example',
    mark: 'E',
    url: 'https://example.invalid/',
    session: deps.session || null,
    fetchImpl: deps.fetchImpl || ((...a) => globalThis.fetch(...a)),
    routes: { ...DEFAULT_ROUTES, ...(deps.routes || {}) },
    copyText: deps.copyText || (text => (globalThis.navigator && navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.resolve())),
    storage: deps.storage || {
      get: k => (globalThis.localStorage ? localStorage.getItem(k) : null),
      set: (k, v) => { if (globalThis.localStorage) localStorage.setItem(k, v); },
    },
    storageKeys: { sideWidth: 'example.access.sideWidth', sideCollapsed: 'example.access.sideCollapsed' },
    accessLabels: {
      admin: 'Admin: everything, every project, this screen',
      top: 'Top management: every feature, every project; AI on the local model',
      member: 'Member: every feature on the ticked projects; AI on the local model',
    },
    projects: deps.projects || (async () => []),
    ai: deps.ai === undefined ? null : deps.ai,
    extraTabs: deps.extraTabs || [],
    whoLabels: { local: 'This computer' },
    canTriage: st => !st || !st.enabled || st.role !== 'guest',
    feedback: {
      by: 'owner',
      apiBase: 'http://127.0.0.1:8080',
      emptyText: 'Nothing here. Use the Feedback button in the status bar to send a note.',
      prompt: { app: 'Example', repo: 'github.com/<org>/<app>', handoff: 'docs/handoff/feedback-inbox.md', cli: 'bash tools/feedback.sh' },
    },
  };
}

/** The three components bound to the app's React. */
export function makeParts(React) {
  return {
    PeopleAccessPanel: makePeopleAccessPanel(React),
    FeedbackInbox: makeFeedbackInbox(React),
    SignInPage: makeSignInPage(React),
    UserChip: makeUserChip(React),
  };
}
