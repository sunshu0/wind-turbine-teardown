// V90-3.0 MW · the teardown film: the turbine (turbine.js) on the pale studio (stage.js) under the overlay
// (console.js). One input drives everything: the wind speed, eased along the script; the rotor angle is the integral
// of the rotor speed times the playback factor, tabulated once at load, so render(t) is a pure function of t.
// An operator x-rays the nacelle, cuts into the pitch hub, opens the gearbox, slides to the brake and generator,
// explodes the machine and puts it back together.
import {runSim} from '../kit/runtime.js';
import {keyed} from '../kit/util.js';
import {D2R, TAU, rotorRpm, telemetry} from './aero.js';
import {DURATION, STAGE_AT, createConsole} from './console.js';
import {createWindStage} from './stage.js';

export const SCRIPT = [
  {t: 0, cam: 'hero'},
  {t: 4, cam: 'xray', cut: 'glass'},
  {t: 8, cam: 'hub', cut: 'section', nose: 1},
  {t: 13, cam: 'gearbox', lid: 1},
  {t: 18.5, cam: 'generator'},
  {t: 23, cam: 'exploded'},
  {t: 27.5, cam: 'reassemble'},
];
export {DURATION};
export const DEFAULTS = {duration: DURATION, fps: 60, theme: 'light', hud: {enabled: false, title: 'wind', subtitle: ''}, director: {enabled: false}, watermark: ''};

const smoother = (x) => {
  const u = Math.min(1, Math.max(0, x));
  return u * u * u * (u * (u * 6 - 15) + 10);
};
const ss = (a, b, t) => smoother((t - a) / (b - a));
const T = Object.fromEntries(SCRIPT.map((e) => [e.cam, e.t]));

// ---------------------------------------------------------------- the operator's moves, as functions of time
/** Wind speed in m/s: a breeze, a rise to 12.5, then a gale the pitch control has to hold at 3.0 MW. */
export const windAt = (t) => keyed([[0, 8.5], [T.xray, 8.5], [T.xray + 2, 12.5], [T.hub, 12.5], [T.hub + 2.2, 18.5], [DURATION, 18.5]], t);
/** Playback: 1/2.5 in the establishing shot, 1/20 once the gears are in view, back up to 1/1.5 for the finale. */
export const playAt = (t) => keyed([[0, 0.4], [T.xray, 0.4], [T.xray + 1.4, 1 / 20], [T.reassemble, 1 / 20], [T.reassemble + 1.7, 2 / 3]], t);
export const yawAt = (t) => -7 * (1 - smoother(t / 3.2)); // the nacelle swings into the wind
export const glassAt = (t) => 1 - 0.86 * (ss(T.xray, T.xray + 1.2, t) - ss(T.hub, T.hub + 1.0, t));
export const cutXAt = (t) => 3 - 3 * (ss(T.hub, T.hub + 1.4, t) - ss(T.exploded - 0.2, T.exploded + 0.8, t));
export const coverAt = (t) => 1 - (ss(T.gearbox, T.gearbox + 0.8, t) - ss(T.exploded - 0.6, T.exploded + 0.2, t));
export const lidAt = (t) => ss(T.gearbox, T.gearbox + 1.2, t) - ss(T.reassemble, T.reassemble + 1.1, t);
export const noseAt = (t) => ss(T.hub, T.hub + 1.6, t) - ss(T.reassemble, T.reassemble + 1.1, t);
export const explodeAt = (t) => ss(T.exploded, T.exploded + 3.2, t) - ss(T.reassemble, T.reassemble + 1.8, t);
export const cutModeAt = (t) => (t < T.xray ? 'solid' : t < T.hub ? 'glass' : t < T.exploded ? 'section' : 'solid');
export const focusAt = (t) => ({
  pitch: ss(T.hub + 0.4, T.hub + 1.4, t) - ss(T.gearbox - 0.4, T.gearbox + 0.4, t),
  gearbox: ss(T.gearbox + 0.4, T.gearbox + 1.4, t) - ss(T.generator - 0.5, T.generator + 0.3, t),
  generator: ss(T.generator + 0.3, T.generator + 1.3, t) - ss(T.exploded - 0.4, T.exploded + 0.4, t),
});
export const phaseAt = (t) => TAU * 1.5 * t; // the three phases' glow, at a frequency the eye can follow

