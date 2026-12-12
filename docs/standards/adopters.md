# Adopters of the canvas board standard

Standard: [canvas-boards.md](canvas-boards.md). One row per app; update it when an app moves.

| # | App | Screen numbers | Status |
|---|---|---|---|
| origin | Solvarium | F<n> | origin of the window behaviour (Floating window, Favourite star, `r=` link): `yravgSolvarium app/src/workspace/`, `src/state/viewUrl.js` |
| origin | Clausarium | C<n> | same window behaviour, C numbers (lock-file test) |
| 1 | Milestonium | F01-F45, H01-H07, R01-R11, U01-U12 (75) | reference adopter: has every part, still on its own copies of the tools |
| 2 | Spekin | S02-S57, T01-T02 (45 boards) | to adopt |

## 1. Milestonium (reference)

What it has (branch `yravg/fw-verbatim`, `docs/handoff/feature-windows.md`):

- Registry `app/src/workspace/screens.js` (75 screens, `en` / `id` names, `kw`, `open`, `after`, `proj`), lock
  `app/src/workspace/screens.lock.json`, lock test `tools/app-screens.test.mjs`.
- Command palette `app/src/lib/palette.js` (exact number first, Favourites group), Floating windows `workspace/Float.jsx`,
  `wins.js`, open plan `open.js` (`r=` link), `run.js`.
- Checks: `tools/feature-windows-harness.mjs` (every Screen by Cmd/Ctrl+K, title chip, `r=`, window controls with
  `--deep`), `tools/board-diff.mjs` + `board-diff-core.mjs` (FW.14 pixel and word diff), `tools/canvas-states-check.mjs`
  + `canvas-states-core.mjs` (FW.17, one verdict per state). Manifest `app/canvas-states.json` (75 boards, 221 states)
  from `docs/design/feature-windows-canvas/v2/project`; demo `samples/hookup-2027.yrm.json` + `samples/variants/<ID>.json`;
  scenes `docs/design/feature-windows-canvas/scenes/<ID>.mjs`.
- The shared code here was taken from these files; Milestonium is not changed by this repo.

Measured here (12-Dec-2026, read-only copy of `yravg/fw-verbatim`): the shared lock check on Milestonium's own
registry, lock and v2 manifest prints `lock: 75 screens, PASS`. Its own last state count is 0 PASS / 221 FAIL
(handoff FW.17), so the verbatim work is still ahead.

