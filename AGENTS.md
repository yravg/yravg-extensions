# yravg-extensions: start here (any agent)

Shared extension contract, runtime and SDK for yravg apps. Private repo. Read `docs/handoff/status.md` first (continue
prompt, status, next step), then `docs/ARCHITECTURE.md` (cards EXT-nnn).

## Rules
- Name UI parts and slots with the standard vocabulary in `docs/ui-parts.md` (canonical list in yra-skills `yravgbuilder-ui`); never rename placement values.
- Rust first for contract and store logic; JS only for what runs in the browser. Every rule that exists in both has
  cases in `cases/` (JS answers) and Rust must match them.
- No app names in `js/runtime/core.js` (the test checks). App-specific methods, scopes and placements live in the app's adapter.
- No client data, secrets, real names or private paths in this repo.
- Non-test Rust never panics (`unwrap`/`expect`/`panic!` denied), no `unsafe`. New Rust dependencies need the owner's OK.
- Commit with explicit paths, one unit per commit; update the status table and push before you stop.

## Run and test
```sh
npm ci && npm test
cargo fmt --all --check && cargo clippy --release --all-targets -- -D warnings && cargo test --release
```
