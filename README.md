# yravg-extensions

Shared extensions for yravg apps (Solvarium, Clausarium and others): the package format (`.solx`), the extension
runtime and SDK every app plugs into through an adapter, an app-neutral Rust core, and the **canvas board standard**
(every canvas board is a Screen with a permanent number, found with Cmd/Ctrl+K, checked verbatim with one command:
[docs/standards/canvas-boards.md](docs/standards/canvas-boards.md), adopters in
[docs/standards/adopters.md](docs/standards/adopters.md)). Laid out like
[storytold/craft-extensions](https://github.com/storytold/craft-extensions); no code from there is used.

**Status: early, private.** The code was taken out of Solvarium (Extensions and Community wave, PLG-001/002/061, Solvarium
`main` at `561dd8c26`). Neither app imports from here yet: see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the order.

## What is here

[Canvas-first workspace](docs/standards/workspace.md) · Compare Workspace, Browser and Studio with a reusable brainstorming prompt, CSS and an interactive schedule example.

| Part | Path | What it is | Tests |
|---|---|---|---|
| Rust core | `crates/yravg-ext-core` | Keys, app ids, semver and its order, package paths, size limits, error codes, the core manifest check (`validate_core`). Pure data and checks, builds for wasm, no `unsafe`, no `unwrap`. | `cargo test`: 102 cases match the JS answers in `cases/core-cases.json` |
| Runtime | `js/runtime/core.js` | `createRuntimeHost(adapter, manifest)`, `connect`, `validateCore`, message contract `{ v: 1, id, method, args }` | `js/tests/test-plg-shared-runtime.mjs` (15) |
| Reference adapter | `js/runtime/adapters/milestone.js` | In-memory adapter showing how an app plugs in | same |
| SDK | `js/sdk/sol.js` | The extension side: `sdk.<namespace>.<method>()`, events, transactions; no imports | same |
| Canvas boards | `js/canvas/` (`screens.js` registry rules + lock check, `palette.js` Command palette entries, `wins.js` Floating windows, `link.js` `r=` link, `board-diff*.js` + `states-core.js` the verbatim check), `crates/yravg-screens-core` (Rust twin of the number rules) | Standard and one command: `npx yravg-canvas-check <app-url>` (`node js/canvas/check.mjs`) | `js/tests/test-canvas.mjs` (25), `cargo test`: 33 cases in `cases/screens-cases.json`, `npm run test:canvas-smoke` (real browser, needs Playwright) |
| Package | `js/package/manifest.js`, `solx.js`, `localRegistry.js`, `js/io/safeZip.js` | Manifest rules, `.solx` read/write with zip-bomb limits, local registry | `js/tests/test-plg-manifest.mjs` (86) |

`manifest.js` still holds Solvarium's own placements, scopes and contribution points. Splitting it into a neutral
part plus per-app tables is the next card (EXT-002).

## Develop

```sh
npm ci && npm test                                  # JS tests + checks cases/core-cases.json is current
cargo fmt --all --check && cargo clippy --release --all-targets -- -D warnings && cargo test --release
cargo build --release --target wasm32-unknown-unknown -p yravg-ext-core
```

After changing a neutral rule in JS, run `node js/tests/gen-cases.mjs` (or `gen-access-feedback-cases.mjs`,
`gen-screens-cases.mjs`) and make Rust pass the new cases. The canvas smoke test runs the check in a real browser:
`PLAYWRIGHT_MODULE=<path to playwright/index.mjs> npm run test:canvas-smoke`.

## Canvas-first brainstorming skill

Copy [canvas-first-workspace](skills/canvas-first-workspace/SKILL.md) from a checkout into your skills directory.
For a first Codex install run `mkdir -p ~/.codex/skills && cp -R skills/canvas-first-workspace ~/.codex/skills/`.
In the target app, start a new chat and try:

> $canvas-first-workspace Compare the activity editor for changing a duration. Show Before and all three layouts in the existing app. Recommend one.
