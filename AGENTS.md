# time-it

Time-It turns hand-drawn football plays into interactive 3D plays. The user brings the football knowledge; the app brings it to life.

**Draw → Watch → Share.** A play starts as ink on a notebook page. Tap a player and the page becomes 3D, the camera drops behind him, and you see his job on that play and why it matters.

The full product and the play format are in [`docs/spec.md`](docs/spec.md). Task status, dependencies and file ownership are in [`docs/progress.md`](docs/progress.md). Read both before starting a task.

## Principles

1. **The user decides; the app suggests.** Never apply a suggestion on the user's behalf.
2. **User-authored geometry is the source of truth.** Players run the path the user drew.
3. **Route recognition is optional metadata.** The engine never moves a player because of a route name.
4. **Keep raw strokes separate from movement paths.**
5. **Never silently change what the user meant.** Do the closest defined thing and report it, naming the player.
6. **Defense is authored or selected.** No built-in coverage logic.
7. **No predictive football intelligence.** The app never decides who is open, who gets the ball or how a play ends.
8. **1 to 30 players** in a play.
9. **Phone first.** 390 px, touch.
10. **Minimal controls, progressive disclosure.**
11. **Every edit can be undone.**
12. **Keep the rendering quality.**

When watching a play, every screen answers **"What's my job, and why?"** through **Perspective** (any player's view), **Purpose** (why he has his job) and **Timing** (when each action happens relative to everyone else).

Do not add accounts, a backend, voice, AI features or anything else in `docs/spec.md` §13 unless the task asks for it. Do not build features ahead of the task that needs them.

## Stack

React, TypeScript (strict), Vite, Three.js through React Three Fiber, Drei, Zustand, Motion, Zod, Vitest.

Ask before adding any other dependency, and say why it is needed. No UI component libraries.

## Folders

| Folder | Holds | May import |
|---|---|---|
| `src/engine/` | Play schema, validation, migration, simulation, ball, strokes, suggestions | Zod only |
| `src/plays/` | Formations and template plays. Data only. | Types from `engine` |
| `src/editor/` | Immutable edit operations, undo and redo | `engine` |
| `src/library/` | Saved plays, files, links, sharing | `engine` |
| `src/scene/` | Field, players, cameras, drawing input | `engine`, `store.ts` |
| `src/ui/` | Panels, timeline, buttons, screens | `engine`, `store.ts`, `plays`, `library`, `ui/kit` |
| `src/ui/kit/` | Shared visual components in the notebook style | React only |
| `src/store.ts` | Shared state: history, time, selected player, view, mode | `engine`, `editor`, `plays` |

Rules:

- `engine/` and `editor/` never import React, Three.js or the DOM.
- `scene/` and `ui/` never work out where a player should be. They ask the engine.
- `ui/kit/` knows nothing about football.
- Stay inside the folders your task names. If you need a change elsewhere, say so in the pull request instead of making it.
- Shared files have one owner per round, listed in `docs/progress.md`. Do not edit a shared file you do not own.
- Engine code is written only by the tasks that list `src/engine/` in their folders in `docs/progress.md`.

## Coordinates

- Units are yards and seconds. Negative time is before the snap.
- The ball starts at `(0, 0)`. `x` is side to side, and positive is the offense's right. `y` is downfield, and positive is toward the defense.
- The snap is `t = 0`.
- Directions are radians. `0` is downfield, positive turns toward `+x`.
- Only `scene/` converts to Three.js: `(x, y)` becomes `[x, 0, -y]`.

## Play format

Version 1 is defined in `docs/spec.md` §4. In short:

- A play has `version`, `id`, `name`, `players` and an optional `ball`.
- A player has `id`, `team`, `label`, `role`, `start`, `actions` and an optional `job` and `why`.
- Actions are `run`, `wait`, `follow`, `block` and `guard`. Each may say the earliest time it starts with `at`.
- Ball events are `snap`, `handoff` and `throw`.
- `actions: null` means not decided yet. `actions: []` means stays put on purpose.
- Every play is checked by `parsePlay` before anything else sees it. Problems name the player and the problem in one plain sentence.

The engine's interface (`parsePlay`, `checkPlay`, `stateAt`, `ballAt`, `eventsOf`, `momentOf`, `pathOf`, `suggested`, `readStroke`, `setDepth`) is in `docs/spec.md` §5. Same play and same time always give the same answer.

## Look

- Paper, ink and **one** accent color, used only for the selected player. Show problems with ink marks, not a new color.
- Flat view: X's, O's and route lines that look drawn by hand on a playbook page.
- 3D view: simple pieces with a body, shoulders and a head that clearly turns. No faces, no realistic athletes.
- Never use gradients, glass panels, glows, neon, emoji or default rounded cards with shadows.
- Text is short and plain. Explain a football term the first time it appears.

## Motion

- Players speed up, slow into cuts and speed up again. Never move a player at one constant speed.
- Heads turn before bodies.
- Player movement comes only from `stateAt`. Never add easing on top of it.
- Easing is for the page, camera and interface only. The camera never jumps.
- Everything can be interrupted: tapping mid-transition goes smoothly to the new state.
- Respect `prefers-reduced-motion` with a simple fade.

## Cameras

1. **Page:** straight down, flat.
2. **Player:** behind and slightly above the selected player, looking where he looks.
3. **Sideline:** raised, showing every player.

## Working on a task

- One task, one branch, one worktree: branch `t<N>-<short-name>`, worktree `../time-it-t<N>`.
- Never change another task's unmerged branch.
- A task is done only when its pull request is merged into `main`. The orchestrator merges under the rules in `docs/progress.md` ("Merge rules"); nobody else merges.
- Never weaken, skip or delete a test to make it pass. Never claim a check ran on a real phone when it ran in an emulated browser. If a test is wrong, say so in the pull request and explain why.
- When blocked, name the exact task or decision you are waiting for. Do not build a workaround.

## Before opening a pull request

- `npm run build`, `npm run lint` and `npm test` all pass.
- It works at phone width (390 px) with touch.
- Any visible change includes a 10-second screen recording.
- The description says what changed, what you were unsure about and how to check it, and which acceptance criteria from `docs/progress.md` it meets.

## Commits

- The repo owner is the only author. Never add co-author lines, "generated with" lines or tool names to commits or pull requests.
