# Handoff: yravg-extensions

## Continue prompt (paste into any agent)

```
Repo github.com/yravg/yravg-extensions (private), branch main. Read AGENTS.md, then docs/ARCHITECTURE.md (cards) and this file.
For UI brainstorming read skills/canvas-first-workspace/SKILL.md and test the comparison at two widths.
For workspace adoption read docs/standards/workspace.md and compare the three layouts on one existing Screen.
Run PLAYWRIGHT_MODULE=<path to playwright/index.mjs> node js/tests/smoke-workspace.mjs.
Canvas board standard (EXT-011) is done: docs/standards/canvas-boards.md, shared code js/canvas/, Rust twin
crates/yravg-screens-core, adopters docs/standards/adopters.md. Milestonium switches to it next (EXT-012, Milestonium
worker); Spekin adopts after (EXT-013, steps in adopters.md).
People & Access / Feedback inbox (EXT-007/008) are done: adopting apps read docs/adopt-access-and-feedback.md;
Solvarium's adoption is EXT-009 (another agent).
Next step here: card EXT-002 (split js/package/manifest.js into neutral rules + per-app tables; port the neutral check to
Rust, JS answers in cases/, Rust must match). Source of the original code: Solvarium app/src/plugins/ (PLG cards,
docs/handoff/extensions-community.md there).
Checks that must pass: npm ci && npm test; cargo fmt --all --check; cargo clippy --release --all-targets -- -D warnings;
cargo test --release; cargo build --release --target wasm32-unknown-unknown -p yravg-ext-core -p yravg-screens-core;
PLAYWRIGHT_MODULE=<path to playwright/index.mjs> npm run test:canvas-smoke. Update this file, push.
```

## Status

