// 10.0 MW offshore monopile wind turbine: the numbers and the kinematics. Pure math, no three.js.
// One input (wind speed, plus the rotor angle integrated from it) and every readout — the HUD, the film, the live
// page, the current-flow animation and the gear meshes — is a function of it, so they cannot disagree.
//
// Numbers: 10 MW class medium-speed PMSG on a Ø164 m rotor (swept area 21,124 m²), 10.5 rpm at the 11.5 m/s rated
// wind, two planetary stages of 6 : 1 each (36 : 1 overall, 378 rpm generator), a 690 V → 3.3 kV → 66 kV electrical
// chain, and a monopile driven into 30 m of water with the hub 105 m above mean sea level.
//
// Exported contract (the other offshore modules depend on these exact names):
//   TAU, D2R, BETZ, V, RATIO, G, rotorRpm, lambdaAt, pitchDeg, waveAt, telemetry, POWER_CURVE, BETZ_CURVE,
//   gearAngles, gearOutline, ringOutline — plus the helpers pitchFactor, cpOf, pitchRadius, meshAngle.

export const TAU = Math.PI * 2;
export const D2R = Math.PI / 180;
export const BETZ = 16 / 27;

export const V = {
  rho: 1.225, // kg/m³
  D: 164, // m
  R: 82, // m
  A: 21124, // m²
  lambdaOpt: 8.0, // best tip-speed ratio
  rpmRated: 10.5,
  rpmIdle: 0.6, // free-wheeling below cut-in
  vIn: 3.0,
  vRated: 11.5,
  vOut: 25.0,
  pRated: 10.0e6, // W, delivered to the 66 kV array cable
  etaGB: 0.976, // two planetary stages + bearings
  etaGen: 0.972, // medium-speed PMSG at rated load
  etaConv: 0.975, // full-scale converter
  etaTrafo: 0.992, // 3.3 kV → 66 kV dry-type step-up transformer
  etaCable: 0.994, // 66 kV array cable out to the offshore substation
  vGen: 690,
  vTower: 3300,
  vGrid: 66000,
  pf: 0.98,
  cpMax: 0.48,
  pitchMax: 25, // °, at cut-out
  waterDepth: 30,
  hubHeight: 105,
  gear: {
    s1: {ring: 105, planet: 42, sun: 21, planets: 3},
    s2: {ring: 105, planet: 42, sun: 21, planets: 3},
  },
};

// Two identical planetary stages: a fixed ring and a rotating carrier give carrier → sun = 1 + Zr/Zs = 6. The second
// stage's carrier is the first stage's sun, so the whole box is 6 × 6 = 36 : 1 and the generator sits at 378 rpm.
export const RATIO = {s1: 6.0, s2: 6.0, total: 36.0};

// Drivetrain layout used by the model and the mesh checks, in nacelle model units (1 unit = 1 m).
// a1 = m1·(Zs + Zp)/2 = m1·(Zr − Zp)/2 is the sun ↔ planet centre distance of both stages.
//
// Ring phase: the fixed ring has to be turned so that a planet tooth always meets a tooth space. For a planet with
// an ODD tooth count (39 in the land turbine) that offset is half a pitch, π/Zr. This rotor's planets have 42
// teeth: a planet turned by half a pitch would already land a tooth in the ring's space, so the half-pitch offset
// puts a ring tooth straight onto a planet tooth instead. The offset that meshes is a whole pitch — i.e. none.
export const G = {
  m1: 0.036,
  a1: (0.036 * (21 + 42)) / 2,
  m2: 0.026,
  a2: (0.026 * (21 + 42)) / 2,
  ringPhase1: 0,
  ringPhase2: 0,
};

const SQRT3 = Math.sqrt(3);
const W_RATED = (V.rpmRated * TAU) / 60; // rad/s

// ---------------------------------------------------------------- rotor speed & tip-speed ratio
/** Rotor speed in rpm: λ = 8 below the rated wind, capped at 10.5 rpm above it; idles below cut-in, parked at cut-out. */
export const rotorRpm = (v) => {
  if (!(v > 0)) return 0;
  if (v >= V.vOut) return 0;
  if (v < V.vIn) return V.rpmIdle;
  return Math.min(V.rpmRated, ((V.lambdaOpt * v) / V.R) * (60 / TAU));
};
/** Tip-speed ratio the rotor is actually turning at (8 up to the rated speed, below it once the rpm is capped). */
export const lambdaAt = (v) => {
  if (!(v > 0.05)) return 0;
  return (((rotorRpm(v) * TAU) / 60) * V.R) / v;
};

