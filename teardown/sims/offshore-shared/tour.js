// The offshore machine's eight views and the 40 s tour that walks them: the sea-and-land hero, the nacelle
// drivetrain, the tower-base step-up, the waterline, the monopile in its four strata, the buried cable, the whole
// electrical chain, and the explosion. One input drives everything (the wind speed, eased along the script); the rotor
// angle is the integral of the rotor speed times the playback factor, tabulated once at load, so stateAt(t) is a pure
// function of t. Camera azimuth and elevation are in degrees here and become radians at the stage.
import {keyed} from '../kit/util.js';
import {D2R, TAU, rotorRpm, telemetry} from './aero.js';
import {DURATION, STAGES} from './console.js';

export {DURATION, STAGES};

export const SCRIPT = [
  {t: 0, cam: 'hero'},
  {t: 5, cam: 'nacelle'},
  {t: 10, cam: 'tower_elec'},
  {t: 15, cam: 'sea_tp'},
  {t: 20, cam: 'foundation'},
  {t: 25, cam: 'subsurface'},
  {t: 30, cam: 'electrical'},
  {t: 35, cam: 'exploded'},
];

// what each view does to the machine: the cutaway mode, the parts that open, the marine layers that stay on
export const VIEW_SETUP = {
  hero: {cut: 'section', explode: 0, lid: 0, nose: 0, showOcean: 1, showCurrent: 1},
  nacelle: {cut: 'section', explode: 0, lid: 1, nose: 0, showOcean: 1, showCurrent: 1},
  tower_elec: {cut: 'section', explode: 0, lid: 0, nose: 0, showOcean: 1, showCurrent: 1},
  sea_tp: {cut: 'glass', explode: 0, lid: 0, nose: 0, showOcean: 1, showCurrent: 1},
  foundation: {cut: 'section', explode: 0, lid: 0, nose: 0, showOcean: 0.35, showCurrent: 1},
  subsurface: {cut: 'section', explode: 0, lid: 0, nose: 0, showOcean: 0.2, showCurrent: 1},
  electrical: {cut: 'glass', explode: 0, lid: 0, nose: 0, showOcean: 0.45, showCurrent: 1},
  exploded: {cut: 'solid', explode: 1, lid: 1, nose: 1, showOcean: 1, showCurrent: 1},
};

const smoother = (x) => {
  const u = Math.min(1, Math.max(0, x));
  return u * u * u * (u * (u * 6 - 15) + 10);
};
const ss = (a, b, t) => smoother((t - a) / (b - a));
const T = Object.fromEntries(SCRIPT.map((e) => [e.cam, e.t]));

// ---------------------------------------------------------------- the operator's moves, as functions of time
/** Wind in m/s: a breeze under the rated 11.5, on through the tower and the waterline, a gale for the cable run. */
export const windAt = (t) => keyed([[0, 9.5], [T.nacelle, 10.6], [T.tower_elec, 12.2], [T.sea_tp, 13.4], [T.foundation, 15.0], [T.subsurface, 17.0], [T.electrical, 18.6], [T.exploded, 13.2], [DURATION, 9.5]], t);
/** Playback: the 10.5 rpm rotor is a blur at 1x, so the film runs it slow and lets it up in the wide shots. */
export const playAt = (t) => keyed([[0, 0.26], [T.tower_elec, 0.14], [T.foundation, 0.2], [T.electrical, 0.3], [T.exploded, 0.16], [DURATION, 0.26]], t);
export const yawAt = (t) => -6 * (1 - smoother(t / 3.4)); // the nacelle swings into the wind
export const phaseAt = (t) => TAU * 1.5 * t; // the electrical phases' glow, at a frequency the eye can follow

/**
 * The cut plane: 0 m slices the machine and the ground, 60 m parks it outside everything (the stage's own contract).
 * It closes again over the last second of the loop, so the frame the tour wraps on is the section the hero opens on.
 */
