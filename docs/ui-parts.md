# UI parts: standard names and extension slots

Which visible part of a yravg app each extension slot plugs into, named with the family's standard UI vocabulary.

- **Canonical list:** `yravgbuilder/skills/yravgbuilder-ui/references/ui-parts.md` in github.com/yravg/yra-skills (pull request https://github.com/yravg/yra-skills/pull/4 until merged). This file must match it: change a name there first, then here. Clausarium's copy with component files is `GLOSSARY.md` "UI parts" in github.com/yravg/Clausarium.
- **Rule:** name UI parts with these words in specs, manifests' help text, handoffs and chat.
- **Code is not renamed.** The placement values below are a public contract; extensions already use them. Where a value's wording clashes with the standard name it is listed under "Naming gaps", not changed.

## Slot map

Source: `js/package/manifest.js` (`PLACEMENTS`, `OPEN_AS`, `MOD_POINTS`). Some placements are Solvarium-specific until EXT-002 splits the tables.

### PLACEMENTS (`placements[].at`)

| Value | Standard UI part | Note |
|---|---|---|
| `ribbon.group` | Ribbon (a group of toolbar buttons on it) | |
| `main.tab` | Screen in the main area (shown in the Top row) | naming gap: a Screen is not a tab |
| `dock.right` | Right pane (inspector) | |
| `dock.bottom` | Bottom panel | |
| `projectWindow.tile` | Card in the project window's card grid | naming gap: tile = card |
| `palette` | Command palette entry | naming gap: term not yet in the vocabulary |
| `gantt.rowMenu` | Menu (context menu) on a Gantt row | |
| `gantt.barMenu` | Menu (context menu) on a Gantt bar | |
| `link.menu` | Menu (context menu) on a link | |
| `resource.menu` | Menu (context menu) on a resource | |
| `wbs.menu` | Menu (context menu) on a WBS node | |
| `level.menu` | Menu for levelling | |
| `inspector.section` | Section inside the Right pane (inspector) | |
| `gantt.column` | Table column (Gantt table) | |
| `kpi.card` | Card (KPI card) | |
| `dashboard.tile` | Card on a dashboard card grid | naming gap: tile = card |
| `file.import` | Menu item in the File menu | |
| `file.export` | Menu item in the File menu | |
| `report.export` | Menu item in the report export menu | |
| `xl.ribbon` | Ribbon of the spreadsheet view | |
| `validation.check` | no UI part: a check rule (results show as list rows / status pills) | |
| `agent.tool` | no UI part: a tool the AI assistant can call | |
| `project.opened`, `project.saved`, `cpm.solved`, `plan.levelled`, `progress.updated` | no UI part: event hooks | |
| `routine.cadence` | no UI part: scheduled run | |

### OPEN_AS (`placements[].openAs`)

| Value | Standard UI part | Note |
|---|---|---|
| `window` | Floating window | |
| `panel` | Pane (Right pane or Bottom panel, by placement) | naming gap: "panel" covers both pane and panel |
| `dialog` | Dialog (modal) | |
| `popover` | Popover | |

### MOD_POINTS (`contributes`)

| Value | Standard UI part | Note |
|---|---|---|
| `homePanel` | Work pane tab (on Home it opens as a tab in the Work pane) | naming gap: called "panel", it is a tab |
| `band` | Banner strip at the top of the Home page | naming gap: "band"; vocabulary has only Error banner |
| `statusItem` | Status bar item | |
| `slashCommand` | Slash command: entry in the composer's slash menu (Menu) | |
| `homeMenuItem` | Menu item in a Home menu tab | |

## Naming gaps

Values whose wording differs from the standard name. Not renamed (renaming breaks extensions); use the standard name in prose and help text.

| Value | Says | Standard name | Proposal (owner decides) |
|---|---|---|---|
| `main.tab` | tab | Screen (main area) | keep value; doc says Screen |
| `projectWindow.tile`, `dashboard.tile` | tile | Card | keep value; doc says Card |
| `openAs: panel` | panel | Right pane / Bottom panel | keep value; doc names the pane |
| `homePanel` | panel | Work pane tab | keep value; doc says Work pane tab |
| `band` | band | Banner (not yet a standard term) | add "Banner" to the vocabulary |
| `palette` | palette | Command palette (not yet a standard term) | add "Command palette" to the vocabulary |

## Standard vocabulary (short form)

Full table with "what it looks like": the canonical file above. Screen is the workspace unit (permanent number C<n> / F<n>); tab is only the UI control.

### Shell / frame

| Standard name | Avoid |
|---|---|
| App frame (shell) | Layout, chrome, wrapper |
| Header (top bar) | Navbar, title bar, menu bar |
| Ribbon | Toolbar, action bar |
| Top row (Screen tabs) | Breadcrumb bar, tab strip |
| Breadcrumb | Crumbs trail, path bar |
| Main area | Canvas, body, content pane |
| Screen (workspace name) | Tab, view, page |
| Screen number | ID, code, page number |
| Floating window | Popup, modal, child window |
| Favourite star | Bookmark icon, pin |
| Status bar | Footer, bottom bar |
| Status bar item | Footer link, badge |

### Panes

| Standard name | Avoid |
|---|---|
| Left pane | Sidebar, left menu, drawer |
| Navigation (workspace name) | Sidebar, left menu |
| Navigation Favourite (workspace name) | Nav bookmark, pinned sidebar |
| Favourite (workspace name) | Bookmark, shortcut, pinned tab |
| Thread (workspace name) | Sub-nav, nested sidebar |
| Left rail | Icon bar, activity bar, dock |
| Right pane (inspector) | Properties panel, side panel, details drawer |
| Bottom panel | Footer panel, console, tray |
| Work pane | Side panel, preview pane, drawer |
| Split view | Two-column layout, divider view |
| Splitter (resize handle) | Divider, gutter, thread line |
| Bottom sheet | Drawer, popup |

### Chat composer

| Standard name | Avoid |
|---|---|
| Context chip | Eyebrow, breadcrumb pill, tag |
| Hero heading | Title, banner, H1 |
| Subtitle | Tagline, caption, description |
| Composer | Prompt box, chat input, text area |
| Composer input | Textarea, prompt field |
| Placeholder | Ghost text, hint |
| Composer toolbar | Action row, footer, button bar |
| Send button | Submit, go |
| Model picker | Model chip, engine selector |
| Hint text | Helper note, footnote, caption |
| Suggestion chips | Quick actions, pills, prompt cards |
| Message bubble | Chat row, card |
| Jump-to-latest button | Scroll button |

### Navigation

| Standard name | Avoid |
|---|---|
| Tabs | Pills, sections, sub-menu |
| Tab bar | Tab strip, top row (for Screens use Top row) |
| Tab | Pill, page |
| New-tab button | Add button, plus |
| Segmented control | Toggle group, mode tabs, switcher |
| View switcher | Layout toggle, display mode |
| Tree view | Folder list, outline, explorer |
| Expander | Caret, arrow, twisty |
| Text link | Hyperlink button, anchor |

### Lists and data

| Standard name | Avoid |
|---|---|
| Card | Tile, panel, box |
| Card grid | Tile view, gallery |
| List view | Table, rows |
| Table | Grid, register (for the UI part) |
| Count badge | Counter, bubble, tag |
| Item count | Counter, total |
| File-type tag | Extension badge, icon label |
| "Open with" button | Open-in, launcher |
| Progress bar | Meter, gauge, bar chart |
| Empty state | Blank slate, placeholder |

### Controls

| Standard name | Avoid |
|---|---|
| Button | CTA, action |
| Toolbar button | Icon button, tool |
| Toggle switch | Checkbox, toggle button, slider |
| Dropdown | Select, combo, popup menu |
| Menu | Dropdown (for commands), context list |
| Filter chips | Tags, pills, category buttons |
| Filter tabs | Scope buttons, sub-tabs |
| Search field | Search box, find bar, filter input |
| Close button | X, dismiss |
| Floating action button (FAB) | Bubble, launcher, floating icon |
| Status pill | Badge, tag, chip |

### Feedback and overlays

| Standard name | Avoid |
|---|---|
| Popover | Dropdown panel, flyout, tooltip |
| Dialog (modal) | Popup, alert, window |
| Scrim | Overlay, backdrop, shade |
| Tooltip | Hint, hover text |
| Error banner | Alert, toast, error card |
| Toast | Snackbar, notification, banner |
| Loading indicator | Loader, busy state |
