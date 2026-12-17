# STUNTS: REBORN — Audit & Roadmap

Status tags: **[done+tested]**, **[done, partly tested]**, **[partial]**, **[planned]**.
Last updated for v0.5.1 (Stage 1 first pass done, Stage 2 started).

## 1. Audit summary (what exists)

~6,600 lines of TypeScript, Three.js, Vite single-file build. Systems and their state:

| System | State |
|---|---|
| Vehicle physics (`VehiclePhysics.ts`) | 240 Hz raycast-suspension rigid body, slip-angle tyres with friction circle, stunt adhesion, no air control. Solid; handling was never measured until now. |
| Vehicle defs (`VehicleDefs.ts`) | 7 cars, data-driven. Differences are real but were untested numerically. |
| Tracks (`PieceLibrary`, `TrackBuilder`, `TrackValidator`) | Parametric pieces, 12 default tracks, validator with route extraction. Works. |
| Editor (`Editor.ts`) | Single-piece placement, snap, undo/redo, validation, test drive. No multi-select, no templates, no terrain. |
| Career / challenges | 12 tracks, medals, unlockable cars, stunt challenges, championship. |
| Autopilot | Used for demo, medal-time derivation and the regression harness. |
| Replay / ghost | Recording, ghost, director camera. No timeline, speed control or free camera. |
| Audio | Fully synthesized; engine, crash, landing, scrape, shift. |
| UI | Menus, garage, results, HUD. |
| Save/load | localStorage profile, tracks and replays; JSON track export/import. |

## 2. Roadmap

### 1 — Fix immediately
- Bench was measuring off-road grip (fixed in tests; `CollisionWorld.groundSurf`). **[done+tested]**
- Regent launched like a coupe despite weighing 1.85 t. **[done+tested]**
- Bruiser autopilot fails Sunset Cliffs (stuck at route 2/13). Pre-existing; cause not yet found. **[planned]**
- Regent/Bruiser fail Reborn's wall ride (lose wheel contact at the entry lip). Investigated, not fixed. **[planned]**
- Wall-hit counter counts hard landings as impacts. **[planned]**
- Fast cars over-jump Canyon Leap / Steel Works / Mesa Madness (autopilot recoveries). **[planned]**

### 2 — Improve what exists
- Vehicle differentiation, measured by `tests/bench.ts`. **[partial]** (Regent done; Bruiser/Kestrel review pending)
- Stunt feedback: entry speed and landing quality callouts in the HUD, plus results stats. **[done, partly tested]** (headless only; browser check pending)
- Medal times for Neon Gauntlet and Reborn are provisional. **[planned]**
- Replay: timeline, speed control, free camera. **[planned]**

### 3 — New features, no architecture change
- Track statistics in the editor (length, climb/drop, stunt count, difficulty, estimated lap time). **[done+tested]** (difficulty rating is a heuristic)
- Track templates: Circuit, Stunt Playground, Mountain Course, Technical Course. **[done+tested]**. Figure-eight **[planned]**.
- Copy/paste of a piece range. **[planned]**
- Invalid-placement explanations: the status bar already gives a reason per placement; wording not yet reviewed. **[partial]**
- Track thumbnails and descriptions in export. **[planned]**

### 4 — Substantial work
- Multi-selection with group move/rotate. **[planned]**
- Terrain editing (heightmap layer in track data; needs a version bump + migration). **[planned]**
- Career expansion: new event types, rivals, liveries and piece unlocks. **[planned]**
- Photo mode / free camera. **[planned]**
- UI redesign: showcase menu, car comparison, track previews. **[planned]**

### 5 — Long term
- Dynamic music, Doppler and surface audio.
- Stunt playground, endless mode, free roam.
- Async multiplayer / online leaderboards (only after local sharing is solid).

## 3. Execution order

1. **Stage 1 — driving and stunt feel** (this stage): bench → tune → stunt feedback → known bugs.
2. Stage 2 — editor usability: stats, templates, copy/paste, placement explanations.
3. Stage 3 — advanced editor: multi-select, then terrain.
4. Stage 4 — visual/UI pass.
5. Stage 5 — career and progression.
6. Stage 6 — audio and replay.
7. Stage 7 — sharing: thumbnails, descriptions, validation on import.
8. Stage 8 — extra modes.

Each stage ends with: typecheck, `tests/sim.ts` regression, browser flow tests, docs update, push.

## 4. Risks
- Physics changes shift every medal time; re-derive and re-run all 12 tracks after any tuning.
- Terrain needs a track-format change; keep old files loading unchanged.
- The editor rebuilds the whole mesh per edit; multi-select/paste will make that visible. Profile before adding features.
- Headless browser runs at ~10 fps, so feel can only be judged by numbers (bench) and by you.