const SECTION = (t) => 1 - ss(14.6, 15.5, t) + ss(19.5, 20.4, t) - ss(29.6, 30.5, t) + ss(38.9, 39.8, t);
export const cutXAt = (t) => 60 * (1 - Math.min(1, Math.max(0, SECTION(t))));
/** The see-through shells of the waterline and the electrical views (1 = solid, 0.14 = glass). */
export const glassAt = (t) => 1 - 0.86 * (ss(14.6, 15.5, t) - ss(19.6, 20.5, t)) - 0.86 * (ss(29.6, 30.5, t) - ss(34.6, 35.5, t));
/** The sea body fades back where it would hide the foundation and the trench, and comes back for the finale. */
export const oceanAt = (t) => 1 - 0.65 * ss(19.7, 20.5, t) - 0.15 * ss(24.7, 25.5, t) + 0.25 * ss(29.7, 30.5, t) + 0.55 * ss(34.7, 35.5, t);
/** The nacelle lid, opened for the drivetrain and again for the explosion, closed at both ends of the loop. */
export const lidAt = (t) => Math.min(1, Math.max(0, ss(5.3, 6.3, t) - ss(9.9, 10.9, t) + ss(35.4, 36.4, t) - ss(38.7, 39.9, t)));
export const noseAt = (t) => Math.min(1, Math.max(0, ss(35.5, 36.5, t) - ss(38.7, 39.9, t)));
/** The explosion opens on the last view and closes again, so the loop restarts on a whole machine. */
export const explodeAt = (t) => Math.min(1, Math.max(0, ss(35.5, 37.3, t) - ss(38.5, 39.9, t)));
export const coverAt = (t) => 1 - lidAt(t);
export const cutModeAt = (t) => (t >= 39.4 ? 'section' : VIEW_SETUP[camName(t)].cut);

