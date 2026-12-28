# Time-It specification

Version 1 of the play format. Owner of this file: the orchestrator. Changes go through a reviewed pull request. Changes to product direction, the principles in §2 or anything that materially changes the experience need the repo owner's approval.

When this document and the code disagree, the code is wrong unless the pull request that changes the code also changes this document.

## 1. Product

Time-It turns a hand-drawn football play into an interactive 3D play. The user brings the football knowledge. The app brings it to life.

**Draw → Watch → Share.**

- **Draw.** Place players on a notebook page and draw where they go with a finger.
- **Watch.** Tap a player. The page rises into 3D, the camera drops behind him, and you see his job, why it matters and when it happens.
- **Share.** Send the play as a link or a file. The person who opens it sees exactly what you drew.

The question every Watch screen answers: **"What's my job, and why?"** Its three principles, in order:

1. **Perspective:** understand a play from any player's position.
2. **Purpose:** understand why each player has his job.
3. **Timing:** understand when each action happens relative to everyone else.

This is a production product. Every task ships finished, tested work. Nothing is a prototype.

## 2. Principles

These decide every argument. They are listed in priority order.

1. **The user decides; the app suggests.** The app never applies a suggestion on its own. A suggestion is one tap to accept, and accepting it is one undoable step.
2. **User-authored geometry is the source of truth.** Players run the path the user drew. The engine decides speed along the path, not the path.
3. **Route recognition is optional metadata.** A route name such as "dig" is a label on a path. The engine never reads it to move a player.
4. **Raw strokes are kept separately from movement paths.** What the finger drew is stored as it was drawn. The cleaned-up path the player runs is stored next to it.
5. **Never silently change a user's intended action.** If the engine cannot do exactly what was authored, it does the closest thing defined in this spec and reports a problem that names the player.
6. **Defense is explicitly authored or selected.** Defenders move only because of their own actions, written by the user or chosen from a template. There is no built-in coverage logic.
7. **No predictive football intelligence.** The app never decides who is open, who gets the ball, where a defender "should" go or how the play turns out. Every rule in the engine is a written physical or reactive rule in this spec.
8. **1 to 30 players.** A play can be one receiver on air, 7-on-7, 11-on-11 or anything in between.
9. **Phone first.** Designed for a 390 × 844 px portrait touch screen. Desktop is the same app with more room.
10. **Minimal controls, progressive disclosure.** Show the next useful control, not every control. Rare options sit one step deeper.
11. **Every edit can be undone.** No exceptions, including deleting a play from the playbook.
12. **Keep the rendering quality.** The paper page, hand-drawn ink and paper-to-3D rise are the product's identity. New work matches them or does not ship.

## 3. Conventions

### Units and coordinates

- Distances in **yards**, times in **seconds**, angles in **radians**.
- The ball starts at `(0, 0)`. The line of scrimmage is `y = 0`.
- `x` is side to side. Positive is the offense's right.
- `y` is downfield. Positive is toward the defense.
- Directions: `0` points downfield (+y). Positive turns toward +x. So `π/2` points to the offense's right and `π` points back toward the offense.
- Only `src/scene/` converts to Three.js: `(x, y)` becomes `[x, 0, -y]`.

### The field

| Name | Value | Meaning |
|---|---|---|
| `FIELD_HALF_WIDTH` | 26.67 | Sidelines are at `x = ±26.67`. |
| `FIELD_BACK` | -30 | Nothing may be placed behind this line. |
| `FIELD_DEEP` | 70 | Nothing may be placed beyond this line. |

Field position (own 20, red zone) is not modelled. Every play is drawn relative to the ball.

### Time

| Name | Value | Meaning |
|---|---|---|
| snap | `t = 0` | Fixed. |
| `PRE_SNAP_LIMIT` | -10 | No action may start earlier. Negative time is pre-snap movement. |
| `MAX_TIME` | 20 | No play may last longer. |
| `SETTLE` | 1.0 | Extra time after the last thing happens, so the play can be seen to finish. |
| `MIN_LENGTH` | 3.0 | Shortest play, counted from the snap. |
| `DT` | 1/60 | Simulation step. |

## 4. Play format, version 1

A play is a JSON object. It is checked by `parsePlay` before anything else sees it. Objects are strict: unknown keys are errors.