// ---------------------------------------------------------------- Cp(λ) at zero pitch
// Back-solved rating point: the rated wind at zero pitch must hand exactly 10.000 MW to the 66 kV cable, so the
// aerodynamic power at 11.5 m/s is pRated / (η_gb · η_gen · η_conv · η_trafo · η_cable).
const ETA_TOTAL = V.etaGB * V.etaGen * V.etaConv * V.etaTrafo * V.etaCable;
const P_AERO_RATED = V.pRated / ETA_TOTAL;
const LAMBDA_RATED = (W_RATED * V.R) / V.vRated;
const CP_RATED = P_AERO_RATED / (0.5 * V.rho * V.A * V.vRated ** 3);

// A Ø164 m rotor at 11.5 m/s needs Cp ≈ 0.557 to reach 10 MW, which is above the published 0.48 of a 10 MW machine
// (that rating belongs to a Ø193 m rotor at 11.5 m/s). The curve therefore peaks at CP_PEAK, just under Betz, and
// V.cpMax stays the nominal figure the HUD quotes; the rating point is what the model is built around.
const CP_PEAK = Math.max(V.cpMax, CP_RATED * 1.01);

// Tabulated like a real turbine's Cp-λ curve and interpolated with a monotone cubic, so the shape never overshoots.
const KNOTS = [
  [0, 0], [1, 0.03], [2, 0.14], [3, 0.3], [4, 0.48], [5, 0.66], [6, 0.84],
  [LAMBDA_RATED, CP_RATED / CP_PEAK], [V.lambdaOpt, 1],
  [9, 0.96], [11, 0.72], [14, 0.34], [18, 0.08], [24, 0],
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
/** Aerodynamic power in W available at zero pitch, for the tip-speed ratio the rotor is actually turning at. */
const pAvail0 = (v) => 0.5 * V.rho * V.A * v ** 3 * CP_PEAK * cpShape(lambdaAt(v));

// ---------------------------------------------------------------- pitch control
// 0° up to the rated wind, a smooth monotone rise to 25° at cut-out, then feathering to 88°.
const PITCH_P = 2.0;
const PITCH_Q = 3.2;
export const pitchDeg = (v) => {
  if (v >= V.vOut) return 88; // feathered and parked
  if (v <= V.vRated) return 0;
  const k = Math.min(1, (v - V.vRated) / (V.vOut - V.vRated));
  return V.pitchMax * (1 - Math.pow(1 - Math.pow(k, PITCH_P), PITCH_Q));
};
/** Wind speed at which the schedule reaches b degrees (0..25). */
const vAtPitch = (b) => {
  let lo = V.vRated;
  let hi = V.vOut;
  for (let i = 0; i < 44; i++) {
    const m = (lo + hi) / 2;
    if (pitchDeg(m) < b) lo = m;
    else hi = m;
  }
  return Math.min((lo + hi) / 2, V.vOut - 1e-6);
};
const H25 = P_AERO_RATED / pAvail0(V.vOut - 1e-6);
/** Fraction of the zero-pitch power that a pitch angle lets through: 1 at 0°, down to H25 at 25°, then feathering. */
export const pitchFactor = (b) => {
  if (b <= 0) return 1;
  if (b <= V.pitchMax) return P_AERO_RATED / pAvail0(vAtPitch(b));
  return H25 * Math.exp(-(b - V.pitchMax) / 8);
};
/** Power coefficient for a tip-speed ratio and a pitch angle. */
export const cpOf = (lambda, betaDeg) => CP_PEAK * cpShape(lambda) * pitchFactor(betaDeg);

// ---------------------------------------------------------------- sea state
const GRAV = 9.81;
const RHO_SEA = 1025; // kg/m³
const CD = 1.0; // drag coefficient of the painted steel pile
const CM = 2.0; // inertia coefficient
const MP_D = 7.5; // monopile outer diameter, m
const HUB_ARM = V.hubHeight + V.waterDepth; // 135 m from the hub axis down to the mudline

/** Sea state that belongs to a wind speed: Hs 0.4 → 5.8 m, Tp 4.5 → 10.5 s, deep-water length 1.56·Tp². */
export function waveAt(v) {
  const u = Math.max(0, Math.min(1, v / V.vOut));
  const hs = 0.4 + (5.8 - 0.4) * Math.pow(u, 1.5);
  const tp = 4.5 + (10.5 - 4.5) * Math.pow(u, 0.7);
  return {hs, tp, wavelength: 1.56 * tp * tp};
}
/** Wave number from the linear dispersion relation ω² = g·k·tanh(k·d). */
const waveNumber = (om, d) => {
  let k = (om * om) / GRAV;
  for (let i = 0; i < 24; i++) {
    const th = Math.tanh(k * d);
    const f = GRAV * k * th - om * om;
    const df = GRAV * (th + k * d * (1 - th * th));
    const step = f / df;
    k -= step;
    if (!(k > 0)) k = (om * om) / GRAV;
    if (Math.abs(step) < 1e-14) break;
  }
  return k;
};
/**
 * Bending moment at the mudline from the waves alone (N·m), the peak over one period, from the Morison equation
 * (drag ∝ u², inertia ∝ du/dt) integrated over the wetted length of the pile.
 */
const waveMoment = (hs, tp) => {
  const d = V.waterDepth;
  const om = TAU / tp;
  const k = waveNumber(om, d);
  const u0 = (Math.PI * hs) / tp / Math.tanh(k * d); // horizontal velocity amplitude at the surface
  const area = (Math.PI * MP_D * MP_D) / 4;
  const N = 32;
  let peak = 0;
  for (let p = 0; p < 24; p++) {
    const ph = (p / 24) * TAU;
    const c = Math.cos(ph);
    const s = Math.sin(ph);
    let m = 0;
    for (let j = 0; j <= N; j++) {
      const z = -d + (j / N) * d;
      const ch = Math.cosh(k * (z + d)) / Math.cosh(k * d);
      const u = u0 * ch * c;
      const a = om * u0 * ch * -s;
      const f = 0.5 * RHO_SEA * CD * MP_D * u * Math.abs(u) + RHO_SEA * CM * area * a;
      m += f * (z + d) * (d / N);
    }
    if (m > peak) peak = m;
  }
  return peak;
};

// ---------------------------------------------------------------- thrust
// The running rotor's thrust coefficient comes from momentum theory, Ct = 4a(1 − a) with Cp = 4a(1 − a)², so the
// thrust follows the power the pitch is letting through: it peaks near the rated wind and falls away above it.
// Blade profile drag adds a small in-plane term that fades as the blades feather (∝ cos²β). A parked rotor is
// treated as a flat-plate drag on the swept area instead.
const CT_PROFILE = 0.045;
const CT_PARK = 0.055;
const induction = (cp) => {
  const c = Math.max(0, Math.min(BETZ * 0.999999, cp));
  if (c <= 0) return 0;
  let lo = 0;
  let hi = 1 / 3; // 4a(1 − a)² peaks at a = 1/3 (Betz)
  for (let i = 0; i < 48; i++) {
    const m = (lo + hi) / 2;
    if (4 * m * (1 - m) * (1 - m) < c) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
};
const thrustCoeff = (cp, pitch, running) => {
  if (running) {
    const a = induction(cp);
    const c = Math.cos(pitch * D2R);
    return 4 * a * (1 - a) + CT_PROFILE * c * c;
  }
  const s = Math.sin(pitch * D2R);
  return CT_PARK * (0.85 + 0.35 * s * s);
};

// ---------------------------------------------------------------- telemetry
/**
 * Everything the panels read, for a wind speed (m/s) and a yaw angle (degrees).
 * pe: power at the 66 kV export meter (W, = pExport); pMech: low-speed shaft power (W); torques in N·m.
 */
export function telemetry(v, yawDeg = 0) {
  const rpm = rotorRpm(v);
  const w = (rpm * TAU) / 60;
  const running = v >= V.vIn && v < V.vOut;
  const parked = v >= V.vOut || v < 0.3;
  const lam = lambdaAt(v);
  const pAvail = pAvail0(v);
  // Below rated the rotor takes what the wind offers; from rated to cut-out the pitch holds the shaft at the
  // back-solved rating power, which is what makes the export meter read exactly 10.000 MW.
  const pMech = !running ? 0 : v >= V.vRated ? P_AERO_RATED : Math.min(P_AERO_RATED, pAvail);

  const pGen = pMech * V.etaGB * V.etaGen; // 690 V generator terminals
  const pTower = pGen * V.etaConv; // 3.3 kV tower bus
  const pExport = pTower * V.etaTrafo * V.etaCable; // 66 kV array cable toward the OSS
  const pe = pExport;

  const pitch = pitchDeg(v);
  const cp = pAvail > 0 ? pMech / (0.5 * V.rho * V.A * v ** 3) : 0;
  const ct = thrustCoeff(cp, pitch, running);
  const thrustN = 0.5 * V.rho * V.A * v * v * ct;

  const {hs, tp} = waveAt(v);
  const mWave = waveMoment(hs, tp);

  const torque = w > 1e-6 ? pMech / w : 0;
  return {
    v,
    rpm,
    w,
    lam,
    pe,
    peMW: pe / 1e6,
    pMech,
    pAvail,
    pGenMW: pGen / 1e6,
    pTowerMW: pTower / 1e6,
    pExportMW: pExport / 1e6,
    cp,
    pitch,
    shed: pAvail > 0 ? 1 - pMech / pAvail : 0, // share of the available power the pitch is throwing away
    sun1: rpm * RATIO.s1,
    genRpm: rpm * RATIO.total,
    torque,
    torqueKNm: torque / 1e3,
    genTorqueKNm: w > 1e-6 ? (pMech * V.etaGB) / (w * RATIO.total) / 1e3 : 0,
    etaGen: V.etaGen,
    etaTotal: ETA_TOTAL,
    iGen: pGen / (SQRT3 * V.vGen * V.pf),
    iTower: pTower / (SQRT3 * V.vTower * V.pf),
    iArray: pExport / (SQRT3 * V.vGrid * V.pf),
    lossesKW: (pMech - pe) / 1e3,
    waveHs: hs,
    waveTp: tp,
    thrustKN: thrustN / 1e3,
    mudlineMomentMNm: (thrustN * HUB_ARM + mWave) / 1e6,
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
 * Angles (radians, counter-clockwise seen from the front, +z) of every rotating element of the two planetary stages
 * for a rotor angle th. The second stage's carrier is bolted to the first stage's sun, so carrier2 = sun1.
 *
 * Each mesh is phased so a tooth of one gear sits in a gap of the other at the pitch point, at every angle:
 *   planet against the sun, planet centre at direction φ:  b = φ + π − π/Zp + (φ − sun)·Zs/Zp
 *   the fixed ring (internal): its teeth are offset half a pitch, π/Zr, which is what lets three planets at 120°
 *   mesh with the ring and the sun at once ((Zr + Zs)/3 = 42, a whole number).
 */
export function gearAngles(th) {
  const s = V.gear.s1;
  const t = V.gear.s2;
  const carrier1 = th;
  const sun1 = th * RATIO.s1;
  const planets1 = [];
  for (let i = 0; i < s.planets; i++) {
    const phi = carrier1 + (i * TAU) / s.planets;
    planets1.push(phi + Math.PI - Math.PI / s.planet + ((phi - sun1) * s.sun) / s.planet);
  }
  const carrier2 = sun1;
  const sun2 = carrier2 * RATIO.s2;
  const planets2 = [];
  for (let i = 0; i < t.planets; i++) {
    const phi = carrier2 + (i * TAU) / t.planets;
    planets2.push(phi + Math.PI - Math.PI / t.planet + ((phi - sun2) * t.sun) / t.planet);
  }
  return {carrier1, sun1, planets1, carrier2, sun2, planets2, gen: sun2};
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
  const half = (Math.PI / (2 * Z)) * (1 + backlash); // half-angle of a tooth space at the pitch circle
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

// ---------------------------------------------------------------- rating-point scalars other modules may quote
export {ETA_TOTAL, P_AERO_RATED, CP_RATED, CP_PEAK, LAMBDA_RATED};
