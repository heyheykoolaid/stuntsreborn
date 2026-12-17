# STUNTS: REBORN

A modern browser stunt-driving game inspired by the 1990 classic *Stunts*: drive impossible tracks, loop the loop, fly off ramps (with no air control, true to the original: the take-off decides the landing), then build your own circuits and test them instantly.

**Play online:** https://heyheykoolaid.github.io/stuntsreborn/

**Play locally:** open `dist/index.html` in a desktop browser (Chrome/Edge/Firefox), or run `npm run dev`.

## Controls

| Action | Keyboard | Gamepad |
|---|---|---|
| Throttle / brake & reverse | W / S or ↑ / ↓ | RT / LT |
| Steer | A / D or ← / → | Left stick |
| Handbrake | Space | X or RB |
| Recover (press again to go further back) | R | B |
| Restart | Backspace | Back |
| Camera | C | Y |
| Ghost on/off | G | — |
| Pause | Esc | Start |

**Editor:** left click place/select · right-drag orbit · middle-drag or Shift+right-drag pan · wheel zoom · WASD pan · R rotate · Q/E level · Del delete · Ctrl+Z/Y undo/redo · Ctrl+D duplicate · Alt+click pick a piece · N snap · F overview · T test drive.

Tip: in the editor, hover the cell beyond the **green arrow** — the piece snaps to the end of your route.

## Development

```bash
npm install
npm run dev
npm run build      # single-file build in dist/
npm run sim        # headless physics regression on all career tracks
```

See `PROJECT_STATE.md` for architecture, design decisions, implemented/incomplete features and known issues.

Tech: TypeScript, Three.js, three-mesh-bvh, Vite. All art and audio are procedural — no external assets.