```ts
type Vec = { x: number; y: number }                 // yards

interface Play {
  version: 1
  id: string           // 1–64 characters: a–z, 0–9 and "-"
  name: string         // 1–60 characters
  players: Player[]    // 1–30
  ball?: Ball          // omit for a play with no ball, such as a coverage drill
}

interface Player {
  id: string           // 1–16 characters: A–Z, a–z, 0–9, "_" and "-". Unique in the play. "ball" is reserved.
  team: Team
  label: string        // 1–3 characters drawn on the page, such as "X", "QB", "FS"
  role: Role
  start: Vec & { facing?: number }
  actions: Action[] | null
  job?: string         // 1–90 characters, one short sentence
  why?: string         // 1–90 characters, one short sentence: the explanation of the job
}

type Team = 'offense' | 'defense'

type Role =
  | 'QB' | 'RB' | 'FB' | 'WR' | 'TE' | 'OL'     // offense only
  | 'DL' | 'LB' | 'CB' | 'S'                    // defense only
```

- `id` is stable and never shown. `label` is what the user sees and may repeat.
- `role` sets the player's body: top speed, acceleration, braking and grip in turns (section 6). It never sets behaviour.
- `start.facing` defaults to `0` for offense and `π` for defense.
- Player order in the array is meaningful: it breaks every tie in the engine, so the same play always gives the same answer.

### Unspecified versus stationary

`actions` is required, so the difference cannot be lost by accident.

| Value | Meaning | Engine | Page |
|---|---|---|---|
| `null` | Not decided yet. | Stands at his start. | Drawn with a dashed outline. `checkPlay` warns `no-actions`. |
| `[]` | Stays put on purpose. | Stands at his start. | Drawn normally. No warning. |

After his last action ends, every player holds where he is, facing the way he last faced.

### Actions

Every action may have `at`: the **earliest** time it may start, in seconds. Negative `at` is pre-snap.

```ts
type Action = Run | Wait | Follow | Block | Guard

interface Run {
  do: 'run'
  at?: number
  path: Vec[]           // 1–200 points, all on the field. The player runs from where he is through every point in order.
  speed?: number        // top speed for this run, 1–11 yards per second. Defaults to his body's top speed.
  backpedal?: boolean   // body faces opposite the way he travels, like a quarterback's drop or a cornerback's backpedal
  stroke?: Stroke       // the raw drawing, if the path came from one
  route?: Route         // optional name for the shape, never read by the engine
}

interface Wait   { do: 'wait';   at?: number; for: number }   // 0 < for ≤ 20
interface Follow { do: 'follow'; at?: number; target: string; offset?: Vec; for?: number }
interface Block  { do: 'block';  at?: number; target?: string; for?: number }
interface Guard  { do: 'guard';  at?: number; area: { x: [number, number]; y: [number, number] }; for?: number }

interface Stroke { points: [x: number, y: number, t: number][] }   // yards, yards, seconds since the finger went down. 2–2000 samples.
interface Route  { name: RouteName; depth?: number }               // depth: yards past the line of scrimmage where it breaks
type RouteName = 'flat' | 'slant' | 'out' | 'in' | 'curl' | 'comeback' | 'corner' | 'post' | 'wheel' | 'drag' | 'go'
```

What each action means:

| Action | Plain meaning | Ends |
|---|---|---|
| `run` | Run this line. | When he reaches the last point. |
| `wait` | Stand here. | After `for` seconds. |
| `follow` | Stay with `target`, a player id or `"ball"`, at `offset` from him (default `(0, 0)`). Man coverage, a lead block, a spy. | After `for` seconds, or at the end of the play. |
| `block` | Engage `target`, a player on the other team. With no target, hold this spot and engage the first opponent who comes within reach. | After `for` seconds, or at the end of the play. |
| `guard` | Defend the rectangle `area`. Move to it; inside it, go toward the nearest opponent in it; with nobody in it, go to its centre. Zone coverage. | After `for` seconds, or at the end of the play. |

`follow`, `block` and `guard` with no `for` are **open-ended**: they last until the play ends. Nothing may come after an open-ended action.

### Sequencing and start times

Actions run in order. For action `i`:

```
begin(i) = max(end(i - 1), at(i))
end(-1)  = -∞
at(0)    = 0 when omitted       // the first action starts at the snap unless it says otherwise
at(i)    = -∞ when omitted      // later actions start as soon as the one before ends
```

- If `at` is later than the previous action's end, he holds still until `at`. That is the user's intent.
- If `at` is earlier than the previous action's end, he starts late and `checkPlay` warns `starts-late`, naming the player, the time asked for and the time he actually starts.
- Consecutive `run` actions with no gap between them are run as one continuous line: he keeps his speed through the join rather than stopping.
- A player can move before the snap (`at < 0`) and still be moving at the snap. Football's motion rules are not enforced.

### Play length

```
start = min(0, earliest begin of any action)
end   = min(MAX_TIME, max(MIN_LENGTH, last + SETTLE))
last  = latest of: every action end that is not open-ended, every open-ended action's begin, and every ball event's finish (a catch, the snap arriving)
```

