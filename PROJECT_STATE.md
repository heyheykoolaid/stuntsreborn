# STUNTS: REBORN — Project State

_Last updated: 2026-12-17 · Milestone: **v0.4.1 crisp low-poly cars** — all five brief phases implemented; next work is tuning from playtests and depth features_

## Changelog

- **v0.5.1** — Stage 2 (editor usability), first pass.
  - *Tested:* track statistics in the editor Track panel (`src/track/TrackStats.ts`): length, climb/drop, stunts by type, sharp bends, difficulty (1-5 stars) and estimated lap. The lap estimate is a speed-profile model calibrated against autopilot Vela runs (`tests/stats.ts`); it runs 0-25% fast on clean tracks and is shown as "~M:SS". Difficulty is a heuristic (stunt weight + bends + length + climb), not a measured value.
  - *Tested:* editor templates (`src/track/Templates.ts`, `▦ Templates` button): Circuit, Stunt Playground, Mountain Course, Technical Course. Every template validates as a complete route and the autopilot drives each one (`tests/templates.ts`; Mountain Course needs 1 recovery). Loading over a non-empty track asks first and is undoable. Blank canvas = the existing New button.
  - *Not done:* Figure-eight template (needs a crossing at two levels; not attempted yet).
  - Reborn heavy-car failure investigated: the Regent arrives at the wall ride off-line, loses wheel contact on the entry lip, and the autopilot then saturates steering; the Vela rides the same wall at the same speed. Limiting autopilot steering on stunt surfaces did NOT fix it (reverted). Cause is in wall-ride entry physics for tall/heavy cars; still open.
- **v0.5.0** — Stage 1 (driving & stunt feel), first pass. See ROADMAP.md.
  - *Tested:* `tests/bench.ts` — flat-road vehicle bench (0-100/0-160, 400 m, braking, weight transfer, cornering, steering response, high-speed stability, handbrake, landing). `CollisionWorld.groundSurf` lets tests use asphalt instead of off-road terrain.
  - *Tested:* Regent V8 launch retuned (power 330→300 kW, launch cap 9.0→7.0): 0-100 now 4.70 s vs Vela 3.95 s (was 3.80 s, faster than the Vela despite 600 kg more mass).
  - *Tested (headless + browser):* stunt feedback. HUD callouts on reaching a stunt piece ("Big jump · 124 km/h", or "too slow — needs about N") and on landing jumps over 0.6 s ("83 m · 2.5 s — clean / rough / crash landing"). Results screen gains clean/rough landing counts. Landing grade = tilt of the car off the surface at touchdown (<18° clean, <38° rough). Same-frame messages are joined.
  - Autopilot regression: 47/48 runs finish (all 12 tracks × Vela, Kestrel, Wraith, Regent). Failure: Regent on Reborn (pre-existing; see known issues).
