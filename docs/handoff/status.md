# Handoff: yravg-extensions

## Continue prompt (paste into any agent)

```
Repo github.com/yravg/yravg-extensions (private), branch main. Read AGENTS.md, then docs/ARCHITECTURE.md (cards) and this file.
Next step: card EXT-002 (split js/package/manifest.js into neutral rules + per-app tables; port the neutral check to Rust,
JS answers in cases/, Rust must match). Source of the original code: ../yravgSolvarium app/src/plugins/ (PLG cards,
docs/handoff/extensions-community.md there).
Checks that must pass: npm ci && npm test; cargo fmt --all --check; cargo clippy --release --all-targets -- -D warnings;
cargo test --release; cargo build --release --target wasm32-unknown-unknown -p yravg-ext-core. Update this file, push.
```

## Status

| Item | State | Evidence |
|---|---|---|
| EXT-001 repo + JS copy + Rust core | done | first commit; npm test: 86 + 15 pass, cases current; cargo test: 102 cases equal; clippy clean; wasm32 builds |
| UI parts doc | done, PR open (owner approves) | `docs/ui-parts.md`: slot map for 28 placements, 4 openAs, 5 mod points; 6 naming gaps listed, no code renamed; npm test green |
| EXT-002..006 | open | docs/ARCHITECTURE.md |

## Notes

- Copied from Solvarium `main` at `561dd8c26`. Changes on copy: `safeZip.js` has a plain English zip-bomb message instead of
  Solvarium's i18n `tr()`; `localRegistry.js` has a local `bestEffort`; the shared-runtime test dropped its Solvarium half
  (it needs Solvarium's engine; it stays in Solvarium as `test:plg-shared-runtime`).
- Solvarium is unchanged. Solvarium's roadmap card C22 (Teams UI into the shared package) waits for EXT-004.
- Not checked: the IndexedDB registry backend (no browser test here, as in Solvarium); Windows / Linux runs.