Open-ended actions continue until `end`, so an open-ended action that begins late still gets `SETTLE` seconds on screen. `SETTLE` is clipped at `MAX_TIME`. If `last` is after `MAX_TIME`, that is an error (`too-long`, at most one per player); the engine stops at `MAX_TIME`, and an action that would begin after it keeps its authored begin with zero length. In the timeline, `begin` never exceeds `end`.

### Ball

```ts
interface Ball { events: BallEvent[] }    // in time order

type BallEvent =
  | { type: 'snap';    to: string }               // always at t = 0
  | { type: 'handoff'; to: string; at: number }
  | { type: 'throw';   to: string; at: number }
```

**Possession.** Before the snap, the ball rests at `(0, 0)` and nobody holds it.

| Event | Rules | What happens |
|---|---|---|
| `snap` | First event if present. At most one. `to` is on offense. | The ball travels from `(0, 0)` to `to`. Flight time depends only on distance. He holds it on arrival. |
| `handoff` | `at > 0`. Someone must be holding the ball at `at`. `to` is his teammate and not himself. The two must be within `HANDOFF_REACH` (1.5 yards). | Possession passes instantly. The ball itself moves from the passer's hands to the receiver's over `HANDOFF_BLEND` (0.15 s), following both players, so it never jumps. |
| `throw` | `at > 0`. Someone must be holding the ball at `at`. `to` is any other player, including a defender for an interception the user wants. | The ball flies from the thrower to the point where `to` is at the catch. The catch time is the earliest `c > at` with `c - at = airTime(distance(thrower at at, receiver at c))`. He holds it from `c`. |

- Events must be in strictly increasing time order.
- With no `ball`, or `events: []`, the ball rests at `(0, 0)` all play.
- Catches always succeed. The app does not decide outcomes.
- `airTime(d) = 0.1 + 0.046 · d` seconds, fitted to 50 throws from a real NFL game.
- Snap flight: `0.05 + 0.04 · d` seconds, where `d` is the distance to the receiver where he is when it arrives.
- The ball is carried and caught at hand height, 1.9 yards. A throw's arc comes from gravity, 10.7 yd/s², and is never below the ground.
- A ball event with a problem is skipped. Later events use whoever actually holds the ball.

### Where each check lives

**`parsePlay`** checks everything that needs no simulation:

- shape, types, strict keys, lengths and ranges above
- unique player ids, 1–30 players, `"ball"` not used as an id
- `role` matches `team`
- every start, path point and guard area is on the field; guard areas have positive width and depth
- every `target` and ball `to` names a player in the play, and is not the player himself
- `block.target` is on the other team; `handoff.to` is a teammate; `snap.to` is on offense
- `at` is not before `PRE_SNAP_LIMIT`; nothing follows an open-ended action
- no player follows himself through a chain (`A` follows `B` follows `A`) — `follow-loop`
- ball events: snap first, increasing times, handoffs and throws after the snap

**`checkPlay`** checks everything that needs the simulation:

| Code | Level | Example message |
|---|---|---|
| `no-actions` | warning | `H has no job yet.` |
| `starts-late` | warning | `RB: step 2 starts at 1.4 s, not 1.0 s, because step 1 takes until then.` |
| `overlap-start` | warning | `LG and C start on top of each other.` |
| `leaves-field` | warning | `FS runs off the field at 4.2 s.` (follow, block and guard only; runs are kept on the field by `parsePlay`) |
| `contact-start` | warning | `LG starts his block too close to DT and backs off.` |
| `too-long` | error | `Z is still running at 20 s, the longest a play can last.` |
| `ball-not-held` | error | `QB throws at 2.1 s, but the ball is in the air.` |
| `handoff-too-far` | error | `QB hands off to RB at 0.9 s, but they are 3.4 yards apart.` |
| `catch-unreachable` | error | `QB throws to X at 19.9 s, but the ball cannot reach X before the play ends.` |
| `self-pass` | error | `QB hands off to himself at 1.0 s.` (reachable when a skipped event changes who holds the ball) |
| `handoff-team` | error | `QB hands off to CB at 1.2 s, but CB is on the other team.` (same) |

Ball problems name the player who has the ball (the passer), or the snap's receiver. Each ball event gets at most one problem.

Problems name the player first and say what is wrong in one plain sentence.

**Errors never stop the engine.** `stateAt`, `ballAt` and the rest are total for any play that passed `parsePlay`. A ball event with an error is skipped: the ball stays with its last valid holder. The UI must show every error, so nothing is skipped silently.

### Versions and migration