- **v0.4.2** — Driver's arms removed. Cockpit view now shows the car's frame: a back-face copy of the painted hull (dark interior trim) renders the inside of the pillars, roof rails and door frames, which were previously culled away from inside. The triangular panel between the windscreen and the side window is now a quarter-light window, so the A-pillar is a slim post instead of a large blind spot.
- **v0.4.1** — Car exteriors redone in a **crisp low-poly style** after playtest feedback that v0.4's smooth bodies looked worse ("went backwards"). Each car is now a hand-authored list of cross-section stations (nose → tail), each a 9-point half-section (under-tray, rocker, flank, shoulder crease, window sill, side glass, roof edge, roof), mirrored and lofted into a flat-shaded hull with sharp creases. Faces are coloured by role (paint / glass / black trim). Wheel arches are cut by inserting stations around each axle and lifting their lower edge. Lamps, grilles, bumpers, stripes, louvres and wings are placed on the known end faces. Hull and glass are single-sided, so from the cockpit they vanish and only the modelled interior shows. Cockpit eye moved back and up (dash ~0.55 m ahead, gauges in view). Fixed a bug where merged static copies of the needles and steering wheel were drawn alongside the moving ones. Car triangle count roughly halved.
- **v0.4** — Car models rebuilt (smooth extrusions; superseded by v0.4.1) (`src/vehicle/CarModel.ts`). Exterior: smooth spline side profiles with real wheel-arch cut-outs, sculpted after extrusion (plan-view taper to nose and tail, crowned tops), separate glasshouse with tumblehome (painted roof, tinted glass), clear-coat paint, arch liners, headlamps/indicators/tail lamps placed on the actual body surface, grilles, mirrors, exhausts, plates, wings, lathe-turned tyres with tread texture, rims, brake discs and calipers. Interior: the shell is opened into a cabin tub; dashboard with instrument binnacle, **working speedometer and rev counter** (per-car scale and redline) and gear readout, **steering wheel that turns with the front wheels**, seats with bolsters, centre console and shifter, door cards with trim, headliner, A/B pillars, a **live rear-view mirror** (render-to-texture at 30 Hz, cockpit view only) and a helmeted driver (head hidden in cockpit view). Physics unchanged. Also: GitHub repo + GitHub Pages deploy workflow.
- **v0.3.1** — **No air control** (design decision, true to the 1990 original): no player input and no auto-levelling in flight. Added an aerodynamic weathervane torque (pitch/yaw, ∝ v²) so the body follows its flight path like a real car, plus mild pitch damping. Jump kickers now end in a straight lip (no pitch spin at take-off). Garage "Air Control" stat and the setting removed. Neon Gauntlet and Reborn now clear with zero recoveries for all test cars; Neon/Steel Works medals and the Gauntlet challenge tightened.
- **v0.3** — Phase 5: performance pass (track and car meshes merged per material in race mode → ~240 → ~80 draw calls; adaptive resolution 60–100%; scenery material/texture leak fixed); visible body dents + paint scuffing from impacts (repaired on restart); spotlight headlights on night tracks; skid marks fade over 14 s; replay auto-director (chase / far / hood / trackside / heli shots, reacts to upcoming stunts and air) + free orbit camera; gamepad & arrow-key menu navigation with focus styles; first-run controls card (first 3 races); Continue Career on the main menu; loading curtain on track switches; optional classic 1990 air physics (since v0.3.1 air control is removed entirely); FPS overlay shows resolution and draw calls.
- **v0.2** — Phase 4: career expanded to 12 tracks in 3 tiers (Rookie / Pro / Legend); Industrial Zone environment (7 of 7); StuntTracker run statistics (airtime, longest jump, inversion, impacts, top speed, stunts cleared) shown on every results screen; 11 objective-based Stunt Challenges with live HUD progress, unlocked by career progress; editor environments unlock through the career; recovery respawns with run-up speed when a jump/loop/etc. is close ahead on a straight; auto-recovery when wedged at full throttle; sharper steering response (playtest feedback: "a little lazy"); faster stunt-alignment tracking.
- **v0.1** — Vertical slice.

Review this file and the codebase before adding features. Do not recreate, replace or simplify working systems — extend them.

---

## 1. How to run

```bash
npm install
npm run dev        # Vite dev server
npm run build      # → dist/index.html (single self-contained file, ~800 KB)
npm run typecheck
npm run sim        # headless physics regression: autopilot drives every career track
```

Extra test tools (Node + headless Chrome):

| Script | What it does |
|---|---|
| `npx tsx tests/sim.ts all vela,kestrel,wraith` | Builds every career track, validates it, drives it with the autopilot at 240 Hz and reports finish time, recoveries, crashes |
| `npx tsx tests/trace.ts c2 5 10 0.2 vela` | Per-step state trace for a track/time window (debug stunts) |
| `npx tsx tests/probe.ts c5 x,y,z` | What collision surface is at a point |
| `npx tsx tests/layout.ts map` | Validation + ASCII map of every career track |
| `python3 tests/browser.py quick` | Headless browser: menu → race → pause |
| `python3 tests/editor_flow.py` | Builds a 12-piece track by clicking in the editor, undo/redo, save, test drive, return |
| `python3 tests/race_flow.py` | Career race (autopilot) → results → save replay → watch replay → retry with ghost |
| `python3 tests/phase4.py` | Career tiers, challenge list, autopilot challenge run, Industrial Zone, editor env gating |
| `python3 tests/p5b.py` | Keyboard menu nav, first-run help, replay director + free cam |
| `python3 tests/perf.py` | Draw calls / triangles / render & physics cost per track |