// ---------------------------------------------------------------- rotor angle and anemometer: integrals, tabulated once
const DT = 1 / 240;
const TH = [];
const CUPS = [];
{
  let th = 1.658; // a blade stands up in the opening frame, none crosses the x-ray camera, and the exploded view finds them clear of the lifted cover
  let cups = 0;
  for (let t = 0; t <= DURATION + 1; t += DT) {
    TH.push(th);
    CUPS.push(cups);
    const tm = t + DT / 2;
    th += ((rotorRpm(windAt(tm)) * TAU) / 60) * playAt(tm) * DT;
    cups += 0.9 * windAt(tm) * DT;
  }
}
const tab = (arr, t) => {
  const u = Math.max(0, Math.min(arr.length - 2, t / DT));
  const i = Math.floor(u);
  return arr[i] + (arr[i + 1] - arr[i]) * (u - i);
};
export const thetaAt = (t) => tab(TH, t);
export const cupsAt = (t) => tab(CUPS, t);

/** Everything turbine.update needs for a moment of the film. */
export const stateAt = (t) => {
  const yaw = yawAt(t);
  const tel = telemetry(windAt(t), yaw);
  return {
    tel,
    theta: thetaAt(t),
    pitch: tel.pitch * D2R,
    yaw: yaw * D2R,
    cups: cupsAt(t),
    explode: explodeAt(t),
    lid: lidAt(t),
    nose: noseAt(t),
    cover: coverAt(t),
    glass: glassAt(t),
    cutX: cutXAt(t),
    focus: focusAt(t),
    power: tel.peMW / 3,
    phase: phaseAt(t),
  };
};

// ---------------------------------------------------------------- views, each a function of u (seconds since it came on)
// tx, ty, tz: what the camera looks at, in the nacelle frame; az from +z toward +x; el; d: distance (degrees, units)
export const VIEW_FN = {
  // the whole machine is 125 m across the frame; the close-ups sit 10-20 m off the nacelle and never see it whole
  hero: (u) => ({tx: 0, ty: -8, tz: 2, az: 38 + 3.2 * u, el: 9, d: 360, sx: 0, sy: 0}),
  // the close-ups stand behind the rotor plane (az > 70 puts the camera at z < 5 m), so a 45 m blade sweeping past
  // the front of the nacelle can never cross the shot
  xray: (u) => ({tx: 0, ty: 0.1, tz: 0.4, az: 74 + 2.5 * u, el: 12, d: 24, sx: 0, sy: 0}),
  hub: (u) => ({tx: 0, ty: 0.2, tz: 5.6, az: 40 + 2.2 * u, el: 11, d: 18, sx: 0, sy: 0}),
  gearbox: (u) => ({tx: 0, ty: 0.25, tz: 0.7, az: 80 - 1.2 * u, el: 17, d: 11.5, sx: 0, sy: 0}),
  generator: (u) => ({tx: 0, ty: 0.1, tz: -3.5, az: 118 - 2.5 * u, el: 14, d: 13.5, sx: 0, sy: 0}),
  exploded: (u) => ({tx: 0, ty: 3.5, tz: 3.2, az: 42 + 2.5 * u, el: 15, d: 84, sx: 0, sy: 0}),
  reassemble: (u) => ({tx: 0, ty: -6, tz: 2, az: 34 + 2 * u, el: 9, d: 400, sx: 0, sy: 0}),
};
const VIEWS = SCRIPT.filter((e) => e.cam).map((e) => [e.t, e.cam]);
function blend(a, b, k, backOff = true) {
  const o = {};
  for (const key in b) o[key] = key === 'az' ? a.az + ((((b.az - a.az + 540) % 360) - 180) * k) : a[key] + (b[key] - a[key]) * k;
  const swing = Math.min(1, Math.abs(((b.az - a.az + 540) % 360) - 180) / 90);
  if (backOff) o.d += Math.max(0, Math.max(a.d, b.d) + 0.25 * swing * Math.max(a.d, b.d) - o.d) * Math.sin(Math.PI * k);
  return o;
}
/** The camera at time t: the current view, gliding from the previous one over 1.6 s. */
export const camAt = (t, list = VIEWS) => {
  let i = 0;
  while (i < list.length - 1 && list[i + 1][0] <= t) i++;
  const cur = VIEW_FN[list[i][1]](t - list[i][0]);
  if (i === 0) return cur;
  const k = ss(list[i][0], list[i][0] + 1.6, t);
  if (k >= 1) return cur;
  return blend(VIEW_FN[list[i - 1][1]](t - list[i - 1][0]), cur, k);
};
export const camName = (t) => SCRIPT.filter((e) => e.cam && e.t <= t).pop().cam;
export const viewStart = (t) => SCRIPT.filter((e) => e.cam && e.t <= t).pop().t;
export const stageAt = (t) => {
  let i = 0;
  while (i + 1 < STAGE_AT.length && STAGE_AT[i + 1] <= t) i++;
  return i;
};

