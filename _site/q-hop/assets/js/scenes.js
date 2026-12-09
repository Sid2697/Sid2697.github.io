/*
 * Q-HOP scene viewer: one test frame in 3D, with ground truth, Q-HOP, HOPformer and YOLO-6D-Pose.
 * Canvas 2D, painter's algorithm (the drawing style of the HOPformer page renderer, epic-contact/assets/js/app.js).
 *
 * Data: assets/scenes/<id>/scene.json, made by Q-HOP/diagrams/webpage_scenes_01-12-26/make_scenes.py.
 *   Camera frame, OpenCV axes (x right, y down, z forward); vertices in units of `unit_m` (0.1 mm).
 *   objects[k]: one base mesh (the ground-truth mesh) and per method a rigid pose (R row-major, t) -> v = R v_base + t.
 *   hands[method][r|l]: MANO vertices (faces in mano_faces). contact[method][r|l]: hand vertex indices within
 *   contact_m of that method's objects. up: the world up axis in camera coordinates (for the top view).
 *
 * View: points rotate about a pivot (the centre of the ground-truth and Q-HOP meshes): p' = Rv (p - pivot) + pivot,
 * then project with the frame intrinsics. Rv = identity is the camera's own view, where the photo is drawn behind
 * the meshes; the photo fades as the view turns away. The top view looks down the world up axis.
 */
const METHOD_NAMES = { qhop: 'Q-HOP', hopformer: 'HOPformer', yolo6d: 'YOLO-6D-Pose', gt: 'Ground truth' };
const HAND_RGB = { r: [60, 120, 255], l: [20, 70, 210] };
const GT_RGB = [150, 154, 158];
const CONTACT_RGB = [235, 45, 45];
const HAND_NAMES = { r: 'right hand', l: 'left hand' };
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const CYCLE_METHODS = ['qhop', 'hopformer', 'yolo6d'];
const STEP_MS = 3000;     // automatic cycle: one method per step
const IDLE_MS = 7000;     // the cycle resumes after this long without interaction

// ---------------------------------------------------------------- small 3x3 / quaternion helpers
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const mul = (a, b) => [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => a[3 * r] * b[c] + a[3 * r + 1] * b[3 + c] + a[3 * r + 2] * b[6 + c]));
const apply = (m, [x, y, z]) => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (v) => { const n = Math.hypot(...v) || 1; return v.map((q) => q / n); };
function axisAngle([x, y, z], a) {
  const c = Math.cos(a), s = Math.sin(a), t = 1 - c;
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x,
    t * x * z - s * y, t * y * z + s * x, t * z * z + c];
}
function toQuat(m) {
  const tr = m[0] + m[4] + m[8];
  let q;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [0.25 * s, (m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s]; }
  else if (m[0] > m[4] && m[0] > m[8]) { const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; q = [(m[7] - m[5]) / s, 0.25 * s, (m[1] + m[3]) / s, (m[2] + m[6]) / s]; }
  else if (m[4] > m[8]) { const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; q = [(m[2] - m[6]) / s, (m[1] + m[3]) / s, 0.25 * s, (m[5] + m[7]) / s]; }
  else { const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2; q = [(m[3] - m[1]) / s, (m[2] + m[6]) / s, (m[5] + m[7]) / s, 0.25 * s]; }
  return norm4(q);
}
const norm4 = (q) => { const n = Math.hypot(...q) || 1; return q.map((v) => v / n); };
function fromQuat([w, x, y, z]) {
  return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z),
    2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
}
function slerp(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  if (d < 0) { b = b.map((v) => -v); d = -d; }
  if (d > 0.9995) return norm4(a.map((v, i) => v + t * (b[i] - v)));
  const th = Math.acos(d), s = Math.sin(th);
  return a.map((v, i) => (Math.sin((1 - t) * th) * v + Math.sin(t * th) * b[i]) / s);
}
const angleOf = (m) => Math.acos(Math.max(-1, Math.min(1, (m[0] + m[4] + m[8] - 1) / 2)));

