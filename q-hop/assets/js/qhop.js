// Q-HOP project page: BibTeX copy, nav scroll-spy, result bar charts, comparison clip player, method steps.
(function () {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // BibTeX copy button (same behaviour as the HOPformer page).
  document.querySelectorAll('.copy-button').forEach((button) => {
    button.addEventListener('click', async () => {
      const target = document.querySelector(button.dataset.copyTarget);
      if (!target) return;
      try {
        await navigator.clipboard.writeText(target.textContent.trim());
        const original = button.textContent;
        button.textContent = 'Copied!';
        button.classList.add('is-copied');
        setTimeout(() => { button.textContent = original; button.classList.remove('is-copied'); }, 1800);
      } catch (err) {
        console.error('copy failed', err);
      }
    });
  });

  // Scroll-spy: highlight the nav link for the section in the middle of the screen.
  (function scrollSpy() {
    const links = [...document.querySelectorAll('.nav-links a[href^="#"]')];
    const map = new Map();
    links.forEach((a) => {
      const section = document.getElementById(a.getAttribute('href').slice(1));
      if (section) map.set(section, a);
    });
    if (!map.size || !('IntersectionObserver' in window)) return;
    const visible = new Set();
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((e) => (e.isIntersecting ? visible.add(e.target) : visible.delete(e.target)));
      let best = null;
      let bestTop = Infinity;
      visible.forEach((sec) => {
        const top = sec.getBoundingClientRect().top;
        if (top < bestTop) { bestTop = top; best = sec; }
      });
      if (best) links.forEach((a) => a.classList.toggle('is-active', a === map.get(best)));
    }, { rootMargin: '-45% 0px -45% 0px', threshold: 0 });
    map.forEach((_, section) => observer.observe(section));
  })();

  // Bar charts. Every value is copied from the paper: main.tex Table 1 (HOT3D), Table 2 (OakInk2),
  // the "objects in both hands" table, and supmat Table S1 (queries). One series per view, so one
  // hue; Q-HOP is drawn in the accent colour. The axis runs from 0 to the largest value in the view,
  // except where a view sets `max`: a longer bar is drawn cut at the axis end and its label says so.
  const METRICS = {
    cdev: { title: 'CDev [mm] ↓ (lower is better)', unit: ' mm', name: 'CDev', def: 'Average distance between hand-object in-contact vertices.' },
    ro: { title: 'MRRPE r/o [mm] ↓ (lower is better)', unit: ' mm', name: 'MRRPE r/o', def: 'Root translation error between the right hand and the object.' },
    sr05: { title: 'SR@0.05 [%] ↑ (higher is better)', unit: '%', name: 'SR@0.05', def: "Fraction of root-aligned object vertices within 0.05 times the object's diameter." },
    sr10: { title: 'SR@0.1 [%] ↑ (higher is better)', unit: '%', name: 'SR@0.1', def: "Fraction of root-aligned object vertices within 0.1 times the object's diameter." },
  };

  // [method, CDev, MRRPE r/o, SR@0.05, SR@0.1]
  const RESULTS = {
    hot3d: [
      ['YOLO-6D-Pose + WiLoR', '44.2', '86.0', '44.3', '57.4'],
      ['GDRNPP + WiLoR', '34.3', '61.2', '40.8', '61.4'],
      ['HOPformer', '20.9', '127.9', '9.7', '22.6'],
      ['YOLO-6D-Pose + HOPformer', '20.4', '62.3', '38.7', '52.5'],
      ['GDRNPP + HOPformer', '20.4', '40.0', '37.0', '56.8'],
      ['Q-HOP (ours)', '9.9', '34.0', '55.9', '66.8'],
    ],
    oakink2: [
      ['YOLO-6D-Pose + WiLoR', '50.2', '82.2', '58.4', '69.9'],
      ['HOPformer', '50.4', '130.9', '19.1', '35.8'],
      ['YOLO-6D-Pose + HOPformer', '23.9', '47.6', '53.1', '65.5'],
      ['Q-HOP (ours)', '7.7', '20.2', '58.1', '71.4'],
    ],
    bothhands: [
      ['YOLO-6D-Pose + WiLoR', '30.7', '64.0', '34.0', '47.3'],
      ['GDRNPP + WiLoR', '24.4', '47.4', '32.0', '52.4'],
      ['HOPformer', '40.2', '150.1', '8.1', '17.6'],
      ['YOLO-6D-Pose + HOPformer', '37.5', '65.2', '15.9', '29.1'],
      ['GDRNPP + HOPformer', '37.7', '54.4', '17.9', '32.1'],
      ['Q-HOP (ours)', '8.3', '22.3', '52.2', '69.3'],
    ],
  };
  const DATASET_NAMES = { hot3d: 'HOT3D', oakink2: 'OakInk2', bothhands: 'HOT3D, objects in both hands' };
  const COLUMN = { cdev: 1, ro: 2, sr05: 3, sr10: 4 };

  // [query, SR@0.05, MRRPE r/o]; the No query row is not ranked in the paper.
  const QUERIES = [
    ['No query', '11.0', '343.3'],
    ['Category', '32.5', '43.1'],
    ['Point', '32.5', '38.1'],
    ['BBOX + category', '55.7', '33.7'],
    ['BBOX (main tables)', '55.9', '34.0'],
  ];

  // rows: [{ label, raw, main, muted }]; max: optional axis end.
  function drawBars(list, rows, metric, max) {
    const axisMax = max || Math.max(...rows.map((r) => parseFloat(r.raw)));
    list.innerHTML = '';
    rows.forEach((r) => {
      const value = parseFloat(r.raw);
      const cut = value > axisMax;
      const li = document.createElement('li');
      li.className = [r.main ? 'is-main' : '', r.muted ? 'is-muted' : '', cut ? 'is-cut' : ''].join(' ').trim();
      li.title = `${r.label}: ${metric.name} ${r.raw}${metric.unit}`;
      li.innerHTML = '<span class="qb-label"></span><span class="qb-track"><span class="qb-fill"></span></span><span class="qb-value"></span>';
      li.querySelector('.qb-label').textContent = r.label;
      li.querySelector('.qb-fill').style.setProperty('--w', `${Math.min(value / axisMax, 1) * 100}%`);
      li.querySelector('.qb-value').innerHTML = cut ? `${r.raw}${metric.unit} <small>(bar cut)</small>` : `${r.raw}${metric.unit}`;
      list.appendChild(li);
    });
  }

  function setActive(buttons, attr, key) {
    buttons.forEach((b) => {
      const active = b.dataset[attr] === key;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', String(active));
    });
  }

  (function resultsChart() {
    const chart = document.querySelector('[data-results-chart]');
    if (!chart) return;
    const state = { dataset: 'hot3d', metric: 'cdev' };
    const dsButtons = [...chart.querySelectorAll('[data-dataset]')];
    const mButtons = [...chart.querySelectorAll('[data-metric]')];
    function show() {
      const m = METRICS[state.metric];
      chart.querySelector('[data-chart-title]').textContent = `${DATASET_NAMES[state.dataset]} · ${m.title}`;
      chart.querySelector('[data-chart-def]').textContent = m.def;
      const rows = RESULTS[state.dataset].map((r) => ({ label: r[0], raw: r[COLUMN[state.metric]], main: r[0].startsWith('Q-HOP') }));
      drawBars(chart.querySelector('[data-bars]'), rows, m);
      setActive(dsButtons, 'dataset', state.dataset);
      setActive(mButtons, 'metric', state.metric);
    }
    dsButtons.forEach((b) => b.addEventListener('click', () => { state.dataset = b.dataset.dataset; show(); }));
    mButtons.forEach((b) => b.addEventListener('click', () => { state.metric = b.dataset.metric; show(); }));
    show();
  })();

  (function queryChart() {
    const chart = document.querySelector('[data-query-chart]');
    if (!chart) return;
    const buttons = [...chart.querySelectorAll('[data-metric]')];
    function show(key) {
      const m = METRICS[key];
      chart.querySelector('[data-chart-title]').textContent = m.title;
      const col = key === 'sr05' ? 1 : 2;
      const rows = QUERIES.map((q) => ({ label: q[0], raw: q[col], main: q[0].startsWith('BBOX ('), muted: q[0] === 'No query' }));
      // MRRPE r/o: 0-60 mm axis so the query types stay readable; No query (343.3 mm) is cut.
      drawBars(chart.querySelector('[data-bars]'), rows, m, key === 'ro' ? 60 : 100);
      setActive(buttons, 'metric', key);
    }
    buttons.forEach((b) => b.addEventListener('click', () => show(b.dataset.metric)));
    show('sr05');
  })();

  // Hero clip: plays only while on screen; with reduced motion it does not autoplay and shows controls.
  (function heroVideo() {
    const video = document.querySelector('.hero-video');
    if (!video) return;
    video.muted = true;
    if (reduceMotion) {
      video.removeAttribute('autoplay');
      video.pause();
      video.controls = true;
      return;
    }
    const play = () => { const p = video.play(); if (p) p.catch(() => {}); };
    if (!('IntersectionObserver' in window)) { play(); return; }
    new IntersectionObserver((entries) => {
      entries.forEach((e) => (e.isIntersecting ? play() : video.pause()));
    }, { threshold: 0.2 }).observe(video);
  })();

  // Comparison clips, auto-advancing like the HOPformer page's qualitative examples (epic-contact/assets/js/qual.js):
  // each clip plays once while a line around its thumbnail fills up, then the next clip starts (wrapping).
  // Pointer over the player or the thumbnails pauses the advance (the clip repeats); leaving resumes it.
  // The player plays only while on screen. With reduced motion: no autoplay, no advance, native controls, clip loops.
  (function clipViewer() {
    const viewer = document.querySelector('[data-clip-viewer]');
    if (!viewer) return;
    const video = viewer.querySelector('video');
    const thumbs = [...viewer.querySelectorAll('.clip-thumb')];
    let onScreen = false;
    let paused = false;
    let current = Math.max(0, thumbs.findIndex((t) => t.classList.contains('is-active')));
    video.muted = true;
    if (reduceMotion) { video.controls = true; video.loop = true; }

    function play() {
      if (reduceMotion || !onScreen) return;
      const p = video.play();
      if (p) p.catch(() => {});
    }

    // progress line of the active thumbnail follows the clip's playback position
    function drawLine() {
      thumbs.forEach((t, i) => {
        const line = t.querySelector('.qual-frame-line');
        if (!line) return;
        const f = i === current && !reduceMotion && video.duration ? video.currentTime / video.duration : 0;
        line.style.strokeDashoffset = String(100 * (1 - f));
      });
      if (onScreen) requestAnimationFrame(drawLine);
    }

    function select(i) {
      current = (i + thumbs.length) % thumbs.length;
      const thumb = thumbs[current];
      thumbs.forEach((t) => {
        const active = t === thumb;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', String(active));
        t.tabIndex = active ? 0 : -1;
      });
      video.poster = `${thumb.dataset.clip}.jpg`;
      video.src = `${thumb.dataset.clip}.mp4`;
      video.setAttribute('aria-label', thumb.dataset.alt);
      play();
    }

    video.addEventListener('ended', () => {
      if (paused) { video.currentTime = 0; play(); } else select(current + 1);
    });
    [viewer.querySelector('.clip-thumbs'), viewer.querySelector('.clip-stage')].forEach((el) => {
      // mouse only: on touch screens a tap gives pointerenter without a reliable pointerleave
      el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') paused = true; });
      el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') paused = false; });
    });

    thumbs.forEach((t, i) => {
      t.tabIndex = i === current ? 0 : -1;
      t.addEventListener('click', () => select(i));
      t.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        const next = (i + (e.key === 'ArrowRight' ? 1 : -1) + thumbs.length) % thumbs.length;
        thumbs[next].focus();
        select(next);
      });
    });

    if ('IntersectionObserver' in window) {
      new IntersectionObserver((entries) => {
        entries.forEach((e) => {
          const was = onScreen;
          onScreen = e.isIntersecting;
          if (onScreen) { play(); if (!was) requestAnimationFrame(drawLine); } else video.pause();
        });
      }, { threshold: 0.25 }).observe(video);
    } else {
      onScreen = true;
      play();
      requestAnimationFrame(drawLine);
    }
  })();

  // Animated method figure. The paper figure is cut into pieces (make_method_pieces.py writes the pieces and
  // pieces.json, with positions in drawio units). Each step has a timeline: pieces appear, and moving parts drawn in
  // the SVG overlay (image patches, tokens) show what the step does. Every frame is drawn from the time into the
  // step, so a step ends on the paper figure. Steps play in order while on screen; a click on a step plays it and
  // pauses, and play resumes after IDLE_MS without clicks. Without JS the full figure shows; with reduced motion
  // the steps show their end state.
  (function methodSteps() {
    const root = document.querySelector('[data-ms]');
    if (!root) return;
    const steps = [...root.querySelectorAll('[data-ms-step]')];
    const core = root.querySelector('[data-ms-core]');
    const svg = root.querySelector('[data-ms-tokens]');
    const caption = root.querySelector('[data-ms-caption]');
    const BASE = 'assets/figures/method/';
    const IDLE_MS = 7000;
    const HOLD = [1.2, 1.2, 1.0, 1.2, 1.2, 2.5]; // seconds each step stays still after its animation
    const PACE = [0.65, 0.65, 0.65, 0.65, 1, 1]; // timeline seconds per second: steps 1-4 play slower
    const NS = 'http://www.w3.org/2000/svg';
    const HAND = '#7FA6FF', BOX = '#EB6E28', POINT = '#DC323C', CAT = '#AF46CD', DEC = '#9C88C8', IMG = '#6A6A6A';

    let M = null; // pieces.json
    const pieces = {};
    let current = 0;
    let t = 0;
    let plan = null;
    let paused = false;
    let onScreen = false;
    let idleTimer = 0;
    let last = 0;

    const clamp01 = (v) => Math.max(0, Math.min(1, v));
    const ramp = (x, at, dur) => clamp01((x - at) / dur);
    const ease = (u) => (u < 0.5 ? 2 * u * u : 1 - ((-2 * u + 2) ** 2) / 2);
    const lerp = (a, b, u) => a + (b - a) * u;
    const cell = (id) => {
      const c = M.cells[id];
      return { x: c.x, y: c.y, w: c.width, h: c.height, cx: c.x + c.width / 2, cy: c.y + c.height / 2 };
    };
    const centre = (id) => { const c = cell(id); return [c.cx, c.cy]; };
    function mix(a, b, u) {
      const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
      const [x, y] = [p(a), p(b)];
      return `rgb(${x.map((v, i) => Math.round(lerp(v, y[i], u))).join(',')})`;
    }
    function node(tag, attrs, parent = svg) {
      const e = document.createElementNS(NS, tag);
      Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
      parent.appendChild(e);
      return e;
    }
    function along(pts, d) { // point at distance d along a polyline, and the segment index
      for (let k = 0; k < pts.length - 1; k += 1) {
        const len = Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]);
        if (d <= len || k === pts.length - 2) {
          const u = len ? clamp01(d / len) : 1;
          return [lerp(pts[k][0], pts[k + 1][0], u), lerp(pts[k][1], pts[k + 1][1], u), k];
        }
        d -= len;
      }
      return [...pts[0], 0];
    }
    const length = (pts) => pts.slice(1).reduce((s, q, k) => s + Math.hypot(q[0] - pts[k][0], q[1] - pts[k][1]), 0);

    // A token: a rounded square that moves along legs. Each leg: { pts (from the end of the last leg), at, dur,
    // size, color, hidden: segment indices drawn invisible (inside a box) }. Visible from the first leg's start
    // until `until`.
    function token(o) {
      const r = node('rect', { class: 'tk', rx: 1.4, opacity: 0 });
      const legs = [];
      let from = o.start;
      let size = o.size || 6;
      let color = o.color;
      o.legs.forEach((l) => {
        const pts = [from, ...l.pts];
        legs.push({ ...l, pts, len: length(pts), size0: size, size1: l.size ?? size, color0: color, color1: l.color || color });
        from = pts[pts.length - 1];
        size = l.size ?? size;
        color = l.color || color;
      });
      const begin = o.legs[0].at;
      return {
        update(x) {
          if (x < begin || x > o.until + 0.2) { r.setAttribute('opacity', 0); return; }
          let leg = legs[0];
          for (const l of legs) if (x >= l.at) leg = l;
          const u = ease(ramp(x, leg.at, leg.dur));
          const [px, py, k] = along(leg.pts, u * leg.len);
          const s = lerp(leg.size0, leg.size1, u);
          r.setAttribute('x', px - s / 2);
          r.setAttribute('y', py - s / 2);
          r.setAttribute('width', s);
          r.setAttribute('height', s);
          r.setAttribute('fill', leg.color0 === leg.color1 ? leg.color0 : mix(leg.color0, leg.color1, u));
          const hide = leg.hidden && leg.hidden.includes(k) && u > 0 && u < 1;
          r.setAttribute('opacity', hide ? 0 : Math.min(ramp(x, begin, 0.12), 1 - ramp(x, o.until, 0.2)));
        },
      };
    }

    // An image piece cut into cols x rows patches that separate, fly through `via` (an encoder) and land on
    // target(k) = { x, y, w, h }; with `color`, patches turn into tokens of that colour on the way.
    function shatter(o) {
      const p = M.pieces[o.piece];
      const src = o.rect;
      const n = o.cols * o.rows;
      const items = [];
      for (let k = 0; k < n; k += 1) {
        const c = k % o.cols;
        const rr = Math.floor(k / o.cols);
        const pw = src.w / o.cols;
        const ph = src.h / o.rows;
        const sx = src.x + c * pw;
        const sy = src.y + rr * ph;
        const g = node('g', { opacity: 0 });
        const box = node('svg', { viewBox: `${sx} ${sy} ${pw} ${ph}`, preserveAspectRatio: 'none' }, g);
        node('image', { href: `${BASE}${o.piece}.webp`, x: p.x, y: p.y, width: p.w, height: p.h, preserveAspectRatio: 'none' }, box);
        const tint = o.color ? node('rect', { x: sx, y: sy, width: pw, height: ph, fill: o.color, opacity: 0 }, box) : null;
        items.push({ g, box, tint, from: { x: sx, y: sy, w: pw, h: ph }, to: o.target(k), at: o.tFly + k * o.stagger });
      }
      return {
        update(x) {
          const brk = ease(ramp(x, o.tBreak, 0.3));
          items.forEach((it) => {
            const u = ease(ramp(x, it.at, o.flyDur));
            const f = it.from;
            const gap = 1 - 0.14 * brk;
            let cx;
            let cy;
            let w;
            let h;
            if (!o.via) {
              cx = lerp(f.x + f.w / 2, it.to.x + it.to.w / 2, u);
              cy = lerp(f.y + f.h / 2, it.to.y + it.to.h / 2, u);
              w = lerp(f.w * gap, it.to.w, u);
              h = lerp(f.h * gap, it.to.h, u);
            } else if (u < 0.5) {
              const v = u * 2;
              cx = lerp(f.x + f.w / 2, o.via[0], v);
              cy = lerp(f.y + f.h / 2, o.via[1], v);
              w = lerp(f.w * gap, o.viaSize, v);
              h = lerp(f.h * gap, o.viaSize, v);
            } else {
              const v = (u - 0.5) * 2;
              cx = lerp(o.via[0], it.to.x + it.to.w / 2, v);
              cy = lerp(o.via[1], it.to.y + it.to.h / 2, v);
              w = lerp(o.viaSize, it.to.w, v);
              h = lerp(o.viaSize, it.to.h, v);
            }
            it.box.setAttribute('x', cx - w / 2);
            it.box.setAttribute('y', cy - h / 2);
            it.box.setAttribute('width', w);
            it.box.setAttribute('height', h);
            if (it.tint) it.tint.setAttribute('opacity', ramp(u, 0.4, 0.3));
            const shown = x >= o.tBreak && x < o.tEnd + 0.3;
            it.g.setAttribute('opacity', shown ? 1 - ramp(x, o.tEnd, 0.3) : 0);
          });
        },
      };
    }

    // An outline that lights up around a box.
    function glow(rect, at, dur, color = DEC) {
      const r = node('rect', { x: rect.x - 2, y: rect.y - 2, width: rect.w + 4, height: rect.h + 4, rx: 5, fill: 'none', stroke: color, 'stroke-width': 2.4, opacity: 0 });
      return { update(x) { const u = ramp(x, at, dur); r.setAttribute('opacity', u > 0 && u < 1 ? Math.sin(Math.PI * u) : 0); } };
    }

    // A query drawn on the input image of panel (b): a box drawn along its outline, or a point.
    function boxQuery(q, at, until) {
      const per = 2 * (q.w + q.h);
      const r = node('rect', { x: q.x + q.lw / 2, y: q.y + q.lw / 2, width: q.w - q.lw, height: q.h - q.lw, fill: 'none', stroke: q.color, 'stroke-width': q.lw, 'stroke-dasharray': per, opacity: 0 });
      return {
        update(x) {
          r.setAttribute('stroke-dashoffset', per * (1 - ease(ramp(x, at, 0.4))));
          r.setAttribute('opacity', x < at ? 0 : 1 - ramp(x, until, 0.25));
        },
      };
    }
    function pointQuery(q, at, until) {
      const c = node('circle', { cx: q.x + q.w / 2, cy: q.y + q.h / 2, r: 0, fill: q.color, stroke: '#fff', 'stroke-width': 0.6, opacity: 0 });
      return {
        update(x) {
          const u = ramp(x, at, 0.3);
          c.setAttribute('r', (q.w / 2) * (u < 1 ? 1.5 * Math.sin((Math.PI / 2) * u * 1.33) : 1));
          c.setAttribute('opacity', x < at ? 0 : 1 - ramp(x, until, 0.25));
        },
      };
    }

    // ---- timelines, one per step ----
    function stepPlan(s) {
      const P = { show: {}, hide: {}, dim: {}, actors: [], end: 0 };
      const show = (name, at, kind = 'fade', dur = 0.3) => { P.show[name] = { at, kind, dur }; P.end = Math.max(P.end, at + dur); };
      const hide = (name, a, b) => { (P.hide[name] = P.hide[name] || []).push([a, b]); };
      const act = (a, end) => { P.actors.push(a); P.end = Math.max(P.end, end); };
      const grid = (r, cols, rows) => (k) => ({ x: r.x + (k % cols) * (r.w / cols), y: r.y + Math.floor(k / cols) * (r.h / rows), w: r.w / cols, h: r.h / rows });

      if (s === 0) { // image and hands -> encoders -> tokens
        show('a_title', 0);
        show('img', 0.1, 'rise');
        show('img_label', 0.25);
        show('arr_img_enc', 0.45);
        show('enc_img', 0.5, 'pop');
        act(shatter({ piece: 'img', rect: cell('c12'), cols: 4, rows: 4, tBreak: 0.9, tFly: 1.2, flyDur: 0.7, stagger: 0.035,
          via: centre('c17'), viaSize: 5, target: grid(cell('c21'), 4, 4), tEnd: 2.6 }), 2.9);
        hide('img', 0.95, 2.6);
        show('arr_enc_tok', 1.3);
        show('tok_img', 2.4);
        show('tok_img_label', 2.55);
        show('hand_a', 1.4, 'rise');
        show('hand_b', 1.5, 'rise');
        show('hand_label', 1.6);
        show('arr_hand_enc', 1.75);
        show('enc_hand', 1.8, 'pop');
        const slots = (ids) => (k) => cell(ids[k]);
        act(shatter({ piece: 'hand_a', rect: cell('c14'), cols: 3, rows: 2, tBreak: 2.1, tFly: 2.35, flyDur: 0.7, stagger: 0.05,
          via: centre('c18'), viaSize: 4, target: slots(['c24', 'c25', 'c26', 'c27', 'c28', 'c29']), color: HAND, tEnd: 3.4 }), 3.7);
        act(shatter({ piece: 'hand_b', rect: cell('c15'), cols: 3, rows: 2, tBreak: 2.1, tFly: 2.45, flyDur: 0.7, stagger: 0.05,
          via: centre('c18'), viaSize: 4, target: slots(['c31', 'c32', 'c33', 'c34', 'c35', 'c36']), color: HAND, tEnd: 3.4 }), 3.7);
        hide('hand_a', 2.15, 3.4);
        hide('hand_b', 2.15, 3.4);
        show('hand_tok', 3.2);
        show('hand_tok_label', 3.35);
      } else if (s === 1) { // the parts of the query -> query tokens -> Z_k^q
        show('q_box', 0);
        show('q_crop', 0.2, 'rise');
        show('q_enc', 0.4, 'pop');
        act(shatter({ piece: 'q_crop', rect: cell('c47'), cols: 3, rows: 3, tBreak: 0.65, tFly: 0.85, flyDur: 0.55, stagger: 0.03,
          via: centre('c49'), viaSize: 4, target: grid(cell('c51'), 3, 3), tEnd: 1.65 }), 1.95);
        show('q_patch', 1.45);
        show('q_loc', 1.6, 'rise');
        show('q_plus', 1.8, 'pop');
        const plus = cell('c53');
        const dot = { x: plus.cx - 1, y: plus.cy - 1, w: 2, h: 2 };
        act(shatter({ piece: 'q_loc', rect: cell('c45'), cols: 1, rows: 1, tBreak: 2.0, tFly: 2.0, flyDur: 0.45, stagger: 0,
          target: () => dot, tEnd: 2.4 }), 2.7);
        act(shatter({ piece: 'q_patch', rect: cell('c51'), cols: 1, rows: 1, tBreak: 2.05, tFly: 2.05, flyDur: 0.45, stagger: 0,
          target: () => dot, tEnd: 2.45 }), 2.75);
        ['c56', 'c57', 'c58', 'c59', 'c60'].forEach((id, k) => {
          act(token({ start: [plus.cx, plus.cy], color: BOX, size: 4, legs: [{ pts: [centre(id)], at: 2.45 + k * 0.07, dur: 0.35, size: 10 }], until: 2.95 }), 3);
        });
        show('q_tok', 2.85);
        show('q_point', 2.9, 'rise');
        show('q_phi', 3.05);
        const phi = cell('allq3');
        act(token({ start: centre('allq1'), color: POINT, legs: [{ pts: [[phi.x - 4, phi.cy], [phi.x + phi.w + 4, phi.cy], centre('allq4')], at: 3.2, dur: 0.6, size: 10, hidden: [1] }], until: 3.85 }), 4);
        show('q_zp', 3.75);
        show('q_cat', 3.4, 'rise');
        show('q_ec', 3.55);
        const ec = cell('allq10');
        const mug = cell('allq8');
        act(token({ start: [mug.x + mug.w, mug.cy], color: CAT, legs: [{ pts: [[ec.x - 4, ec.cy], [ec.x + ec.w + 4, ec.cy], centre('allq11')], at: 3.7, dur: 0.6, size: 10, hidden: [1] }], until: 4.35 }), 4.5);
        show('q_zc', 4.25);
        show('q_null', 4.35);
        show('q_brace', 4.5);
        const stack = ['xBneUkLd3hCUnttMWy9a-2', 'xBneUkLd3hCUnttMWy9a-3', 'xBneUkLd3hCUnttMWy9a-4', 'xBneUkLd3hCUnttMWy9a-12', 'xBneUkLd3hCUnttMWy9a-5'];
        ['c56', 'c57', 'c58', 'c59', 'c60'].forEach((id, k) => {
          act(token({ start: centre(id), color: BOX, size: 10, legs: [{ pts: [centre(stack[k])], at: 4.6 + k * 0.06, dur: 0.5 }], until: 5.25 }), 5.4);
        });
        act(token({ start: centre('allq4'), color: POINT, size: 10, legs: [{ pts: [centre('xBneUkLd3hCUnttMWy9a-7')], at: 4.9, dur: 0.45 }], until: 5.25 }), 5.4);
        act(token({ start: centre('allq11'), color: CAT, size: 10, legs: [{ pts: [centre('xBneUkLd3hCUnttMWy9a-9')], at: 4.95, dur: 0.45 }], until: 5.25 }), 5.4);
        show('q_stack', 5.2);
        show('q_stack_label', 5.3);
      } else if (s === 2) { // image, hand and query tokens merge in the decoder
        show('dec_box', 0);
        show('sa', 0.15, 'pop');
        show('arr_sa_ca', 0.25);
        show('ca', 0.3, 'pop');
        show('arr_ca_ff', 0.4);
        show('ff', 0.45, 'pop');
        show('dec_l', 0.55);
        show('arr_img_dec', 0.6);
        show('arr_hand_dec', 0.65);
        show('arr_q_dec', 0.7);
        const sa = cell('c70');
        const ca = cell('c71');
        const ff = cell('c72');
        const grd = cell('c21');
        [0, 1, 2, 3].forEach((k) => {
          act(token({ start: [grd.x + grd.w, grd.cy], color: IMG, legs: [
            { pts: [[sa.cx, grd.cy], [sa.cx, sa.y + 6], [sa.x + 16 + k * 28, sa.y + 6]], at: 0.75 + k * 0.12, dur: 0.75 },
            { pts: [[sa.cx, sa.y + 6]], at: 1.55, dur: 0.2, size: 3 },
          ], until: 1.75 }), 1.9);
        });
        act(glow(sa, 1.6, 0.5), 2.1);
        const wait = (k) => [ca.cx + (k - 2) * 11, ca.y + ca.h - 7]; // bottom edge of cross-attention, below its text
        [[cell('c38').cy, 0], [cell('c39').cy, 1]].forEach(([y, k]) => {
          act(token({ start: [316, y], color: HAND, legs: [
            { pts: [[330, 207], [ca.x, 207], wait(k)], at: 0.85 + k * 0.1, dur: 0.65 },
            { pts: [[ca.cx, ca.y + ca.h - 7]], at: 2.4, dur: 0.35, size: 3 },
          ], until: 2.75 }), 2.9);
        });
        ['xBneUkLd3hCUnttMWy9a-12', 'xBneUkLd3hCUnttMWy9a-7', 'xBneUkLd3hCUnttMWy9a-9'].forEach((id, k) => {
          act(token({ start: centre(id), color: [BOX, POINT, CAT][k], legs: [
            { pts: [[330, 340], [361, 340], [361, 226], [ca.x, 226], wait(k + 2)], at: 1.0 + k * 0.1, dur: 0.85 },
            { pts: [[ca.cx, ca.y + ca.h - 7]], at: 2.4, dur: 0.35, size: 3 },
          ], until: 2.75 }), 2.9);
        });
        // the merged token: forms in self-attention, takes in the hand and query tokens in cross-attention
        act(token({ start: [sa.cx, sa.y + 6], color: DEC, size: 0, legs: [
          { pts: [[sa.cx, sa.y + 6]], at: 1.7, dur: 0.25, size: 9 },
          { pts: [[sa.cx, ca.y + ca.h - 7]], at: 1.95, dur: 0.4 },
          { pts: [[sa.cx, ca.y + ca.h - 7]], at: 2.6, dur: 0.25, size: 12 },
          { pts: [[ff.cx, ff.y - 1]], at: 2.9, dur: 0.3 },
        ], until: 3.3 }), 3.5);
        act(glow(ca, 2.5, 0.5), 3.0);
        act(glow(ff, 3.1, 0.45), 3.55);
        act(glow(cell('c68'), 3.2, 0.6), 3.8);
      } else if (s === 3) { // pose prediction heads -> both hands and the object
        show('arr_dec_heads', 0);
        show('heads', 0.05);
        const heads = cell('c81');
        const ff = cell('c72');
        act(token({ start: [ff.x + ff.w + 4, ff.y], color: DEC, size: 10, legs: [
          { pts: [[ff.x + ff.w + 4, ff.cy], [ff.x + ff.w + 4, 210], [heads.x - 4, 210], [heads.cx, 210]], at: 0.2, dur: 0.8, size: 7, hidden: [3] },
        ], until: 0.95 }), 1.1);
        act(glow(heads, 0.85, 0.5, '#9a9a9a'), 1.35);
        show('arr_heads_out', 1.0);
        const th = M.pieces.theta;
        [[0.1, HAND], [0.42, HAND], [0.8, BOX]].forEach(([f, color], k) => {
          act(token({ start: [heads.x + heads.w, 211], color, size: 4, legs: [{ pts: [[th.x + th.w * f, th.y + th.h / 2]], at: 1.15 + k * 0.06, dur: 0.4, size: 8 }], until: 1.7 }), 1.9);
        });
        show('theta', 1.55);
        show('out3d', 1.75, 'pop', 0.4);
        show('out_img', 2.15, 'rise');
        show('out_label', 2.3);
      } else if (s === 4) { // one query at a time, each with its output
        show('divider', 0);
        show('b_title', 0.1);
        show('b_clean', 0.25, 'rise');
        show('b_img_label', 0.35);
        show('arr_b_in', 0.5);
        show('qhop', 0.55, 'pop');
        show('arr_b_out', 0.65);
        show('tiles_box', 0.75);
        const Q = M.queries;
        const img = cell('c91');
        const qhop = cell('c93');
        const STEP = 1.35;
        const T0 = 1.1;
        const TF = T0 + 4 * STEP;
        const birdLabel = M.pieces.lbl_bird;
        const dinoLabel = M.pieces.lbl_dino;
        const queries = [
          { color: BOX, from: [Q.box.x + Q.box.w / 2, Q.box.y + Q.box.h / 2], draw: (a, b) => boxQuery(Q.box, a, b), ring: Q.box, tile: 'tile1', route: [[929, 134], [929, 80], [984, 80]] },
          { color: POINT, from: [Q.point.x + Q.point.w / 2, Q.point.y + Q.point.h / 2], draw: (a, b) => pointQuery(Q.point, a, b), ring: { x: Q.point.x - 2, y: Q.point.y - 2, w: Q.point.w + 4, h: Q.point.h + 4 }, tile: 'tile2', route: [[929, 134], [929, 25], [1094, 25], [1094, 80]] },
          { color: CAT, from: [birdLabel.x + birdLabel.w / 2, birdLabel.y + birdLabel.h / 2], label: 'lbl_bird', ring: { x: birdLabel.x, y: birdLabel.y, w: birdLabel.w, h: birdLabel.h }, tile: 'tile3', route: [[929, 134], [929, 188], [984, 188]] },
          { color: '#E1B414', from: [Q.bboxcat.x + Q.bboxcat.w / 2, Q.bboxcat.y + Q.bboxcat.h / 2], draw: (a, b) => boxQuery(Q.bboxcat, a, b), ring: Q.bboxcat, label: 'lbl_dino', tile: 'tile4', route: [[929, 134], [1039, 134], [1039, 188], [1094, 188]] },
        ];
        queries.forEach((q, k) => {
          const at = T0 + k * STEP;
          const until = k < 3 ? at + STEP : TF + 0.4; // one query on the image at a time
          if (q.draw) act(q.draw(at, until), at + 0.4);
          act(glow(q.ring, at + 0.1, 0.6, q.color), at + 0.7); // the small input image: point at the query
          if (q.label) { show(q.label, at); if (k < 3) hide(q.label, until, TF); }
          act(token({ start: q.from, color: q.color, size: 7, legs: [
            { pts: [[img.x + img.w, qhop.cy], [qhop.x - 4, qhop.cy], [qhop.x + qhop.w + 4, qhop.cy], ...q.route], at: at + 0.3, dur: 0.95, hidden: [1] },
          ], until: at + 1.25 }), at + 1.4);
          show(q.tile, at + 1.15, 'pop');
          if (k < 3) P.dim[q.tile] = [at + STEP + 0.2, TF, 0.45];
        });
        show('b_img', TF, 'fade', 0.4); // the figure's own image, with every query drawn
      } else { // losses
        show('c_title', 0);
        show('nh_bg', 0.15);
        show('sep', 0.3, 'rise');
        show('rot', 0.45, 'rise');
        show('trans', 0.6, 'rise');
        show('held', 0.8, 'rise');
      }
      P.pace = PACE[s];
      P.dur = P.end / P.pace + HOLD[s];
      return P;
    }

    function render() {
      const x = t * plan.pace; // time on the step's timeline
      Object.entries(pieces).forEach(([name, p]) => {
        let o = p.step < current ? 1 : 0;
        let scale = 1;
        let dy = 0;
        if (p.step === current) {
          const a = plan.show[name];
          if (a) {
            const u = ease(ramp(x, a.at, a.dur));
            o = u;
            if (a.kind === 'pop') scale = 0.85 + 0.15 * u;
            if (a.kind === 'rise') dy = 6 * (1 - u);
          }
          (plan.hide[name] || []).forEach(([a, b]) => { o *= 1 - ramp(x, a, 0.15) * (1 - ramp(x, b, 0.25)); });
          const d = plan.dim[name];
          if (d) o *= 1 - (1 - d[2]) * ramp(x, d[0], 0.2) * (1 - ramp(x, d[1], 0.3));
        }
        p.el.style.opacity = o.toFixed(3);
        p.el.style.transform = scale !== 1 || dy ? `translateY(${dy.toFixed(2)}px) scale(${scale.toFixed(3)})` : '';
      });
      plan.actors.forEach((a) => a.update(x));
    }

    function shiftFor(s) { // keep the part shown so far in the middle until panels (b) and (c) appear
      if (s >= 4) return 0;
      let x1 = Infinity;
      let x2 = -Infinity;
      Object.values(pieces).forEach((p) => {
        if (p.step <= s) { x1 = Math.min(x1, p.x); x2 = Math.max(x2, p.x + p.w); }
      });
      return ((M.size[0] / 2 - (x1 + x2) / 2 + M.origin[0]) / M.size[0]) * 100;
    }

    function show(i) {
      current = i;
      t = reduceMotion ? Infinity : 0;
      svg.replaceChildren();
      plan = stepPlan(i);
      core.style.setProperty('--ms-shift', `${shiftFor(i)}%`);
      steps.forEach((b, j) => {
        b.classList.toggle('is-active', j === i);
        b.setAttribute('aria-pressed', String(j === i));
      });
      const title = document.createElement('strong');
      title.textContent = `${i + 1}. ${steps[i].textContent.trim().replace(/^\d+/, '')}.`;
      caption.replaceChildren(title, ` ${steps[i].dataset.caption}`);
      render();
    }

    function drawTimer(f) {
      steps.forEach((b, j) => {
        const el = b.querySelector('.sv-timer');
        if (el) el.style.transform = `scaleX(${j === current ? f : 0})`;
      });
    }

    function tick(now) {
      const dt = last ? Math.min(now - last, 100) / 1000 : 0;
      last = now;
      if (onScreen) {
        t = Math.min(t + dt, plan.dur);
        if (t >= plan.dur && !paused) show((current + 1) % steps.length);
        else render();
        drawTimer(paused ? 0 : t / plan.dur);
      }
      requestAnimationFrame(tick);
    }

    function build(manifest) {
      M = manifest;
      const [ox, oy] = M.origin;
      const [W, H] = M.size;
      svg.setAttribute('viewBox', `${ox} ${oy} ${W} ${H}`);
      const all = { ...M.pieces, b_clean: { ...M.clean, step: 4, z: M.pieces.b_img.z - 0.5 } };
      Object.entries(all).sort((a, b) => a[1].z - b[1].z).forEach(([name, p]) => {
        const el = document.createElement('img');
        el.className = 'ms-piece';
        el.src = `${BASE}${name}.webp`;
        el.alt = '';
        el.style.left = `${((p.x - ox) / W) * 100}%`;
        el.style.top = `${((p.y - oy) / H) * 100}%`;
        el.style.width = `${(p.w / W) * 100}%`;
        el.style.height = `${(p.h / H) * 100}%`;
        el.style.opacity = '0';
        core.insertBefore(el, svg);
        pieces[name] = { ...p, el };
      });
      root.classList.add('is-built');
    }

    steps.forEach((b, i) => b.addEventListener('click', () => {
      if (!M) return;
      show(i);
      if (reduceMotion) return;
      paused = true;
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => { paused = false; }, IDLE_MS);
    }));

    fetch(`${BASE}pieces.json`).then((r) => r.json()).then((manifest) => {
      build(manifest);
      show(reduceMotion ? steps.length - 1 : 0);
      if (reduceMotion) return; // end state of each step, steps on click only
      if ('IntersectionObserver' in window) {
        new IntersectionObserver((entries) => {
          entries.forEach((e) => { onScreen = e.isIntersecting; });
        }, { threshold: 0.25 }).observe(root.querySelector('.ms-stage'));
      } else onScreen = true;
      requestAnimationFrame(tick);
    }).catch((err) => console.error('method figure: pieces not loaded', err)); // the full figure stays
  })();
})();
