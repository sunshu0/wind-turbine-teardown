// Checks on the pure model (node sims/wind-shared/check.mjs): the telemetry at the film's wind speeds, the power
// curve, and that no gear tooth ever passes through its neighbour.
import {G, RATIO, TAU, V, gearAngles, gearOutline, meshAngle, pitchDeg, ringOutline, telemetry} from './aero.js';

let bad = 0;
const ok = (cond, msg) => {
  if (!cond) bad++;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`);
};
const f = (x, d = 3) => Number(x).toFixed(d);

// ---------------------------------------------------------------- telemetry
console.log('--- telemetry');
for (const v of [3.5, 8.5, 10.12, 12.5, 13.5, 15, 18.5, 22, 24.99]) {
  const t = telemetry(v);
  console.log(
    `v=${f(v, 2).padStart(5)}  rpm=${f(t.rpm, 2).padStart(5)}  λ=${f(t.lam, 2)}  P=${f(t.peMW)} MW  Cp=${f(t.cp)}  pitch=${f(t.pitch, 2)}°  T=${f(t.torqueKNm, 0)} kN·m  hs=${f(t.hs, 1)} rpm  I=${f(t.current, 0)} A  shed=${f(t.shed * 100, 1)}%`,
  );
}
const rated = telemetry(V.vRated);
ok(Math.abs(rated.peMW - 3) < 1e-9, `rated power at ${V.vRated} m/s is 3.000 MW (${f(rated.peMW, 6)})`);
ok(Math.abs(rated.rpm - 16.1) < 1e-9, 'rated rotor speed is 16.1 rpm');
ok(Math.abs(rated.hs - 1687.5) < 1, `rated high-speed shaft ${f(rated.hs, 1)} rpm`);
ok(Math.abs(rated.pitch) < 1e-9, 'zero pitch at the rated wind');
ok(pitchDeg(18.5) > 14.4 && pitchDeg(18.5) < 14.6, `pitch at 18.5 m/s is 14.5° (${f(pitchDeg(18.5), 3)})`);
ok(Math.abs(pitchDeg(25 - 1e-6) - 24) < 1e-3, 'pitch reaches 24° at cut-out');
let mono = true;
for (let v = 13.5; v < 25; v += 0.1) if (pitchDeg(v + 0.1) < pitchDeg(v) - 1e-12) mono = false;
ok(mono, 'pitch rises monotonically from rated to cut-out');
let flat = true;
for (let v = 13.5; v < 25; v += 0.25) if (Math.abs(telemetry(v).peMW - 3) > 1e-9) flat = false;
ok(flat, 'power is 3.000 MW at every wind from rated to cut-out');
ok(Math.abs(RATIO.total - 104.812) < 1e-3, `gear ratio ${f(RATIO.total, 3)} : 1`);
ok(telemetry(8.5).rpm < 16.1 && telemetry(8.5).rpm > 13, `8.5 m/s turns the rotor at ${f(telemetry(8.5).rpm, 2)} rpm`);

// ---------------------------------------------------------------- gear meshes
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

const sun = gearOutline(V.gear.sun, G.m1);
const planet = gearOutline(V.gear.planet, G.m1);
const ring = ringOutline(V.gear.ring, G.m1);
const big2 = gearOutline(V.gear.s2[0], G.m2);
const pin2 = gearOutline(V.gear.s2[1], G.m2);
const big3 = gearOutline(V.gear.s3[0], G.m3);
const pin3 = gearOutline(V.gear.s3[1], G.m3);
const reach = (Z, m) => (m * Z) / 2 + 3 * m;

for (let k = 0; k < 400; k++) {
  const th = (k / 400) * TAU * 3.1;
  const a = gearAngles(th, G.psi);
  const S = tf(sun, a.sun);
  const R = tf(ring, G.ringPhase);
  a.planets.forEach((b, i) => {
    const phi = th + (i * TAU) / 3;
    const px = G.a1 * Math.cos(phi);
    const py = G.a1 * Math.sin(phi);
    const P = tf(planet, b, px, py);
    note('sun→planet', into(S, P, px, py, reach(V.gear.planet, G.m1)));
    note('planet→sun', into(P, S, 0, 0, reach(V.gear.sun, G.m1)));
    // the ring's material is outside its toothed hole
    note('planet→ring', into(P, R, 0, 0, reach(V.gear.ring, G.m1), true));
    note('ring→planet', into(R, P, px, py, reach(V.gear.planet, G.m1)));
  });
  const ix = G.a2 * Math.cos(G.psi);
  const iy = G.a2 * Math.sin(G.psi);
  const B2 = tf(big2, a.sun);
  const P2 = tf(pin2, a.inter, ix, iy);
  note('82→19', into(B2, P2, ix, iy, reach(V.gear.s2[1], G.m2)));
  note('19→82', into(P2, B2, 0, 0, reach(V.gear.s2[0], G.m2)));
  const B3 = tf(big3, a.inter, ix, iy);
  const P3 = tf(pin3, a.hs);
  note('85→20', into(B3, P3, 0, 0, reach(V.gear.s3[1], G.m3)));
  note('20→85', into(P3, B3, ix, iy, reach(V.gear.s3[0], G.m3)));
}
// yaw: the ring is fixed to the tower, so in the nacelle's frame it turns by −yaw
const yawRing = gearOutline(G.yawZ[0], G.yawM);
const yawPin = gearOutline(G.yawZ[1], G.yawM);
for (let k = 0; k < 200; k++) {
  const yaw = ((k / 200) * 12 - 6) * (Math.PI / 180);
  for (const deg of [22, 158, 202, 338]) {
    const ak = -deg * (Math.PI / 180);
    const px = G.yawA * Math.cos(ak);
    const py = G.yawA * Math.sin(ak);
    const R = tf(yawRing, -yaw);
    const P = tf(yawPin, meshAngle(-yaw, ak, G.yawZ[0], G.yawZ[1]), px, py);
    note('yaw ring→pinion', into(R, P, px, py, reach(G.yawZ[1], G.yawM)));
    note('yaw pinion→ring', into(P, R, 0, 0, reach(G.yawZ[0], G.yawM)));
  }
}
// pitch: the blade's gear turns with the blade, the pinion sits on the hub
const pRing = gearOutline(G.pitchZ[0], G.pitchM);
const pPin = gearOutline(G.pitchZ[1], G.pitchM);
for (let k = 0; k <= 240; k++) {
  const b = (k / 240) * 24 * (Math.PI / 180);
  const phi = -Math.PI / 2;
  const px = G.pitchA * Math.cos(phi);
  const py = G.pitchA * Math.sin(phi);
  const R = tf(pRing, b);
  const P = tf(pPin, meshAngle(b, phi, G.pitchZ[0], G.pitchZ[1]), px, py);
  note('pitch ring→pinion', into(R, P, px, py, reach(G.pitchZ[1], G.pitchM)));
  note('pitch pinion→ring', into(P, R, 0, 0, reach(G.pitchZ[0], G.pitchM)));
}
for (const [k, v] of Object.entries(worst)) {
  ok(v < 1e-6, `${k.padEnd(18)} deepest penetration ${v.toExponential(2)}`);
}
console.log(bad ? `${bad} FAILED` : 'all checks passed');
process.exit(bad ? 1 : 0);
