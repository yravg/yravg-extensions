---
name: canvas-first-workspace
description: Brainstorm a Methorium-style UI for an existing app or new editor. Use when asked for canvas-first workspace mockups, Onlook/Warp/Cadcraft/Obvious.ai-inspired editing, or a Workspace vs Browser vs Studio comparison with contextual tools. Produce a visual comparison and recommendation before implementation.
---

# Canvas-first Workspace

Start from one real task. The canvas is the thing being edited, whether it is a drawing, schedule, document or table. Keep it visible while tools change. Default to a local interactive comparison. Respect requests for ideas only, a specific format, or implementation. A brainstorming request alone leaves production code untouched.

## Ground the comparison

1. Inspect the current app, its instructions and the target screen. Infer the object, most frequent edit and costly mistake. Ask only if an unresolved choice would change the design. For a simple form include keeping the existing UI as a candidate.
2. Use the Projects Home Mockups format. Use robo-capture for web captures and mockup-compare when available. Otherwise capture through the host's available browser or native tools. Preserve the actual header, rail, window controls and status bar. Keep a full Before at 1600×900 and check 1024px or the app's smallest supported window. Use fictional data, keeping private captures local.
3. If the baseline is unavailable, label any reconstruction as illustrative and state what could not be verified. For a new app, use a labelled common shell and omit Before. Never invent a screenshot.
4. Use one shared fixture, selection, zoom and starting state. For example, select Design in a Gantt, preview 5 → 6 weeks and show the affected successor. For a clause, preview a redline and linked references. Adapt the task to the host.

## Build one switchable comparison

Put Before, A Workspace, B Browser and C Studio in a comparison bar outside the app. Add a width switch and a one-line rationale per option. Change the body at true scale. Match host typography, density, colours and icons. Keep the comparison controls out of the proposed product.

| Option | Layout to demonstrate | Question to answer |
| --- | --- | --- |
| A Workspace | Persistent left explorer, central editor, contextual right inspector | Does the hierarchy save enough navigation to justify the width? |
| B Browser | Horizontal strip of peer views above the editor, shared inspector | Can users switch views without losing the selected object? |
| C Studio | Maximum work area, on-demand explorer and tool drawers | Does extra space outweigh the cost of revealing controls? |

Use Onlook as a prompt for in-place selection, Cadcraft for precise values and units, Warp for commands beside results and Obvious.ai for guided questions. Use only relevant interactions. Keep manual editing available. For proposed AI features, label simulations and show the target, assumptions and exact diff before Apply.

## Exercise the task

- Select the object, inspect it, preview an edit, cancel, then apply and undo. Keep the proposal across layout switches. Invalidate it if the project, object or underlying revision changes. Use local sample state only in mockups.
- Check keyboard navigation, Escape and focus return. At narrow widths collapse side panels, keep the selected object reachable and check for clipping. Preserve the host's Screen number, favourite, floating window behaviour, command palette and reload link. Layouts share one Screen.
- Run the comparison at both widths. Check every switch, selection and edit path. Distinguish demonstrated interactions from annotations or untested behaviour. For static outputs show the key states as frames.
- Deliver the local comparison path, a short table of visible editor area, actions to first edit and context-loss risk, and one recommended default with its tradeoff. Measure from the same starting point. Mark estimates. Prefer Workspace for a hierarchy, Browser for peer switching and Studio for sustained canvas work.

## Reuse

See [the shared standard](https://github.com/yravg/yravg-extensions/blob/main/docs/standards/workspace.md) and [sample](https://github.com/yravg/yravg-extensions/blob/main/docs/standards/workspace-example.html) when accessible. The workflow above works offline. For requested web implementation, check whether the host already uses @yravg/extensions/ui/workspace.css. Keep selection, drafts, undo and domain commands in the host. Adapt native layouts with native controls.
