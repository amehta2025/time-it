# time-it

An interactive football playbook for fans. A play starts as an ink drawing on paper. Tap a player and the page becomes 3D, the camera drops behind him, and you see his job on that play and why it matters.

The question every screen answers: **"What's my job, and why?"**

Three principles, in order. If a feature serves none of them, it waits.

1. **Perspective:** understand a play from any player's position.
2. **Purpose:** understand why each player has his job.
3. **Timing:** understand when each action happens relative to everyone else.

## Current goal

One perfect play: **Dagger against Cover 3**. Do not add other plays, accounts, a drawing tool, voice or a backend unless the ticket asks for it.

## Stack

React, TypeScript (strict), Vite, Three.js through React Three Fiber, Drei, Zustand, Motion, Zod, Vitest.

Ask before adding any other dependency. No UI component libraries.

## Folders

| Folder | Holds | May import |
|---|---|---|
| `src/engine/` | Play schema, paths, speed, timing | Zod only |
| `src/plays/` | Play files, data only | Types from `engine` |
| `src/scene/` | Field, players, cameras | `engine`, `store.ts` |
| `src/ui/` | Job card, timeline, buttons | `engine`, `store.ts` |
| `src/store.ts` | Shared state: play, time, selected player, view | `engine`, `plays` |

Rules:

- `engine/` never imports React, Three.js or anything from `scene/` or `ui/`.
- `scene/` and `ui/` never work out where a player should be. They ask the engine.
- Stay inside the folders your ticket names. If you need a change elsewhere, say so in the pull request instead of making it.
- Engine code comes with tests that would fail if the behaviour were wrong, and short comments that explain the maths.

## Coordinates

- Units are yards and seconds.
- The ball is at `(0, 0)`. `x` is side to side, and positive is the offense's right. `y` is downfield, and positive is toward the defense.
- The snap is `t = 0`.
- Only `scene/` converts to Three.js: `(x, y)` becomes `[x, 0, -y]`.

## Play format

Plays store meaning, not paths. The engine turns "dig at 15 yards" into a path from wherever that player lines up.

```json
{
  "id": "dagger",
  "formation": "gun-doubles",
  "defense": "cover-3",
  "assignments": {
    "X": {
      "job": "Run 15 yards, then cut inside.",
      "why": "You're filling the space the slot just cleared.",
      "steps": [{ "do": "route", "route": "dig", "depth": 15 }]
    },
    "RB": {
      "job": "Check for a blitz, then run to the right flat.",
      "why": "You protect first, then give the QB a safe short throw.",
      "steps": [
        { "do": "check-block", "for": 1.0 },
        { "do": "route", "route": "flat", "side": "right" }
      ]
    }
  }
}
```

- `steps` run in order, so one player can do several things. The engine decides the paths and speeds. Every kind of step is listed in `src/engine/schema/play.ts`.
- Every play has all 11 offensive players: `QB RB X H Y Z LT LG C RG RT`.
- Every assignment has a `job` and a `why`, each one short sentence a new fan would understand.
- Every play file is checked with Zod before the engine sees it. Error messages name the player and the problem.

The engine's main function, which everything else depends on:

```ts
stateAt(play, t): Record<PlayerId, {
  x: number; y: number;   // yards
  facing: number;         // body direction, radians, 0 = downfield, positive = toward +x
  looking: number;        // head direction, same convention
  speed: number;          // yards per second
  push: number;           // how hard he is blocking or being blocked, 0 to 1
}>
```

Same play and same time always give the same answer.

## Look

- The page is a **coach's notebook**: warm cream paper, slightly shaky black pen, a few smudges and handwritten notes in capitals.
- Paper, ink and **one** accent color, used only for the selected player.
- Flat view: X's, O's and route lines that look drawn by hand on a playbook page.
- 3D view: simple pieces with a body, shoulders and a head that clearly turns. No faces, no realistic athletes.
- Never use gradients, glass panels, glows, neon, emoji or default rounded cards with shadows.
- The flat page has no explanations. They appear only in the 3D view, one short line at a time.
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
3. **Sideline:** raised, showing all 22 players.

## Before opening a pull request

- `npm run build`, `npm run lint` and `npm test` all pass.
- It works at phone width (390 px) with touch.
- Any visible change includes a 10-second screen recording.
- The description says what changed, what you were unsure about and how to check it.

## Commits

- The repo owner is the only author. Never add co-author lines, "generated with" lines or tool names to commits or pull requests.
