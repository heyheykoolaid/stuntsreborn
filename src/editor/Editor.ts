/**
 * TrackEditor — grid-snapped 3D editor with categorised palette, smart
 * snapping to open track ends, undo/redo, validation, save/load/import/export
 * and instant test driving (state is preserved across test runs).
 */
import * as THREE from 'three';
import type { Game } from '../core/Game';
import { CATEGORIES, Category, DIRS, H, PIECES, S, Y0, getPiece } from '../track/PieceLibrary';
import { PieceInstance, TrackData, emptyTrack, medalsFor, migrateTrack, EnvId } from '../track/TrackTypes';
import { buildPiece, buildTrack, BuiltTrack } from '../track/TrackBuilder';
import { TEMPLATES, buildTemplate } from '../track/Templates';
import { computeTrackStats, STUNT_LABEL } from '../track/TrackStats';
import { occOverlap, pieceOccWorld, validateTrack, Validation, WorldEnd } from '../track/TrackValidator';
import { THEMES, THEME_LIST, trackMaterials } from '../env/Environment';
import { CAREER } from '../track/DefaultTracks';
import { Save } from '../core/Save';
import { clamp, formatTime } from '../core/util';

type Tool = 'place' | 'select' | 'erase';
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export class Editor {
  active = false;
  track: TrackData;
  camera: THREE.PerspectiveCamera;
  private target = new THREE.Vector3(0, 0, 24);
  private yaw = -0.75;
  private pitch = 0.85;
  private dist = 150;
  private root = new THREE.Group();
  private built: BuiltTrack | null = null;
  private grid: THREE.LineSegments;
  private cursor: THREE.LineSegments;
  private preview: THREE.Group | null = null;
  private markers = new THREE.Group();
  private selBox = new THREE.Box3Helper(new THREE.Box3(), 0xffd23a);
  private brush = 'straight';
  private rot = 0;
  private level = 0;
  private tool: Tool = 'place';
  private snap = true;
  private category: Category = 'road';
  private selected: number | null = null;
  private hoverCell: [number, number] | null = null;
  private hoverPiece: number | null = null;
  private placement: { inst: PieceInstance; ok: boolean; reason: string; snapped: boolean } | null = null;
  private history: string[] = [];
  private future: string[] = [];
  private validation: Validation | null = null;
  private mouse = new THREE.Vector2();
  private mouseIn = false;
  private drag: { button: number; x: number; y: number; moved: boolean; shift: boolean } | null = null;
  private ray = new THREE.Raycaster();
  private ui: HTMLDivElement | null = null;
  private thumbs: Record<string, string> = {};
  private ghostOk = new THREE.MeshBasicMaterial({ color: 0x3ddc84, transparent: true, opacity: 0.45, depthWrite: false });
  private ghostBad = new THREE.MeshBasicMaterial({ color: 0xff4d5e, transparent: true, opacity: 0.45, depthWrite: false });
  private lastEnvKey = '';
  private previewKey = '';
  private time = 0;
  private listeners: [EventTarget, string, any][] = [];

  constructor(private game: Game) {
    this.camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.5, 6000);
    this.track = Save.editorDraft() ?? emptyTrack();
    // grid: 81x81 cells around the focus
    const pts: number[] = [];
    const N = 40;
    for (let i = -N; i <= N + 1; i++) {
      const a = (i - 0.5) * S;
      pts.push(a, 0, (-N - 0.5) * S, a, 0, (N + 0.5) * S, (-N - 0.5) * S, 0, a, (N + 0.5) * S, 0, a);
    }
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.grid = new THREE.LineSegments(gg, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false }));
    const cg = new THREE.EdgesGeometry(new THREE.BoxGeometry(S, 0.4, S));
    this.cursor = new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: 0xffd23a }));
    this.root.add(this.grid, this.cursor, this.markers, this.selBox);
    this.selBox.visible = false;
  }

  resize(w: number, h: number) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }

  // =========================================================== lifecycle
  enter() {
    if (this.active) return;
    this.active = true;
    this.game.scene.add(this.root);
    this.lastEnvKey = '';
    this.rebuild(true);
    this.buildUI();
    this.bindInput();
    if (!this.track.pieces.length) this.frameAll(); else if (this.history.length === 0) this.frameAll();
  }

  exit() {
    if (!this.active) return;
    this.active = false;
    this.game.scene.remove(this.root);
    if (this.built) { this.game.scene.remove(this.built.group); this.disposeGroup(this.built.group); this.built = null; }
    this.clearPreview();
    this.ui?.remove(); this.ui = null;
    for (const [t, n, f] of this.listeners) t.removeEventListener(n, f);
    this.listeners = [];
  }

  onAuthorTime(_t: number) { Save.setEditorDraft(this.track); }

  private disposeGroup(g: THREE.Object3D) { g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); }); }

  // =========================================================== building
  private rebuild(force = false) {
    if (this.built) { this.game.scene.remove(this.built.group); this.disposeGroup(this.built.group); }
    const theme = THEMES[this.track.environment] ?? THEMES.classic;
    this.built = buildTrack(this.track, trackMaterials(theme), { shadows: true, collision: false });
    this.game.scene.add(this.built.group);
    this.validation = this.built.validation;
    // environment: re-skin only when theme changes or the track grows a lot
    const b = this.built.bounds;
    const key = `${this.track.environment}|${Math.round(b.min.x / 96)},${Math.round(b.min.z / 96)},${Math.round(b.max.x / 96)},${Math.round(b.max.z / 96)}`;
    if (force || key !== this.lastEnvKey) {
      const occ = new Set<string>();
      this.track.pieces.forEach((p) => pieceOccWorld(p).forEach((o) => occ.add(`${o.x},${o.z}`)));
      const bb = b.clone().expandByScalar(60);
      this.game.env.apply(this.track.environment, bb, occ);
      this.game.renderer.toneMappingExposure = theme.exposure;
      this.lastEnvKey = key;
    }
    this.buildMarkers();
    this.updateSelectionBox();
    this.previewKey = '';
    Save.setEditorDraft(this.track);
    this.refreshSide();
  }

  private buildMarkers() {
    this.markers.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });
    this.markers.clear();
    const v = this.validation;
    if (!v) return;
    const route = v.route;
    const lastRoute = route && !route.complete ? route.pieces[route.pieces.length - 1]?.index : -1;
    const cone = new THREE.ConeGeometry(1.6, 4, 12); cone.rotateX(Math.PI / 2);
    for (const e of v.openEnds) {
      const isHead = e.piece === lastRoute && e.end === (route!.pieces[route!.pieces.length - 1].reversed ? 0 : 1);
      const m = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ color: isHead ? 0x3ddc84 : 0xff8a1f }));
      const [dx, dz] = DIRS[e.dir];
      m.position.copy(e.pos).add(new THREE.Vector3(dx * 3, 2.2, dz * 3));
      m.lookAt(m.position.clone().add(new THREE.Vector3(dx, 0, dz)));
      m.userData.pulse = isHead;
      this.markers.add(m);
    }
    // bad pieces
    const box = new THREE.BoxGeometry(S * 0.96, 1, S * 0.96);
    for (const i of v.badPieces) {
      const p = this.track.pieces[i];
      if (!p) continue;
      for (const o of pieceOccWorld(p)) {
        const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: 0xff2040, transparent: true, opacity: 0.25, depthWrite: false }));
        m.position.set(o.x * S, (o.y0 + o.y1) / 2, o.z * S);
        m.scale.y = Math.max(1, o.y1 - o.y0);
        this.markers.add(m);
      }
    }
  }

  private clearPreview() {
    if (this.preview) { this.game.scene.remove(this.preview); this.disposeGroup(this.preview); this.preview = null; }
  }

  // =========================================================== placement logic
  private computePlacement() {
    this.placement = null;
    if (this.tool !== 'place' || !this.hoverCell) return;
    const [cx, cz] = this.hoverCell;
    let inst: PieceInstance = { type: this.brush, x: cx, z: cz, level: this.level, rot: this.rot };
    let snapped = false;
    const def = getPiece(this.brush);
    if (this.snap && def && !def.scenery && this.validation) {
      let best: WorldEnd | null = null;
      for (const e of this.validation.openEnds) {
        const [dx, dz] = DIRS[e.dir];
        const bx = Math.round(e.pos.x / S + dx * 0.5), bz = Math.round(e.pos.z / S + dz * 0.5);
        if (bx === cx && bz === cz && (!best || Math.abs(e.level - this.level) < Math.abs(best.level - this.level))) best = e;
      }
      if (best) {
        inst = { type: this.brush, x: cx, z: cz, level: best.level, rot: best.dir };
        // pieces that descend are flipped so they still meet the end
        snapped = true;
      }
    }
    let ok = true, reason = '';
    const occ = pieceOccWorld(inst);
    if (occ.some((o) => o.y0 < Y0 - 1.2)) { ok = false; reason = 'Would go below ground'; }
    if (ok) {
      for (let i = 0; i < this.track.pieces.length; i++) {
        if (occOverlap(occ, pieceOccWorld(this.track.pieces[i]))) { ok = false; reason = `Overlaps ${getPiece(this.track.pieces[i].type)?.name ?? 'piece'}`; break; }
      }
    }
    this.placement = { inst, ok, reason, snapped };
  }

  private updatePreview() {
    const p = this.placement;
    const key = p ? `${p.inst.type}|${p.inst.x}|${p.inst.z}|${p.inst.level}|${p.inst.rot}|${p.ok}` : '';
    if (key === this.previewKey) return;
    this.previewKey = key;
    this.clearPreview();
    if (!p) return;
    const mat = p.ok ? this.ghostOk : this.ghostBad;
    const mats = new Proxy({}, { get: () => mat }) as any;
    this.preview = buildPiece(p.inst, mats, null, -1, undefined);
    this.preview.traverse((o) => { o.castShadow = false; o.renderOrder = 5; });
    this.game.scene.add(this.preview);
  }

  private snapshot() { this.history.push(JSON.stringify(this.track.pieces)); if (this.history.length > 200) this.history.shift(); this.future = []; }
  undo() { if (!this.history.length) return; this.future.push(JSON.stringify(this.track.pieces)); this.track.pieces = JSON.parse(this.history.pop()!); this.selected = null; this.rebuild(); this.game.audio.click(); }
  redo() { if (!this.future.length) return; this.history.push(JSON.stringify(this.track.pieces)); this.track.pieces = JSON.parse(this.future.pop()!); this.selected = null; this.rebuild(); this.game.audio.click(); }

  private place() {
    const p = this.placement;
    if (!p) return;
    if (!p.ok) { this.game.audio.error(); this.game.ui.toast(p.reason); return; }
    this.snapshot();
    const def = getPiece(p.inst.type);
    if (def.gate === 'start') {
      const old = this.track.pieces.findIndex((x) => getPiece(x.type)?.gate === 'start');
      if (old >= 0) { this.track.pieces.splice(old, 1); this.game.ui.toast('Start line moved'); }
    }
    this.track.pieces.push({ ...p.inst });
    // continue in the same direction next time
    if (p.snapped) this.level = p.inst.level;
    delete this.track.authorTime;
    this.game.audio.place();
    this.rebuild();
  }

  private deletePiece(i: number) {
    if (i < 0 || i >= this.track.pieces.length) return;
    this.snapshot();
    this.track.pieces.splice(i, 1);
    if (this.selected === i) this.selected = null;
    else if (this.selected != null && this.selected > i) this.selected--;
    delete this.track.authorTime;
    this.game.audio.remove();
    this.rebuild();
  }

  private modifySelected(fn: (p: PieceInstance) => void) {
    if (this.selected == null) return;
    const p = this.track.pieces[this.selected];
    const before = { ...p };
    const test = { ...p }; fn(test);
    const occ = pieceOccWorld(test);
    const blocked = this.track.pieces.some((q, i) => i !== this.selected && occOverlap(occ, pieceOccWorld(q))) || occ.some((o) => o.y0 < Y0 - 1.2) || test.level < 0;
    if (blocked) { this.game.audio.error(); this.game.ui.toast('Blocked'); return; }
    this.snapshot();
    Object.assign(p, test);
    if (JSON.stringify(before) !== JSON.stringify(p)) { delete this.track.authorTime; this.rebuild(); this.game.audio.place(); }
  }

  private updateSelectionBox() {
    if (this.selected == null || !this.built?.pieceGroups[this.selected]) { this.selBox.visible = false; return; }
    this.selBox.box.setFromObject(this.built.pieceGroups[this.selected]).expandByScalar(0.6);
    this.selBox.visible = true;
  }

  // =========================================================== camera
  private camPos() {
    return new THREE.Vector3(
      this.target.x + Math.cos(this.pitch) * Math.sin(this.yaw) * this.dist,
      this.target.y + Math.sin(this.pitch) * this.dist,
      this.target.z + Math.cos(this.pitch) * Math.cos(this.yaw) * this.dist);
  }

  frameAll() {
    const b = this.built?.bounds;
    if (!b || b.isEmpty() || !this.track.pieces.length) { this.target.set(0, 0, 24); this.dist = 150; return; }
    b.getCenter(this.target);
    this.target.y = 0;
    const size = b.getSize(new THREE.Vector3());
    this.dist = clamp(Math.max(size.x, size.z) * 1.1 + 60, 80, 1200);
    this.pitch = 1.05;
  }

  // =========================================================== per-frame
  update(dt: number, actions: string[]): THREE.Camera {
    this.time += dt;
    for (const a of actions) {
      if (a === 'pause') {
        if (this.ui?.querySelector('.dialog')) this.closeDialog();
        else if (this.selected != null) { this.selected = null; this.updateSelectionBox(); this.refreshSide(); }
        else if (this.tool !== 'place') this.setTool('place');
      }
    }
    // keyboard pan
    const k = this.game.input.keys;
    const typing = (document.activeElement as HTMLElement)?.tagName === 'INPUT' || (document.activeElement as HTMLElement)?.tagName === 'TEXTAREA';
    if (!typing) {
      const f = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)), r = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      const sp = this.dist * 0.9 * dt;
      if (k.has('KeyW')) this.target.addScaledVector(f, sp);
      if (k.has('KeyS') && !k.has('ControlLeft') && !k.has('MetaLeft')) this.target.addScaledVector(f, -sp);
      if (k.has('KeyA')) this.target.addScaledVector(r, -sp);
      if (k.has('KeyD') && !k.has('ControlLeft') && !k.has('MetaLeft')) this.target.addScaledVector(r, sp);
    }
    const cam = this.camera;
    cam.position.copy(this.camPos());
    cam.up.set(0, 1, 0);
    cam.lookAt(this.target);
    // hover
    this.hoverCell = null; this.hoverPiece = null;
    if (this.mouseIn) {
      this.ray.setFromCamera(this.mouse, cam);
      const planeY = this.level * H + Y0;
      const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY);
      const hit = this.ray.ray.intersectPlane(pl, new THREE.Vector3());
      if (hit) this.hoverCell = [Math.round(hit.x / S), Math.round(hit.z / S)];
      if (this.built && this.tool !== 'place') {
        const hits = this.ray.intersectObjects(this.built.pieceGroups, true);
        for (const h of hits) {
          let o: THREE.Object3D | null = h.object;
          while (o && o.userData.pieceIndex === undefined) o = o.parent;
          if (o) { this.hoverPiece = o.userData.pieceIndex; break; }
        }
      }
    }
    // grid & cursor
    const gy = this.level * H + Y0 + 0.03;
    this.grid.position.set(Math.round(this.target.x / S) * S, gy, Math.round(this.target.z / S) * S);
    this.computePlacement();
    if (this.placement) {
      this.cursor.visible = true;
      this.cursor.position.set(this.placement.inst.x * S, this.placement.inst.level * H + Y0, this.placement.inst.z * S);
      (this.cursor.material as THREE.LineBasicMaterial).color.set(this.placement.ok ? (this.placement.snapped ? 0x3ddc84 : 0xffd23a) : 0xff4d5e);
    } else if (this.hoverCell && this.tool === 'place') {
      this.cursor.visible = true; this.cursor.position.set(this.hoverCell[0] * S, gy, this.hoverCell[1] * S);
    } else this.cursor.visible = false;
    this.updatePreview();
    // hovered piece highlight for erase/select
    if (this.tool !== 'place' && this.hoverPiece != null && this.built) {
      this.selBox.box.setFromObject(this.built.pieceGroups[this.hoverPiece]).expandByScalar(0.6);
      (this.selBox.material as THREE.LineBasicMaterial).color.set(this.tool === 'erase' ? 0xff4d5e : 0x2ee6ff);
      this.selBox.visible = true;
    } else {
      (this.selBox.material as THREE.LineBasicMaterial).color.set(0xffd23a);
      this.updateSelectionBox();
    }
    const pulse = 0.85 + Math.sin(this.time * 6) * 0.25;
    this.markers.children.forEach((m) => { if (m.userData.pulse) m.scale.setScalar(pulse); });
    this.game.env.follow(this.target);
    this.updateStatus();
    return cam;
  }

  // =========================================================== input
  private on(t: EventTarget, n: string, f: any, opts?: any) { t.addEventListener(n, f, opts); this.listeners.push([t, n, f]); }

  private bindInput() {
    const canvas = this.game.renderer.domElement;
    this.on(canvas, 'contextmenu', (e: Event) => e.preventDefault());
    this.on(canvas, 'pointermove', (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      this.mouseIn = true;
      if (this.drag) {
        const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) this.drag.moved = true;
        this.drag.x = e.clientX; this.drag.y = e.clientY;
        if (this.drag.button === 1 || (this.drag.button === 2 && this.drag.shift)) {
          const f = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)), rr = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
          const k = this.dist * 0.0016;
          this.target.addScaledVector(rr, -dx * k).addScaledVector(f, dy * k);
        } else if (this.drag.button === 2) {
          this.yaw -= dx * 0.006;
          this.pitch = clamp(this.pitch + dy * 0.005, 0.12, 1.5);
        }
      }
    });
    this.on(canvas, 'pointerleave', () => { this.mouseIn = false; });
    this.on(canvas, 'pointerdown', (e: PointerEvent) => {
      canvas.focus();
      this.drag = { button: e.button, x: e.clientX, y: e.clientY, moved: false, shift: e.shiftKey };
      canvas.setPointerCapture(e.pointerId);
    });
    this.on(canvas, 'pointerup', (e: PointerEvent) => {
      const d = this.drag; this.drag = null;
      if (!d || d.moved || d.button !== 0) return;
      if (e.altKey && this.hoverCell) { this.eyedrop(); return; }
      if (this.tool === 'place') this.place();
      else if (this.tool === 'erase') { if (this.hoverPiece != null) this.deletePiece(this.hoverPiece); }
      else { this.selected = this.hoverPiece; this.updateSelectionBox(); this.refreshSide(); }
    });
    this.on(canvas, 'wheel', (e: WheelEvent) => { e.preventDefault(); this.dist = clamp(this.dist * Math.exp(e.deltaY * 0.0012), 25, 1400); }, { passive: false });
    this.on(window, 'keydown', (e: KeyboardEvent) => {
      if (!this.active) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.code === 'KeyZ') { e.preventDefault(); e.shiftKey ? this.redo() : this.undo(); return; }
      if (ctrl && e.code === 'KeyY') { e.preventDefault(); this.redo(); return; }
      if (ctrl && e.code === 'KeyS') { e.preventDefault(); this.saveTrack(); return; }
      if (ctrl && e.code === 'KeyD') { e.preventDefault(); this.duplicate(); return; }
      switch (e.code) {
        case 'KeyR': if (this.selected != null) this.modifySelected((p) => (p.rot = (p.rot + (e.shiftKey ? 3 : 1)) % 4)); else { this.rot = (this.rot + (e.shiftKey ? 3 : 1)) % 4; this.game.audio.click(); } this.refreshSide(); break;
        case 'KeyQ': case 'PageDown': this.changeLevel(-1); break;
        case 'KeyE': case 'PageUp': this.changeLevel(1); break;
        case 'Delete': case 'Backspace': if (this.selected != null) this.deletePiece(this.selected); else if (this.hoverPiece != null) this.deletePiece(this.hoverPiece); break;
        case 'KeyT': this.testDrive(); break;
        case 'KeyF': this.frameAll(); break;
        case 'KeyN': this.snap = !this.snap; this.refreshSide(); this.game.ui.toast(this.snap ? 'Snapping on' : 'Snapping off'); break;
        case 'Digit1': this.setTool('place'); break;
        case 'Digit2': this.setTool('select'); break;
        case 'Digit3': this.setTool('erase'); break;
        case 'ArrowUp': case 'ArrowDown': case 'ArrowLeft': case 'ArrowRight':
          if (this.selected != null) {
            e.preventDefault();
            // nudge relative to the camera
            const f = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
            const along = Math.abs(f.x) > Math.abs(f.z) ? [Math.sign(f.x), 0] : [0, Math.sign(f.z)];
            const right = [-along[1], along[0]].map((v) => -v);
            const d = e.code === 'ArrowUp' ? along : e.code === 'ArrowDown' ? along.map((v) => -v) : e.code === 'ArrowRight' ? right : right.map((v) => -v);
            this.modifySelected((p) => { p.x += d[0]; p.z += d[1]; });
          }
          break;
      }
    });
  }

  private changeLevel(d: number) {
    if (this.selected != null) { this.modifySelected((p) => (p.level = clamp(p.level + d, 0, 16))); return; }
    this.level = clamp(this.level + d, 0, 16);
    this.game.audio.click();
    this.refreshSide();
  }

  private eyedrop() {
    if (this.hoverPiece == null) return;
    const p = this.track.pieces[this.hoverPiece];
    this.brush = p.type; this.rot = p.rot; this.level = p.level; this.category = getPiece(p.type).category;
    this.setTool('place');
  }

  private duplicate() {
    if (this.selected == null) return;
    const p = this.track.pieces[this.selected];
    this.brush = p.type; this.rot = p.rot; this.level = p.level; this.category = getPiece(p.type).category;
    this.selected = null;
    this.setTool('place');
    this.game.ui.toast(`Brush: ${getPiece(p.type).name}`);
  }

  private setTool(t: Tool) { this.tool = t; if (t !== 'select') this.selected = null; this.previewKey = ''; this.updateSelectionBox(); this.refreshSide(); this.refreshPalette(); }

  // =========================================================== actions
  testDrive() {
    const v = validateTrack(this.track);
    if (!v.ok || !v.route?.complete) {
      this.game.audio.error();
      this.game.ui.toast(v.errors[0] ?? 'Track is not complete');
      return;
    }
    Save.setEditorDraft(this.track);
    this.game.testDrive(this.track);
  }

  saveTrack() {
    const name = (this.ui?.querySelector<HTMLInputElement>('#edName')?.value || this.track.name || 'Untitled').trim().slice(0, 40);
    this.track.name = name;
    Save.saveCustomTrack(JSON.parse(JSON.stringify(this.track)));
    Save.setEditorDraft(this.track);
    this.game.ui.toast(`Saved “${name}”`);
  }

  private newTrack() {
    if (this.track.pieces.length > 1) { this.game.ui.ask('Start a new track? Save first if you want to keep this one.', () => this.doNewTrack(), 'New track'); return; }
    this.doNewTrack();
  }

  private doNewTrack() {
    this.snapshot();
    this.track = emptyTrack();
    this.selected = null; this.level = 0; this.rot = 0;
    this.history = []; this.future = [];
    this.rebuild(true);
    this.buildUI();
    this.frameAll();
  }

  private loadTrack(t: TrackData, copy = false) {
    const d = JSON.parse(JSON.stringify(t)) as TrackData;
    if (copy) { d.id = 'custom-' + Date.now().toString(36); d.name = 'Copy of ' + t.name; delete d.medals; delete d.authorTime; d.author = undefined; }
    this.track = d;
    this.history = []; this.future = []; this.selected = null; this.level = 0;
    this.rebuild(true);
    this.buildUI();
    this.frameAll();
    this.closeDialog();
    this.game.ui.toast(`Loaded “${d.name}”`);
  }

  private exportTrack() {
    const json = JSON.stringify(this.track, null, 1);
    try {
      const blob = new Blob([json], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = (this.track.name || 'track').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') + '.stunts.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch { /* ignore */ }
    this.dialog('Export track', `<div style="font-size:13px;color:var(--dim)">A download was started. If your browser blocked it, copy the JSON below and share it.</div><textarea class="json" readonly>${esc(json)}</textarea>
      <div class="row"><button class="btn" data-d="copy"><span>Copy JSON</span></button><button class="btn" data-d="close"><span>Close</span></button></div>`, {
      copy: (root) => { const ta = root.querySelector('textarea')!; ta.select(); try { navigator.clipboard.writeText(ta.value); } catch { document.execCommand('copy'); } this.game.ui.toast('Copied'); },
    });
  }

  private importDialog() {
    this.dialog('Import track', `<div style="font-size:13px;color:var(--dim)">Choose a .json track file or paste track JSON.</div>
      <input type="file" accept=".json,application/json" id="impFile" style="color:var(--dim)">
      <textarea class="json" id="impText" placeholder='{"version":1, "pieces":[...]}'></textarea>
      <div class="row"><button class="btn primary" data-d="go"><span>Import</span></button><button class="btn" data-d="close"><span>Cancel</span></button></div>`, {
      go: (root) => this.importText(root.querySelector<HTMLTextAreaElement>('#impText')!.value),
    });
    const f = this.ui!.querySelector<HTMLInputElement>('#impFile')!;
    f.addEventListener('change', async () => { const file = f.files?.[0]; if (file) this.importText(await file.text()); });
  }

  private importText(txt: string) {
    try {
      const t = migrateTrack(JSON.parse(txt));
      const unknown = t.pieces.filter((p) => !getPiece(p.type));
      if (unknown.length) throw new Error(`Unknown piece types: ${[...new Set(unknown.map((u) => u.type))].join(', ')}`);
      if (!THEMES[t.environment]) t.environment = 'classic';
      this.snapshot();
      this.loadTrack(t);
    } catch (err: any) {
      this.game.audio.error();
      this.game.ui.toast('Import failed: ' + (err?.message ?? 'invalid JSON'));
    }
  }

  private templateDialog() {
    const rows = TEMPLATES.map((t, i) => `<div class="listItem"><div class="grow" data-d="tpl" data-i="${i}"><b>${esc(t.name)}</b><small>${esc(t.desc)}</small></div></div>`).join('');
    this.dialog('Start from a template', `${rows}<div class="row"><button class="btn" data-d="close"><span>Close</span></button></div>`, {
      tpl: (_r, el) => {
        const t = TEMPLATES[+el!.dataset.i!];
        const go = () => { const prev = JSON.stringify(this.track.pieces); this.loadTrack(buildTemplate(t)); this.history.push(prev); }; // loadTrack clears history; keep one undo step back to the old track
        if (this.track.pieces.length > 1) { this.closeDialog(); this.game.ui.ask(`Replace the current track with “${t.name}”? Undo (Ctrl+Z) can bring it back.`, go, 'Replace'); } else go();
      },
    });
  }

  private loadDialog() {
    const custom = Save.customTracks();
    const rows = custom.map((t, i) => `<div class="listItem"><div class="grow" data-d="load" data-i="${i}"><b>${esc(t.name)}</b><small>${THEMES[t.environment]?.name ?? ''} · ${t.pieces.length} pieces</small></div><button class="ibtn" data-d="del" data-i="${i}">Delete</button></div>`).join('');
    const tour = CAREER.map((t, i) => `<div class="listItem"><div class="grow" data-d="copy" data-i="${i}"><b>${esc(t.name)}</b><small>Tour track — opens an editable copy</small></div></div>`).join('');
    this.dialog('Load track', `<div class="section">Your tracks</div>${rows || '<div class="empty">No saved tracks yet.</div>'}<div class="section">Tour tracks</div>${tour}<div class="row"><button class="btn" data-d="close"><span>Close</span></button></div>`, {
      load: (_r, el) => this.loadTrack(custom[+el!.dataset.i!]),
      copy: (_r, el) => { this.snapshot(); this.loadTrack(CAREER[+el!.dataset.i!], true); },
      del: (_r, el) => { const t = custom[+el!.dataset.i!]; this.game.ui.ask(`Delete “${t.name}”?`, () => { Save.deleteCustomTrack(t.id); this.closeDialog(); this.loadDialog(); }, 'Delete'); },
    });
  }

  private dialog(title: string, body: string, handlers: Record<string, (root: HTMLElement, el?: HTMLElement) => void>) {
    this.closeDialog();
    const d = document.createElement('div');
    d.className = 'dialog';
    d.innerHTML = `<div class="modal"><h2>${title}</h2>${body}</div>`;
    d.addEventListener('click', (e) => { if (e.target === d) this.closeDialog(); });
    d.querySelectorAll<HTMLElement>('[data-d]').forEach((b) => b.addEventListener('click', () => {
      const n = b.dataset.d!;
      this.game.audio.click();
      if (n === 'close') this.closeDialog(); else handlers[n]?.(d, b);
    }));
    this.ui!.appendChild(d);
  }
  private closeDialog() { this.ui?.querySelector('.dialog')?.remove(); }

  // =========================================================== UI
  private buildUI() {
    this.ui?.remove();
    const ui = document.createElement('div');
    ui.className = 'editor';
    const t = this.track;
    ui.innerHTML = `
      <div class="edTop">
        <span class="title">TRACK EDITOR</span>
        <input id="edName" value="${esc(t.name)}" maxlength="40" title="Track name">
        <select id="edEnv" title="Environment — more unlock as you progress the career">${THEME_LIST.map((th) => { const open = this.game.unlockedEnvs().includes(th.id) || th.id === t.environment; return `<option value="${th.id}" ${th.id === t.environment ? 'selected' : ''} ${open ? '' : 'disabled'}>${open ? '' : '🔒 '}${th.name}</option>`; }).join('')}</select>
        <button class="ibtn" data-e="new" title="New track">＋ New</button>
        <button class="ibtn" data-e="templates" title="Start from a template">▦ Templates</button>
        <button class="ibtn" data-e="load" title="Load">📂 Load</button>
        <button class="ibtn" data-e="save" title="Save (Ctrl+S)">💾 Save</button>
        <button class="ibtn" data-e="export">⇪ Export</button>
        <button class="ibtn" data-e="import">⇩ Import</button>
        <span class="sp"></span>
        <button class="ibtn" data-e="undo" title="Undo (Ctrl+Z)">↶ Undo</button>
        <button class="ibtn" data-e="redo" title="Redo (Ctrl+Y)">↷ Redo</button>
        <button class="ibtn" data-e="frame" title="Overview (F)">⤢ Overview</button>
        <button class="ibtn go" data-e="test" title="Test drive (T)">▶ TEST DRIVE</button>
        <button class="ibtn" data-e="exit">✕ Exit</button>
      </div>
      <div class="edLeft"><div class="tabs">${CATEGORIES.map((c) => `<button class="tab" data-cat="${c.id}">${c.name}</button>`).join('')}</div><div class="pieces" id="edPieces"></div></div>
      <div class="edRight" id="edSide"></div>
      <div class="edBottom" id="edStatus"></div>`;
    this.game.ui.root.appendChild(ui);
    this.ui = ui;
    ui.querySelectorAll<HTMLElement>('[data-e]').forEach((b) => b.addEventListener('click', () => {
      this.game.audio.click();
      switch (b.dataset.e) {
        case 'new': this.newTrack(); break;
        case 'templates': this.templateDialog(); break;
        case 'load': this.loadDialog(); break;
        case 'save': this.saveTrack(); break;
        case 'export': this.exportTrack(); break;
        case 'import': this.importDialog(); break;
        case 'undo': this.undo(); break;
        case 'redo': this.redo(); break;
        case 'frame': this.frameAll(); break;
        case 'test': this.testDrive(); break;
        case 'exit': Save.setEditorDraft(this.track); this.game.goMenu(); break;
      }
    }));
    ui.querySelectorAll<HTMLElement>('[data-cat]').forEach((b) => b.addEventListener('click', () => { this.category = b.dataset.cat as Category; this.game.audio.click(); this.refreshPalette(); }));
    const nm = ui.querySelector<HTMLInputElement>('#edName')!;
    nm.addEventListener('change', () => { this.track.name = nm.value.trim() || 'Untitled Track'; Save.setEditorDraft(this.track); });
    nm.addEventListener('keydown', (e) => { if (e.key === 'Enter') nm.blur(); });
    const env = ui.querySelector<HTMLSelectElement>('#edEnv')!;
    env.addEventListener('change', () => { this.track.environment = env.value as EnvId; this.rebuild(true); env.blur(); });
    this.ensureThumbs();
    this.refreshPalette();
    this.refreshSide();
  }

  private refreshPalette() {
    if (!this.ui) return;
    this.ui.querySelectorAll<HTMLElement>('[data-cat]').forEach((b) => b.classList.toggle('on', b.dataset.cat === this.category));
    const list = PIECES.filter((p) => p.category === this.category);
    const el = this.ui.querySelector('#edPieces')!;
    el.innerHTML = list.map((p) => `<div class="pc ${p.id === this.brush && this.tool === 'place' ? 'on' : ''}" data-p="${p.id}" title="${esc(p.name)} — ${esc(p.desc)}"><img src="${this.thumbs[p.id] ?? ''}" alt=""><span>${esc(p.name)}</span></div>`).join('');
    el.querySelectorAll<HTMLElement>('[data-p]').forEach((b) => b.addEventListener('click', () => {
      this.brush = b.dataset.p!; this.game.audio.click();
      this.setTool('place');
    }));
  }

  private refreshSide() {
    const el = this.ui?.querySelector('#edSide');
    if (!el) return;
    const v = this.validation;
    const msgs: string[] = [];
    if (v) {
      if (v.ok) msgs.push(`<div class="vmsg ok">✓ Track is drivable${v.route?.circuit ? ' (circuit)' : ''}</div>`);
      v.errors.forEach((e) => msgs.push(`<div class="vmsg err">✕ ${esc(e)}</div>`));
      v.warnings.forEach((w) => msgs.push(`<div class="vmsg warn">! ${esc(w)}</div>`));
    }
    let statsHtml = 'Route incomplete — no statistics yet.<br>';
    if (v?.route?.complete) {
      const st = computeTrackStats(v.route, this.track);
      const stunts = Object.entries(st.stuntCounts).map(([t, n]) => `${n} ${STUNT_LABEL[t] ?? t}${n > 1 ? 's' : ''}`).join(', ');
      statsHtml = `Length <b>${Math.round(st.length)} m</b> · climb <b>${Math.round(st.climb)} m</b> · drop <b>${Math.round(st.drop)} m</b><br>
        Stunts <b>${st.stunts}</b>${stunts ? ` (${esc(stunts)})` : ''} · sharp bends <b>${st.curves}</b><br>
        Difficulty <b>${'★'.repeat(st.difficulty)}${'☆'.repeat(5 - st.difficulty)} ${st.difficultyName}</b> · est. lap <b>~${Math.floor(Math.round(st.estTime) / 60)}:${String(Math.round(st.estTime) % 60).padStart(2, '0')}</b><br>`;
    }
    const sel = this.selected != null ? this.track.pieces[this.selected] : null;
    const medals = medalsFor(this.track);
    el.innerHTML = `
      <h4>Tool</h4>
      <div class="tools"><button class="ibtn ${this.tool === 'place' ? 'on' : ''}" data-t="place">✚ Place <small>1</small></button><button class="ibtn ${this.tool === 'select' ? 'on' : ''}" data-t="select">➤ Select <small>2</small></button><button class="ibtn ${this.tool === 'erase' ? 'on' : ''}" data-t="erase">✕ Erase <small>3</small></button></div>
      <div class="row"><button class="ibtn" data-s="ldown">▼</button><span style="font-size:13px">Level <b>${sel ? sel.level : this.level}</b></span><button class="ibtn" data-s="lup">▲</button>
        <button class="ibtn" data-s="rot">⟳ Rotate</button><button class="ibtn ${this.snap ? 'on' : ''}" data-s="snap">🧲 Snap</button></div>
      ${sel ? `<div class="vmsg">Selected: <b>${esc(getPiece(sel.type).name)}</b> (${sel.x}, ${sel.z}) L${sel.level}<div class="row" style="margin-top:6px"><button class="ibtn" data-s="dup">Use as brush</button><button class="ibtn" data-s="del">Delete</button></div></div>` : ''}
      <h4>Validation</h4>${msgs.join('')}
      <h4>Track</h4>
      <div class="edHelp">${this.track.pieces.length} piece${this.track.pieces.length === 1 ? "" : "s"} · ${v?.route?.gates.filter((g) => g.kind === 'checkpoint').length ?? 0} checkpoints<br>${statsHtml}
      Author time: ${this.track.authorTime ? formatTime(this.track.authorTime) : '— (finish a test drive)'}${medals ? `<br>Gold ${formatTime(medals.gold)} · Silver ${formatTime(medals.silver)} · Bronze ${formatTime(medals.bronze)}` : ''}</div>
      <h4>Controls</h4>
      <div class="edHelp"><kbd>LMB</kbd> place / select · <kbd>Alt</kbd>+click pick piece<br><kbd>RMB</kbd> drag orbit · <kbd>MMB</kbd>/<kbd>Shift</kbd>+RMB pan · wheel zoom<br><kbd>WASD</kbd> pan · <kbd>R</kbd> rotate · <kbd>Q</kbd>/<kbd>E</kbd> level<br><kbd>Del</kbd> delete · <kbd>Ctrl+D</kbd> duplicate · arrows nudge<br><kbd>N</kbd> snap · <kbd>F</kbd> overview · <kbd>T</kbd> test drive<br>Green arrow = where the route continues. Hover the cell beyond it to snap.</div>`;
    el.querySelectorAll<HTMLElement>('[data-t]').forEach((b) => b.addEventListener('click', () => { this.game.audio.click(); this.setTool(b.dataset.t as Tool); }));
    el.querySelectorAll<HTMLElement>('[data-s]').forEach((b) => b.addEventListener('click', () => {
      this.game.audio.click();
      switch (b.dataset.s) {
        case 'ldown': this.changeLevel(-1); break;
        case 'lup': this.changeLevel(1); break;
        case 'rot': if (this.selected != null) this.modifySelected((p) => (p.rot = (p.rot + 1) % 4)); else this.rot = (this.rot + 1) % 4; this.refreshSide(); break;
        case 'snap': this.snap = !this.snap; this.refreshSide(); break;
        case 'dup': this.duplicate(); break;
        case 'del': if (this.selected != null) this.deletePiece(this.selected); break;
      }
    }));
  }

  private updateStatus() {
    const el = this.ui?.querySelector('#edStatus');
    if (!el) return;
    const p = this.placement;
    const def = getPiece(this.brush);
    const parts = [
      `Tool <b>${this.tool}</b>`,
      this.tool === 'place' ? `Brush <b>${def?.name ?? ''}</b>` : '',
      `Rotation <b>${['N', 'E', 'S', 'W'][this.rot]}</b>`,
      `Level <b>${p?.inst.level ?? this.level}</b>`,
      this.hoverCell ? `Cell <b>${this.hoverCell[0]}, ${this.hoverCell[1]}</b>` : '',
      p ? (p.ok ? (p.snapped ? '<b style="color:var(--ok)">SNAP ✓ connects to open end</b>' : 'Click to place') : `<b style="color:var(--bad)">${esc(p.reason)}</b>`) : '',
    ].filter(Boolean);
    const html = parts.join(' · ');
    if (el.innerHTML !== html) el.innerHTML = html;
  }

  /** Render palette thumbnails once with a small offscreen renderer. */
  private ensureThumbs() {
    if (Object.keys(this.thumbs).length) return;
    let r: THREE.WebGLRenderer;
    try {
      const c = document.createElement('canvas');
      r = new THREE.WebGLRenderer({ canvas: c, antialias: true, preserveDrawingBuffer: true, alpha: false });
    } catch { return; }
    r.setSize(160, 120, false);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    const sc = new THREE.Scene();
    sc.background = new THREE.Color('#1a2240');
    sc.add(new THREE.HemisphereLight('#ffffff', '#445', 1.6));
    const dl = new THREE.DirectionalLight('#ffffff', 2.2); dl.position.set(1, 2, 1.5); sc.add(dl);
    const cam = new THREE.PerspectiveCamera(35, 4 / 3, 0.5, 2000);
    const mats = trackMaterials(THEMES.classic);
    for (const def of PIECES) {
      const g = buildPiece({ type: def.id, x: 0, z: 0, level: 0, rot: 0 }, mats, null);
      sc.add(g);
      const box = new THREE.Box3().setFromObject(g);
      const ctr = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
      const rad = Math.max(size.x, size.y, size.z) * 0.62 + 4;
      cam.position.set(ctr.x + rad * 1.05, ctr.y + rad * 0.95, ctr.z - rad * 0.95);
      cam.lookAt(ctr);
      r.render(sc, cam);
      this.thumbs[def.id] = r.domElement.toDataURL('image/png');
      sc.remove(g);
      this.disposeGroup(g);
    }
    r.dispose();
    (r as any).forceContextLoss?.();
  }
}