Debug hooks: `window.__game` (Game instance), `window.__game.debugAuto = true` (autopilot drives the current race), `window.__career`.

## 2. Architecture

```
src/
  main.ts                 boot
  core/Game.ts            GameCore: renderer, main loop, state machine (menu/garage/race/replay/editor), sessions, finish/medals/unlocks
  core/Input.ts           InputManager: keyboard + gamepad → Controls + one-shot actions
  core/Save.ts            SaveManager: versioned localStorage (settings, profile, PBs, ghosts, custom tracks, replays, editor draft)
  core/util.ts            math helpers, seeded RNG, time formatting
  track/PieceLibrary.ts   TrackPieceLibrary: parametric piece definitions, frame sampling, occupancy, grid math
  track/TrackTypes.ts     TrackData (versioned JSON), migration, medal derivation, content keys
  track/TrackValidator.ts TrackValidator: connections, open ends, overlaps, route walk, gates, route samples
  track/TrackBuilder.ts   TrackSystem: sweeps road/slab/barriers/supports/gates/tunnels/bridges/scenery into meshes + collision
  track/Geo.ts            GeoAcc (render geometry) / ColAcc (collision soup with surface types + smooth normals)
  track/CollisionWorld.ts BVH ray casts & closest-point queries (three-mesh-bvh) + analytic ground plane
  track/DefaultTracks.ts  Career tracks authored with a Chain DSL (always snaps)
  vehicle/VehicleDefs.ts  7 data-driven cars, paints, wheel styles, display stats, unlock rules
  vehicle/VehiclePhysics.ts  VehiclePhysics: rigid body, ray-cast suspension, tyre model, stunt adhesion, air control, body collision
  vehicle/CarModel.ts     Procedural car meshes (extruded profiles per body style)
  camera/CameraController.ts  chase / far chase / hood / cockpit / cinematic
  race/RaceLogic.ts       RaceManager rules: spawn, gates, timing, recovery snapshots + run-up speed (presentation-free)
  race/StuntTracker.ts    per-run stats (airtime, jumps, inversion, impacts, speed, stunts cleared)
  race/Challenges.ts      Stunt Challenge definitions, goal evaluation, labels
  race/Autopilot.ts       Route follower (menu attract mode + automated tests)
  replay/Replay.ts        ReplayManager/GhostSystem: 30 Hz transform recording, interpolated playback
  audio/AudioManager.ts   All-synthesised WebAudio: engine, squeal, wind, impacts, UI, music sequencer
  env/Environment.ts      EnvironmentSystem: 7 themes (sky shader, fog, lights, ground, scenery, track materials, env map)
  env/Textures.ts         Procedural canvas textures
  fx/Particles.ts         Smoke/dust/sparks particles + skid marks
  ui/UI.ts, styles.css    UIManager: menus, HUD, pause, results, replay controls
  editor/Editor.ts        TrackEditor
```

Gameplay logic (physics, race rules, validation, route, replay data) is independent of rendering and runs in Node — that is how the physics regression test works.

## 3. Key design decisions

- **Custom vehicle physics instead of Rapier.** Stunt driving needs control over gravity, adhesion and contact normals; a ray-cast vehicle on a BVH gives that with one small dependency (three-mesh-bvh). Fixed 240 Hz step.
- **Stunt adhesion, not scripting.** Stunt surfaces (loops, corkscrew, barrel roll, wall rides) are tagged in the collision mesh. When the car is on one *and fast enough* (factor ramps 6→14 m/s):
  - the normal component of gravity is bent toward the road (tangential gravity is kept, so cars still slow down climbing a loop),
  - a pressing force and a damped "magnetic" ride-height constraint keep the car on surfaces that move away from it,
  - an alignment assist tracks the *rotation rate* of the surface (feed-forward) so the car rolls/pitches with twisting road.
  - Too slow → no adhesion → you fall off. No teleporting or path following.
