# Progress

Owner of this file: the orchestrator. Updated at every status change.

A task is **merged** only when its pull request is merged into `main`. Nothing else counts as done.

Statuses: `not started` · `in progress` · `in review` · `changes requested` · `merged` · `blocked`

## Tracker

| ID | Task | Round | Depends on | Status | Blockers | PR |
|---|---|---|---|---|---|---|
| T0 | Specification | 0 | — | merged | — | #5, #6 |
| T1 | Schema | 1 | T0 | merged | — | #7 |
| T2 | Browser tests | 1 | T0 | merged | — | #12 |
| T3 | Movement | 2 | T1 | merged | — | #11 |
| T4 | UI kit | 2 | T2 | merged | — | #20 |
| T5 | Ball engine | 3 | T3 | merged | — | #14 |
| T6 | Stroke recognition | 3 | T1 | merged | — | #22 |
| T7 | Player interactions | 4 | T3, T5 | merged | — | #18 |
| T8 | Formations and editing | 4 | T1, T6 | merged | — | #25 |
| T9 | Example plays | 5 | T5, T7, T8 | merged | — | #27 |
| T10 | Migration | 5 (after T9) | T2, T9 | merged | — | #30 |
| T11 | Player placement | 6 | T4, T8, T10 | merged | — | #32 |
| T12 | Persistence | 6 | T10 | merged | — | #34 |
| T13 | Drawing | 7 | T6, T11 | merged | — | #39 |
| T14 | Files and links | 7 | T12 | merged | — | #42 |
| T15 | Player panel | 8 | T7, T13 | merged | — | #46 |
| T16 | Ball editing | 9 | T5, T15 | merged | — | #48 |
| T17 | Playbook | 9 | T4, T12, T14 | merged | — | #45 |
| T18 | Sharing | 10 | T14, T17 | merged | — | #50 |
| T19 | Drawing evaluation | 10 | T6, T13 | in progress | Part 2 needs the owner's real strokes | #49 (part 1) |
| T20 | Production hardening | 11 | T1–T19 | not started | All | — |

A task starts when every task it depends on is merged and no in-flight task owns a file it needs (see "Shared files"). Rounds give the planned order and the shared-file owners; a task may start before the rest of the previous round merges if both conditions hold.

## Shared files

One owner per file per round. Anyone else who needs a change lists it in their pull request; the file's owner or the orchestrator makes it after the owning task merges.

| File | Owner |
|---|---|
| `AGENTS.md`, `docs/spec.md`, `docs/progress.md` | Coordinator, always |
| `package.json`, `package-lock.json` | Only a task with an approved dependency, otherwise nobody. Round 1: T2. |
| `.github/workflows/ci.yml`, `vite.config.ts`, `.oxlintrc.json`, `tsconfig*.json` | Round 1: T2. Round 11: T20. Otherwise the coordinator. |
| `src/engine/index.ts` | Round 1: T1. Round 2: T3. Round 3: T5, and T6 may append one export line (second to merge rebases). Round 4: T7. Round 5: T10. Round 10: T19. |
| `src/engine/schema/**` | T1. Afterwards changed only with a spec change. |
| `src/store.ts` | Round 5: T10. Round 6: T11. Round 7: T13. Round 8: T15. Round 9: T16 (T17 lists its store changes and merges after T16). Round 11: T20. |
| `src/App.tsx`, `src/main.tsx` | Round 5: T10. Round 6: T12 (autosave wiring only). Round 7: T14 (opening links only). Round 9: T17. Round 10: T18 follow-up (Plays in every Watch view). Round 11: T20. |
| `src/index.css`, `src/ui/ui.css` | Round 2: T4. Afterwards the task that owns `src/ui/` that round. |

## Tasks

Each task stays inside its folders. Acceptance criteria are checked by the coordinator independently, on the merged branch, before a task is marked merged.

Every pull request also meets the checklist in `AGENTS.md`: build, lint and tests pass; works at 390 px with touch; visible changes come with a 10-second recording.

### T0 · Specification
- **Folders:** `AGENTS.md`, `docs/`
- **Done when:** the orchestrator merges, as authorised by the repo owner, `docs/spec.md`, `docs/progress.md` and the updated `AGENTS.md`.