// ---------------------------------------------------------------- the operator's pointer
const REST = [[860, 610], [990, 650], [820, 570], [1030, 600]];
export function makeCursor(ui) {
  const EV = [
    {t: T.xray, spot: ui.spots.glass},
    {t: T.hub, spot: ui.spots.section},
    {t: T.hub + 0.5, drag: 1.7, knob: ui.windKnob, at: (tt) => windAt(tt) / 25},
    {t: T.gearbox, spot: ui.spots.gearbox},
    {t: T.generator, spot: ui.spots.generator},
    {t: T.exploded, spot: ui.spots.exploded},
    {t: T.exploded + 0.4, drag: 2.8, knob: ui.explodeKnob, at: (tt) => explodeAt(tt)},
    {t: T.reassemble + 0.1, drag: 1.7, knob: ui.explodeKnob, at: (tt) => explodeAt(tt)},
  ];
  const WP = [[0, 900, 630]];
  EV.forEach((e, i) => {
    if (e.drag) {
      WP.push([e.t - 0.2, ...e.knob(e.at(e.t))]);
      for (let k = 0; k <= 14; k++) {
        const tt = e.t + (k / 14) * e.drag;
        WP.push([tt + 0.02, ...e.knob(e.at(tt))]);
      }
      WP.push([e.t + e.drag + 0.35, ...e.knob(e.at(e.t + e.drag))]);
      WP.push([e.t + e.drag + 1.4, ...REST[i % REST.length]]);
    } else {
      WP.push([e.t - 0.16, ...e.spot]);
      WP.push([e.t + 0.24, ...e.spot]);
      WP.push([e.t + 1.6, ...REST[i % REST.length]]);
    }
  });
  WP.sort((a, b) => a[0] - b[0]);
  return (t) => {
    let i = 0;
    while (i < WP.length - 2 && t > WP[i + 1][0]) i++;
    const [t0, x0, y0] = WP[i];
    const [t1, x1, y1] = WP[i + 1];
    const lin = t1 - t0 < 0.2;
    const k = lin ? Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : ss(t0, t1, t);
    const len = Math.hypot(x1 - x0, y1 - y0);
    const bow = lin ? 0 : Math.sin(Math.PI * k) * Math.min(24, len * 0.07);
    let press = false;
    let ring = 0;
    let rx = 0;
    let ry = 0;
    for (const e of EV) {
      const spot = e.drag ? e.knob(e.at(e.t)) : e.spot;
      if (t >= e.t - 0.07 && t < e.t + Math.max(0.09, (e.drag ?? 0) + 0.1)) press = true;
      if (t >= e.t && t < e.t + 0.55) {
        ring = 1 - (t - e.t) / 0.55;
        [rx, ry] = spot;
      }
    }
    return {x: x0 + (x1 - x0) * k + (len ? (-(y1 - y0) / len) * bow : 0), y: y0 + (y1 - y0) * k + (len ? ((x1 - x0) / len) * bow : 0), press, ring, ringX: rx, ringY: ry};
  };
}