- `version` is an integer. This document defines version 1.
- **Version 0** is the format on `main` before this spec (`assignments`, `formation`, `defense`, route names). No user has saved a version 0 play: the only version 0 plays are the three built-ins, which T9 rewrites by hand in version 1. Version 0 is therefore **not migrated**; T10 retires it with the legacy engine.
- `parsePlay` runs migrations in order (`1 → 2`, `2 → 3`, …) before validating. Each migration is a pure, deterministic function with fixture tests that are kept forever.
- A migration never drops user data silently. If something cannot be carried over, parsing fails with a problem that names it.
- A play with a newer version than the app knows fails with: `This play was made with a newer version of Time-It.`
- Saving always writes the current version.

### Example

A quarterback snap and a quick slant against one cornerback in man coverage:

```json
{
  "version": 1,
  "id": "quick-slant",
  "name": "Quick slant",
  "players": [
    { "id": "qb", "team": "offense", "label": "QB", "role": "QB", "start": { "x": 0, "y": -5 },
      "actions": [{ "do": "run", "path": [{ "x": 0, "y": -7 }], "backpedal": true }],
      "job": "Take three steps back and throw to X.", "why": "A quick throw beats the rush." },
    { "id": "x", "team": "offense", "label": "X", "role": "WR", "start": { "x": -18, "y": -1 },
      "actions": [{ "do": "run", "path": [{ "x": -18, "y": 4 }, { "x": -12, "y": 9 }],
                    "route": { "name": "slant", "depth": 4 } }],
      "job": "Run 4 yards, then cut sharply inside.", "why": "You get inside the cornerback before he can turn." },
    { "id": "lcb", "team": "defense", "label": "CB", "role": "CB", "start": { "x": -18, "y": 6 },
      "actions": [{ "do": "follow", "target": "x", "offset": { "x": 1, "y": 1 } }] }
  ],
  "ball": { "events": [{ "type": "snap", "to": "qb" }, { "type": "throw", "to": "x", "at": 1.1 }] }
}
```

## 5. Engine interface

`src/engine/` is pure TypeScript. It imports Zod and nothing else: no React, no Three.js, no DOM, no `Date`, no `Math.random`.

```ts
parsePlay(input: unknown): { ok: true; play: Play } | { ok: false; problems: Problem[] }
checkPlay(play: Play): Problem[]
stateAt(play: Play, t: number): Record<string, PlayerState>
ballAt(play: Play, t: number): BallState
eventsOf(play: Play): Timeline
momentOf(play: Play, playerId: string): number
pathOf(play: Play, playerId: string): PathPiece[]
suggested(play: Play): Suggestion[]
readStroke(stroke: Stroke, from: { at: Vec; team: Team; attach?: Attach; reach?: number }): { path: Vec[]; route: Route | null; shift: Vec; reached: boolean } | null
// Attach = 'auto' | 'always' | 'never'
setDepth(play: Play, playerId: string, action: number, depth: number): Play
```

```ts
interface Problem {
  level: 'error' | 'warning'
  code: string                    // stable, from the tables above
  player?: string                 // player id
  where: (string | number)[]      // path into the play object
  message: string
}

interface PlayerState {
  x: number; y: number            // yards
  facing: number                  // body direction
  looking: number                 // head direction
  speed: number                   // yards per second
  action: number | null           // index of the action running now, or null
  engaged: string | null          // who he is blocking or being blocked by
  push: number                    // how hard that block is, 0 to 1
}

interface BallState { x: number; y: number; height: number; holder: string | null }

interface Timeline {
  start: number; end: number
  actions: Record<string, { index: number; do: Action['do']; begin: number; end: number }[]>
  ball: { type: BallEvent['type']; from: string | null; to: string; at: number; arrives: number; valid: boolean }[]
}

interface PathPiece { action: number; do: Action['do']; points: (Vec & { t: number })[] }

interface Suggestion {
  kind: string
  player?: string
  message: string                 // "Move the handoff to 0.8 s, when QB and RB meet."
  next: Play                      // the play with the suggestion applied
}
```

