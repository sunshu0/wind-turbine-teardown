// The 10 MW offshore machine as a page you drive: the tour's stage and overlay, run in real time. Wind, cutaway
// (solid, glass, section), explode and playback sliders, the sea and current layers, a view for every subsystem,
// orbit and zoom on the canvas. Left alone it plays the 40 s tour with the operator's cursor, looped; a click, drag,
// wheel or key hands control to the visitor, and 25 s of quiet hands it back.
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {warmComposer} from '../kit/warm.js';
import {D2R, TAU, rotorRpm, telemetry} from './aero.js';
import {CUTS, CUT_LABEL, VIEWS, createConsole} from './console.js';
import {DURATION, VIEW_FN, VIEW_SETUP, camAt, camName, cutModeAt, makeConsoleFrame, makeCursor, playAt, stageAt, stateAt, viewStart} from './tour.js';
import {createOffshoreStage} from './stage.js';
import {L} from './layout.js';

const W = 1600;
const H = 900;
const IDLE = 25;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smoother = (x) => {
  const u = clamp(x, 0, 1);
  return u * u * u * (u * (u * 6 - 15) + 10);
};
const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
// playback steps: the 10.5 rpm rotor is a blur at 1x, so the page opens at 1/10
const PLAYS = [1 / 60, 1 / 40, 1 / 20, 1 / 10, 1 / 5, 1 / 2, 1];
// which card each view is about, so the overlay puts the accent on the reading that matters in that shot
const FOCUS_KEY = {hero: 'power', nacelle: 'rotor', tower_elec: 'array', sea_tp: 'wave', foundation: 'moment', subsurface: 'moment', electrical: 'array', exploded: 'power'};
// what each view lifts in the model
const FOCUS_OF = {
  hero: {},
  nacelle: {pitch: 1, gearbox: 1, generator: 1},
  tower_elec: {electrical: 1},
  sea_tp: {marine: 1},
  foundation: {marine: 1},
  subsurface: {marine: 1, electrical: 1},
  electrical: {electrical: 1},
  exploded: {},
};

const CSS = (top) => `
html,body{background:#dfe7ee;overflow:hidden}
#app{position:absolute!important;inset:auto!important;left:0;top:0;width:${W}px;height:${H}px;transform-origin:0 0}
#gl{touch-action:none;cursor:grab}
#gl.drag{cursor:grabbing}
.tb{pointer-events:auto;cursor:pointer}
.tb:hover{filter:brightness(.95)}
.hit{position:absolute;pointer-events:auto;cursor:pointer;touch-action:none;user-select:none}
.hit.ew{cursor:ew-resize}
.turn{position:fixed;left:0;right:0;bottom:18px;text-align:center;font:600 12px/1.4 'JetBrains Mono',monospace;letter-spacing:1px;color:#8b8f95;text-transform:uppercase;display:none}
@media (orientation:portrait) and (max-width:820px){.turn{display:block}}
`;

