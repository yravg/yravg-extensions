# Project-bound UI callbacks

Compare the context captured before async work with a **fresh** snapshot immediately before
applying a result, error, or cleanup. These browser predicates have no state, storage, network,
React dependency or side effects. They do not cancel work, authenticate anyone, check permission,
validate response ownership or undo a server operation. Keep those checks in the host.

```js
import { isCurrentProjectVisit, isCurrentProjectRequest } from '@yravg/extensions/project-scope';
```

- A `scope` is the adapter's existing nonblank string key. Comparison is exact. No parsing,
  case folding, trimming for equality, display names, fallback keys, or conversion between schemes.
  The adapter must distinguish demo/real and any tenant, version or other relevant boundary.
- A `visit` is a fresh object identity or nonnegative safe integer generation for this activation.
  Invalidate on unmount. Returning A → B → A **must** produce a different visit for A. A project
  object cached by ID is not a lifetime. Never reuse a numeric generation across pending work.
- A `request` is an object identity or nonnegative safe integer unique to the current operation
  within that visit and request stream. Compare only within one stream. Both predicates reject
  missing or malformed required fields. Capture a new record of values, not a mutable ref holder.
- `isCurrentProjectVisit(before, now)` compares only scope and visit. Use for a synchronous
  project-bound callback or preflight, not to choose the winner of overlapping requests.
  `isCurrentProjectRequest(before, now)` also requires matching request tokens. Re-read live
  fields after each await. Never compare two snapshots derived from the same old closure.

## Clausarium Home adapter example (be2dd6fe)

In `app/src/screens/home/useHomeChat.js` keep `projectScopeKey`, `lifetime`, `liveScope`,
`readSeq` and their cleanup unchanged. The existing project key comes from
`core/home-chat-store.js`, not `core/chat-context.js`'s separate `chatScope` serialization.
Do not change `useProjectChats` map keys or read or migrate old storage. These examples use
only the existing hook variables:

```js
// Narrow: for a callback already restricted to an explicit project.
const stillVisiting = () => isCurrentProjectVisit(
  { scope: scopeKey, visit: lifetime },
  { scope: homeChatStore.getSnapshot().projectKey, visit: liveScope.current },
);

// Full: use in openSession and mergeNote, after each existing ++readSeq.current.
const currentRead = ticket => isCurrentProjectRequest(
  { scope: scopeKey, visit: lifetime, request: ticket },
  { scope: homeChatStore.getSnapshot().projectKey, visit: liveScope.current, request: readSeq.current },
);
```

In `openSession`, substitute `const valid = () => currentRead(ticket);` for the local `valid`.
Keep `isReal`, `cur.busy`, `currentScope()`, `pid !== app.active`, and the post-await response
check `!valid() || (d?.project_id && d.project_id !== pid)` before loading messages or grants.
In `mergeNote` use `const valid = () => currentRead(ticket) && homeChatStore.getSnapshot().sessionId === target;`.
Keep both project checks, the target captured before the request and existing catch guards.
`openSession` starts a new ticket; never reuse the merge ticket for that new read. Leave
`histSeq` independent. Do not broadly replace `currentScope()` on paths that allow an empty
key; the new predicates reject blanks. Keep `useAssistChat`'s live owner, thread and abort checks.

## Solvarium adapter example

For a filed custom schedule only, `workspace/logic/memberHidden.js` supplies `activeProjectId`;
`state/schedule.js` increments `_loadRev` for each load. `state/agentChatTurns.js` already owns
an object per turn. Inside `agentSend`, after assigning `turn`, a filed-project adapter can use:

```js
const captured = { scope: activeProjectId(this), visit: this._loadRev, request: turn };
const stillOwnsTurn = () => !turn.stopped && isCurrentProjectRequest(captured, {
  scope: activeProjectId(this), visit: this._loadRev, request: this._agentTurn,
});
```

Use only where this identity is available and stable. Do not route unfiled or demo sessions
through the filed-only example. Preserve the Simple workbench `chatKey` remount, project/order
identity checks for schedule comparisons, stop/abort behavior, proposal checks and provider gates.
Do not replace the project ID with the displayed schedule name. Neither example changes a consumer.

Run `node js/tests/test-project-scope.mjs` or `npm test`. Deferred requests are resolved in a
chosen order rather than relying on timers or real project data.
