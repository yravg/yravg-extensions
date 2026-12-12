# Standard: canvas boards are features (Screen numbers, Command palette, verbatim check)

Owner request 12-Dec-2026: every canvas has its boards as features, each found with Cmd/Ctrl+K, so an app built with
/canvas-to-app is truly verbatim and easy to check. Applies to every yravg app built from a canvas (adopters:
[adopters.md](adopters.md)). UI part names follow `docs/ui-parts.md` (branch `docs/ui-parts`, PR #1, until merged):
Screen, Screen number, Floating window, Favourite star, Command palette, Navigation.

## 1. One board = one feature = one Screen

- Every canvas board is one Screen with a **permanent Screen number equal to the board ID**: F01, H01, R01, U01, S02,
  T01 ... (one capital letter and two or three digits with no spare leading zero: F01-F09, F10-F999; F00, F001 and
  F010 are not numbers; the letter is the board's series). Typed spellings (`f8`, `F008`) resolve to the one form.
- A screen built after the canvas takes the **next free number** in its series (one above the highest ever used, lock
  file included) and says `after: true`. A number is **never changed, removed or reused**.
- Feature IDs inside a board (`data-feature="FT101"`) are not Screen numbers; one Screen holds many features.

## 2. Registry, lock file, lock test (per app)

- **Registry**: one pure-data module in the app (Milestonium: `app/src/workspace/screens.js`) exporting
  `SCREENS = [{ n, en, kw, open, after?, proj? }]` (other languages as `names: { id: '...' }`, or the field named by the
  language). `open` is the app's own (view, sheet, route, app window ...); the shared code never reads it.
- **Lock file** next to it (`screens.lock.json`: `{ note, screens: { "<n>": "<name>" } }`).
- **Lock test** in the app's test run: `checkLock(SCREENS, lock, { canvas })` from `@yravg/extensions/canvas/screens`
  must return `[]`. It fails when a locked number is removed or renamed, a screen is not locked, a number is malformed
  or doubled, a series has a gap (turn off with `contiguous: false` for a canvas that already has gaps), a canvas board
  has no screen, or a screen not on the canvas lacks `after: true`. `nextFree(SCREENS, 'F', lock)` names the next
  number; `lockFrom(SCREENS, lock)` writes the new lock (old entries kept).
- Rust twin: `crates/yravg-screens-core` (`norm_number`, `check_lock`, `next_free`) answers the same cases
  (`cases/screens-cases.json`).

## 3. Every Screen is in the Command palette and opens like Solvarium

- **Command palette (Cmd/Ctrl+K)** lists every registered Screen by number, name and keywords:
  `paletteEntries(SCREENS, { lang, favs })` gives `{ id: 'scr:F08', kind: 'screen', n, label: 'F08 · Grid tab',
  keywords, fav }`. Typing a number in any spelling (`F08`, `f8`, `8` in keywords) finds it; `exactId` puts an exact
  number first; `rankPalette` / `groupPalette` order and group (exact, recent, Favourites, Screens, then the app's own
  kinds). Data only: the app renders the palette with its own UI.
- Opening a Screen shows it as a **numbered tab** (project views, pages) or a **Floating window** (sheets, dialogs):
  number in the title, **Favourite star**, minimise / restore, maximise, dock / undock, drag and resize (pure state in
  `@yravg/extensions/canvas/wins`; the app keeps the store and the view).
- The link carries **`r=<number>`** for the front window, so a reload reopens it (`rOf`, `withR` in
  `@yravg/extensions/canvas/link`). This is Solvarium's behaviour (`yravgSolvarium app/src/workspace/`,
  `src/state/viewUrl.js`); Clausarium uses C<n> numbers the same way.
- The Screen's root element carries `data-screen="<n>"`; a chip with `data-screen-chip="<n>"` (or the selected tab with
  `data-screen-tab`) shows the number in its title.

## 4. Board-to-app contract

| On the board (spec-to-canvas) | In the app |
|---|---|
| `class="board" data-screen="F04"` | the Screen's root `data-screen="F04"`, registry entry F04 |
| `data-feature="FT104"` on NEW / PARTIAL marks and controls | the feature is built on that Screen |
| `data-does="..."` on a control | the control does exactly that |
| `data-later="..."` + a LATER tag | may stay `data-later` in the app; the app never has more `data-later` controls than the board |
| `li.state[data-state]` with `Entry:` (a click path) and `Data:` | a scene drives the Entry path; the Data comes from the demo project |
| switch buttons `button[data-state]` | the board's later states (the check clicks them) |

- **Manifest**: `canvas-states.json`, written by `node <spec-to-canvas>/scripts/lint_boards.mjs <boards> --manifest
  <app>/canvas-states.json`: `[{ board, hash, screen, features, states: [{ state, entry, data }], controls: [{ does,
  feature }], later }]`; `hash` = sha256 of the board file, first 16 hex. A board edited after the manifest fails
  every state until the manifest is rewritten.
- **Shared demo project**: one demo project for all boards (Milestonium: `samples/hookup-2027.yrm.json`) and one
  optional **variant per board** (`variants/<ID>.json`: `{ items: { <id>: merge patch | null | new }, project: merge
  patch, show: {...} }`, applied by `applyVariant`). The board's numbers come from these files, never typed by hand.
- **Scenes** (`scenes/<ID>.mjs`): `export default async (page, h) => ...` drives the app from the start page into the
  board's state (`h.palette(n)`, `h.state`, `h.project`, `h.show`); `export const states = ['state-2', ...]` lists the
  later states it drives. Without a scene the check opens the Screen by the Command palette.

## 5. "Verbatim" is a pass rule