export function runLive() {
  const top = Number(document.body.dataset.top || 0);
  const style = document.createElement('style');
  style.textContent = CSS(top);
  document.head.appendChild(style);
  const app = document.getElementById('app');
  const canvas = document.createElement('canvas');
  canvas.id = 'gl';
  app.appendChild(canvas);
  const st = createOffshoreStage({canvas, live: true});
  const ui = createConsole(app);
  const tourCursor = makeCursor(ui);
  const frameConsole = makeConsoleFrame(ui, st);
  const note = document.createElement('div');
  note.className = 'turn';
  note.textContent = 'Turn your phone sideways for the full console';
  document.body.appendChild(note);

  // ------------------------------------------------------------ quality tiers
  const TIERS = [
    {composer: true, samples: 4, ao: true, bloomOn: true, shadow: 2048, pr: 1.5},
    {composer: true, samples: 2, ao: false, bloomOn: true, shadow: 1024, pr: 1.25},
    {composer: false, ao: false, bloomOn: false, shadow: 1024, pr: 1.25},
    {composer: false, ao: false, bloomOn: false, shadow: 512, pr: 1},
  ];
  const gpuName = (() => {
    const gl = st.renderer.getContext();
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
  })();
  const isIntegrated = /Intel|UHD|Iris|HD Graphics|SwiftShader|Mali|Adreno/i.test(gpuName);
  const light = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 700;
  let tier = light || isIntegrated ? 2 : 0;
  let scale = 1;
  const fit = () => {
    const h = innerHeight - top;
    scale = Math.min(innerWidth / W, h / H);
    app.style.transform = `translate(${(innerWidth - W * scale) / 2}px, ${top + (h - H * scale) / 2}px) scale(${scale})`;
    st.resize(W, H, clamp((devicePixelRatio || 1) * scale, 0.75, TIERS[tier].pr));
  };
  const applyTier = () => {
    const {pr, ...q} = TIERS[tier];
    st.setQuality(q);
    fit();
  };
  applyTier();
  addEventListener('resize', fit);
  const toStage = (cx, cy) => {
    const r = app.getBoundingClientRect();
    return [(cx - r.left) / scale, (cy - r.top) / scale];
  };

  // ------------------------------------------------------------ orbit: from inside the water column up over the rotor
  const controls = new OrbitControls(st.camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.09;
  controls.rotateSpeed = 0.7;
  controls.zoomSpeed = 0.9;
  controls.minDistance = 8;
  controls.maxDistance = 850;
  controls.maxPolarAngle = Math.PI * 0.72; // past the horizon: the visitor can stand under the sea and look up
  controls.enabled = false;
  // the target may travel from the monopile toe to the top of the tower, never off into the sky
  const TMIN = st.camera.position.clone().set(-60, -60, -60);
  const TMAX = st.camera.position.clone().set(60, 130, 60);
  /** The camera's pose in the stage's own words (degrees, world metres). */
  const poseOf = () => {
    const t = controls.target;
    const o = st.camera.position.clone().sub(t);
    const d = Math.max(0.01, o.length());
    // sx/sy must be here as well as in VIEW_FN: blend() walks the keys of the view's pose and interpolates each
    // one, so a missing key would turn the screen shift into NaN and poison the camera's projection matrix
    return {tx: t.x, ty: t.y, tz: t.z, az: Math.atan2(o.x, o.z) / D2R, el: Math.asin(clamp(o.y / d, -1, 1)) / D2R, d, sx: 0, sy: 0};
  };
  const setPose = (p) => {
    controls.target.set(p.tx, p.ty, p.tz);
    const a = p.az * D2R;
    const e = p.el * D2R;
    st.camera.position.set(p.tx + p.d * Math.cos(e) * Math.sin(a), p.ty + p.d * Math.sin(e), p.tz + p.d * Math.cos(e) * Math.cos(a));
  };
  const blend = (a, b, k) => {
    const o = {};
    for (const key in b) o[key] = key === 'az' ? a.az + wrap(b.az - a.az) * k : a[key] + (b[key] - a[key]) * k;
    return o;
  };

  // ------------------------------------------------------------ state
  let T = 0;
  const AP = {on: true, t0: 0, loop: 0};
  let lastInput = 0;
  let view = 'hero';
  let viewAt = 0;
  let paused = false;
  let playI = 3;
  let hidden = false;
  let yaw = 0;
  let ring = {t: -9, x: 0, y: 0};
  let lastTel = telemetry(9.5, 0);
  // what the visitor asked for (targets) and what the machine is doing (eased)
  const want = {wind: 9.5, cut: 'section', explode: 0, lid: 0, nose: 0, cover: 1, ocean: 1, current: 1};
  const u = {
    wind: 9.5,
    glass: 1,
    cutX: 0,
    cover: 1,
    lid: 0,
    nose: 0,
    explode: 0,
    theta: 0,
    cups: 0,
    showOcean: 1,
    showCurrent: 1,
    focus: {pitch: 0, gearbox: 0, generator: 0, marine: 0, electrical: 0},
  };
  let glide = null; // a camera move to a view the visitor picked
  let hand = null; // the move from the visitor's camera back into the tour
  const pulse = (x, y) => (ring = {t: T, x, y});
  const pulseBtn = (k) => pulse(...ui.spots[k]);

  // ------------------------------------------------------------ the tour
  const startTour = () => {
    AP.on = true;
    AP.t0 = T;
    AP.loop = 0;
    paused = false;
    glide = null;
    controls.enabled = false;
    hand = {from: poseOf(), k: 0};
    Object.assign(want, {wind: 9.5, cut: 'section', explode: 0, lid: 0, nose: 0, cover: 1, ocean: 1, current: 1});
  };
  const takeOver = () => {
    lastInput = T;
    if (!AP.on) return;
    AP.on = false;
    hand = null;
    const cyc = (T - AP.t0) % DURATION;
    view = camName(cyc);
    viewAt = T - (cyc - viewStart(cyc));
    // carry on from wherever the tour was
    const s = stateAt(cyc);
    Object.assign(u, {wind: s.tel.v, glass: s.glass, cutX: s.cutX, cover: s.cover, lid: s.lid, nose: s.nose, explode: s.explode, theta: s.theta, cups: s.cups, showOcean: s.showOcean});
    yaw = s.yaw / D2R;
    Object.assign(want, {wind: s.tel.v, cut: cutModeAt(cyc), explode: s.explode, lid: s.lid, nose: s.nose, cover: s.cover, ocean: s.showOcean > 0.1 ? 1 : 0, current: 1});
    setPose(camAt(cyc)); // the orbit takes over from exactly where the tour's camera is
    controls.enabled = true;
    controls.update();
  };
  ui.btn.tour.addEventListener('click', () => {
    lastInput = T;
    if (AP.on) takeOver();
    else startTour();
  });
  addEventListener('pointerdown', (e) => {
    if (e.target !== ui.btn.tour) takeOver();
  });
  controls.addEventListener('start', () => {
    takeOver();
    glide = null;
    canvas.classList.add('drag');
  });
  controls.addEventListener('change', () => {
    if (controls.enabled) lastInput = T;
  });
  controls.addEventListener('end', () => canvas.classList.remove('drag'));
  canvas.addEventListener('wheel', () => takeOver(), {passive: true});

  // ------------------------------------------------------------ controls
  const setView = (v) => {
    if (!VIEW_SETUP[v]) return;
    view = v;
    viewAt = T;
    Object.assign(want, VIEW_SETUP[v]);
    glide = {from: poseOf(), to: VIEW_FN[v](0), k: 0};
  };
  for (const k of VIEWS)
    ui.btn[k].addEventListener('click', () => {
      takeOver();
      pulseBtn(k);
      setView(k);
    });
  for (const k of CUTS)
    ui.btn[k].addEventListener('click', () => {
      takeOver();
      pulseBtn(k);
      want.cut = k;
    });
  ui.btn.ocean.addEventListener('click', () => {
    takeOver();
    pulseBtn('ocean');
    want.ocean = want.ocean > 0.5 ? 0 : 1;
  });
  ui.btn.current.addEventListener('click', () => {
    takeOver();
    pulseBtn('current');
    want.current = want.current > 0.5 ? 0 : 1;
  });
  ui.btn.pause.addEventListener('click', () => {
    takeOver();
    pulseBtn('pause');
    paused = !paused;
  });
  const slider = (knobAt, apply) => {
    const [x0, y] = knobAt(0);
    const [x1] = knobAt(1);
    const d = document.createElement('div');
    d.className = 'hit ew';
    Object.assign(d.style, {left: `${x0 - 8}px`, top: `${y - 11}px`, width: `${x1 - x0 + 16}px`, height: '22px'});
    const move = (e) => {
      const [x] = toStage(e.clientX, e.clientY);
      apply(clamp((x - x0) / (x1 - x0), 0, 1));
      lastInput = T;
    };
    d.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      takeOver();
      d.setPointerCapture(e.pointerId);
      const up = () => {
        removeEventListener('pointermove', move);
        removeEventListener('pointerup', up);
        removeEventListener('pointercancel', up);
      };
      addEventListener('pointermove', move);
      addEventListener('pointerup', up);
      addEventListener('pointercancel', up);
      move(e);
    });
    ui.root.appendChild(d);
  };
  slider(ui.windKnob, (k) => (want.wind = k * 25));
  slider(ui.explodeKnob, (k) => (want.explode = k));
  slider(ui.playKnob, (k) => (playI = Math.round(k * (PLAYS.length - 1))));
  addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const key = e.key.toLowerCase();
    const v = VIEWS[+key - 1];
    takeOver();
    if (v) setView(v);
    else if (key === ' ') paused = !paused;
    else if (key === 'h') hidden = !hidden;
    else if (key === 'arrowup' || key === 'arrowright') want.wind = clamp(want.wind + 0.5, 0, 25);
    else if (key === 'arrowdown' || key === 'arrowleft') want.wind = clamp(want.wind - 0.5, 0, 25);
    else return;
    e.preventDefault();
  });

  // ------------------------------------------------------------ the frame
  startTour();
  let last = performance.now();
  const perf = {n: 0, sum: 0, slow: 0, age: 0};
  const frame = (now) => {
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    T += dt;
    if (tier < TIERS.length - 1) {
      perf.age += dt;
      if (perf.age > 1.5) {
        perf.sum += dt;
        perf.n++;
        if (perf.sum >= 0.5 && perf.n >= 6) {
          perf.slow = perf.sum / perf.n > 0.022 ? perf.slow + 1 : 0;
          perf.sum = 0;
          perf.n = 0;
          if (perf.slow >= 2) {
            tier++;
            applyTier();
            Object.assign(perf, {age: 0, slow: 0});
          }
        }
      }
    }

    let s;
    let cam;
    let cursor;
    let since;
    let tShow;
    let play;
    let stage;
    if (AP.on) {
      const c = T - AP.t0;
      const loop = Math.floor(c / DURATION);
      const cyc = c - loop * DURATION;
      if (loop > AP.loop) AP.loop = loop;
      s = stateAt(cyc);
      cam = camAt(cyc);
      if (hand) {
        hand.k = Math.min(1, hand.k + dt / 1.3);
        cam = blend(hand.from, cam, smoother(hand.k));
        if (hand.k >= 1) hand = null;
      }
      setPose(cam);
      view = camName(cyc);
      since = cyc - viewStart(cyc);
      cursor = tourCursor(cyc);
      if (AP.loop > 0 && cyc < 0.8) {
        const end = tourCursor(DURATION - 0.01);
        const k = smoother(cyc / 0.8);
        cursor = {...cursor, x: end.x + (cursor.x - end.x) * k, y: end.y + (cursor.y - end.y) * k};
      }
      // keep the page's own state in step, so a takeover carries on from here
      Object.assign(u, {wind: s.tel.v, glass: s.glass, cutX: s.cutX, cover: s.cover, lid: s.lid, nose: s.nose, explode: s.explode, theta: s.theta, cups: s.cups, showOcean: s.showOcean, showCurrent: 1});
      Object.assign(u.focus, s.focus);
      yaw = s.yaw / D2R;
      tShow = cyc;
      play = playAt(cyc);
      stage = stageAt(cyc);
    } else {
      if (T - lastInput > IDLE) startTour();
      const k = 1 - Math.exp(-dt / 0.35);
      const kw = 1 - Math.exp(-dt / 0.12);
      u.wind += (want.wind - u.wind) * kw;
      u.explode += (want.explode - u.explode) * k;
      u.lid += (want.lid - u.lid) * k;
      u.nose += (want.nose - u.nose) * k;
      u.cover += (want.cover - u.cover) * k;
      const targetGlass = want.cut === 'glass' ? 0.14 : 1;
      const targetCutX = want.cut === 'section' ? 0 : 60;
      u.glass += (targetGlass - u.glass) * k;
      if (Math.abs(targetGlass - u.glass) < 0.025) u.glass = targetGlass;
      u.cutX += (targetCutX - u.cutX) * k;
      if (Math.abs(targetCutX - u.cutX) < 0.15) u.cutX = targetCutX;
      u.showOcean += ((want.ocean ? VIEW_SETUP[view].showOcean : 0) - u.showOcean) * k;
      u.showCurrent += ((want.current ? 1 : 0) - u.showCurrent) * k;
      const fk = 1 - Math.exp(-dt / 0.3);
      for (const key of ['pitch', 'gearbox', 'generator', 'marine', 'electrical']) u.focus[key] += ((FOCUS_OF[view][key] || 0) - u.focus[key]) * fk;
      play = PLAYS[playI];
      if (!paused) {
        u.theta += ((rotorRpm(u.wind) * TAU) / 60) * play * dt;
        u.cups += 0.9 * u.wind * dt;
      }
      // the wind veers a little and the yaw drive follows it
      yaw += wrap(5 * Math.sin((T * TAU) / 50) - yaw) * (1 - Math.exp(-dt / 1.4));
      const tel = telemetry(u.wind, yaw);
      lastTel = tel;
      s = {
        time: T,
        tel,
        theta: u.theta,
        pitch: tel.pitch * D2R,
        yaw: yaw * D2R,
        cups: u.cups,
        explode: u.explode,
        lid: u.lid,
        nose: u.nose,
        cover: u.cover,
        glass: u.glass,
        cutX: u.cutX,
        showOcean: u.showOcean,
        showCurrent: u.showCurrent,
        waveHs: tel.waveHs,
        waveTp: tel.waveTp,
        focus: u.focus,
        power: tel.peMW / 10,
        phase: T * TAU * 1.5,
      };
      if (glide) {
        glide.k = Math.min(1, glide.k + dt / 1.1);
        setPose(blend(glide.from, glide.to, smoother(glide.k)));
        if (glide.k >= 1) glide = null;
      }
      controls.target.clamp(TMIN, TMAX);
      controls.update();
      cam = poseOf();
      since = T - viewAt;
      const rk = Math.max(0, 1 - (T - ring.t) / 0.55);
      cursor = {x: -99, y: -99, press: false, ring: rk, ringX: ring.x, ringY: ring.y};
      stage = VIEWS.indexOf(view);
      // the timeline parks on the chosen stage and fills while the visitor stays there
      const t0 = stage * (DURATION / VIEWS.length);
      tShow = t0 + Math.min(since, DURATION / VIEWS.length - 0.01);
    }
    if (AP.on) lastTel = s.tel;
    st.frame(s, {...cam, az: cam.az * D2R, el: cam.el * D2R});

    ui.root.style.display = hidden ? 'none' : '';
    frameConsole(tShow, {
      tel: s.tel,
      cam: view,
      stage,
      since,
      cursor,
      explode: s.explode,
      play,
      live: AP.on
        ? null
        : {
            cut: want.cut,
            view,
            paused,
            tour: false,
            focusKey: FOCUS_KEY[view],
            ocean: want.ocean > 0.5,
            current: want.current > 0.5,
            overlays: true,
            stageSub: `${CUT_LABEL[want.cut]} · ${s.tel.v.toFixed(1)} m/s · ${s.explode > 0.02 ? `拆解 ${Math.round(s.explode * 100)}%` : s.tel.running ? '运转中' : '停机'}`,
          },
    });
    // the site page swaps its poster for the canvas on this
    if (!window.SIM_SHOWN) {
      window.SIM_SHOWN = true;
      dispatchEvent(new Event('simframe'));
    }
    requestAnimationFrame(frame);
  };
  // every shader compiles at once off the main thread before the first frame (kit/warm.js)
  const warm = TIERS[tier].composer && st.composer ? warmComposer(st.renderer, st.composer, st.scene, st.camera) : st.renderer.compileAsync(st.scene, st.camera);
  warm.then(() => requestAnimationFrame(frame)).catch(() => requestAnimationFrame(frame));

  /** The handle the acceptance script (live-test.mjs) reads the running page through. */
  window.LIVE = {
    st,
    ui,
    controls,
    startTour,
    takeOver,
    setView,
    views: VIEWS,
    cuts: CUTS,
    get T() {
      return T;
    },
    get tour() {
      return AP.on;
    },
    get tier() {
      return tier;
    },
    get view() {
      return view;
    },
    get cut() {
      return AP.on ? cutModeAt((T - AP.t0) % DURATION) : want.cut;
    },
    get paused() {
      return paused;
    },
    get ocean() {
      return want.ocean > 0.5;
    },
    get current() {
      return want.current > 0.5;
    },
    get tel() {
      return lastTel;
    },
    get state() {
      return {theta: u.theta, explode: u.explode, glass: u.glass, cutX: u.cutX, showOcean: u.showOcean, showCurrent: u.showCurrent, focus: {...u.focus}};
    },
    anchors: () => st.anchors(),
  };
  // the machine's own numbers, for a test that wants to check the HUD against the physics
  window.LIVE.spec = {rotorD: L.bladeTip * 2, depth: Math.abs(L.seabedY), penetration: Math.abs(L.seabedY - L.mpToeY), hubY: L.hubY, tipY: L.hubY + L.bladeTip, baseY: L.strataBaseY};
}