// ---------------------------------------------------------------- rotor angle and anemometer: integrals, tabulated once
const DT = 1 / 240;
const TH = [];
const CUPS = [];
{
  let th = 1.72; // a blade stands up in the opening frame, clear of the tower and the camera's sight line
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

/** Everything the stage's frame() needs for a moment of the tour. */
export const stateAt = (t) => {
  const v = windAt(t);
  const yaw = yawAt(t);
  const tel = telemetry(v, yaw);
  return {
    time: t,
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
    showOcean: oceanAt(t),
    showCurrent: 1,
    waveHs: tel.waveHs,
    waveTp: tel.waveTp,
    focus: focusAt(t),
    power: tel.peMW / 10,
    phase: phaseAt(t),
  };
};

/** How strongly each subsystem is called out, 0..1: the stage lifts what the view is about. */
export function focusAt(t) {
  const win = (a, b) => ss(a + 0.3, a + 1.1, t) - ss(b - 1.0, b - 0.2, t);
  const clamp = (x) => Math.min(1, Math.max(0, x));
  return {
    pitch: clamp(win(T.nacelle, T.tower_elec)),
    gearbox: clamp(win(T.nacelle, T.tower_elec)),
    generator: clamp(win(T.nacelle, T.tower_elec)),
    marine: clamp(win(T.sea_tp, T.electrical)),
    electrical: clamp(win(T.tower_elec, T.sea_tp) + win(T.subsurface, T.exploded)),
  };
}

// ---------------------------------------------------------------- views, each a function of u (seconds since it came on)
// tx, ty, tz: what the camera looks at, in world metres (Y = 0 is MSL); az from +z toward +x; el; d: distance.
// The stage's lens is 28 degrees, so a frame is 0.50 · d tall: each d is set to hold its subject whole. The hero and
// the chain overview have to span the full +187 m blade tip to the -62 m bedrock (249 m), which is why they sit back.
export const VIEW_FN = {
  hero: (u) => ({tx: 0, ty: 62, tz: -4, az: 36 + 1.4 * u, el: 10, d: 545, sx: 0, sy: 0}),
  // the close-ups stand behind the rotor plane (az > 70 puts the camera at z < 5 m), so an 82 m blade sweeping past
  // the front of the nacelle can never cross the shot
  nacelle: (u) => ({tx: 0, ty: 105, tz: -1, az: 72 + 1.1 * u, el: 14, d: 38, sx: 0, sy: 0}),
  tower_elec: (u) => ({tx: 0, ty: 24, tz: 0, az: 52 + 1.3 * u, el: 12, d: 46, sx: 0, sy: 0}),
  sea_tp: (u) => ({tx: 2, ty: 3, tz: 0, az: 44 + 1.3 * u, el: 11, d: 52, sx: 0, sy: 0}),
  foundation: (u) => ({tx: 2, ty: -32, tz: 0, az: 38 + 1.1 * u, el: 12, d: 102, sx: 0, sy: 0}),
  subsurface: (u) => ({tx: 28, ty: -33, tz: 0, az: 24 + 1.0 * u, el: 18, d: 92, sx: 0, sy: 0}),
  electrical: (u) => ({tx: 12, ty: 44, tz: 0, az: 32 + 1.5 * u, el: 9, d: 390, sx: 0, sy: 0}),
  exploded: (u) => ({tx: 4, ty: 52, tz: 2, az: 42 + 1.3 * u, el: 14, d: 465, sx: 0, sy: 0}),
};
const LIST = SCRIPT.filter((e) => e.cam).map((e) => [e.t, e.cam]);
const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
function blend(a, b, k) {
  const o = {};
  for (const key in b) o[key] = key === 'az' ? a.az + wrap(b.az - a.az) * k : a[key] + (b[key] - a[key]) * k;
  const swing = Math.min(1, Math.abs(wrap(b.az - a.az)) / 90);
  o.d += Math.max(0, Math.max(a.d, b.d) + 0.22 * swing * Math.max(a.d, b.d) - o.d) * Math.sin(Math.PI * k);
  return o;
}
/** The camera at time t: the current view, gliding from the previous one over 1.6 s. */
export const camAt = (t, list = LIST) => {
  let i = 0;
  while (i < list.length - 1 && list[i + 1][0] <= t) i++;
  const cur = VIEW_FN[list[i][1]](t - list[i][0]);
  if (i === 0) return cur;
  const k = ss(list[i][0], list[i][0] + 1.6, t);
  if (k >= 1) return cur;
  return blend(VIEW_FN[list[i - 1][1]](t - list[i - 1][0]), cur, k);
};
export const camName = (t) => LIST.filter((e) => e[0] <= t).pop()[1];
export const viewStart = (t) => LIST.filter((e) => e[0] <= t).pop()[0];
export const stageAt = (t) => SCRIPT.filter((e) => e.t <= t).length - 1;

// ---------------------------------------------------------------- the operator's pointer
const REST = [[860, 600], [1000, 640], [820, 560], [1030, 590]];
export function makeCursor(ui) {
  const EV = [
    {t: 0.5, spot: ui.spots.hero},
    {t: T.nacelle + 0.5, spot: ui.spots.nacelle},
    {t: T.tower_elec + 0.5, spot: ui.spots.tower_elec},
    {t: T.sea_tp + 0.5, spot: ui.spots.sea_tp},
    {t: T.foundation + 0.5, spot: ui.spots.foundation},
    {t: T.subsurface + 0.5, spot: ui.spots.subsurface},
    {t: T.electrical + 0.5, spot: ui.spots.electrical},
    {t: T.exploded + 0.5, spot: ui.spots.exploded},
    {t: T.tower_elec + 1.4, drag: 1.5, knob: ui.windKnob, at: (tt) => windAt(tt) / 25},
    {t: T.exploded + 0.7, drag: 1.6, knob: ui.explodeKnob, at: (tt) => explodeAt(tt)},
  ];
  const WP = [[0, 900, 620]];
  EV.forEach((e, i) => {
    if (e.drag) {
      WP.push([e.t - 0.2, ...e.knob(e.at(e.t))]);
      for (let k = 0; k <= 14; k++) {
        const tt = e.t + (k / 14) * e.drag;
        WP.push([tt + 0.02, ...e.knob(e.at(tt))]);
      }
      WP.push([e.t + e.drag + 0.35, ...e.knob(e.at(e.t + e.drag))]);
      WP.push([e.t + e.drag + 1.3, ...REST[i % REST.length]]);
    } else {
      WP.push([e.t - 0.16, ...e.spot]);
      WP.push([e.t + 0.24, ...e.spot]);
      WP.push([e.t + 1.5, ...REST[i % REST.length]]);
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
const STAGE_SUB = [
  '整机剖面 · +187 → −62 M',
  '36 : 1 两级行星 · 378 RPM',
  '3.3 → 66 KV 塔底升压 · GIS',
  '动态波浪 · 过渡段 · J 型管',
  'Ø7.5 M 单桩 · 入泥 28 M',
  '2.2 M 埋深海缆 · 66 KV 外送',
  '690 V → 3.3 KV → 66 KV 全链',
  '五大总成分离 · 海陆空',
];
const FOCUS_KEY = ['power', 'rotor', 'array', 'wave', 'moment', 'moment', 'array', 'power'];

// Five or six labels per view, each on the one thing that shot is for. `a` is an anchor from stage.anchors(); the
// console puts the text in the gutter and draws a leader to the point, and drops a label whose subject is out of shot.
export const CALLOUTS = {
  hero: [
    {name: 'Ø164 m 三叶片叶轮', sub: 'ROTOR Ø164 M · 3 BLADES', a: 'bladeTip', focus: true},
    {name: '海平面 MSL 0 m', sub: 'MEAN SEA LEVEL · 30 M DEPTH', a: 'seaSurface'},
    {name: '交通黄过渡段', sub: 'TRANSITION PIECE · Ø7.8 M', a: 'transitionPiece'},
    {name: '单桩基础 · 入泥 28 m', sub: 'MONOPILE Ø7.5 M · 64 M', a: 'monopileBuried'},
    {name: '66 kV 阵列海缆 → 升压站', sub: 'ARRAY CABLE TO OSS', a: 'arrayExport'},
  ],
  nacelle: [
    {name: '变桨轮毂', sub: 'PITCH HUB · Ø3.8 M ROOT', a: 'hub', focus: true},
    {name: '两级行星齿轮箱 36 : 1', sub: '2-STAGE PLANETARY · 36 : 1', a: 'gearbox'},
    {name: '中速永磁发电机 690 V', sub: 'PMSG · 378 RPM · 690 V', a: 'generator'},
    {name: '全功率变流器', sub: 'FULL-SCALE CONVERTER', a: 'converter'},
    {name: '直升机吊装平台', sub: 'HELIDECK · 4.6 T', a: 'helideck'},
    {name: '偏航扭缆环 3.3 kV', sub: 'YAW DRIP LOOP · 3.3 KV', a: 'dripLoop'},
  ],
  // This shot stands 46 m off the tower base, so its frame only spans Y ≈ 13..35 m: the drip loop (Y 94) and the
  // tower busway (Y 44) are far above it. They are labelled in the nacelle and electrical views instead, and the
  // labels here are anchored on what this frame actually holds.
  tower_elec: [
    {name: '干式升压变压器', sub: 'DRY TRAFO · 3.3 → 66 KV', a: 'transformer', focus: true},
    {name: '66 kV GIS 开关柜', sub: 'GIS SWITCHGEAR · 66 KV', a: 'gis'},
    {name: '66 kV 高压母线', sub: 'HV BUSBAR · TRAFO → GIS', a: 'hvBus'},
    {name: '海缆挂架平台', sub: 'CABLE HANG-OFF DECK', a: 'hangoff'},
    {name: '塔筒高压垂缆', sub: 'TOWER BUSWAY · 3.3 KV', a: 'towerCable'},
    {name: '偏航扭缆环 (Drip Loop)', sub: 'DRIP LOOP · 3.3 KV', a: 'dripLoop'},
  ],
  // The J-tube is called out where it crosses the waterline (seaCrossing), which is inside this frame; its
  // underwater run (jTube, Y −14) and the anodes (Y −30) are below it and are labelled in the foundation view.
  sea_tp: [
    {name: '海平面动态波浪', sub: 'MSL 0 M · WAVE SPECTRUM', a: 'seaSurface', focus: true},
    {name: '过渡段与灌浆连接', sub: 'GROUT JOINT · TP Ø7.8 M', a: 'groutJoint'},
    {name: '靠船护舷与爬梯', sub: 'BOAT LANDING', a: 'boatLanding'},
    {name: 'J 型管穿海通道 66 kV', sub: 'J-TUBE · SEA CROSSING', a: 'seaCrossing'},
    {name: '交通黄过渡段', sub: 'TRANSITION PIECE · Ø7.8 M', a: 'transitionPiece'},
    {name: '海缆挂架平台', sub: 'CABLE HANG-OFF DECK', a: 'hangoff'},
  ],
  foundation: [
    {name: '单桩钢管桩 Ø7.5 m', sub: 'MONOPILE · 28 M PENETRATION', a: 'monopileBuried', focus: true},
    {name: '泥面防冲刷抛石层', sub: 'SCOUR PROTECTION · R 16 M', a: 'scourProtection'},
    {name: '表层海相淤泥', sub: 'SOFT MARINE SILT · −30 → −34 M', a: 'strataSilt'},
    {name: '中密粉细砂层', sub: 'SILTY SAND · −34 → −44 M', a: 'strataSand'},
    {name: '强风化持力基岩', sub: 'WEATHERED BEDROCK · −53 M', a: 'strataRock'},
  ],
  subsurface: [
    {name: 'J 型管弯头与喇叭口', sub: 'J-TUBE BELLMOUTH', a: 'jTube'},
    {name: 'CPS 电缆保护套管', sub: 'CABLE PROTECTION SYSTEM', a: 'cps'},
    {name: '地下 2.2 m 海缆沟槽', sub: 'BURIAL TRENCH · Y −32.2 M', a: 'cableTrench'},
    {name: '海底接续与监测盒', sub: 'JOINT & MONITORING BOX', a: 'jointBox'},
    {name: '阴极保护接地极', sub: 'CATHODIC PROTECTION', a: 'cpAnode'},
    {name: '66 kV 阵列海缆 → OSS', sub: 'ARRAY EXPORT · 66 KV', a: 'arrayExport', focus: true},
  ],
  electrical: [
    {name: '690 V 发电机出线', sub: 'PMSG TERMINALS · 8,881 A RATED', a: 'genCable', focus: true},
    {name: '3.3 kV 偏航扭缆环', sub: 'DRIP LOOP · 1,811 A RATED', a: 'dripLoop'},
    {name: '3.3 → 66 kV 塔底升压变', sub: 'STEP-UP TRANSFORMER', a: 'transformer'},
    {name: '66 kV 穿海 J 型管', sub: 'SEA CROSSING · 89.3 A RATED', a: 'seaCrossing'},
    {name: '地下埋设阵列海缆 → OSS', sub: 'BURIED ARRAY CABLE · 66 KV', a: 'arrayExport'},
  ],
  exploded: [
    {name: '叶轮与变桨机构', sub: 'ROTOR & PITCH SYSTEM', a: 'hub', focus: true},
    {name: '机舱传动与发电链', sub: 'DRIVETRAIN & GENERATOR', a: 'gearbox'},
    {name: '塔底升压变电单元', sub: 'TOWER-BASE TRAFO & GIS', a: 'transformer'},
    {name: '过渡段与单桩基础', sub: 'TP & MONOPILE · 28 M', a: 'transitionPiece'},
    {name: '海底电缆与地质剖面', sub: 'SUBSEA CABLE & STRATA', a: 'arrayExport'},
  ],
};

const playText = (p) => (p >= 0.99 ? '1× 实时' : `1 / ${Math.round(1 / p)}`);
/** 0..1 position of a playback factor on the slider (1/60 … 1, logarithmic). */
export const playK = (p) => Math.log(p * 60) / Math.log(60);

/**
 * Puts a world point on the 1600 x 900 page: a small margin is allowed past the frame and pinned to the edge, so a
 * label whose subject sits just outside the shot still reads; anything further out is dropped, not lied about.
 */
const projectAnchor = (st, a) => {
  if (!a) return null;
  const p = st.project(a[0], a[1], a[2]);
  if (!p) return null;
  const [x, y] = p;
  // a camera whose matrix is not finite projects to NaN, and NaN passes every range test below; drop the label
  // rather than write NaN into the leader's SVG
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (x < -40 || x > 1640 || y < -40 || y > 940) return null;
  return [Math.min(1290, Math.max(320, x)), Math.min(820, Math.max(122, y))];
};

/**
 * Draws the overlay for a moment. `live` carries the page's own state when the visitor is driving (cut mode, layers,
 * pause, tour on or off); without it the frame is the tour's.
 */
export function makeConsoleFrame(ui, st) {
  return (t, s) => {
    const live = s.live;
    const cam = s.cam;
    const A = st.anchors();
    const vis = live ? (live.overlays ? 1 : 0) : ss(0.6, 1.4, s.since);
    const list = (CALLOUTS[cam] || []).map((c) => ({...c, at: projectAnchor(st, A[c.a]), o: vis})).filter((c) => c.at);
    ui.update({
      t,
      tel: s.tel,
      stage: s.stage,
      stageSub: live ? live.stageSub : STAGE_SUB[s.stage],
      focusKey: live ? live.focusKey : FOCUS_KEY[s.stage],
      cut: live ? live.cut : cutModeAt(t),
      view: live ? live.view : cam,
      callouts: list,
      cursor: s.cursor,
      explode: s.explode,
      playK: playK(s.play),
      playText: playText(s.play),
      paused: live ? live.paused : false,
      tour: live ? live.tour : true,
      ocean: live ? live.ocean : oceanAt(t) > 0.1,
      current: live ? live.current : true,
      film: !live,
    });
  };
}
