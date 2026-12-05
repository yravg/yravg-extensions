# Shared extension runtime (`@yr/plugin-runtime` shape)

PLG-061. One runtime for the extensions of Solvarium, the yraverage Hub and Milestone. A package (`.solx`) names the apps it runs
in (`"apps": ["solvarium", "milestone"]`); each app gives the same core an adapter with its own methods and scopes.

| Part | File | What it is |
|---|---|---|
| core | `core.js` | `validateCore`, `createRuntimeHost(adapter, manifest)` (message shape, scope check, error codes), `connect(host)`, `createSdk(send)` |
| sdk | `../sdk/sol.js` | the extension side: `sdk.<namespace>.<method>(...)`, events, transactions; no imports, inlined into frames and workers |
| schema | the adapter's `methods` | `{ 'things.list': { scope: 'things:read' } }`; Solvarium's full schema is `../schema.js` `METHODS` |
| adapters | `adapters/solvarium.js`, `adapters/milestone.js` | Solvarium wraps `../host.js` `createHost`; Milestone is the reference in-memory adapter |

The core holds no app, product or engine name; `test:plg-shared-runtime` greps for them.

## Message contract

Request `{ v: 1, id, method, args }`, answer `{ v: 1, id, ok: true, data }` or `{ v: 1, id, ok: false, error: { code, message } }`.
Codes: `SCOPE_DENIED`, `ROLE_DENIED`, `NOT_FOUND`, `VALIDATION`, `CONFLICT`, `VIEWER`, `READ_ONLY_PROJECT`, `RATE_LIMITED`,
`TIMEOUT`, `QUOTA_EXCEEDED`, `INTERNAL`. `runtime.info` is built in (no scope): `{ app, key, version, scopes }`.

## Adding an app (Hub, Milestone)

```js
import { createRuntimeHost, connect } from './core.js';
const adapter = {
  app: 'hub',
  scopes: ['cards:read', 'cards:write'],
  methods: { 'cards.list': { scope: 'cards:read' }, 'cards.move': { scope: 'cards:write' } },
  run(method, args, { key, version }) { /* do it, or throw { code: 'NOT_FOUND', message } */ },
};
const host = createRuntimeHost(adapter, manifest);   // throws VALIDATION when the manifest does not name 'hub' or asks for an unknown scope
const { sdk } = connect(host);                        // or post the host's answers over your own frame / worker port
```

Keep every check of a write (role, project, undo) inside `run`, as Solvarium's `createHost` does: the core checks only the message,
the method and the scope.

## Moving it to its own package

`core.js` imports only `../sdk/sol.js`. Copy both into `@yr/plugin-runtime` (`core.js`, `sdk.js`), keep the adapters in each app.