Switching to the shared tools (the Milestonium worker's job): add `@yravg/extensions`, then this
`canvas-check.config.mjs` at its root, and run the one command.

```js
export default {
  manifest: 'app/canvas-states.json', boards: 'docs/design/feature-windows-canvas/v2/project',
  registry: 'app/src/workspace/screens.js', lock: 'app/src/workspace/screens.lock.json',
  start: '#/home', ready: '.win', overlay: '.ovl', paletteInput: '.pal input',
  demo: 'samples/hookup-2027.yrm.json', variants: 'samples/variants', scenes: 'docs/design/feature-windows-canvas/scenes',
  seed: ({ project }) => {
    if (sessionStorage.getItem('bd.seeded')) return; sessionStorage.setItem('bd.seeded', '1');
    localStorage.setItem('yrt.app.welcome', JSON.stringify('off')); sessionStorage.setItem('yrt.startupSeen', '1');
    if (project) { localStorage.setItem('yrt.projects', JSON.stringify([project])); localStorage.setItem('yrt.app.lastProject', JSON.stringify(project.id)); }
  },
};
```

```sh
node tools/serve.mjs 4471 &   # any static server on the repo root
PLAYWRIGHT_MODULE=app/node_modules/playwright/index.mjs npx yravg-canvas-check http://127.0.0.1:4471/
```

Notes for the switch: the old flags still work (`js/canvas/board-diff.mjs <url> --only --tol --max --out
--board-only`, `js/canvas/states-check.mjs --diff --json`). Differences: boards now come from the manifest's folder
(v2), not `feature-windows-canvas/project`, and load from disk (`file://`) instead of the static server (set
`boardsUrl: 'http://127.0.0.1:4471/docs/design/feature-windows-canvas/v2/project/'` if a board needs served assets); a
scene may `export const states` so later states are measured (result id `<ID>:<state>`); `--skip <ID>:<state>,...`
leaves single states out as SKIP; a `[data-todo]` stand-in or extra `data-later` controls now fail a state;
`check.mjs` exits 1 on any FAIL and 2 on a missing setting (the single steps still exit 0 after a run, 1 on a bad
manifest, 2 on a missing setting).

## 2. Spekin (to adopt)

Spekin (public, Apache-2.0) already draws every board with `data-screen` and has `docs/design/spekin-canvas/canvas-states.json`
(45 boards S02-S57, T01, T02) and its own state gate `tools/harness/state-gate.mjs` (click paths in
`tools/harness/paths`, `.sp-app` root, `[data-todo]`, `data-later`, 1 %). Missing: a Screen registry with a lock
file, every Screen in a Command palette (Cmd/Ctrl+K is only on Projects Home), numbered titles with the Favourite
star, and the `r=` link.

Steps (each one commit in Spekin, its gate green after each):

1. Dependency: this repo is private and Spekin is public, so until EXT-006 (licence) decides, run the shared check from a
   sibling checkout (`node ../yravg-extensions/js/canvas/check.mjs`) and keep `npm run harness` as Spekin's CI gate.
   After EXT-006 makes this repo public, add `"@yravg/extensions": "github:yravg/yravg-extensions#<sha>"`.
2. Registry `apps/web/src/workspace/screens.ts`: one entry per board of `canvas-states.json`, number = board ID, `en` =
   board title, `kw`, `open` (route + `?artifact=` where the Planning boards share a route). Lock
   `apps/web/src/workspace/screens.lock.json` written with `lockFrom`.
3. Lock test (vitest): `checkLock(SCREENS, lock, { canvas, contiguous: false })` equals `[]` (Spekin's series already
   has gaps: S01, S03 ... were never drawn; next free numbers are S58 and T03).
4. Command palette everywhere (not only Projects Home): `paletteEntries(SCREENS, { favs })` + `exactId`; Cmd/Ctrl+K
   from any Screen.
5. Number chip and Favourite star in each Screen title; Floating windows for panels opened from the palette
   (`wins.js`); `r=<number>` in the URL (`link.js`), reload reopens it.
6. `canvas-check.config.mjs` at the root: `manifest: 'docs/design/spekin-canvas/canvas-states.json'`, `boards:
   'docs/design/spekin-canvas/project'`, `registry`, `lock`, `contiguous: false`, `boardWindow: '.sp-app, .int-app,
   .gpa-pub, .gpa-iv'`, `ready: '.sp-app, .int-app, .gpa-pub, .gpa-iv'`, and scenes generated from
   `tools/harness/paths` (one `scenes/<ID>.mjs` per board, `export const states` for its later states). The live-only
   boards (`tools/harness/live-only.json`, S42-S57) stay out of the sample-mode run through the config's `skip`
   list, built in the config file itself:
   `skip: manifest.filter(b => live.boards.includes(b.board)).flatMap(b => b.states.map(s => b.screen + ':' + s.state))`
   (they print as `SKIP`, never PASS). Spekin's boards link `spekin.css` and `./support.js` relatively, so they load
   from disk; no `boardsUrl` needed (the app URL only serves the app).
7. Run `node ../yravg-extensions/js/canvas/check.mjs http://127.0.0.1:5173/` (exit 0 = every state PASS and the lock
   check PASS, 1 = something failed, 2 = a setting is missing); it must match `npm run harness` state for state before
   it replaces it. Record the counts in `docs/handoff/implementation.md` and update the table above.