| Item | State | Evidence |
|---|---|---|
| Canvas-first workspace | library done, app adoption open | 8f0a820 · npm test, Rust gates, canvas smoke and workspace smoke at 390/1280 passed. Start with Workspace. Host undo, agent integration and native clients untested. |
| Brainstorming skill | done | 10122a7 · skill validator and installed copy match passed. Next try a real host comparison. Fresh-chat discovery and app-specific output untested. |
| Browser distribution | verified 25-Dec-2026 | [Offline consumer gate](../standards/consumer-check.md); public entry points protected; private source and worktree files excluded. |
| EXT-001 repo + JS copy + Rust core | done | first commit; npm test: 86 + 15 pass, cases current; cargo test: 102 cases equal; clippy clean; wasm32 builds |
| EXT-002..006 | open | docs/ARCHITECTURE.md |
| EXT-007 People & Access shared (`yravg-access-core`, `js/access`, `js/ui/people-access.js`, `sign-in.js`) | done 09-Dec-2026 | cargo test: access 15 + parity 1 (65 cases); clippy + fmt clean; npm test: access-feedback 14 pass; byte-identical hash + cookie vs Clausarium (Python-computed vectors); example `reference_adapter` runs |
| EXT-008 Feedback inbox shared (`yravg-feedback-core`, `js/feedback`, `js/ui/feedback-inbox.js`) | done 09-Dec-2026 | cargo test: inbox 3 + parity 1 (34 cases); cases file current (99 cases total) |
| EXT-009 Solvarium adopts EXT-007/008 | next (another agent) | steps 1-10 in docs/adopt-access-and-feedback.md |
| EXT-010 Clausarium adopts EXT-007/008 | open | Clausarium unchanged in this work (docs only) |
| EXT-011 Canvas board standard (`docs/standards/canvas-boards.md`, `js/canvas/`, `crates/yravg-screens-core`, adopters list) | done 12-Dec-2026 | PR https://github.com/yravg/yravg-extensions/pull/2, squash merge `b793d56` (b793d5655b9296e008eb34b3513ef7d2f3a699d3); app check: `npx yravg-canvas-check <app-url>` (or `node <yravg-extensions>/js/canvas/check.mjs <app-url>`) with `canvas-check.config.mjs` at the app root; two independent reviews (7 + 6 findings, all fixed); npm test: canvas 30 pass; cargo: screens parity 43 cases (22 tests, 0 fail); smoke in Chromium: X01 2 states PASS at 0.00 % pixels, X02 FAIL "Not built yet" as meant; shared lock check on Milestonium's own registry + v2 manifest: `lock: 75 screens, PASS` |
| EXT-011 fix round from Milestonium's and Spekin's reports (later states from their own `[data-view]` unit, input-only scenes, first state needs a scene, `--boards-url` for boards that need `./support.js`, Playwright from a CommonJS entry, device-frame boards) | done 12-Dec-2026 | PR https://github.com/yravg/yravg-extensions/pull/4, squash merge `4fa0285` (4fa02859ce190202cc864db3c0c64c1e2e1a7f0d); independent review: 6 findings, all fixed (`e08ef0b`: Node-side reach refused, inputs counted once they went through, reload not an input, no input count never PASS, a run failure exits 2, strings not scanned, a scene that does not load fails its board only); after the fixes the shared check on Milestonium `0a51ef0` gives the same 221 per-state lines as before them, and all 6 Milestonium scene files plus `_lib.mjs` load; npm test: canvas 36 pass; cargo 22 tests 0 fail; smoke: X01 2 states and X04 device frames PASS at 0.00 %, X02 FAIL as meant; Milestonium `0b39cdd` (bundle `index-BO-xIwhY.js`), same build: `tools/board-states.mjs` and the shared check both 0 PASS / 221 FAIL, 216 of 221 states within 0.1 pt with the same verdict; H02 (4 states) 0.55 % through `--boards-url` vs 1.92 % from disk (from disk the shared check gives 1.92 % too); F02:none the same scene error, the shared check also gives its pixels |
| EXT-012 Milestonium switches to the shared canvas tools | next (Milestonium worker) | config and notes in `docs/standards/adopters.md` §1 |
| EXT-013 Spekin adopts the canvas board standard | open | steps 1-7 in `docs/standards/adopters.md` §2 |
| Chart presentation | implemented | [Chart contract](../standards/charts.md), light and dark palettes, SVG and print styles, responsive legends. Verified by js/tests/test-charts.mjs. |
| Signed chart stacks | implemented | [Geometry contract](../standards/charts.md#signed-vertical-stacks), independent positive and negative totals, zero-inclusive range and cumulative clip flags. 5,000 seeded datasets and 12 Chromium SVG checks at 320/1280 px. |
| Project-bound UI callbacks | implemented | [Stateless visit and request predicates](../standards/project-scope.md), host-owned opaque keys, no storage. `js/tests/test-project-scope.mjs` covers stale replies and switch-back. |
| Report presentation | implemented | [Report contract and example](../standards/reports.md), chart-aligned light/dark tokens, responsive preview and print. `npm test` and `npm run test:reports-smoke`: 320/390/1440 px, keyboard, 100 rows on 5 A4 sheets, forced breaks and keep-together verified. |
| Report density and paper | implemented | [Opt-in attributes](../standards/reports.md#optional-paper-settings), no import changes required. Chromium: 120 labels in order across two sheets in each A4 orientation, multilingual text, host and built-in folios, 150 rows on 5 comfortable vs 4 compact sheets. |
| Native preview host | implemented | [Portal contract and example](../standards/reports.md#native-modal-preview). Chromium: three native modal cycles, keyboard/focus return, 120 rows on A4 landscape, portrait handoff, unrelated Letter output restored. |

## Notes

- EXT-011 (12-Dec-2026): taken from Milestonium `yravg/fw-verbatim` (`app/src/workspace/screens.js`, `wins.js`,
  `open.js`, `app/src/lib/palette.js`, `tools/board-diff*.mjs`, `tools/canvas-states-*.mjs`); Milestonium unchanged.
  Changes on the way: settings moved to `canvas-check.config.mjs` (no app storage keys here); boards come from the
  manifest's folder; later states are measured when a scene exports `states` (board side clicks `button[data-state]`);
  `[data-todo]` and extra `data-later` fail a state (Spekin's gate rules); `check.mjs` exits 1 on FAIL. The rule
  "a canvas board must not say after: true" was dropped: Milestonium drew 11 after-screens onto its v2 canvas and the
  flag is history. Not checked: the check against a real app (Milestonium or Spekin); Windows / Linux runs; the
  Command palette or Floating window UI (data and state only here, each app draws its own). Decision for the owner:
  Spekin is public and this repo private (EXT-006); recommended: Spekin runs the check from a sibling checkout until then.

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