### T1 · Schema
- **Folders:** `src/engine/` (new `schema/` for version 1; legacy code moved to `src/engine/legacy/`). Mechanical import-path changes in `src/scene/`, `src/ui/`, `src/plays/`, `src/store.ts` to point at `engine/legacy`.
- **Delivers:** the version 1 Zod schema and types (spec §4), field and time constants (§3), `Problem`, `parsePlay` with every parse-level check (§4 "Where each check lives") and the migration runner with no migrations yet.
- **Acceptance:**
  - The spec example parses.
  - One failing test per parse-level rule, each asserting the exact message and the player it names.
  - `actions: null` and `actions: []` both parse and stay distinct after parsing.
  - Version 2 input fails with the "newer version" message.
  - Legacy move changes no behaviour: every existing test passes unmodified.

### T2 · Browser tests
- **Folders:** `e2e/`, `package.json`, CI config, Playwright config.
- **Needs approval:** `@playwright/test` as a dev dependency. It is the only way to drive real touch input and WebGL in a browser in CI. Vitest's browser mode needs it too.
- **Delivers:** a browser test run in CI at 390 × 844 with touch; smoke tests for the current Watch flow (load, tap a player, play, scrub, sideline, back to page); reference screenshots of page, player and sideline views of Dagger at fixed times (spec §11).
- **Acceptance:** tests pass three runs in a row in CI with no retries; screenshots are stable (fixed time, no animation in flight); a deliberate one-pixel-wide ink change makes the screenshot test fail.

### T3 · Movement
- **Folders:** `src/engine/` (new code only; `legacy/` untouched).
- **Delivers:** `stateAt`, `pathOf`, the action half of `eventsOf`, `momentOf` and `checkPlay` for `run` and `wait`, with sequencing, `at`, pre-snap, play length, bodies per role, corner rounding and head rules (spec §4, §6).
- **Acceptance:**
  - Speed rises, falls into a cut and rises again on a dig; never constant over any half second of a run.
  - The travelled line stays within `CUT_RADIUS` of the authored path.
  - Head reaches a new target before the body.
  - Each sequencing case in §4 has a test, including `starts-late` and joined runs keeping speed.
  - Same play and time return identical numbers across repeated calls and fresh copies of the play.
  - Performance budget in §5.

### T4 · UI kit
- **Folders:** `src/ui/kit/`, `src/ui/`, `src/index.css`, `src/ui/ui.css`.
- **Delivers:** the components the current interface already uses (buttons, player picker chips, bottom panel, scrubber), moved into `ui/kit` with one set of style tokens (paper, ink, accent, font). `Overlay` and `Timeline` use them.
- **Acceptance:** T2 screenshots unchanged; kit imports nothing from `store` or `engine`; 44 px touch targets; no new components that nothing uses.

### T5 · Ball engine
- **Folders:** `src/engine/`
- **Delivers:** `ballAt`, the ball half of `eventsOf`, possession, snap flight, handoff, throw with catch-time solving, the ball rows of `checkPlay`, and the `handoff-timing` suggestion in `suggested` ("move the handoff to the first moment they are within reach").
- **Acceptance:** catch time solves the §4 equation to within `DT`; each ball error code has a test; an errored event is skipped and reported, never thrown; the ball's height arc lands at hand height at the catch.

### T6 · Stroke recognition
- **Folders:** `src/engine/`
- **Delivers:** `readStroke`, `setDepth`, and the `route-depth` suggestion (offer the nearest whole yard).
- **Note from T3 review:** movement slows on jittery paths (a near-straight 100-point stroke with ±0.05 yd noise peaks at 4.3 yd/s). `readStroke` must remove that jitter while staying inside the tolerance; test that a jittery straight stroke runs near top speed.
- **Acceptance:** the two-way 0.5-yard tolerance in §7 holds on every test stroke; taps return `null`; defense strokes are never named; `setDepth` keeps the path after the break the same shape; recognition tests for every `RouteName`, drawn from both sides of the ball.

### T7 · Player interactions
- **Folders:** `src/engine/`
- **Delivers:** `follow`, `block` and `guard`, the contact model with its constants written into spec §6, `engaged` and `push` in `PlayerState`.
- **Acceptance:** man coverage trails by the reaction delay; an untargeted block engages the first rusher to arrive; guard ties go to array order; a follow chain resolves the same way every run; performance budget in §5 with all 22 players using these actions.

