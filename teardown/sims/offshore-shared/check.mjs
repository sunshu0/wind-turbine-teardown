// Checks on the pure offshore model (node sims/offshore-shared/check.mjs): the 10.000 MW rating, the pitch
// schedule, the three electrical stages, the sea state and the monopile loads, and that no tooth of either
// planetary stage ever passes through its neighbour over a full revolution.
import {
  BETZ,
  CP_RATED,
  G,
  POWER_CURVE,
  RATIO,
  TAU,
  V,
  gearAngles,
  gearOutline,
  lambdaAt,
  pitchDeg,
  ringOutline,
  rotorRpm,
  telemetry,
  waveAt,
} from './aero.js';

let bad = 0;
const ok = (cond, msg) => {
  if (!cond) bad++;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`);
};
const f = (x, d = 3) => Number(x).toFixed(d);
const ETA = V.etaGB * V.etaGen * V.etaConv * V.etaTrafo * V.etaCable;

// ---------------------------------------------------------------- telemetry
console.log('--- telemetry');
for (const v of [0, 2.9, 3, 6, 8.5, 11.5, 13, 16, 20, 24.99, 25, 30]) {
  const t = telemetry(v);
  console.log(
    `v=${f(v, 2).padStart(5)}  rpm=${f(t.rpm, 2).padStart(5)}  λ=${f(t.lam, 2).padStart(4)}  P=${f(t.peMW, 3).padStart(6)} MW  Cp=${f(t.cp)}  pitch=${f(t.pitch, 2).padStart(5)}°  T=${f(t.thrustKN, 0).padStart(4)} kN  M=${f(t.mudlineMomentMNm, 1).padStart(5)} MN·m  I=${f(t.iGen, 0)}/${f(t.iTower, 0)}/${f(t.iArray, 1)} A  Hs=${f(t.waveHs, 2)} m  Tp=${f(t.waveTp, 2)} s`,
  );
}

console.log('--- 10 MW rating');
const rated = telemetry(V.vRated);
ok(Math.abs(rated.peMW - 10) < 1e-9, `rated export power at ${V.vRated} m/s is 10.000 MW (${rated.peMW.toFixed(12)})`);
let flat = true;
for (let v = V.vRated; v < V.vOut - 1e-9; v += 0.25) if (Math.abs(telemetry(v).peMW - 10) > 1e-9) flat = false;
ok(flat, 'export power is 10.000 MW at every wind from rated to cut-out');
ok(Math.abs(rated.rpm - 10.5) < 1e-12, `rated rotor speed is 10.5 rpm (${f(rated.rpm, 6)})`);
ok(Math.abs(rated.sun1 - 63) < 1e-9, `stage-1 sun turns at 63 rpm (${f(rated.sun1, 3)})`);
ok(Math.abs(rated.genRpm - 378) < 1e-9, `generator turns at 378 rpm (${f(rated.genRpm, 3)})`);
ok(Math.abs(RATIO.s1 - (1 + V.gear.s1.ring / V.gear.s1.sun)) < 1e-12, `stage ratio ${f(RATIO.s1, 3)} : 1 = 1 + Zr/Zs`);
ok(Math.abs(RATIO.total - RATIO.s1 * RATIO.s2) < 1e-12, `overall ratio ${f(RATIO.total, 3)} : 1`);
ok(Math.abs(rated.lam - (10.5 * TAU / 60 * V.R) / V.vRated) < 1e-12, `λ at the rated wind is ${f(rated.lam, 4)}`);
ok(Math.abs(rated.pitch) < 1e-12, 'zero pitch at the rated wind');
ok(Math.abs(rated.cp - CP_RATED) < 1e-12, `Cp at the rated wind is ${f(rated.cp, 6)} (back-solved for 10 MW)`);
ok(Math.abs(rated.shed) < 1e-12, 'nothing is shed at the rated wind');
ok(rated.cp < BETZ, `Cp stays under the Betz limit (${f(rated.cp, 4)} < ${f(BETZ, 4)})`);
let underBetz = true;
for (let v = V.vIn; v < V.vOut; v += 0.1) if (telemetry(v).cp > BETZ) underBetz = false;
ok(underBetz, 'Cp is under the Betz limit at every running wind speed');
ok(Math.abs(rotorRpm(V.vOut)) < 1e-12 && Math.abs(rotorRpm(30)) < 1e-12, 'rotor is parked at and above cut-out');
ok(Math.abs(rotorRpm(2.9) - V.rpmIdle) < 1e-12, 'rotor idles below cut-in');

console.log('--- pitch schedule');
ok(pitchDeg(V.vIn) === 0 && pitchDeg(V.vRated) === 0, 'pitch is 0° up to the rated wind');
let mono = true;
for (let v = V.vRated; v < V.vOut - 1e-9; v += 0.05) if (pitchDeg(v + 0.05) < pitchDeg(v) - 1e-12) mono = false;
ok(mono, 'pitch rises monotonically from rated to cut-out');
ok(Math.abs(pitchDeg(V.vOut - 1e-6) - 25) < 1e-3, `pitch reaches 25° at cut-out (${f(pitchDeg(V.vOut - 1e-6), 3)})`);
ok(pitchDeg(V.vOut) === 88 && pitchDeg(30) === 88, 'blades feather to 88° at and above cut-out');

console.log('--- three electrical stages');
let conserved = true;
for (const v of [3, 5, 8.5, 11.5, 15, 20, 24.99]) {
  const t = telemetry(v);
  const iG = (t.pGenMW * 1e6) / (Math.sqrt(3) * V.vGen * V.pf);
  const iT = (t.pTowerMW * 1e6) / (Math.sqrt(3) * V.vTower * V.pf);
  const iA = (t.pExportMW * 1e6) / (Math.sqrt(3) * V.vGrid * V.pf);
  if (Math.abs(t.iGen - iG) > 1e-9 || Math.abs(t.iTower - iT) > 1e-9 || Math.abs(t.iArray - iA) > 1e-9) conserved = false;
  if (Math.abs(t.pExportMW - t.peMW) > 1e-15) conserved = false;
  if (Math.abs(t.lossesKW - (t.pMech - t.pe) / 1e3) > 1e-9) conserved = false;
}
ok(conserved, 'every stage obeys I = P / (√3 · V · pf), pExport = pe and lossesKW = (pMech − pe)');
ok(Math.abs(rated.pe - rated.pMech * ETA) < 1e-6, `energy balance pe = pMech · η_total (${f(ETA, 5)})`);
ok(rated.pGenMW > rated.pTowerMW && rated.pTowerMW > rated.pExportMW, 'losses accumulate stage by stage');
ok(Math.abs(rated.iArray - 89.26) < 0.05, `66 kV array current at full load is ${f(rated.iArray, 2)} A`);
ok(rated.iGen > 8500 && rated.iGen < 9000, `690 V generator current at full load is ${f(rated.iGen, 0)} A`);
ok(rated.iTower > 1750 && rated.iTower < 1850, `3.3 kV tower current at full load is ${f(rated.iTower, 0)} A`);
ok(Math.abs(Math.sqrt(3) * V.vGen * rated.iGen - (rated.pGenMW * 1e6) / V.pf) < 1e-6, 'apparent power is P / pf at the generator terminals');
ok(rated.iGen / rated.iTower > 4.8 && rated.iGen / rated.iTower < 5.0, `the 3.3 kV stage carries ${f(rated.iGen / rated.iTower, 2)}× less current than the 690 V one`);
ok(rated.lossesKW > 900 && rated.lossesKW < 1500, `total drivetrain + electrical loss at full load is ${f(rated.lossesKW, 0)} kW`);

console.log('--- sea state');
const calm = waveAt(0);
const storm = waveAt(V.vOut);
ok(Math.abs(calm.hs - 0.4) < 1e-12 && Math.abs(storm.hs - 5.8) < 1e-12, `Hs runs ${f(calm.hs, 2)} → ${f(storm.hs, 2)} m`);
ok(Math.abs(calm.tp - 4.5) < 1e-12 && Math.abs(storm.tp - 10.5) < 1e-12, `Tp runs ${f(calm.tp, 2)} → ${f(storm.tp, 2)} s`);
let waveMono = true;
for (let v = 0; v < V.vOut; v += 0.25) {
  const a = waveAt(v);
  const b = waveAt(v + 0.25);
  if (b.hs < a.hs - 1e-12 || b.tp < a.tp - 1e-12) waveMono = false;
}
ok(waveMono, 'Hs and Tp grow monotonically with the wind');
ok(waveAt(30).hs === storm.hs && waveAt(30).tp === storm.tp, 'the sea state saturates at cut-out');
let lamOk = true;
for (let v = 0; v <= 30; v += 1) {
  const w = waveAt(v);
  if (Math.abs(w.wavelength - 1.56 * w.tp * w.tp) > 1e-9) lamOk = false;
}
ok(lamOk, 'deep-water wavelength is 1.56 · Tp²');

console.log('--- monopile loads');
ok(rated.thrustKN > 1300 && rated.thrustKN < 1600, `rotor thrust at the rated wind is ${f(rated.thrustKN, 0)} kN`);
ok(telemetry(20).thrustKN < rated.thrustKN, `pitching sheds thrust above rated (${f(telemetry(20).thrustKN, 0)} kN at 20 m/s)`);
ok(telemetry(26).thrustKN < telemetry(24.99).thrustKN, `parked rotor in the storm carries less thrust (${f(telemetry(26).thrustKN, 0)} kN)`);
ok(rated.mudlineMomentMNm > 180 && rated.mudlineMomentMNm < 260, `mudline moment at the rated wind is ${f(rated.mudlineMomentMNm, 1)} MN·m`);
ok(rated.mudlineMomentMNm > (rated.thrustKN * 135) / 1e3, 'the wave load adds to the thrust moment');
ok(telemetry(26).mudlineMomentMNm < rated.mudlineMomentMNm, 'the mudline moment peaks near the rated wind');
ok(telemetry(0).mudlineMomentMNm < 10, `a calm sea loads the pile with only ${f(telemetry(0).mudlineMomentMNm, 2)} MN·m`);

console.log('--- power curve');
ok(POWER_CURVE.length === 51 && POWER_CURVE[50][0] === 25, 'power curve spans 0..25 m/s every 0.5 m/s');
ok(POWER_CURVE[0][1] === 0 && POWER_CURVE[50][1] === 0, 'power is zero at both ends of the curve');
let curveMono = true;
for (let i = 1; i <= 23; i++) if (POWER_CURVE[i][1] < POWER_CURVE[i - 1][1] - 1e-12) curveMono = false;
ok(curveMono, 'power rises monotonically up to the rated wind');

console.log('--- gear kinematics');
const ga = gearAngles(1.234);
ok(ga.carrier2 === ga.sun1, 'stage-2 carrier is the stage-1 sun');
ok(Math.abs(ga.gen - 1.234 * RATIO.total) < 1e-12, 'generator angle is the rotor angle times 36');
ok(ga.planets1.length === 3 && ga.planets2.length === 3, 'both stages carry three planets');

console.log('--- gear meshes');
const inside = (px, py, poly) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
const distToPoly = (px, py, poly) => {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const dx = xj - xi;
    const dy = yj - yi;
    const l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((px - xi) * dx + (py - yi) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(px - xi - t * dx, py - yi - t * dy));
  }
  return best;
};
const tf = (poly, a, cx = 0, cy = 0) => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return poly.map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]);
};
/** Deepest penetration of A's vertices into B (0 = none). reach: how far from B's centre to look. */
const into = (A, B, cx, cy, reach, invert = false) => {
  let worst = 0;
  for (const [x, y] of A) {
    if (Math.hypot(x - cx, y - cy) > reach) continue;
    const isIn = inside(x, y, B);
    if (isIn !== invert) worst = Math.max(worst, distToPoly(x, y, B));
  }
  return worst;
};
const worst = {};
const note = (k, v) => (worst[k] = Math.max(worst[k] ?? 0, v));

/** The three outlines of one planetary stage, built at its own module, with how far to look for vertices. */
const stageSet = (m, Zs, Zp, Zr) => ({
  sun: gearOutline(Zs, m),
  planet: gearOutline(Zp, m),
  ring: ringOutline(Zr, m),
  reachSun: (m * Zs) / 2 + 3 * m,
  reachPlanet: (m * Zp) / 2 + 3 * m,
  reachRing: (m * Zr) / 2 + 3 * m,
});
const S1 = stageSet(G.m1, V.gear.s1.sun, V.gear.s1.planet, V.gear.s1.ring);
const S2 = stageSet(G.m2, V.gear.s2.sun, V.gear.s2.planet, V.gear.s2.ring);

/** Every mesh of one stage at one instant: sun ↔ planet both ways, planet ↔ ring both ways. */
const meshes = (tag, set, sunAngle, carrier, centre, ringPhase, planetAngles) => {
  const sunP = tf(set.sun, sunAngle);
  const ringP = tf(set.ring, ringPhase);
  planetAngles.forEach((b, i) => {
    const phi = carrier + (i * TAU) / 3;
    const px = centre * Math.cos(phi);
    const py = centre * Math.sin(phi);
    const P = tf(set.planet, b, px, py);
    note(`${tag} sun→planet`, into(sunP, P, px, py, set.reachPlanet));
    note(`${tag} planet→sun`, into(P, sunP, 0, 0, set.reachSun));
    // the ring's material lies outside its toothed hole
    note(`${tag} planet→ring`, into(P, ringP, 0, 0, set.reachRing, true));
    note(`${tag} ring→planet`, into(ringP, P, px, py, set.reachPlanet));
  });
};

// 400 phases over 3.1 rotor revolutions: every tooth mesh of both stages is sampled at every offset.
for (let k = 0; k < 400; k++) {
  const th = (k / 400) * TAU * 3.1;
  const a = gearAngles(th);
  meshes('s1', S1, a.sun1, a.carrier1, G.a1, G.ringPhase1, a.planets1);
  meshes('s2', S2, a.sun2, a.carrier2, G.a2, G.ringPhase2, a.planets2);
}
for (const [k, v] of Object.entries(worst)) {
  ok(v < 1e-6, `${k.padEnd(18)} deepest penetration ${v.toExponential(2)}`);
}

console.log(bad ? `${bad} FAILED` : 'all checks passed');
process.exit(bad ? 1 : 0);