A board state PASSES only when **all** hold (checked by `yravg-canvas-check`):

1. **Reached by clicks** from the start page (Command palette or the scene's Entry path; no URL shortcut).
2. **Same text in the same order**: every word in the board's window appears in the app in that order (reader marks
   `.note, .newtag, .parttag, .latertag` excluded).
3. **Pixels**: at most **1 %** of pixels differ (a channel differs by more than 24) between the board's window and the
   app at the window's size.
4. **Built**: no "Not built yet" text and no `[data-todo]` stand-in; no more `data-later` controls than the board.
5. **0 page errors**, and the board is unchanged since the manifest.

A later state with no scene driving it is FAIL, never PASS. The lock check must also pass.

## 6. The one command

```sh
npx yravg-canvas-check http://127.0.0.1:<port>/            # with canvas-check.config.mjs at the app root
# or, from a sibling checkout:  node ../yravg-extensions/js/canvas/check.mjs http://127.0.0.1:<port>/ --config canvas-check.config.mjs
```

Prints `lock: ...`, one `PASS` / `FAIL` / `SKIP <screen> <state>  <reason>` line per board state and a summary.

Flags (`--k v` or `--k=v`; `--help` and `--board-only` take no value):

| Flag | What |
|---|---|
| `--manifest`, `--boards`, `--registry`, `--lock`, `--config` | the files (or the same keys in the config) |
| `--only F04,F19` | whole boards to check (any spelling: `f4` is F04) |
| `--skip S49:live,S50:offline` | single states left out, printed as `SKIP` and never counted as PASS (e.g. live-only states in a sample-mode run; config key `skip`) |
| `--tol 24`, `--max 1` | pixel tolerance per channel, % of pixels allowed to differ |
| `--out .checkpoints/board-diff` | board, app and diff PNGs per state plus `results.json` |
| `--board-only` | capture the boards only (sizes, no app) |
| `--diff <results.json>` | verdicts from an earlier run, no browser |
| `--json <file>` | write `{ summary, lock, states }` |
| `--boards-url <url>` | load the boards from this server instead of from disk |

**Boards load from disk** (`file://<boards>/<file>`), so the app URL only has to serve the app. Use `--boards-url` (or
config `boardsUrl`) when a board needs a server (it fetches root-relative `/assets`).

**Exit codes**: `check.mjs` (the gate) exits **0** when every state passes and the lock check passes, **1** when anything
fails (a state, the lock check, a bad manifest, or nothing left to check because every state is skipped), **2** when a
setting is wrong (no URL, manifest or boards folder; a flag with no value; a file not found or not JSON; `--only`
naming a board that is not in the manifest).
The Milestonium-compatible single steps `js/canvas/board-diff.mjs` (flags of `tools/board-diff.mjs`) and
`js/canvas/states-check.mjs` (`--diff`, `--json`) exit 0 after a run, as Milestonium's tools did, and also 1 on a bad
manifest and 2 on a missing setting.

Playwright comes from the app (`npm i -D playwright`) or `PLAYWRIGHT_MODULE=<path to playwright/index.mjs>`.

`canvas-check.config.mjs` (all keys optional; defaults in `js/canvas/cli.js`):

```js
export default {
  manifest: 'app/canvas-states.json', boards: 'docs/design/<canvas>/project',
  registry: 'app/src/workspace/screens.js', lock: 'app/src/workspace/screens.lock.json', contiguous: true,
  start: '#/home', ready: '.win', overlay: '.ovl', paletteKey: 'ControlOrMeta+k', paletteInput: '.pal input',
  boardWindow: '.win, .rwin', boardNotes: '.note, .newtag, .parttag, .latertag', appHidden: '[aria-hidden="true"], .sr-only',
  demo: 'samples/demo.json', variants: 'samples/variants', scenes: 'docs/design/<canvas>/scenes',
  skip: [], boardsUrl: '', out: '.checkpoints/board-diff',
  seed: ({ project, id, state }) => { /* runs in the page before the app loads: put the demo project in storage */ },
};
```

## 7. How the skills use it

- **/spec-to-canvas**: draws every board with `data-screen` = its board ID, `data-feature` / `data-does` /
  `data-later` on controls and a States card; `lint_boards.mjs --manifest` writes `canvas-states.json` into the app.
  New boards take the next free number in their series.
- **/canvas-to-app**: per board, adds the registry entry (number = board ID, name = board title) and the lock entry,
  builds the Screen with `data-screen`, makes it reachable from the Command palette, writes the scene for each later
  state, and is done only when `yravg-canvas-check` prints PASS for every state of that board.

## 8. Adopting it (an app)

1. Add the dependency: `"@yravg/extensions": "github:yravg/yravg-extensions#<sha>"` (devDependency; pin a commit), or
   use a sibling checkout.
2. Write the registry (one entry per board, number = board ID) and `screens.lock.json` (`lockFrom(SCREENS)`).
3. Add the lock test: `assert.deepEqual(checkLock(SCREENS, lock, { canvas: manifest.map(b => ({ screen: b.screen })) }), [])`.
4. Feed the Command palette from `paletteEntries(SCREENS, { lang, favs })`, with `exactId` for typed numbers.
5. Give each Screen's root `data-screen="<n>"`, its title the number chip and the Favourite star; Floating windows with
   `wins.js`; the `r=` link with `link.js`.
6. Write `canvas-states.json` with `lint_boards.mjs --manifest`, the demo project, per-board variants and scenes.
7. Add `canvas-check.config.mjs`; run `npx yravg-canvas-check <url>`; record the PASS count in the app's handoff.
8. Add the app to [adopters.md](adopters.md).
