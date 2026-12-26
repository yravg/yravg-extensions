# yravg-extensions: start here (any agent)

Shared extension contract, runtime and SDK for yravg apps. Private repo. Read `docs/handoff/status.md` first (continue
prompt, status, next step), then `docs/ARCHITECTURE.md` (cards EXT-nnn).

## Rules
- Canvas-first UI brainstorming and layouts: read docs/standards/workspace.md. Keep domain actions in the host. For brainstorming use skills/canvas-first-workspace/SKILL.md.
- Rust first for contract and store logic; JS only for what runs in the browser. Every rule that exists in both has
  cases in `cases/` (JS answers) and Rust must match them.
- No app names in `js/runtime/core.js` (the test checks). App-specific methods, scopes and placements live in the app's adapter.
- No client data, secrets, real names or private paths in this repo.
- Non-test Rust never panics (`unwrap`/`expect`/`panic!` denied), no `unsafe`. New Rust dependencies need the owner's OK.
- Commit with explicit paths, one unit per commit; update the status table and push before you stop.
- People & Access and the Feedback inbox (EXT-007/008) are shared parts: app specifics (screen numbers, labels, project
  model, data folder, crypto primitives) only through the adapter; guide `docs/adopt-access-and-feedback.md`.
- Canvas board standard (EXT-011): `docs/standards/canvas-boards.md`. No app-specific code or storage keys in
  `js/canvas/` (source notes in comments are fine); app settings go in the app's `canvas-check.config.mjs`. After changing `js/canvas/screens.js`, run
  `node js/tests/gen-screens-cases.mjs` and make `crates/yravg-screens-core` match.

## Run and test
```sh
npm ci && npm test
cargo fmt --all --check && cargo clippy --release --all-targets -- -D warnings && cargo test --release
PLAYWRIGHT_MODULE=<path to playwright/index.mjs> npm run test:canvas-smoke   # the canvas check in a real browser
```
