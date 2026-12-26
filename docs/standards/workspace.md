# Canvas-first workspace

Use this pattern when someone repeatedly selects, inspects and changes an object.
Keep the drawing, schedule, document or table visible while tools change around it.
For a short form or a single decision, start with the existing screen.

[Open the interactive example locally](workspace-example.html). Select Design, change
5 weeks to 6, preview, switch layouts and apply. Switch to Activity list to see the same edit.
The sample uses in-memory data and resets on reload.

## Three layouts for one task

| Layout | Where views live | Choose it when |
|---|---|---|
| Workspace | Persistent left explorer, collapsible on small screens | Users move through a hierarchy while editing. Start here. |
| Browser | Scrollable horizontal strip above the work | Users compare a few peer views frequently. |
| Studio | Explorer opens over the work on demand | Drawing, reading or playback needs the most space. |

These are layout preferences within one Screen. Keep selection, draft, viewport,
undo history and active tool in the host. A layout change must never reload the project.
Preserve the host's Screen number, favourite, floating window controls, command palette
and reload link per [canvas boards](canvas-boards.md).

## Brainstorming prompt

> Show Before and three labelled options (Workspace, Browser, Studio) inside
> the app's real chrome. Use the same fictional record, viewport and task throughout.
> Identify the primary object and the most frequent edit. Show selection on the canvas,
> a contextual inspector and a command that previews a change. Show exactly what changes
> after Apply, what Cancel preserves and how to undo. Include a narrow view, keyboard
> path and stale selection state. Compare visible work area, steps to the first edit
> and risk of losing context. Recommend one default and explain the tradeoff.

The reference lenses for this exercise are Onlook for selecting in place,
Obvious.ai for guided questions, Warp for commands alongside results and Cadcraft
for precise object editing. These are design prompts. The layout names and behaviour
come from Methorium 2fdf6e6, src/viewer/lab/wsShell.ts and wsShell.css.

## Adoption

Import `@yravg/extensions/ui/workspace.css` in a bundler. Copy the example's
markup into a height-constrained host. Use .yr-bar for project context and layout,
.yr-nav for views, .yr-canvas for the existing editor and .yr-tool for one inspector,
review or agent panel. Override --paper, --edge, --accent and --active on .yr-workspace.
Use the container width for drawer decisions when embedded in floating windows.
Keep hidden panels out of the tab order, support Escape and restore trigger focus.
Persist only the layout preference under an app-specific key.

| App | Select | Preview before applying |
|---|---|---|
| Methorium | A model member | Changed dimension and affected studies |
| Solvarium | A Gantt activity | Duration and downstream dates |
| Clausarium | A clause | Redline and affected references |

The host implements domain actions. For an assistant, show the target, assumptions,
old and proposed values, then recheck the project, selection and revision before
applying one undoable transaction. Invalidate stale proposals and label outdated results.
The example demonstrates manual preview only. It includes no agent, persistence or undo.