// ---------------------------------------------------------------- scene preparation
function prepare(scene) {
  const u = scene.unit_m;
  const toV = (arr) => { const out = new Float64Array(arr.length); for (let i = 0; i < arr.length; i++) out[i] = arr[i] * u; return out; };
  const faces = { r: Uint32Array.from(scene.mano_faces.r), l: Uint32Array.from(scene.mano_faces.l) };
  const meshes = { gt: [], qhop: [], hopformer: [], yolo6d: [] };
  const missed = { hopformer: [], yolo6d: [] };
  const gtObj = {};
  for (const o of scene.objects) {
    const base = toV(o.v), f = Uint32Array.from(o.f);
    for (const m of Object.keys(meshes)) {
      const p = o.pose[m];
      if (!p) { if (m in missed) missed[m].push(o); continue; }
      const R = p.R, t = p.t.map((q) => q * u), v = new Float64Array(base.length);
      for (let i = 0; i < base.length; i += 3) {
        const x = base[i], y = base[i + 1], z = base[i + 2];
        v[i] = R[0] * x + R[1] * y + R[2] * z + t[0];
        v[i + 1] = R[3] * x + R[4] * y + R[5] * z + t[1];
        v[i + 2] = R[6] * x + R[7] * y + R[8] * z + t[2];
      }
      const mesh = { kind: 'object', label: o.label, held: o.held, rgb: o.rgb, v, f };
      meshes[m].push(mesh);
      if (m === 'gt') gtObj[o.name] = mesh;
    }
  }
  for (const m of Object.keys(meshes)) {
    for (const s of ['r', 'l']) {
      const hv = scene.hands[m]?.[s];
      if (!hv) continue;
      meshes[m].push({ kind: 'hand', side: s, label: HAND_NAMES[s], rgb: HAND_RGB[s], v: toV(hv), f: faces[s],
        contact: new Set(scene.contact[m]?.[s] || []) });
    }
  }
  // pivot: centre of the ground-truth and Q-HOP vertices
  let c = [0, 0, 0], n = 0;
  for (const m of ['gt', 'qhop']) for (const me of meshes[m]) for (let i = 0; i < me.v.length; i += 3) { c[0] += me.v[i]; c[1] += me.v[i + 1]; c[2] += me.v[i + 2]; n++; }
  const pivot = c.map((q) => q / n);
  // top view: world up -> towards the viewer (0,0,-1); the camera's forward direction (flattened) -> screen up (0,-1,0)
  const up = norm(scene.up);
  const fwd = norm([0, 0, 1].map((q, i) => q - up[2] * up[i]));
  const A = [fwd, up, cross(fwd, up)], B = [[0, -1, 0], [0, 0, -1], cross([0, -1, 0], [0, 0, -1])];
  const top = [0, 1, 2].flatMap((r) => [0, 1, 2].map((cc) => A.reduce((s, a, k) => s + B[k][r] * a[cc], 0)));
  return { scene, meshes, missed, gtObj, pivot, top, K: scene.K };
}

const centroid = (v) => { let x = 0, y = 0, z = 0; const n = v.length / 3; for (let i = 0; i < v.length; i += 3) { x += v[i]; y += v[i + 1]; z += v[i + 2]; } return [x / n, y / n, z / n]; };

// ---------------------------------------------------------------- viewer
class SceneViewer {
  constructor(root) {
    this.root = root;
    this.canvas = root.querySelector('[data-sv-canvas]');
    this.ctx = this.canvas.getContext('2d');
    this.tip = root.querySelector('[data-sv-tip]');
    this.status = root.querySelector('[data-sv-status]');
    this.note = root.querySelector('[data-sv-caption]');
    this.state = { method: 'qhop', gt: false, contact: false, R: I3.slice(), zoom: 1 };
    this.cache = new Map();
    this.drawn = [];
    this.img = new Image();
    this.img.addEventListener('load', () => this.request());
    this.wire();
  }

