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
| switch buttons `button[data-state]` | the board's states: the check clicks the state's switch before it measures (the first state may have none) |

- **Manifest**: `canvas-states.json`, written by `node <spec-to-canvas>/scripts/lint_boards.mjs <boards> --manifest
  <app>/canvas-states.json`: `[{ board, hash, screen, features, states: [{ state, entry, data }], controls: [{ does,
  feature }], later }]`; `hash` = sha256 of the board file, first 16 hex. A board edited after the manifest fails
  every state until the manifest is rewritten.
- **Shared demo project**: one demo project for all boards (Milestonium: `samples/hookup-2027.yrm.json`) and one
  optional **variant per board** (`variants/<ID>.json`: `{ items: { <id>: merge patch | null | new }, project: merge
  patch, show: {...} }`, applied by `applyVariant`). The board's numbers come from these files, never typed by hand.
- **Scenes** (`scenes/<ID>.mjs`): `export default async (page, h) => ...` drives the app from the start page into the
  state `h.state` (the first state too; also `h.palette(n)`, `h.project`, `h.show`); `export const states =
  ['state-2', ...]` lists the later states it drives. A default export carrying `.states` (an object keyed by state, as
  Milestonium's `scenes/_lib.mjs` `defineScene` makes) drives exactly those states.
- **Scenes get an input-only page** (`js/canvas/input-only.js`): keyboard, mouse, locators (`locator`, `getByRole`,
  `getByText`, `getByLabel` ... with click, fill, press, focus, setInputFiles, waitFor, count ...), waits (`wait`,
  `waitFor`, `waitForTimeout`, `waitForSelector`), `reload` and `palette`. No `goto`, `evaluate`, storage or init
  scripts, and nothing it returns is a Playwright object (a `reload` resolves to nothing, not a Response); the page is
  frozen and the input count is kept outside the scene's reach. A scene file whose code (comments aside) uses `goto(`,
  `evaluate…(`, `$eval(`, `$$eval(`, `addInitScript`, `localStorage`, `sessionStorage`, `_frame`, `prototype`,
  `globalThis`, `.context(`, `.exposeFunction(`, `.route(`, `.setContent(`, `.addScriptTag(` or `.addStyleTag(` is
  refused before it runs, and so is one that reaches the app from Node instead: `fetch(`, `import(`, `require(`,
  `eval(`, `Function(`, `WebSocket`, `XMLHttpRequest`, file writes (`writeFile`, `appendFile`, `rm`, `unlink`,
  `rename`, `mkdir` ...) or an import of `child_process`, `worker_threads`, `http(s)`, `net`, `tls`, `vm` and the like.
  Reading files (`node:fs` `readFileSync`, `path`, `url`) stays allowed. Every state of a refused board says why
  ("scene uses goto: scenes get an input-only page ... (F04.mjs)"); words inside plain strings (`getByText('prototype')`)
  are text, not code. The scan covers the scene file and the helpers it imports from inside the scenes folder
  (`_lib.mjs`; a problem there says `[in _lib.mjs]`), not modules outside it. A scene that does not load (syntax
  error, missing import) fails its own board only ("scene does not load: ..."). An input counts once it went through
  (a click that throws is not counted); `reload` is allowed but is not an input. A scene that sends no input fails, and
  a result with no input count (an older results file) is never PASS. A library
  that wraps the page again (Milestonium's `defineScene`) works on it; locators passed back to Playwright (`dragTo`,
  `and`, `or`, `filter({ has })`) are handed over as the real ones.
- **Start URLs** (config `startUrls: true`, off by default): the scene may open one same-origin URL itself, as its first
  step and before any input (a deep link into the app, e.g. Spekin's click paths that start at
  `/p/<project>/planning`). A second `goto`, a `goto` after input, or another origin throws; the result records the
  start URL (`start`). With it off, a scene starts on the start page the check opened (`start` key) and `goto` does not
  exist.
- **A state no scene drives is FAIL "no scene drives this state"**, the first state included; it is never measured
  by just opening the Screen from the Command palette.

## 5. "Verbatim" is a pass rule

A board state PASSES only when **all** hold (checked by `yravg-canvas-check`):

1. **Reached by input** from the start page (or, with `startUrls`, from one same-origin start URL opened before any
   input): the board's scene drives the state's Entry path through the input-only page, with at least one input event
   (no URL shortcut after that, no script, no storage). The `seed` the config may give writes the demo project only
   (it gets `{ project, id }`, never the state).
2. **Same text in the same order**: every word in the board's window appears in the app in that order (reader marks
   `boardNotes` excluded on the board; app text inside `appHidden` left out, default `[aria-hidden="true"], .sr-only`:
   set it to `.sr-only` when the app marks drawn text `aria-hidden`, as Spekin does). The words are matched as the
   longest common subsequence, so one absent word is reported alone; the report lists the missing words as runs
   (`words missing 3 in 2 runs: "Jan Feb", "2027"`).
3. **Pixels**: at most **1 %** of pixels differ (a channel differs by more than 24) between the board's window and the
   app at the window's size.