| Function | Contract |
|---|---|
| `parsePlay` | Structure and references (section 4). Runs migrations first. Never throws. |
| `checkPlay` | Everything that needs the simulation. Never throws. |
| `stateAt` | Every player at time `t`. `t` is clamped to `[start, end]`. Total and deterministic. |
| `ballAt` | Ball position, height above ground and holder at `t`. |
| `eventsOf` | When each action and ball event begins and ends, after sequencing. |
| `momentOf` | The moment his job matters, for the job card and camera: the first time he receives the snap, hands off, receives a handoff, throws or catches the ball; otherwise his first sharp cut (a turn of 45° or more on a run); otherwise his first block contact; otherwise the start of his first action; otherwise `0`. |
| `pathOf` | The line he actually travels, split by action, with times. For `run` this is the authored path with corners rounded (below). For `follow`, `block` and `guard` it is the simulated trace. |
| `suggested` | Deterministic suggestions, ordered by player then action then kind. Same play, same list. |
| `readStroke` | Turns a raw stroke into a path and an optional route guess. Returns `null` for a tap (stroke shorter than 1 yard). `attach` (default `'auto'`) says how the path joins the player: see §7. `shift` is the translation applied (zero unless `'always'` moved it); `reached` says whether the path starts at the player. An unknown `attach` throws. |
| `setDepth` | Moves the break of a named route to a new depth by changing the geometry: the stem stretches, everything after the break shifts by the same amount. Updates `route.depth`. Throws `RangeError` if that action is not a `run` with `route.depth`; the editor never calls it otherwise. |

### Determinism

- Fixed step `DT`. Players are updated in array order. Ties are broken by array order.
- No randomness, no clock, no environment-dependent input.
- Results are cached per play object. Plays are immutable, so the cache is always correct.
- Same play and same `t` give identical numbers on the same platform, every time.

### Performance