  wire() {
    const r = this.root;
    r.querySelectorAll('[data-sv-scene]').forEach((b) => b.addEventListener('click', () => this.load(b)));
    r.querySelectorAll('[data-sv-method]').forEach((b) => b.addEventListener('click', () => this.setMethod(b.dataset.svMethod)));
    // only a click (on a control or the 3D view) or moving the 3D view pauses the automatic cycle (hovering does not);
    // it resumes after IDLE_MS without such interaction. Keyboard activation of a button also fires 'click'.
    r.addEventListener('click', () => this.pauseCycle(), { capture: true });
    r.querySelectorAll('[data-sv-toggle]').forEach((b) => b.addEventListener('click', () => this.setToggle(b.dataset.svToggle, !this.state[b.dataset.svToggle])));
    r.querySelectorAll('[data-sv-view]').forEach((b) => b.addEventListener('click', () => this.fly(b.dataset.svView)));

    const c = this.canvas;
    let drag = null;
    c.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; c.setPointerCapture(e.pointerId); this.hideTip(); this.pauseCycle(); });
    c.addEventListener('pointermove', (e) => {
      if (!drag) { this.hover(e); return; }
      this.pauseCycle();                       // still moving the 3D view: keep the cycle paused
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag = { x: e.clientX, y: e.clientY };
      const rot = mul(axisAngle([0, 1, 0], -dx * 0.008), axisAngle([1, 0, 0], e.pointerType === 'touch' ? 0 : dy * 0.008));
      this.state.R = mul(rot, this.state.R);
      this.anim = null;
      this.request();
    });
    const end = () => { drag = null; };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('pointerleave', () => this.hideTip());
    // pinch / ctrl + wheel zooms; a plain wheel scrolls the page
    c.addEventListener('wheel', (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      this.pauseCycle();
      this.state.zoom = Math.max(0.4, Math.min(4, this.state.zoom * Math.exp(-e.deltaY * 0.01)));
      this.request();
    }, { passive: false });
    new ResizeObserver(() => this.request()).observe(c);
  }

  setMethod(m) {
    this.state.method = m;
    this.root.querySelectorAll('[data-sv-method]').forEach((x) => {
      const on = x.dataset.svMethod === m;
      x.classList.toggle('is-active', on); x.setAttribute('aria-pressed', String(on));
    });
    this.request();
  }

  setToggle(k, on) {
    this.state[k] = on;
    const b = this.root.querySelector(`[data-sv-toggle="${k}"]`);
    b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', String(on));
    this.request();
  }

  // Automatic cycle while nobody interacts: every STEP_MS show the next method (Q-HOP, HOPformer, YOLO-6D-Pose);
  // after YOLO-6D-Pose, go to the next scene (wrapping) and start again with Q-HOP. Camera view, ground truth and
  // contact off. Time runs only while the viewer is on screen, a scene is shown, and nobody interacts; an interaction
  // pauses it and it resumes after IDLE_MS. A line on the active method tag fills over each step (the pink
  // timer line of the comparison clips and of the HOPformer page).
  startCycle() {
    if (this.cycleRaf) return;
    this.stepElapsed = 0;
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(now - last, 100); last = now;
      if (!this.cyclePaused && this.cur && this.onScreen && !this.loading) {
        this.stepElapsed += dt;
        if (this.stepElapsed >= STEP_MS) { this.stepElapsed = 0; this.advance(); }
      }
      this.drawTimer();
      this.cycleRaf = requestAnimationFrame(tick);
    };
    this.cycleRaf = requestAnimationFrame(tick);
  }

  advance() {
    const i = CYCLE_METHODS.indexOf(this.state.method);
    if (i >= 0 && i < CYCLE_METHODS.length - 1) { this.setMethod(CYCLE_METHODS[i + 1]); return; }
    const scenes = [...this.root.querySelectorAll('[data-sv-scene]')];
    const k = scenes.findIndex((b) => b.classList.contains('is-active'));
    this.setMethod(CYCLE_METHODS[0]);
    this.load(scenes[(k + 1) % scenes.length]);
  }

  // timer line on the active method tag: fills over the current step
  drawTimer() {
    const f = this.loading ? 0 : Math.min(1, this.stepElapsed / STEP_MS);
    this.root.querySelectorAll('[data-sv-method]').forEach((b) => {
      const line = b.querySelector('.sv-timer');
      if (line) line.style.transform = `scaleX(${b.dataset.svMethod === this.state.method ? f : 0})`;
    });
  }

  pauseCycle() {
    this.cyclePaused = true;
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.resumeCycle(), IDLE_MS);
  }

  resumeCycle() {
    this.cyclePaused = false;
    this.stepElapsed = 0;
    this.setToggle('gt', false);
    this.setToggle('contact', false);
    this.hideTip();
    this.fly('camera');
  }

  async load(button) {
    this.root.querySelectorAll('[data-sv-scene]').forEach((b) => { b.classList.toggle('is-active', b === button); b.setAttribute('aria-selected', String(b === button)); });
    const id = button.dataset.svScene, dir = `assets/scenes/${id}`;
    const token = (this.loadToken = (this.loadToken || 0) + 1);   // only the newest request is applied
    this.loading = true;
    this.note.textContent = button.dataset.svNote || '';
    this.status.hidden = false; this.status.textContent = 'Loading scene...';
    try {
      if (!this.cache.has(id)) {
        const res = await fetch(`${dir}/scene.json`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        this.cache.set(id, prepare(await res.json()));
      }
      if (token !== this.loadToken) return;
      this.loading = false;
      this.cur = this.cache.get(id);
      this.img.src = `${dir}/${this.cur.scene.image}`;
      this.canvas.style.aspectRatio = `${this.cur.K.width} / ${this.cur.K.height}`;
      this.state.R = I3.slice(); this.state.zoom = 1; this.anim = null;
      const gv = this.cur.scene.gt_hand_valid;
      const missing = ['r', 'l'].filter((s) => !gv[s]).map((s) => HAND_NAMES[s]);
      this.note.textContent = (button.dataset.svNote || '') + (missing.length ? ` The ground-truth ${missing.join(' and ')} is not annotated in this frame.` : '');
      this.status.hidden = true;
      this.request();
    } catch (err) {
      console.error('q-hop scene viewer:', err);
      if (token === this.loadToken) { this.loading = false; this.status.textContent = 'This scene could not be loaded.'; }
    }
  }

  fly(view) {
    if (!this.cur) return;
    const target = view === 'top' ? this.cur.top : I3;
    const zoom = view === 'top' ? this.fitZoom(target) : 1;
    if (reduceMotion) { this.state.R = target.slice(); this.state.zoom = zoom; this.request(); return; }
    this.anim = { q0: toQuat(this.state.R), q1: toQuat(target), z0: this.state.zoom, z1: zoom, t0: performance.now(), ms: 1000 };
    this.request();
  }

  // zoom that fits the ground-truth and current method meshes in the canvas for rotation R
  fitZoom(R) {
    const saved = { R: this.state.R, zoom: this.state.zoom };
    this.state.R = R; this.state.zoom = 1;
    const P = this.projector();
    let lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    for (const m of ['gt', this.state.method]) for (const me of this.cur.meshes[m]) for (let i = 0; i < me.v.length; i += 9) {
      const p = P([me.v[i], me.v[i + 1], me.v[i + 2]]);
      if (!p) continue;
      lo = [Math.min(lo[0], p[0]), Math.min(lo[1], p[1])]; hi = [Math.max(hi[0], p[0]), Math.max(hi[1], p[1])];
    }
    Object.assign(this.state, saved);
    const { w, h } = this.size(), cx = w / 2, cy = h / 2;
    const ext = Math.max((hi[0] - cx) / (w / 2), (cx - lo[0]) / (w / 2), (hi[1] - cy) / (h / 2), (cy - lo[1]) / (h / 2));
    return Math.max(0.4, Math.min(4, 0.9 / ext));
  }

  size() {
    const r = this.canvas.getBoundingClientRect();
    return { w: Math.max(100, r.width), h: Math.max(60, r.height) };
  }

  // camera-frame point -> canvas px [u, v, depth]; the principal point moves to the canvas centre (pivot centred)
  // as the view turns away from the camera's own view
  projector() {
    const { K, pivot } = this.cur, { R, zoom } = this.state, { w } = this.size();
    const s = w / K.width;
    const blend = Math.min(1, angleOf(R) / 0.5);
    const pc = [K.fx * pivot[0] / pivot[2] + K.cx, K.fy * pivot[1] / pivot[2] + K.cy];
    const ox = (1 - blend) * K.cx + blend * (K.width / 2 - (pc[0] - K.cx) * zoom);
    const oy = (1 - blend) * K.cy + blend * (K.height / 2 - (pc[1] - K.cy) * zoom);
    const fx = K.fx * zoom, fy = K.fy * zoom;
    return (p) => {
      const q = apply(R, [p[0] - pivot[0], p[1] - pivot[1], p[2] - pivot[2]]);
      const x = q[0] + pivot[0], y = q[1] + pivot[1], z = q[2] + pivot[2];
      if (z < 0.02) return null;
      return [s * (fx * x / z + ox), s * (fy * y / z + oy), z];
    };
  }

  request() { if (!this.raf) this.raf = requestAnimationFrame((t) => { this.raf = null; this.draw(t); }); }

  draw(now) {
    if (!this.cur) return;
    if (this.anim) {
      const a = this.anim, p = Math.min(1, (now - a.t0) / a.ms), e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      this.state.R = fromQuat(slerp(a.q0, a.q1, e)); this.state.zoom = a.z0 + (a.z1 - a.z0) * e;
      if (p < 1) this.request(); else this.anim = null;
    }
    const { w, h } = this.size(), dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2)), ctx = this.ctx;
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0b0e13'; ctx.fillRect(0, 0, w, h);
    const ang = angleOf(this.state.R), photo = Math.max(0, 1 - ang / 0.35);
    if (photo > 0 && this.img.complete && this.img.naturalWidth) {
      ctx.globalAlpha = photo * (Math.abs(this.state.zoom - 1) < 1e-3 ? 1 : 0); ctx.drawImage(this.img, 0, 0, w, h); ctx.globalAlpha = 1;
    }

    const P = this.projector(), Rv = this.state.R, st = this.state;
    const layers = [];
    if (st.gt) layers.push({ m: 'gt', ghost: true });
    layers.push({ m: st.method, ghost: false });
    const faces = [];
    for (const L of layers) {
      for (const me of this.cur.meshes[L.m]) {
        const v = me.v, n = v.length / 3, sp = new Array(n), rv = new Array(n);
        for (let i = 0; i < n; i++) { const p = [v[3 * i], v[3 * i + 1], v[3 * i + 2]]; sp[i] = P(p); rv[i] = apply(Rv, p); }
        const f = me.f;
        for (let k = 0; k < f.length; k += 3) {
          const a = sp[f[k]], b = sp[f[k + 1]], c = sp[f[k + 2]];
          if (!a || !b || !c) continue;
          const nn = norm(cross(rv[f[k + 1]].map((q, j) => q - rv[f[k]][j]), rv[f[k + 2]].map((q, j) => q - rv[f[k]][j])));
          let rgb = L.ghost ? GT_RGB : me.rgb;
          if (!L.ghost && st.contact && me.kind === 'hand') {
            const hits = me.contact.has(f[k]) + me.contact.has(f[k + 1]) + me.contact.has(f[k + 2]);
            rgb = hits >= 1 ? CONTACT_RGB : [150, 175, 230];
          }
          faces.push({ a, b, c, z: (a[2] + b[2] + c[2]) / 3, shade: 0.55 + 0.45 * Math.abs(nn[2]), rgb, alpha: L.ghost ? 0.28 : 0.92, me, m: L.m });
        }
      }
    }
    faces.sort((p, q) => q.z - p.z);
    for (const F of faces) {
      ctx.beginPath(); ctx.moveTo(F.a[0], F.a[1]); ctx.lineTo(F.b[0], F.b[1]); ctx.lineTo(F.c[0], F.c[1]); ctx.closePath();
      const k = (q) => Math.max(0, Math.min(255, Math.round(q * F.shade)));
      const col = `rgba(${k(F.rgb[0])}, ${k(F.rgb[1])}, ${k(F.rgb[2])}, ${F.alpha})`;
      ctx.fillStyle = col; ctx.fill();
      if (F.alpha > 0.5) { ctx.strokeStyle = col; ctx.lineWidth = 0.5; ctx.stroke(); }
    }
    this.drawn = faces;

    // tags: what the baseline does not estimate
    const tags = [];
    if (st.method in this.cur.missed) {
      for (const o of this.cur.missed[st.method]) {
        const g = this.cur.gtObj[o.name]; const p = g && P(centroid(g.v));
        if (p) tags.push([p, 'missed']);
      }
    }
    if (st.method === 'yolo6d') {
      for (const me of this.cur.meshes.gt) if (me.kind === 'hand') { const p = P(centroid(me.v)); if (p) tags.push([p, 'no hand']); }
    }
    ctx.font = '600 12px Inter, ui-sans-serif, system-ui, sans-serif';
    for (const [p, txt] of tags) {
      const tw = ctx.measureText(txt).width + 12;
      ctx.fillStyle = 'rgba(17, 20, 24, 0.82)'; ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.roundRect(p[0] - tw / 2, p[1] - 11, tw, 22, 11); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, p[0], p[1] + 0.5);
    }
  }

  hover(e) {
    if (!this.drawn.length) return;
    const r = this.canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const inTri = (a, b, c) => {
      const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
      const l1 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d;
      const l2 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d;
      return l1 >= 0 && l2 >= 0 && l1 + l2 <= 1;
    };
    for (let i = this.drawn.length - 1; i >= 0; i--) {
      const F = this.drawn[i];
      if (inTri(F.a, F.b, F.c)) {
        const held = F.me.kind === 'object' ? (F.me.held ? `held by the ${F.me.held} hand` : 'not held') : '';
        this.tip.textContent = `${F.me.label} · ${METHOD_NAMES[F.m]}${held ? ` · ${held}` : ''}`;
        this.tip.style.left = `${x}px`; this.tip.style.top = `${y}px`; this.tip.hidden = false;
        return;
      }
    }
    this.hideTip();
  }

  hideTip() { this.tip.hidden = true; }
}

function init() {
  const root = document.querySelector('[data-scene-viewer]');
  if (!root) return;
  const viewer = new SceneViewer(root);
  root.svViewer = viewer;          // for debugging in the browser console
  const first = root.querySelector('[data-sv-scene]');
  // load the first scene only when the section comes near the screen, then start the method cycle
  const start = () => viewer.load(first).then(() => viewer.startCycle());
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); start(); } }, { rootMargin: '400px' });
    io.observe(root);
    new IntersectionObserver((es) => { viewer.onScreen = es.some((e) => e.isIntersecting); }, { threshold: 0.25 }).observe(root);
  } else {
    viewer.onScreen = true;
    start();
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