// ---------------------------------------------------------------- the overlay's data for a frame
const STAGE_SUB = ['外壳完整 · 8.5 m/s 微风', '机舱与鼻锥透视 · 12.5 m/s', '剖切 · 18.5 m/s · 变桨 0° → 14.5°', '104.8 : 1 增速 · 16.1 → 1687 RPM', '1687 RPM · 3.0 MW 双馈', '六大总成分离', '恢复运转 · 18.5 m/s'];
const FOCUS_KEY = ['power', 'wind', 'pitch', 'hs', 'hs', '', 'power'];
// The subs are kept inside the gutter's ~112 px column between a panel edge and the label line (see GX in console.js),
// so no label can run under a panel. Anything longer is trimmed to its keys.
export const CALLOUTS = {
  hero: [],
  xray: [
    {name: '主轴', sub: 'LOW-SPEED SHAFT', a: 'shaft'},
    {name: '三级齿轮箱', sub: '3-STAGE · 104.8 : 1', a: 'gearbox', focus: true},
    {name: '双馈发电机', sub: 'DFIG · 3.0 MW', a: 'generator'},
  ],
  hub: [
    {name: '变桨轮毂', sub: 'PITCH HUB · 3 叶片', a: 'hub', focus: true},
    {name: '变桨驱动', sub: 'PITCH DRIVE · 小齿轮', a: 'pitchDrive'},
    {name: '叶根轴承', sub: 'ROOT BEARING', a: 'pitchGear'},
  ],
  gearbox: [
    {name: '行星轮 ×3', sub: 'PLANETS · Z 39', a: 'planet', focus: true},
    {name: '太阳轮', sub: 'SUN · Z 21 · 92 RPM', a: 'sun'},
    {name: '内齿圈', sub: 'RING GEAR · 固定', a: 'ring'},
    {name: '高速级', sub: '85 → 20 · 1687 RPM', a: 'stage3'},
  ],
  generator: [
    {name: '双馈发电机', sub: 'DFIG · 1687 RPM', a: 'generator', focus: true},
    {name: '定子绕组', sub: 'STATOR · 三相铜', a: 'windings'},
    {name: '液压盘式制动器', sub: 'DISC BRAKE · 释放', a: 'brake'},
    {name: '冷却风扇', sub: 'COOLING FAN', a: 'fan'},
  ],
  exploded: [
    {name: '变桨轮毂', sub: 'PITCH HUB', a: 'hub'},
    {name: '主轴承', sub: 'MAIN BEARING · 双列', a: 'bearing'},
    {name: '三级行星齿轮箱', sub: '3-STAGE · 104.8 : 1', a: 'gearbox'},
    {name: '液压盘式制动器', sub: 'DISC BRAKE', a: 'brake'},
    {name: '3 MW 双馈发电机', sub: 'DFIG · 690 V', a: 'generator'},
    {name: '偏航回转系统', sub: 'YAW · 4 驱动', a: 'yaw'},
  ],
  reassemble: [],
};
const playText = (p) => (p >= 0.99 ? '1× 实时' : `1 / ${Math.round(1 / p)}`);
/** 0..1 position of a playback factor on the slider (1/60 … 1, logarithmic). */
export const playK = (p) => Math.log(p * 60) / Math.log(60);
/**
 * Draws the overlay for a moment. `live` carries the page's own state when the visitor is driving (cut mode, overlays,
 * pause, tour on or off); without it the frame is the film's.
 */
export function makeConsoleFrame(ui, st) {
  const P = (p) => (p ? st.project(p[0], p[1], p[2]) : null);
  return (t, s) => {
    const live = s.live;
    const cam = s.cam;
    const A = st.turbine.anchors();
    const vis = live ? (live.overlays ? 1 : 0) : ss(1.1, 1.8, s.since);
    const list = (CALLOUTS[cam] || []).map((c) => ({...c, at: P(A[c.a]), o: vis}));
    ui.update({
      t,
      tel: s.tel,
      stage: s.stage,
      stageSub: live ? live.stageSub : STAGE_SUB[s.stage],
      focusKey: live ? live.focusKey : FOCUS_KEY[s.stage],
      cut: live ? live.cut : cutModeAt(t),
      view: cam === 'reassemble' ? 'hero' : cam,
      callouts: list,
      cursor: s.cursor,
      explode: s.explode,
      playK: playK(s.play),
      playText: playText(s.play),
      paused: live ? live.paused : false,
      tour: live ? live.tour : true,
      film: !live,
    });
  };
}

export function makeFilm() {
  return async ({canvas, capture, cfg}) => {
    const st = createWindStage({canvas, debug: cfg.debug || {}});
    const resize = () => st.resize(1600, 900, capture ? devicePixelRatio || 1 : Math.min(devicePixelRatio || 1, 2));
    resize();
    const ui = createConsole(document.getElementById('app'));
    const cursorAt = makeCursor(ui);
    const frame = makeConsoleFrame(ui, st);
    window.WIND = st;
    return {
      resize,
      render(t) {
        const c = camAt(t);
        const s = stateAt(t);
        st.frame(s, {...c, az: c.az * D2R, el: c.el * D2R});
        frame(t, {tel: s.tel, cam: camName(t), stage: stageAt(t), since: t - viewStart(t), cursor: cursorAt(t), explode: s.explode, play: playAt(t)});
        return {};
      },
    };
  };
}

export const run = () => runSim(DEFAULTS, makeFilm());