4. **Built**: no "Not built yet" text and no `[data-todo]` stand-in; no more `data-later` controls than the board.
5. **0 page errors**, and the board is unchanged since the manifest.

A state with no scene driving it (the first state too) is FAIL, never PASS. The lock check must also pass.

On the board side each state is measured from its own unit: the state's switch button `button[data-state]` is
clicked, every `[data-view]` unit but `[data-view="<state>"]` is hidden, the NEW / PARTIAL outlines (`boardMarks`,
default `.new, .part, .isnew`) are removed, and the window (`boardWindow`) inside the shown unit is captured, less
`boardInset` px on each side (default 1: the window's border, drawn on the board only; set 0 for a borderless window,
as Spekin's `.sp-app`). The app runs at that inner size and is captured from 0,0.

**Device-frame boards** (one screen drawn at its design size inside a scaled device frame, e.g. Spekin T01 `.mod-dsc`,
T02 `.sp-dframe`) are in scope. The config names the frames and which frame each state shows:

```js
frames: {
  selector: '.mod-dsc, .sp-dframe',          // the frame elements
  hide: '.mod-sbar, .mod-ph-bar, .mod-hb',   // device chrome inside a frame, not part of the app (hidden)
  others: '.mod-dv, .mod-spec, .mod-st',     // labels beside the frames (hidden; the other frames are hidden too)
  window: '.spwin',                          // the window that holds the frames (grown to fit the unscaled frame)
  of: (screen, state) => index | null,       // the frame (index among the shown frames) a state is measured on
},
```

For such a state the frame's scale is removed (its transform and its parents' size limits), it is measured at its
native (design) size with no inset, and the app runs at that size. A state whose `of` gives `null` is measured as a
normal window.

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
config `boardsUrl`) when a board needs a server: it fetches root-relative `/assets`, or **it needs the canvas runtime**.
Interactive boards load the canvas runtime as `./support.js` (the artifact type's `dc-runtime.js`), which is not in
git; from `file://` that load fails and some windows lay out wrong or collapse (Milestonium H02: the wizard sheet
collapses, so every state of that board fails). Such boards only lay out right through `--boards-url`, from a small
server that serves the boards folder and answers `support.js` with the runtime (Milestonium: `tools/board-server.mjs`,
runtime from `DC_RUNTIME`, `.checkpoints/dc-runtime.js` or `~/.cache/milestonium/dc-runtime.js`).

**Exit codes**: `check.mjs` (the gate) exits **0** when every state passes and the lock check passes, **1** when anything
fails (a state, the lock check, a bad manifest, or nothing left to check because every state is skipped), **2** when a
setting is wrong (no URL, manifest or boards folder; a flag with no value; a file not found or not JSON; `--only`
naming a board that is not in the manifest) and on any crash of the run itself (`FAIL run: <ID>: ...`, e.g. no
Playwright browser, the app not answering at the URL, a config selector that does not parse, `frames.of` or `seed`
throwing, the browser gone): a crash is never a verdict. Only a scene's own error is a per-state FAIL ("scene: ...").
The Milestonium-compatible single steps `js/canvas/board-diff.mjs` (flags of `tools/board-diff.mjs`) and
`js/canvas/states-check.mjs` (`--diff`, `--json`) exit 0 after a run, as Milestonium's tools did, and also 1 on a bad
manifest and 2 on a missing setting.

Playwright comes from the app (`npm i -D playwright`, found through its `require` entry, ESM or CommonJS) or
`PLAYWRIGHT_MODULE=<path to playwright/index.mjs>`.

`canvas-check.config.mjs` (all keys optional; defaults in `js/canvas/cli.js`):

```js
export default {
  manifest: 'app/canvas-states.json', boards: 'docs/design/<canvas>/project',
  registry: 'app/src/workspace/screens.js', lock: 'app/src/workspace/screens.lock.json', contiguous: true,
  start: '#/home', ready: '.win', overlay: '.ovl', paletteKey: 'ControlOrMeta+k', paletteInput: '.pal input',
  boardWindow: '.win, .rwin', boardNotes: '.note, .newtag, .parttag, .latertag', appHidden: '[aria-hidden="true"], .sr-only',
  boardMarks: '.new, .part, .isnew', boardInset: 1, boardViewport: { width: 1640, height: 1500 },
  frames: null, startUrls: false,
  demo: 'samples/demo.json', variants: 'samples/variants', scenes: 'docs/design/<canvas>/scenes',
  skip: [], boardsUrl: '', out: '.checkpoints/board-diff',
  seed: ({ project, id }) => { /* runs in the page before the app loads: put the demo project in storage (not per state) */ },
};
```

## 7. How the skills use it

- **/spec-to-canvas**: draws every board with `data-screen` = its board ID, `data-feature` / `data-does` /
  `data-later` on controls and a States card; `lint_boards.mjs --manifest` writes `canvas-states.json` into the app.
  New boards take the next free number in their series.
- **/canvas-to-app**: per board, adds the registry entry (number = board ID, name = board title) and the lock entry,
  builds the Screen with `data-screen`, makes it reachable from the Command palette, writes the scene for every
  state (the first one too), and is done only when `yravg-canvas-check` prints PASS for every state of that board.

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