### T8 · Formations and editing
- **Folders:** `src/plays/` (formations), `src/editor/`
- **Delivers:** formation data (offense and defense starts by label and role); editor operations (add, move, remove and relabel players; set role, job and why; add, change, reorder and remove actions; set ball events; apply a formation; rename a play); history with undo and redo (spec §8).
- **Acceptance:** every operation has a test that the input play is unchanged afterwards (deep-frozen input); every operation's output passes `parsePlay`; removing a referenced player reports what it removed; undo then redo returns the identical object.

### T9 · Example plays
- **Folders:** `src/plays/`
- **Delivers:** Dagger against Cover 3, Mesh and Counter written by hand in version 1, with defense authored explicitly, jobs and whys for all 11 offensive players.
- **Acceptance:** each parses and has no `checkPlay` errors; recordings of each play in page, player and sideline views are checked against the Dagger reference before merging.

### T10 · Migration
- **Folders:** `src/engine/` (delete `legacy/`), `src/scene/`, `src/ui/`, `src/store.ts`, `src/App.tsx`, `src/main.tsx`
- **Delivers:** the app running on the version 1 engine and plays; any player id and 1–30 players in scene and UI; the legacy engine and version 0 plays deleted; migration fixtures for version 1.
- **Also (from T9):** 10-second recordings of Dagger, Mesh and Counter in page, player and sideline views. Add the migration runner test with a real synthetic migration (T1 review L6).
- **Player picker:** option A, a scrolling strip in the existing panel row with 44 × 44 targets; Playwright check at 1, 11, 22 and 30 players at 390 px.
- **Also (from T4):** redesign the player picker so every target is at least 44 × 44 px at 390 px for any player count from 1 to 30 (today's 11-button row is 33 px wide on phones). Raise the timeline labels from 15 to 16 px (`src/ui/kit/kit.css`). Correct the kit's "every control is 44 px" comments once true. Show old and new reference images side by side.
- **Acceptance:** T2 smoke tests pass; every screenshot change is shown old-beside-new in the PR and accepted by the reviewer and orchestrator; no file imports `legacy`; a play with 1 player and one with 30 both play.

### T11 · Player placement
- **Folders:** `src/scene/`, `src/ui/`, `src/store.ts`
- **Delivers:** Draw mode; add, drag, remove and relabel players; pick a formation; undo and redo buttons.
- **Also (from T10 review):** memoise the timeline marks so `Scrubber` does not rebuild its ResizeObserver and re-measure every frame, and re-measure once on `document.fonts.ready`. When a ball event's label clashes with "Start", hide "Start" and keep the ball event.
- **Acceptance:** a drag is one undo step; browser tests for add, move, undo, redo at 390 px with touch.

### T12 · Persistence
- **Folders:** `src/library/`, `src/App.tsx` (autosave wiring only)
- **Delivers:** saved plays in browser storage, autosave, loading at start.
- **Acceptance:** a corrupted saved play shows its problems and does not crash or get overwritten; reload restores the play; no new dependency.

### T13 · Drawing
- **Folders:** `src/scene/`, `src/ui/`, `src/store.ts`
- **Delivers:** drawing a run from the pen handle; strokes stored raw; route guess shown as a suggestion.
- **Also (from T8 review):** consider an explicit no-attach option for `readStroke` (engine) so the editor need not pass an out-of-reach origin to keep a drawn start.
- **Also (from T11 review):** Undo after a formation must not reopen the formation strip (clear it on applying a formation or changing selection); a test that redo alone clears the report; `src/boundaries.test.ts` must also catch side-effect-only imports.
- **Acceptance:** the stored stroke equals the touch input converted to yards; a recognised route is not stored until accepted; a drawn run is one undo step.

### T14 · Files and links
- **Folders:** `src/library/`, `src/App.tsx`/`src/main.tsx` (opening links only)
- **Delivers:** export and import of `.json` files; link encoding and decoding (spec §9).
- **Also (from T12 review), first:** a `time-it:damaged` index that is valid JSON but the wrong shape (`{}`, `"x"`, `[1]`, `null`) stops all saving with no startup notice. Leave it untouched, start a fresh index under a new key and report it once; add a test with each shape. Reword the other-tab notice so it does not overstate ("This play was changed in another tab." plus what is kept).
- **Acceptance:** round trip of every example play through file and link gives an equal play (strokes excepted for links); oversized and malformed input is rejected with a plain message; size caps tested.

### T15 · Player panel
- **Folders:** `src/ui/`, `src/store.ts`
- **Delivers:** the selected player's panel with job, why, action list and per-action options, using progressive disclosure (spec §10).
- **Note from T3 review:** an action that begins after `MAX_TIME` has `begin = end` beyond the timeline end; clamp it when drawing timeline bars (also applies to T11 and T16).
- **Also (from T13 review), first:** a store test that the wet-ink shift comes from `runOrigin` (a second run or a timed follow), since every pen test uses a player whose start is his origin; when a player has no pen handle, the panel hint must not say "or draw from the pen". Low: the "where he stands" wording when a timed action precedes his first run; a handle after a timed follow can look like it floats.
- **Also (from T17):** T17 adds `opened: number` (and possibly `mode: 'playbook'`) to the store in its own commit; whichever merges second rebases.
- **Acceptance:** every field edit is undoable; `starts-late` and other warnings show on the action they belong to.

### T16 · Ball editing
- **Folders:** `src/ui/`, `src/scene/`, `src/store.ts`
- **Delivers:** setting snap, handoff and throw from the timeline and the page; ball problems and suggestions shown.
- **Also (from T15 review), first:** job and why must not be cut silently by `maxLength` (refuse with the plain message); show stored numbers exactly (up to two decimals), never a rounded value the user did not set; no More for a block. Lows: tell repeated target labels apart, 2-line job and why, a wait needs a number, safer Remove while a step is open, top-aligned Draw body, plainer undo labels.
- **Acceptance:** an invalid event is visibly marked, never silently dropped; accepting `handoff-timing` is one undo step.

### T17 · Playbook
- **Folders:** `src/ui/playbook/`, `src/library/`, `src/App.tsx`
- **Delivers:** the list of plays; new from template; duplicate; rename; delete with undo.
- **Also (from T12 review):** list every `time-it:play:…` record, including those in `time-it:damaged`, so a damaged play can be found and exported. Records are never cleaned up today (one per opened play); any cleanup is the user's choice and undoable. Replace autosave's "opened" inference (empty past and future) with an explicit open signal from the store.
- **Also (from T14 review), first:** report a wrongly shaped `time-it:damaged` index at startup even when the saved play is missing (today it is reported zero times in that case); clear the fragment after a broken link too, so reload does not repeat the error; a test that an oversized file is rejected before it is read.
- **Acceptance:** delete can be undone; works with 100 saved plays at 390 px.

### T18 · Sharing
- **Folders:** `src/ui/`, `src/library/`
- **Delivers:** share button (system share sheet where available, otherwise copy link); opening a shared link in Watch mode.
- **Acceptance:** a shared link opens the same play on a fresh browser; a link that is too long falls back to a file with a plain message.
- **Follow-up (owner request):** Plays in every Watch view (page, player, sideline), one tap, same unsaved-change guard. Branch `t18b-plays-switcher`; owns `src/App.tsx` for this round.

### T19 · Drawing evaluation
- **Folders:** `src/engine/` (stroke code), test fixtures
- **Delivers:** a fixed set of at least 100 real strokes captured with T13, labelled; a test that reports tolerance and recognition accuracy; tuning to meet the targets.
- **Also (from T6):** report how often greedy simplification needs more than 200 points on real strokes when a shorter fit exists; if it happens on any real stroke, make the simplifier find it.
- **Real strokes (owner decision, 2026-12-27):** the repo owner draws about 108 prompted strokes on a real phone through a hidden `#capture` screen that never touches saved plays. Part 1 builds the harness, the capture screen and a synthetic set (always labelled synthetic); part 2 adds the owner's strokes, and only those count toward acceptance.
- **Acceptance:** 100 % of strokes within the §7 tolerance; at least 90 % of labelled strokes recognised as their labelled route, and no defense stroke named.

### T20 · Production hardening
- **Folders:** any, listed in the PR. Shared files are all owned by T20 in round 11.
- **Delivers:** performance on a mid-range phone, error boundaries, accessibility pass, reduced motion pass, deploy.
- **Acceptance:** spec §5 phone budget measured in an emulated mid-range phone profile (reported as emulated); an error boundary keeps a broken play from blanking the app; keyboard and screen-reader pass on every screen; reduced-motion pass. Deploying to a hosting account is out of scope until the repo owner connects one.

## Operating model

The repo owner has authorised autonomous execution through T20. Two long-running agents keep the task assignments the repo owner gave them. The orchestrator coordinates them, arranges cross-reviews and merges. Every task uses its own branch and worktree, synchronised with `main` before work starts. No two agents share a working directory.

| Agent | Tasks |
|---|---|
| Engine and infrastructure agent (Codex) | T1, T3, T5, T7, T9, T12, T14, T17, T19 |
| Frontend and product agent (Claude Code) | T2, T4, T6, T8, T10, T11, T13, T15, T16, T18, T20 |

Every implementation PR is reviewed by a fresh reviewer of the other kind: Codex work by a Claude reviewer, Claude work by a Codex reviewer. Findings go back to the implementing agent, then the checks repeat. Implementing agents open PRs and report them to the orchestrator; they do not merge.

### Merge rules

The orchestrator merges a task PR only when all of these hold:

- the task's dependencies are merged;
- the diff stays inside the task's folders and shared-file ownership;
- CI (lint, tests, build) passes;
- a different agent reviewed it and every critical and high finding is resolved;
- there are no merge conflicts;
- user-authored data and current working behaviour are preserved;
- visible changes were checked with screenshots or recordings;
- it does not change product direction or add a paid external service.

Anything else is escalated to the repo owner.

### Decisions made by the repo owner (2026-12-24)

1. Agents implement every engine task.
2. `@playwright/test` is approved as a dev dependency (T2).
3. Version 0 built-in plays are not migrated. Existing behaviour stays until the version 1 engine replaces it in T10.
4. `actions: null` means not decided yet; `actions: []` means stays put on purpose.
5. The explanation field is named `why`.

## Log

- 2026-12-24 · T0 opened as #5.
- 2026-12-24 · #5 merged. Approved decisions and operating model recorded in #6. Round 1 (T1, T2) starts.
- 2026-12-24 · Agent table corrected to the repo owner's original assignments. T1 and T2 in progress.
- 2026-12-24 · T1 merged (#7) after Claude review: no critical or high findings; medium M1 and lows L1, L2, L3, L5 fixed; L4 accepted; L6 moved to T10. One new low (guard-area message) goes to T3.
- 2026-12-25 · Start rule is now dependency-driven. T3 starts; T2 is still in progress and shares no files with it.
- 2026-12-25 · T3 merged (#11) after three Claude review rounds: one high (speed criterion tests) and five mediums fixed. Section 6 constants, play length rule and performance budget written into the spec. T5 starts.
- 2026-12-25 · T5 merged (#14) after two Claude review rounds: handoff ball blend added, ball problems reworded, one problem per event. The single-sample cold performance gate (45 of 50 ms on CI, and the old wall-clock gate already flaked on main) is being made robust before T7.
- 2026-12-25 · Cold performance gate made robust (#16): median of five fresh processes in thread CPU time; CI median 22.8 ms against 50. T7 starts. Delays today: Codex usage limit (03:16–03:54 UTC) and a network outage on this machine (about 04:00–16:00 UTC).
- 2026-12-25 · T2 merged (#12) after two Codex review rounds: exact job lines, real touch scrubbing, speed and camera-easing checks, first-draw idle rule; three consecutive green runs on bc8a656. `npm run test:browser` runs the phone and desktop suites; reference screenshots live in `e2e/screenshots/`. T4 starts. T7 in review: contact gap fixed overlap, cold performance being reduced.
- 2026-12-25 · T4 merged (#20) after Codex review: kit imports React only, references unchanged, scrubber now 44 px tall. Player picker width and 16 px labels moved to T10. T6 started.
- 2026-12-25 · T7 merged (#18) after four Claude review rounds: overlap between blockers and rushers fixed (gap against every opposing blocker), no pre-snap contact, no blocker jumps, optimizations proven bit-identical on 400 random plays. Contact rules and the full-line 60 ms cold budget written into the spec. T6 must rebase onto T7. Engine agent waits for T8 (frontend agent) before T9.
- 2026-12-26 · T6 merged (#22) after four review rounds (Codex, a stalled Claude re-review, then Codex twice): no clamping, order-preserving Fréchet tolerance, backtracks kept, inclusive 0.5 yd, readStroke about 2 ms for 2,000 samples. Spec §7 updated. T8 starts. Delays: Codex usage limit (17:30–21:00 UTC 25 Dec) and a second overnight outage on this machine (about 17:45 25 Dec to 04:50 26 Dec UTC).
- 2026-12-26 · T8 merged (#25) after three Codex review rounds: drawn runs start where the player actually is, moved players carry their routes, identical edits add no undo step, formation reapply is stable. Spec §8 updated. T9 starts.
- 2026-12-26 · T9 merged (#27, squashed to keep review images out of history) after four Claude review rounds: Mesh coverage contested, Dagger safety reacts to the seam, Counter rebuilt as a real counter with no staged defenders. Recordings moved to T10. T10 starts.
- 2026-12-26 · T10 merged (#30, squashed) after two Claude review rounds (the Codex reviewer hit its usage limit): short straight runs drawn as authored, overlapping timeline labels hidden, Counter's lineman runs end in block bars, job-to-why switch tested. The app now runs on the version 1 engine; the legacy engine and version 0 plays are gone. Spec §10, §11 and §14 updated. T11 starts; T12 starts when the engine agent finishes the defender-facing fix (#29, in review, hip-flip hysteresis being added).
- 2026-12-27 · Defender facing merged (#29, squashed) after two Claude review rounds: defenders backpedal and shuffle facing the play, with hysteresis so hips do not flip; positions unchanged; one reference image updated. Spec §6 updated. Interleaved timing showed no performance regression; the 60 ms cold interactions gate has little headroom on any commit and goes to the engine agent.
- 2026-12-27 · T11 merged (#32, squashed, CI re-run after #29) after two Codex review rounds: a refused drop changes nothing, undo cannot be replayed by a stale field, undo and redo stay on screen, every refusal is named, scene and ui reach the editor only through the store. T12 and T13 start.
- 2026-12-27 · Engine follow-ups merged: #36 (backpedal re-entry test), #37 (full-line cold budget 70 ms on 12-job evidence), #35 (readStroke attach option: 'always' translates a pen-handle stroke to start at the player, capped at 4 yd), #38 (plainer edit messages). Spec §5, §6, §7 and §8 updated.
- 2026-12-27 · T12 merged (#34, squashed) after two Claude review rounds: the alert no longer covers Draw and Watch, one plain sentence for every restore failure, damaged records indexed and never overwritten, other-tab changes reported. Spec §9 updated. T14 starts, first with the wrong-shaped index fix; T17 notes added.
- 2026-12-27 · #41 merged (readStroke reach for attach 'always', so the 44 px pen handle works on phones). T14 merged (#42, squashed) after one Claude review: equal round trips through files and links, decompression bombs stop at 256 KB, hostile JSON rejected plainly, opening never overwrites the saved play. One medium (damaged index not reported when the saved play is also missing) moved to T17. T17 starts; T13 in re-review.
- 2026-12-27 · T13 merged (#39, squashed, CI re-run on top of T14) after two Claude review rounds: a touch inside a player's mark moves him, the pen handle is a full 44 px target with a reach to match (#41), the handle is hidden where a run would be refused, and the wet ink and the run start at the same point (runOrigin in the editor). Two mediums go to T15. T15 starts.
- 2026-12-27 · T15 merged (#46, squashed) after one Claude review (Codex hit its limit): every field edit one undo step, warnings on their step in ink, a duration brings the pen back; three intermittent browser tests fixed at their cause. Three mediums go first in T16. T16 starts.
- 2026-12-27 · T17 merged (#45, squashed, rebased on T15 and green on the first run) after three Claude review rounds: unsaved changes never replaced without asking, rename is an undoable edit, delete has undo, other tabs are told only when their own play changes, a full storage cannot block opening. T19 part 1 starts; the owner will draw the real strokes.
- 2026-12-27 · T19 part 1 merged (#49): evaluation harness, synthetic strokes (labelled synthetic) and the hidden `#capture` screen. Part 2 waits for the owner's phone strokes.
- 2026-12-27 · T16 merged (#48, squashed) after one Claude review: ball problems marked in ink and never dropped, the handoff-timing offer applied only on tap, every change one undo step. Two mediums (choosing the time of a new event, a stray tap closing the Ball panel) go first in T18. T18 starts.
- 2026-12-28 · T18 merged (#50, squashed) after three Codex review rounds: Share opens the share sheet, or copies the link with "Link copied.", or shows the link to copy by hand; a link too long becomes a file; shared links carry only the origin, path and play (no query string); a stale manual link is hidden when the play changes; a typed When is used, or refused, when the receiver is tapped, and Escape discards it. A T17 browser test now lengthens the link through the path, since the query string is no longer shared. The Plays-in-every-Watch-view follow-up starts.