- **Smooth contact normals**: collision triangles store vertex normals; ray hits interpolate them (critical for curved stunt surfaces).
- **Barrel roll uses a heartline roll** (rotates around car CG height, not the road surface) — otherwise wheels lift off.
- **Ramps are asymmetric** (short concave dip, long convex crest) so ordinary ramps don't launch you; "Steep" pieces still do.
- **Body collision** = 13 spheres; end spheres sit higher so concave loop floors don't scrape.
- **Track = grid pieces with parametric centrelines.** Occupancy/footprints are derived from geometry. Ends connect by edge key + opposite direction; pieces are drivable either way. Route = walk from the Start line's exit to a Finish (sprint) or back to Start (circuit).
- **Replays/ghosts record transforms at 30 Hz**, not inputs — robust to physics changes, compact, scrubbable.
- **Medals** come from `track.medals` (career) or are derived from the editor author time (finish a test drive).
- **Single-file build** (vite-plugin-singlefile) so the game can be shared as one HTML file.

## 4. Implemented

**Driving & physics** — acceleration/braking/reverse, speed-sensitive steering, automatic gearbox (per-car gear count), drift via tyre slip + handbrake, per-car grip/rear grip, suspension with bump stops and rebound damping, weight transfer, no air control by design — flight is ballistic with an aerodynamic weathervane torque, landings (suspension compression, dust, thump), body collisions with sparks/scrape, surface grip (road, stunt, ground, solid), aero drag/downforce, stunt adhesion as above, off-track detection, auto-recovery when upside down/stuck.

**Vehicles (7)** — Vela GT (coupe), Bruiser 68 (muscle), Kestrel R (rally AWD), Regent V8 (sedan), Strada V12 (supercar), Apex P1 (prototype), Wraith X (experimental). Distinct silhouettes and handling. Paint (10) and wheel styles (4). Unlocks via career medals.

**Track pieces (40)** — straights (1/2/4), chicane, start/checkpoint/finish gates; sharp/curve/wide turns L/R, hairpins, banked turns; ramps up/down (normal/long/steep), climbing curves, spirals; vertical loop, corkscrew, barrel roll, small/big gap jumps, wall rides; tunnel, truss bridge; scenery (trees, boulders, building, grandstand, light tower). Automatic support pillars (bank-aware, skip over lower roads), barriers, slab sides.

**Track editor** — orbit/pan/zoom camera + WASD, categorised palette with rendered thumbnails, grid placement, rotate, level up/down, smart snapping to open ends (green arrow = route head), select/move (nudge)/rotate/re-level selected, erase, duplicate/eyedropper, undo/redo (200), live validation (overlaps, unknown pieces, start count, route completeness, stray pieces, checkpoint tips) with red overlays, overview, environment selector, name, save/load (local), delete, export (download + copyable JSON), import (file or paste, with migration/validation), copy tour tracks, autosaved draft, **instant test drive** with state preserved, author time → medals.

**Modes** — Quick Play, Career (12 tracks in Rookie/Pro/Legend tiers, bronze unlocks next, medals, car unlocks, environment unlocks), Championship (unlocked tour tracks back to back, cumulative time, trophy vs gold par), Time Trial (PBs + ghost), Stunt Challenges (11, objective-based: clean runs, airtime, long jump, inversion, max impacts, top speed, clear-every-stunt, time limits; live HUD progress; unlocked with the career), Free Drive, Track Editor test drives.

**Career order** — First Gear, Ramp School, Stunt Park, Harbour Run · Canyon Leap, Steel Works, Alpine Spiral, Sunset Cliffs · Twin Loops, Neon Gauntlet, Mesa Madness, Reborn. Ids (c1…c12) are not in play order; order is the CAREER array. Medal times come from autopilot runs (gold ≈ 0.96× autopilot).

**Recovery** — respawn at the last safe piece entry; repeated presses go further back; if a speed-critical piece (`PieceDef.minSpeed`: jumps, loop, corkscrew, barrel roll, wall rides) starts within 160 m on a near-straight run-up, the car respawns carrying that speed (+6%).

**Race flow** — 3-2-1-GO countdown (engine revs on the line), timer, ordered checkpoints with ghost split deltas, finish banner + results (medal, PB, splits, recoveries, unlocks), restart (Backspace), recovery (R; repeated presses step further back; respawn keeps entry speed), pause menu, position vs ghost.

**Cameras** — chase, far chase, hood, cockpit, cinematic trackside; stunt-aware up vector, speed FOV, wall avoidance, impact shake (toggle). Replays add an auto-director and a free orbit camera.

