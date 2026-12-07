// V90-3.0 MW wind turbine: the numbers and the kinematics. Pure math, no three.js. One input (wind speed, plus the
// rotor angle integrated from it) and every pose and readout is a function of it, so the film, the live page, the
// panels and the score cannot disagree.
//
// Numbers: Vestas V90-3.0 MW (rotor Ø90 m, swept area 6,362 m², 16.1 rpm rated, cut-in 3.5 m/s, rated 13.5 m/s,
// cut-out 25 m/s, 690 V generator) and its 3-stage gearbox (fixed ring gear, 104.8 : 1).

const TAU = Math.PI * 2;
const D2R = Math.PI / 180;

export const V = {
  rho: 1.225, // kg/m³
  D: 90, // m
  R: 45, // m
  A: 6362, // m²
  lambdaOpt: 7.5, // best tip-speed ratio
  rpmRated: 16.1,
  rpmIdle: 1.0, // free-wheeling below cut-in
  vIn: 3.5,
  vRated: 13.5,
  vOut: 25,
  pRated: 3.0e6, // W, electrical
  etaGB: 0.972, // three gear stages
  etaGen: 0.965, // DFIG at rated load
  vGrid: 690, // V
  pf: 1.0,
  cpMax: 0.46,
  pitchMax: 24, // °, at cut-out
  gear: {ring: 99, planet: 39, sun: 21, planets: 3, s2: [82, 19], s3: [85, 20]},
};
export const BETZ = 16 / 27;

export const RATIO = (() => {
  const g = V.gear;
  const s1 = 1 + g.ring / g.sun; // carrier → sun, ring fixed
  const s2 = g.s2[0] / g.s2[1];
  const s3 = g.s3[0] / g.s3[1];
  return {s1, s2, s3, total: s1 * s2 * s3};
})();

// ---------------------------------------------------------------- rotor speed
const W_RATED = (V.rpmRated * TAU) / 60; // rad/s
/** Rotor speed in rpm: tip-speed ratio 7.5 up to the rated 16.1 rpm, then constant; idles below cut-in, parked at cut-out. */
export const rotorRpm = (v) => {
  if (v >= V.vOut) return 0;
  if (v < V.vIn) return v > 0.3 ? V.rpmIdle : 0;
  return Math.min(V.rpmRated, ((V.lambdaOpt * v) / V.R) * (60 / TAU));
};
/** Tip-speed ratio the controller holds at zero pitch (it is 7.5 until the rated speed caps it). */
export const lambdaAt = (v) => (v > 0.05 ? Math.min(V.lambdaOpt, (W_RATED * V.R) / v) : 0);

// ---------------------------------------------------------------- Cp(λ) at zero pitch
// Tabulated like a real turbine's Cp-λ curve and interpolated with a monotone cubic. The point at the rated tip-speed
// ratio is solved so that zero pitch at 13.5 m/s delivers exactly 3.0 MW to the grid.
const P_AERO_RATED = V.pRated / (V.etaGB * V.etaGen);
const LAMBDA_RATED = (W_RATED * V.R) / V.vRated;
const CP_RATED = P_AERO_RATED / (0.5 * V.rho * V.A * V.vRated ** 3);
const KNOTS = [
  [0, 0], [1, 0.03], [2, 0.14], [3, 0.29], [4, 0.45],
  [LAMBDA_RATED, CP_RATED / V.cpMax], [V.lambdaOpt, 1],
  [9, 0.93], [11, 0.7], [14, 0.34], [18, 0.08], [24, 0],
];
const cpShape = (() => {
  const n = KNOTS.length;
  const x = KNOTS.map((k) => k[0]);
  const y = KNOTS.map((k) => k[1]);
  const h = [];
  const d = [];
  for (let i = 0; i < n - 1; i++) {
    h.push(x[i + 1] - x[i]);
    d.push((y[i + 1] - y[i]) / h[i]);
  }
  const m = new Array(n);
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) m[i] = 0;
    else {
      const w1 = 2 * h[i] + h[i - 1];
      const w2 = h[i] + 2 * h[i - 1];
      m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    }
  }
  return (t) => {
    if (t <= x[0]) return y[0];
    if (t >= x[n - 1]) return y[n - 1];
    let i = 0;
    while (t > x[i + 1]) i++;
    const u = (t - x[i]) / h[i];
    const u2 = u * u;
    const u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * y[i] + (u3 - 2 * u2 + u) * h[i] * m[i] + (-2 * u3 + 3 * u2) * y[i + 1] + (u3 - u2) * h[i] * m[i + 1];
  };
})();
/** Aerodynamic power in W available at zero pitch. */
const pAvail0 = (v) => 0.5 * V.rho * V.A * v ** 3 * V.cpMax * cpShape(lambdaAt(v));