For 22 players each running a 200-point drawn path over about 8 seconds, in Node: a cold simulation takes under 50 ms of thread CPU time (the median of five fresh Node processes, each simulating the play once), and a warm simulation takes under 16 ms of process CPU time (median, measured in its own test file after warm-up). CPU time is used, not elapsed time, so other test files running alongside cannot make the gate fail. T20 checks the same play on an emulated mid-range phone profile. A heavier stress case, a full offensive line in contact with timed blocks and rushers, has a cold budget of 70 ms and the same warm budget, because most of its cold time is V8 compiling the contact code on first use. (It was 60 ms until #37: `main` itself measured 33–62 ms across 12 CI jobs with no engine change.)

## 6. Movement rules

These are the only rules the engine uses to move people. Constants are chosen in the task that implements them and listed here when it merges.

**Bodies.** Each `role` has a top speed, acceleration, braking and grip. Speed along a path is limited by all four: players speed up, slow into cuts and speed up again. Holding top speed on a long straight is allowed; a run is never one constant speed from start to finish. These are simulation settings, not athlete measurements.

| Role | Top (yd/s) | Accel (yd/s²) | Brake (yd/s²) | Grip (yd/s²) |
|---|---:|---:|---:|---:|
| QB | 5 | 7 | 8 | 10 |
| RB | 8.4 | 6.8 | 9 | 14 |
| FB, TE, LB | 7.8 | 6 | 8 | 12 |
| WR | 8.8 | 6.8 | 9 | 15 |
| CB, S | 8.8 | 6.5 | 9 | 15 |
| OL, DL | 5.2 | 4.5 | 6 | 9 |

- A run starts from rest, or from the previous run's speed when joined, and accelerates within these limits.
- A **sharp cut** is a heading change of at least 45° within 2 yards of travel. At a sharp cut the speed limit is at least 1 yd/s below the incoming limit. With under about 1.5 yards of approach the actual drop can be smaller, because there is no room to speed up first; he still slows. At `speed: 1` he stops briefly at each sharp cut.
- On smooth bends, speed is limited by grip and the radius of the circle through three adjacent authored points, so the same curve gives the same speed however densely it was drawn.
- A run ends at rest unless the next action is a run that joins it. When a later run's `at` delays a join, only the runs up to that join are slowed; later runs keep their full limits.
- Turn rates: body `BODY_TURN` = 8 rad/s, head `HEAD_TURN` = 11 rad/s. The head looks ahead along the path `LOOK_EARLY` = 0.3 s. `NECK` = 1.4 rad.
- Public `facing` and `looking` are in (-π, π]. A non-finite `t` means the play start.

**Running a path.** The player runs exactly the authored path, except that sharp corners are rounded with a radius of at most `CUT_RADIUS` (0.5 yards). That is the only change the engine may make to geometry, and `pathOf` shows it.

**Following.** He steers toward `target + offset` with his body's limits and a reaction delay of `REACTION` (0.2 s): he responds to where the target was 0.2 s ago. Following the ball uses one replay of the simulation to know where the ball will be.

**Blocking.** Contact is a physical rule. It never decides who wins a block.

| Constant | Value | Meaning |
|---|---|---|
| `REACH` | 2.2 yd | Contact starts when a blocker and an opponent are this close (arm's length for the 3D pieces). |
| `RELEASE_REACH` | 2.45 yd | Contact ends when they are this far apart, so it does not flicker. |
| `CONTACT_GAP` | 1.9 yd | Centres never get closer than this while a block is active: the leaning shoulders of the 3D pieces just touch. |
| `CONTACT_SPEED` | 0.35 | An engaged defender moves at this fraction of his normal step. |
| `PUSH_TIME` | 0.2 s | `push` ramps from 0 to 1 over this time from contact. It is the same for every contact. |

- No contact before the snap. A pre-snap block action can begin (the blocker sets), but contact starts at `t = 0`.
- The gap applies between a player and **every** opposing player who has an active block action within `REACH`, not only his partner, resolved in roster order. Players with no block action are never constrained, so receivers who cross keep their drawn paths.
- An engaged defender is still steered by his own action. The part of his step toward a blocker is removed and the sideways part kept, so he slides around a blocker rather than through him. Head-on against an open-ended block, he is held while the block lasts.
- An untargeted block holds its spot and engages the first opponent to arrive (ties by roster order). A targeted block moves to its target and stops at the gap. Two blockers on one defender form a double team.
- `engaged` shows one partner, the nearest; `push` is 0 to 1.
- A block that begins inside the gap eases apart at the blocker's body limits, never jumping, and `checkPlay` warns `contact-start`.

**Guarding.** As in the action table. Nearest means straight-line distance; ties go to the first player in array order.

**Heads and bodies.** The head turns faster than the body, and no further than `NECK` (about 80°) past the shoulders. Heads turn before bodies. The head looks, in this order of priority:

1. at the ball, if it is in the air toward him, or after any throw has been made;
2. at the throw target, from 1.0 s before he throws (quarterback's eyes);
3. at his block or follow target;
4. at the ball holder while guarding, or at the ball while it is in the air on the snap;
5. where his body faces.

The body faces the way he travels (reversed when backpedalling). Standing still, he keeps his last facing.

**Coverage stance.** During `guard` and `follow`, a player who moves away from or across what his head watches (the cosine between travel and that bearing below −0.2) keeps his body facing it: a backpedal or shuffle. He turns and runs only when his speed stays at or above `BACKPEDAL_SPEED` = 5.5 yd/s for at least `MIN_RUN` = 0.4 s ahead; once running he returns to the stance only below `RESUME_BACKPEDAL` = 4.5 yd/s, and a mode lasts at least 0.5 s. Under `SETTLED_SPEED` = 0.2 yd/s (for example a rusher held by a blocker) he keeps facing what he watches. Positions never depend on facing. `run` and `block` steps are not affected.

## 7. Drawing and recognition

- **A stroke is raw input.** `src/scene/` turns screen touches into field yards and passes the stroke on unchanged. It is stored on the `run` action as `stroke` and never edited afterwards.
- **A path is processed input.** `readStroke` removes jitter and redundant points. The tolerance keeps the order of the drawing: travelling along the path from start to end stays within `STROKE_TOLERANCE` (0.5 yards, inclusive) of travelling along the stroke in the order it was drawn (Fréchet distance). So a run that doubles back keeps its backtrack. The only exception is how the path joins the player, set by `attach`:
  - `'auto'` (default): the first point attaches to the player if the stroke began within `ATTACH_REACH` (1.5 yards, inclusive) of him and attaching does not shrink the stroke below 1 yard.
  - `'always'`: the whole stroke is translated by the vector from its first sample to the player, so its shape is kept and it starts at him, as long as that vector is at most `reach` (yards, inclusive; default `ALWAYS_REACH`, 4 yards). The UI passes the pen-handle distance at the current screen scale plus a little slack (about 7.2 yards at 390 px). `reach` is ignored by `'auto'` and `'never'`; a reach that is not a finite positive number throws. Beyond that the drawn start is kept and `reached` is `false`; the UI names the player. Used when a stroke begins on the pen handle.
  - `'never'`: the drawn start is always kept.
  Tolerance and recognition then run on the resulting line. Raw samples are never changed.
- **Nothing is clamped or cut.** If the faithful path leaves the field or needs more than 200 points, `readStroke` still returns it and `parsePlay` reports the problem, naming the player. The editor refuses that edit and shows the problem. The simplifier is greedy, so a very long, dense stroke can occasionally need more points than the fewest possible; T19 measures this on real strokes.
- **Strokes shorter than 1 yard are taps.** `readStroke` returns `null` only for them.
- `readStroke` takes under 16 ms (median CPU time in Node) for a 2,000-sample stroke.
- **Recognition is a guess.** `readStroke` may return a route name and depth. The editor shows it as a suggestion. It is stored in `route` only when the user accepts it. Defense strokes are never named.
- **`setDepth`** moves the break recognition chose (the vertex at the stored depth). The `route-depth` suggestion offers the nearest whole yard, and only when the result is a valid play.
- **Editing a path by hand** changes `path` and leaves `stroke` alone.
- T19 measures `readStroke` on a fixed set of real strokes and keeps it within these limits.

## 8. Editor

`src/editor/` is pure TypeScript. It imports `src/engine/` and nothing from React, Three.js, `scene`, `ui` or `library`.

- **Operations** are pure functions `(play, …args) => Play`. They never mutate. They return the same object when nothing changes.
- Every operation's result passes `parsePlay`. An operation that would break the structure throws; the UI must not offer it. Plays with `checkPlay` errors are allowed: the user may be halfway through an edit.
- **Removing something others depend on** (a player who is a follow or block target, or receives the ball) removes the dependent actions and events in the same step and returns what it removed, so the UI can say so: "Removing H also removed the throw to H." or "S no longer follows H."
- **History** holds `{ past, present, future }`. Every operation goes through `commit(history, next, label)`. `undo` and `redo` move one step. At most 100 steps are kept.
- **A gesture is one step.** Dragging a player shows a draft while the finger moves and commits once on release.
- Selection, camera, time and view are never in history.
- Accepting a suggestion commits `suggestion.next` as one step.
- **Moving a player** (by hand or by applying a formation) carries his run paths by the same offset and shifts `route.depth` by the change in `y`. Raw strokes, guard areas and follow offsets stay as they are. If any moved route would be invalid, the whole edit is refused, naming each affected player; nothing is clamped and nothing is applied partly.
- **Applying a formation** matches players by label, then role, preferring players already standing on a matching spot. Reapplying the same formation changes nothing.
- **Drawing a run** starts from where the engine has him when the run begins (after any follow, block, guard or wait). If the run carries straight on from an earlier run, it starts from that run's last drawn point. `runOrigin(play, id, index?)` gives that starting point (or `null` when an open-ended action comes first), and `drawRun` uses the same function. `drawRun(play, id, stroke, index?, { attach, reach }?)` passes `attach` and `reach` to `readStroke` and returns `shift` and `reached` with the route guess. If his position at that moment cannot be worked out, the drawn start is kept in every mode, so a problem at the first point stays visible.

## 9. Library

`src/library/` handles saved plays, files and links. It imports `src/engine/`. It may use browser storage, file and URL APIs. It does not import React, `store`, `scene` or `ui`.

- Everything that comes in (storage, a file, a link) passes through `parsePlay`. A play that fails is shown with its problems. It never crashes the app and is never overwritten.
- Saved plays are the play JSON itself, at the current version.
- **Files** are `.json` with the full play, strokes included.
- **Links** carry the play in the URL fragment, `#play=…`: JSON, compressed with the browser's built-in `CompressionStream('deflate-raw')`, base64url encoded. Strokes are left out of links. A link must stay under 8,000 characters; a bigger play is offered as a file instead.
- Input is untrusted. Decompressed size is capped at 256 KB before parsing. Text is rendered by React as text, never as HTML.
- **Saved plays (T12).** Each committed edit is written to its own `time-it:play:…` record, then `time-it:current` is pointed at it; drag drafts are never written and startup writes nothing. A record that fails to open is listed in `time-it:damaged`, never written to again, and reported once: "Your last play could not be opened, so it was kept on this device." When another tab changes `time-it:current`, this tab says so; both tabs' records stay on disk. If storage is blocked: "Plays can't be saved on this device right now."
- **Opening a link or file (T14)** saves it as a new record and points `time-it:current` at it; the previous record is never overwritten. After a link is opened the fragment is cleared. A broken link or file shows its problems and the current play stays as it was.
- **Playbook (T17).** Lists every saved record newest first, damaged ones included (with their problems, exportable, never deleted automatically). Delete removes the row at once with Undo; the record leaves storage only when the user moves on. Anything that would replace a play whose last save failed first asks: "This play is not saved on this device." (Export file, Open anyway, Cancel). Renaming the open play is an undoable edit. A tab is told about another tab only when its own record changes.
- **Sharing (T18).** Share (Watch, beside Draw; and the Playbook) opens the system share sheet where there is one; otherwise it copies the link and says "Link copied."; if both fail, the link is shown to copy by hand. A cancelled share sheet does nothing. A link is the page's origin and path plus `#play=…`, never the query string. A shown link belongs to the play it was made for and disappears when another play opens. A play too big for a link is saved as a file with T14's message. A shared link opens in Watch.
- No backend and no accounts until a task asks for them.

## 10. Interface

### Modes

| Mode | What you do | Default view |
|---|---|---|
| Watch | Tap players, play, scrub, change camera. The existing experience. | Page |
| Draw | Place players, draw paths, set jobs, set the ball. | Page, flat |
| Playbook | Open, create from template, duplicate, rename, delete, share. | List |

### Watch screen

- The panel shows the selected player's job, then his why. The job stays until his `momentOf` or 1 s after the snap, whichever is later, so there is time to read it.
- The timeline marks the snap and every ball event, plus a red tick at the selected player's `momentOf`. A label that would overlap one already shown is hidden and keeps its tick; ball events win over "Start".
- The player picker is one scrolling strip of 44 × 44 px targets for any number of players; a part-hidden label at the edge shows that it scrolls.

### Draw mode gestures

- Tap a player: select him. His panel opens.
- Drag a player: move his start.
- Drag from the pen handle at the end of a selected player's line: draw his next run. The handle sits at his next run's origin, at least 44 px from his mark; a touch inside his mark always moves him. The handle is hidden when his last action is open-ended. The ink is shown from the origin while drawing, and the raw stroke is stored as touched.
- Tap empty paper: deselect. With nobody selected, a tap on empty paper offers "Add a player here".
- Two fingers: pan and zoom the page.
- Undo and redo are always visible in Draw mode.

### Progressive disclosure

1. A selected player shows his label, job and why, and his actions as one line each.
2. Tapping an action opens its options: when it starts, how long, who.
3. Rare options (speed, backpedal, offset, guard area by numbers) sit behind "More".

### Rules for every screen

- Works at 390 px wide with touch. Touch targets are at least 44 × 44 px. Nothing depends on hover.
- Primary controls sit in the bottom half of the screen.
- Text at least 16 px. Short and plain. A football term is explained the first time it appears.
- `prefers-reduced-motion` replaces movement with a simple fade.

## 11. Look and motion

Unchanged from the current app. These rules are kept in `AGENTS.md`:

- Paper, ink and **one** accent color, used only for the selected player. No second color without the repo owner's approval; problems are shown with ink marks (circled, underlined), not color.
- Flat view: X's, O's and route lines drawn by hand on a playbook page. Players with no actions yet are drawn with a dashed outline.
- The page draws each run as authored, clipped to the page. A receiver who is not the target has his line cut where he is 0.5 s before the catch. A run shorter than 2 yd has no arrowhead, and a run followed by a block ends in a block bar.
- 3D view: simple pieces with a body, shoulders and a head that clearly turns. No faces, no realistic athletes.
- No gradients, glass panels, glows, neon, emoji or default rounded cards with shadows.
- Player movement comes only from `stateAt`. Easing is for the page, camera and interface only. The camera never jumps. Everything can be interrupted.
- Cameras: **Page** (straight down), **Player** (behind and slightly above the selected player, looking where he looks), **Sideline** (raised, showing everyone).

**Rendering quality is protected by screenshots.** T2 records reference images of the page, player and sideline views of Dagger at fixed times at 390 × 844. A pull request that changes them must show the old and new images side by side; the reviewer and orchestrator check them before merging, and escalate to the repo owner if the change materially alters the look.

## 12. Modules

| Folder | Holds | May import |
|---|---|---|
| `src/engine/` | Schema, validation, migration, simulation, ball, strokes, suggestions | Zod only |
| `src/plays/` | Formations and template plays. Data only. | Types from `engine` |
| `src/editor/` | Immutable edit operations, undo and redo | `engine` |
| `src/library/` | Saved plays, files, links, sharing | `engine` |
| `src/scene/` | Field, players, cameras, drawing input | `engine`, `store` |
| `src/ui/` | Panels, timeline, buttons, screens | `engine`, `store`, `plays`, `library`, `ui/kit` |
| `src/ui/kit/` | Shared visual components in the notebook style | React only |
| `src/store.ts` | Shared state: history, time, selected player, view, mode | `engine`, `editor`, `plays` |

- `engine` and `editor` never import React or Three.js.
- `scene` and `ui` never work out where a player should be. They ask the engine.
- `ui/kit` knows nothing about football: no store, no engine.

## 13. Not in scope

Until a task asks for them: accounts, a backend, collaboration, voice, AI-generated plays, outcome prediction, automatic defensive coverage, field position, penalties and rule enforcement, video export.

## 14. Current state

Since T10, `main` runs on the version 1 engine and the version 1 Dagger, Mesh and Counter (`src/plays/v1`). The version 0 engine, with its predictive quarterback read and built-in Cover 3, is deleted. Draw (T11, T13, T15, T16), the Playbook (T17) and Sharing (T18) are merged. Left: T19 part 2 (the owner's real strokes) and T20 (production hardening).