**Replays & ghosts** — record every run; watch with play/pause, 0.25–2× speed, scrubbing, director / free / manual cameras; save up to 12 replays; replay browser; PB ghost per track.

**Environments (7)** — Classic Test World, Test Facility, Desert Canyon, Alpine Summit, Coastal Circuit, Industrial Zone, Neon Future. Classic and Facility are always available in the editor; the rest unlock when their first career track is reached. Each with sky shader, fog, lighting, ground texture, distant ring, scattered scenery, themed track materials (neon has emissive road lines), reflection probe.

**Audio** — synthesised layered engine responsive to rpm/throttle, gear-shift blips, tyre squeal, wind (louder airborne), landing thumps, crashes, scrapes, checkpoint/countdown/finish cues, UI clicks, generative menu/race music; volume sliders.

**UI** — main menu over a live autopilot attract mode, career, track select, stunts, garage with 3D turntable + stats, settings (volumes, shadows, quality, default camera, ghost, shake, FPS, key list, reset), HUD, pause, results, replay bar, toasts.

**Gamepad** — standard mapping (RT/LT, stick, X/RB handbrake, B recover, Y camera, Start pause, Back restart).

## 5. Incomplete / not yet implemented

- **Terrain editing** in the editor (ground is flat; elevated pieces get pillars).
- **Unlockable track components / cosmetic accessories / paints** — cars and editor environments unlock; pieces, paints and wheels are all available from the start.
- **Half loop**, standalone landing platforms, sudden-drop piece (big jumps + steep drops cover some of this).
- **Vehicle damage** is cosmetic (dents, scuffed paint, sparks) — it does not affect handling.
- **Track sharing** is file/JSON based (no online sharing).
- Laps > 1 for circuits (circuits are supported with 1 lap).
- Touch controls.

## 6. Known issues

- **Heavy cars can't clear Reborn under autopilot.** Regent and Bruiser stall at route piece 12 (same before and after the v0.5.0 retune). Bruiser also fails Sunset Cliffs (stuck at 2/13). Whether a human can do it is untested.
- Landing-grade thresholds are first-pass; no human has judged them yet.

- Neon Gauntlet and Reborn still cost the autopilot 1–2 recoveries; their medal times are provisional.
- Challenge targets are set just above autopilot results; untested by humans — tune after playtesting.
- Wall-hit counting includes hard body landings (any chassis impact > ~8 m/s).
- Heavy cars (Bruiser, Regent) may lack the speed for some big jumps — intended trade-off, but worth tuning.
- Very fast entries into tight stunt pieces can still unsettle the car; tuning constants are in `VehiclePhysics.step()` (adhesion, magnet, alignment gains).
- The wall-ride exit can catch a car that slides down slowly (no inner barrier by design).
- Editor rebuilds the whole track mesh on each edit (fine for ~150 pieces; switch to per-piece rebuild for very large tracks).
- Headless/software-rendered browsers run at ~10 fps; physics is capped at 30 steps per frame, so very slow machines see slow motion rather than tunnelling. Adaptive resolution helps GPU-bound machines only.
- Merged race meshes are culled as a whole (more triangles submitted, far fewer draw calls) — fine at current track sizes (<100k tris).
- Car models add ~50 draw calls (~130 per frame total, incl. shadows). Instruments, steering wheel, mirror and driver head are kept un-merged so they can move.
- The rear-view mirror renders the scene a second time at 256×80 every other frame, only in cockpit view.
- Dents are applied to the merged body mesh by vertex displacement; very many hits can look lumpy (capped at 0.28 m per vertex).

## 7. Next priorities

1. Playtest everything; tune medal times, challenge targets, headlight strength, dent strength.
2. Editor depth: terrain editing, multi-select/area copy, per-piece incremental rebuild, half loop piece.
3. Cosmetic unlocks (paints/wheels/accessories tied to challenges).
4. Touch controls; key rebinding.
5. Track sharing beyond JSON (e.g. share codes).

## 8. Asset requirements

None — every model, texture, sound and music cue is procedural. Future optional assets: higher-detail car meshes (glTF), recorded engine samples, licensed fonts.
