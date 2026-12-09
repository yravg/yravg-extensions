# yravg-extensions

Shared extensions for yravg apps (Solvarium, Clausarium and others): the package format (`.solx`), the extension
runtime and SDK every app plugs into through an adapter, and an app-neutral Rust core. Laid out like
[storytold/craft-extensions](https://github.com/storytold/craft-extensions); no code from there is used.

**Status: early, private.** The code was taken out of Solvarium (Extensions and Community wave, PLG-001/002/061, Solvarium
`main` at `561dd8c26`). Neither app imports from here yet: see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the order.

## What is here

| Part | Path | What it is | Tests |
|---|---|---|---|
| Rust core | `crates/yravg-ext-core` | Keys, app ids, semver and its order, package paths, size limits, error codes, the core manifest check (`validate_core`). Pure data and checks, builds for wasm, no `unsafe`, no `unwrap`. | `cargo test`: 102 cases match the JS answers in `cases/core-cases.json` |
| Runtime | `js/runtime/core.js` | `createRuntimeHost(adapter, manifest)`, `connect`, `validateCore`, message contract `{ v: 1, id, method, args }` | `js/tests/test-plg-shared-runtime.mjs` (15) |
| Reference adapter | `js/runtime/adapters/milestone.js` | In-memory adapter showing how an app plugs in | same |
| SDK | `js/sdk/sol.js` | The extension side: `sdk.<namespace>.<method>()`, events, transactions; no imports | same |
| Package | `js/package/manifest.js`, `solx.js`, `localRegistry.js`, `js/io/safeZip.js` | Manifest rules, `.solx` read/write with zip-bomb limits, local registry | `js/tests/test-plg-manifest.mjs` (86) |

`manifest.js` still holds Solvarium's own placements, scopes and contribution points. Splitting it into a neutral
part plus per-app tables is the next card (EXT-002).

UI slot names: [docs/ui-parts.md](docs/ui-parts.md) maps every placement, `openAs` and mod point to the yravg standard UI part name.

## Develop

```sh
npm ci && npm test                                  # JS tests + checks cases/core-cases.json is current
cargo fmt --all --check && cargo clippy --release --all-targets -- -D warnings && cargo test --release
cargo build --release --target wasm32-unknown-unknown -p yravg-ext-core
```

After changing a neutral rule in JS, run `node js/tests/gen-cases.mjs` and make Rust pass the new cases.
