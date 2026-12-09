# Handoff: yravg-extensions

## Continue prompt (paste into any agent)

```
Repo github.com/yravg/yravg-extensions (private), branch main. Read AGENTS.md, then docs/ARCHITECTURE.md (cards) and this file.
People & Access / Feedback inbox (EXT-007/008) are done: adopting apps read docs/adopt-access-and-feedback.md;
Solvarium's adoption is EXT-009 (another agent).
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
| EXT-002..006 | open | docs/ARCHITECTURE.md |
| EXT-007 People & Access shared (`yravg-access-core`, `js/access`, `js/ui/people-access.js`, `sign-in.js`) | done 09-Dec-2026 | cargo test: access 15 + parity 1 (65 cases); clippy + fmt clean; npm test: access-feedback 14 pass; byte-identical hash + cookie vs Clausarium (Python-computed vectors); example `reference_adapter` runs |
| EXT-008 Feedback inbox shared (`yravg-feedback-core`, `js/feedback`, `js/ui/feedback-inbox.js`) | done 09-Dec-2026 | cargo test: inbox 3 + parity 1 (34 cases); cases file current (99 cases total) |
| EXT-009 Solvarium adopts EXT-007/008 | next (another agent) | steps 1-10 in docs/adopt-access-and-feedback.md |
| EXT-010 Clausarium adopts EXT-007/008 | open | Clausarium unchanged in this work (docs only) |

## Notes

- Copied from Solvarium `main` at `561dd8c26`. Changes on copy: `safeZip.js` has a plain English zip-bomb message instead of
  Solvarium's i18n `tr()`; `localRegistry.js` has a local `bestEffort`; the shared-runtime test dropped its Solvarium half
  (it needs Solvarium's engine; it stays in Solvarium as `test:plg-shared-runtime`).
- Solvarium is unchanged. Solvarium's roadmap card C22 (Teams UI into the shared package) waits for EXT-004.
- Not checked: the IndexedDB registry backend (no browser test here, as in Solvarium); Windows / Linux runs.
- EXT-007/008 (09-Dec-2026): moved from Clausarium `main` at `ee48b87a` (share_gate.rs, share_admin.rs,
  platform/feedback.rs, ShareAdminWindow.jsx, FeedbackWindow.jsx, LoginPage / UserChip, share-session.js). No new
  external Rust dependency: crypto (HMAC-SHA256, random, sealed admin copy) comes from the app through `Crypto`; the
  tests use a test-only SHA-256 in `crates/yravg-access-core/tests/support`. If the owner OKs `hmac` + `sha2` +
  `getrandom` here, a default `Crypto` could ship in the crate. Not checked: a real browser render of the shared views
  (tested through a fake React in node), Windows / Linux runs, the views inside a real app window.
