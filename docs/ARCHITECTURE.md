# Architecture and order of work

## Shape (owner 05-Dec-2026)

- One repo for everything apps share about extensions, like craft-extensions: Rust crates for the contract and the store,
  JS for the runtime the browser apps load. Each app keeps only its **adapter** (its methods, scopes and placements).
- Rust first for new contract and store logic (Clausarium rule of 22-Nov-2026). JS stays where it runs in the browser
  (frames, workers, the SDK). Where both exist, `cases/` holds the JS answers and Rust must match them.
- Replaces Clausarium PRD decision 8 ("shell code: shared package"). yravgHub is not used for now (owner 05-Dec-2026).

## Cards

| Card | What | State |
|---|---|---|
| EXT-001 | Repo, JS runtime + SDK + package copied from Solvarium with tests, Rust core twin with case parity | done (first commit) |
| EXT-002 | Split `manifest.js` into neutral rules + per-app tables (Solvarium tables move back to Solvarium's adapter); port the neutral manifest check to Rust | next |
| EXT-003 | `yravg-ext-store` crate: on-disk store, bounded unpacking, atomic install, enable per app (craft-ext-store shape) | open |
| EXT-004 | Solvarium imports `@yravg/extensions` instead of `app/src/plugins/shared` (git dependency), all its `test:plg-*` still green | open |
| EXT-005 | Clausarium adapter: first scopes (letters:read, cops:read, registers:read), Extensions screen with the next free C-number | open |
| EXT-006 | Decide public release + licence (Apache-2.0 OR MIT like craft-extensions) | owner decision |
| EXT-007 | People & Access shared: `crates/yravg-access-core` (people, passcodes, roles, per-project access, sessions, login limit, access log, admin routes as plain functions; crypto + policy through the app), browser rules `js/access/`, UI parts `js/ui/people-access.js` + `sign-in.js`, reference adapter; guide `docs/adopt-access-and-feedback.md` | done (09-Dec-2026) |
| EXT-008 | Feedback inbox shared: `crates/yravg-feedback-core` (note model, states, limits, store, claim / fixed flow), `js/feedback/rules.js`, UI part `js/ui/feedback-inbox.js` | done (09-Dec-2026) |
| EXT-009 | Solvarium adopts EXT-007/008 (its own screen numbers, favourites, r= links; its Crypto with hmac + sha2) | next (another agent) |
| EXT-010 | Clausarium adopts EXT-007/008 in place of `share_gate.rs` / `share_admin.rs` / `platform/feedback.rs` and its two windows; drop the `passcodes*.txt` fallback | open |

## Access and feedback (EXT-007, EXT-008)

Same shape as the extension core: Rust owns the contract and the store, JS owns what runs in the browser, and
`cases/access-feedback-cases.json` (generated from the JS rules) holds every rule both have; Rust must match it. The
crates have no crypto, clock or HTTP dependency: the app passes a `Crypto` (HMAC-SHA256, random bytes, optional sealed
admin copy; proven by `crypto::self_check`), a `Policy`, a time stamp and its HTTP layer. Adoption guide:
`docs/adopt-access-and-feedback.md`.

## How an app consumes it

`"@yravg/extensions": "github:yravg/yravg-extensions#<sha>"` in the app's package.json (private repo: the machine needs
GitHub access), and `yravg-ext-core = { git = "https://github.com/yravg/yravg-extensions", rev = "<sha>" }` in Cargo.
Pin a commit, never a branch.