// ---------------------------------------------------------------- pitch control
// The pitch schedule: 0° up to the rated wind, then a smooth rise to 24° at cut-out. The shape is chosen so that the
// blades reach 14.5° at 18.5 m/s; it is the controller's design, and the power it lets through is 3.0 MW by
// construction (see pitchFactor).
const PITCH_P = 1.5;
const PITCH_Q = 2.74;
export const pitchDeg = (v) => {
  if (v >= V.vOut) return 88; // feathered and parked
  if (v <= V.vRated) return 0;
  const k = Math.min(1, (v - V.vRated) / (V.vOut - V.vRated));
  return V.pitchMax * (1 - Math.pow(1 - Math.pow(k, PITCH_P), PITCH_Q));
};
/** Wind speed at which the schedule reaches b degrees (0..24). */
const vAtPitch = (b) => {
  let lo = V.vRated;
  let hi = V.vOut;
  for (let i = 0; i < 44; i++) {
    const m = (lo + hi) / 2;
    if (pitchDeg(m) < b) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
};
const H24 = P_AERO_RATED / pAvail0(V.vOut);
/** Fraction of the zero-pitch power that a pitch angle lets through: 1 at 0°, down to H24 at 24°. */
export const pitchFactor = (b) => {
  if (b <= 0) return 1;
  if (b <= V.pitchMax) return P_AERO_RATED / pAvail0(vAtPitch(b));
  return H24 * Math.exp(-(b - V.pitchMax) / 8);
};
/** Power coefficient for a tip-speed ratio and a pitch angle. */
export const cpOf = (lambda, betaDeg) => V.cpMax * cpShape(lambda) * pitchFactor(betaDeg);

// ---------------------------------------------------------------- telemetry
/** Generator efficiency against load: 96.5 % at rated, falling to 90 % at no load. */
const genEta = (pMech) => {
  // solve pe = pMech·ηgb·(0.90 + 0.065·√(pe/Pr)) for x = √(pe/Pr)
  const k = (pMech * V.etaGB) / V.pRated;
  if (k <= 0) return V.etaGen;
  const x = (0.065 * k + Math.sqrt((0.065 * k) ** 2 + 3.6 * k)) / 2;
  return 0.9 + 0.065 * x;
};
/**
 * Everything the panels read, for a wind speed (m/s) and a yaw angle (degrees). Pure.
 * pe: electrical power (W); pMech: low-speed shaft power (W); torque in N·m.
 */
export function telemetry(v, yawDeg = 0) {
  const rpm = rotorRpm(v);
  const w = (rpm * TAU) / 60;
  const running = v >= V.vIn && v < V.vOut;
  const parked = v >= V.vOut || v < 0.3;
  const lam = lambdaAt(v);
  const pAvail = pAvail0(v);
  const pMech = running ? Math.min(P_AERO_RATED, pAvail) : 0;
  const etaGen = genEta(pMech);
  const pe = pMech * V.etaGB * etaGen;
  const sun = rpm * RATIO.s1;
  const inter = sun * RATIO.s2;
  const hs = inter * RATIO.s3;
  const torque = w > 1e-6 ? pMech / w : 0;
  const pitch = pitchDeg(v);
  return {
    v,
    rpm,
    w,
    lam,
    pe,
    peMW: pe / 1e6,
    pMech,
    pAvail,
    cp: pAvail > 0 ? pMech / (0.5 * V.rho * V.A * v ** 3) : 0,
    pitch,
    shed: pAvail > 0 ? 1 - pMech / pAvail : 0, // share of the available power the pitch is throwing away
    sun,
    inter,
    hs,
    torque,
    torqueKNm: torque / 1e3,
    hsTorqueKNm: w > 1e-6 ? (pMech * V.etaGB) / (w * RATIO.total) / 1e3 : 0,
    etaGen,
    current: pe / (Math.sqrt(3) * V.vGrid * V.pf),
    yaw: yawDeg,
    brake: parked ? 'applied' : 'released',
    running,
    parked,
  };
}
/** [v, MW] every 0.5 m/s: the power curve the chart draws and the live dot rides on. */
export const POWER_CURVE = Array.from({length: 51}, (_, i) => {
  const v = i * 0.5;
  return [v, telemetry(v).peMW];
});
/** [v, MW] of the Betz limit, for the chart's reference line. */
export const BETZ_CURVE = Array.from({length: 26}, (_, i) => [i, (0.5 * V.rho * V.A * i ** 3 * BETZ) / 1e6]);

// ---------------------------------------------------------------- gear kinematics
/**
 * Angles (radians, counter-clockwise seen from the front, +z) of every rotating element for a rotor angle th.
 * psi: bearing of the intermediate shaft from the main axis.
 *
 * Each mesh is phased so a tooth of one gear sits in a gap of the other at the pitch point, at every angle:
 *   external pair, gear A at angle a, gear B at direction phi from A:  b = phi + π − π/Zb + (phi − a)·Za/Zb
 *   the fixed ring (internal): its teeth are offset half a pitch, pi/Zr, which is what lets three planets at 120°
 *   mesh with the ring and the sun at once ((Zr + Zs)/3 = 40, a whole number).
 */
export function gearAngles(th, psi = 0) {
  const g = V.gear;
  const sun = th * RATIO.s1;
  const planets = [];
  for (let i = 0; i < g.planets; i++) {
    const phi = th + (i * TAU) / g.planets;
    planets.push(phi + Math.PI - Math.PI / g.planet + ((phi - sun) * g.sun) / g.planet);
  }
  const inter = psi + Math.PI - Math.PI / g.s2[1] + ((psi - sun) * g.s2[0]) / g.s2[1];
  const hs = psi + TAU - Math.PI / g.s3[1] + ((psi + Math.PI - inter) * g.s3[0]) / g.s3[1];
  return {carrier: th, sun, planets, inter, hs};
}
/** Angle of a pinion (Zb teeth) meshing with an external gear (Za teeth, angle a) at direction phi from it. */
export const meshAngle = (a, phi, Za, Zb) => phi + Math.PI - Math.PI / Zb + ((phi - a) * Za) / Zb;

// ---------------------------------------------------------------- tooth outlines (involute, 20° pressure angle)
const A0 = 20 * D2R;
const INV0 = Math.tan(A0) - A0;
const inv = (r, rb) => {
  const a = Math.acos(Math.min(1, rb / r));
  return Math.tan(a) - a;
};
/**
 * External gear outline as [x, y] points, counter-clockwise, tooth 0 centred on +x.
 * backlash: share of the tooth thickness given up so meshing teeth never touch (0.05 = 5 %).
 * n: points up each flank.
 */
export function gearOutline(Z, m, backlash = 0.05, n = 6) {
  const rp = (m * Z) / 2;
  const rb = rp * Math.cos(A0);
  const ra = rp + m;
  const rf = rp - 1.25 * m;
  const half = (Math.PI / (2 * Z)) * (1 - backlash);
  const psi = (r) => Math.max(0, half + INV0 - inv(r, rb));
  const r0 = Math.max(rb, rf);
  const out = [];
  const pt = (r, a) => out.push([r * Math.cos(a), r * Math.sin(a)]);
  for (let i = 0; i < Z; i++) {
    const c = (i * TAU) / Z;
    pt(rf, c - Math.PI / Z);
    pt(rf, c - psi(r0));
    for (let k = 1; k <= n; k++) {
      const r = r0 + ((ra - r0) * k) / n;
      pt(r, c - psi(r));
    }
    for (let k = n; k >= 1; k--) {
      const r = r0 + ((ra - r0) * k) / n;
      pt(r, c + psi(r));
    }
    pt(rf, c + psi(r0));
  }
  return out;
}
/**
 * Internal (ring) gear: the hole the teeth leave, as [x, y] points counter-clockwise, tooth 0 centred on +x.
 * The ring's material lies between this outline and its rim.
 */
export function ringOutline(Z, m, backlash = 0.05, n = 8) {
  const rp = (m * Z) / 2;
  const rb = rp * Math.cos(A0);
  const ra = rp - m; // the tooth tips point inward
  const rf = rp + 1.25 * m;
  const half = (Math.PI / (2 * Z)) * (1 + backlash); // half-angle of a tooth space at the pitch circle: wider, so the planet's tooth has room
  const psi = (r) => Math.max(0, Math.PI / Z - half - INV0 + inv(r, rb)); // half-angle of a tooth at radius r
  const out = [];
  const pt = (r, a) => out.push([r * Math.cos(a), r * Math.sin(a)]);
  for (let i = 0; i < Z; i++) {
    const c = (i * TAU) / Z;
    pt(rf, c - Math.PI / Z);
    pt(rf, c - psi(rf));
    for (let k = 1; k <= n; k++) {
      const r = rf - ((rf - ra) * k) / n;
      pt(r, c - psi(r));
    }
    for (let k = n; k >= 1; k--) {
      const r = rf - ((rf - ra) * k) / n;
      pt(r, c + psi(r));
    }
    pt(rf, c + psi(rf));
  }
  return out;
}
export const pitchRadius = (Z, m) => (m * Z) / 2;
export {TAU, D2R};

// ---------------------------------------------------------------- drivetrain layout (shared by the model and the checks)
// Module and centre distance of every mesh, in model units. a3 = a2 so the high-speed shaft comes back onto the main
// axis: m3·(85+20)/2 = m2·(82+19)/2.
const m2 = 0.014;
export const G = {
  m1: 0.022, // planetary stage
  m2,
  m3: (m2 * (82 + 19)) / (85 + 20), // helical stages 2 and 3
  a1: (0.022 * (21 + 39)) / 2, // sun ↔ planet centre distance
  a2: (m2 * (82 + 19)) / 2, // main axis ↔ intermediate shaft
  a3: ((m2 * (82 + 19)) / (85 + 20)) * (85 + 20) / 2, // intermediate ↔ high-speed shaft
  psi: 50 * D2R, // bearing of the intermediate shaft
  helix: 10 * D2R, // helix angle of stages 2 and 3
  yawM: 0.026, // yaw ring gear and its pinions
  yawZ: [110, 12],
  yawA: 0.026 * (110 + 12) / 2,
  pitchM: 0.0162, // blade-root pitch gear (Ø2.45 on the Ø2.3 root) and its pinion
  pitchZ: [151, 14],
  pitchA: 0.0162 * (151 + 14) / 2,
  ringPhase: Math.PI / V.gear.ring, // the fixed ring's teeth sit half a pitch off
};
