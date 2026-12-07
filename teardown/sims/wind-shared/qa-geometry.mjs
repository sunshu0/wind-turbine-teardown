// Dev helper, next to check.mjs and live-test.mjs: opens the built film page and reports, with numbers rather than
// eyeballing,
//   1. the exploded pose: blade-vs-cover daylight through a full rotor sweep (the axial gap is the whole proof)
//   2. the down-blade tip above the floor, swept through the rotor angle
//   3. each view's framing: how much of the 1600x900 frame the machine fills
//   4. every callout label's pixel box against the two panel columns
//   node sims/wind-shared/qa-geometry.mjs
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {CHROMIUM, CHROMIUM_ARGS, DIST, playwright} from '../../paths.mjs';

const {chromium} = playwright();
const browser = await chromium.launch({executablePath: CHROMIUM, args: CHROMIUM_ARGS});
const page = await browser.newPage({viewport: {width: 1600, height: 900}, deviceScaleFactor: 1});
page.on('pageerror', (e) => console.error('[page error]', e.message));
await page.goto(pathToFileURL(path.join(DIST, 'wind-film.html')).href);
await page.waitForFunction(() => window.SIM && window.SIM.ready, null, {timeout: 60000});
await page.evaluate(() => document.fonts.ready);

const geom = await page.evaluate(() => {
  const st = window.WIND;
  const T = st.turbine;
  const M = T.M;
  const coverMats = new Set([M.shell, M.shellIn, M.louvre, M.cooler]);
  const vert = (m, out) => {
    const e = m.matrixWorld.elements;
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      out.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
    }
  };
  const collect = (pred) => {
    const out = [];
    T.root.traverse((m) => {
      if (!m.isMesh || !pred(m)) return;
      let vis = true;
      for (let o = m; o; o = o.parent) if (!o.visible) vis = false;
      if (vis) vert(m, out);
    });
    return out;
  };
  const range = (a, i) => {
    let lo = Infinity, hi = -Infinity;
    for (let k = i; k < a.length; k += 3) {
      if (a[k] < lo) lo = a[k];
      if (a[k] > hi) hi = a[k];
    }
    return [lo, hi];
  };
  const BASE = {explode: 1, lid: 1, nose: 1, cover: 1, glass: 1, cutX: 3, yaw: 0, pitch: (14.5 * Math.PI) / 180, power: 1, phase: 0, cups: 0, focus: {pitch: 0, gearbox: 0, generator: 0}};
  const pose = (extra) => {
    T.update({...BASE, ...extra});
    T.root.updateMatrixWorld(true);
  };

  // --- 1. exploded: blade vs cover. Both are rigid about the shaft axis, so the axial gap (blade z-min minus cover
  // z-max) is the whole proof; it is sampled through a full rotor turn anyway.
  let zGap = Infinity;
  let minPair = Infinity;
  let bz = [Infinity, -Infinity];
  let cz = [Infinity, -Infinity];
  for (let i = 0; i < 24; i++) {
    pose({theta: (i / 24) * Math.PI * 2});
    const B = collect((m) => m.material === M.blade);
    const C = collect((m) => coverMats.has(m.material));
    const [b0, b1] = range(B, 2);
    const [c0, c1] = range(C, 2);
    bz = [Math.min(bz[0], b0), Math.max(bz[1], b1)];
    cz = [Math.min(cz[0], c0), Math.max(cz[1], c1)];
    zGap = Math.min(zGap, b0 - c1);
    if (i === 0) {
      // secondary, worst-case point-to-point distance (an upper bound on the surface gap)
      for (let a = 0; a < B.length; a += 3 * 7)
        for (let b = 0; b < C.length; b += 3 * 7) {
          const d = Math.hypot(B[a] - C[b], B[a + 1] - C[b + 1], B[a + 2] - C[b + 2]);
          if (d < minPair) minPair = d;
        }
    }
  }
  // --- 1b. nose dome vs hub: the dome is the spinner mesh whose own box reaches z > 2 (the other is the skirt)
  pose({theta: 0});
  const domeZ = [Infinity, -Infinity];
  T.root.traverse((m) => {
    if (!m.isMesh || m.material !== M.spinner) return;
    m.geometry.computeBoundingBox();
    if (m.geometry.boundingBox.max.z <= 2) return;
    const e = m.matrixWorld.elements;
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const z = e[2] * p.getX(i) + e[6] * p.getY(i) + e[10] * p.getZ(i) + e[14];
      domeZ[0] = Math.min(domeZ[0], z);
      domeZ[1] = Math.max(domeZ[1], z);
    }
  });
  const hubZ = range(collect((m) => m.material === M.hub), 2);

  // --- 2. down-blade tip over the floor, swept
  let tip = Infinity;
  for (let i = 0; i < 72; i++) {
    pose({theta: (i / 72) * Math.PI * 2});
    tip = Math.min(tip, range(collect((m) => m.material === M.blade), 1)[0]);
  }
  // --- 2b. assembled (explode 0) too: the same clearance must hold before the explosion
  let tip0 = Infinity;
  BASE.explode = 0;
  BASE.lid = 0;
  BASE.nose = 0;
  for (let i = 0; i < 72; i++) {
    pose({theta: (i / 72) * Math.PI * 2});
    tip0 = Math.min(tip0, range(collect((m) => m.material === M.blade), 1)[0]);
  }
  return {zGap, minPair, bz, cz, domeZ, hubZ, tip, tip0, L: T.L, hubY: T.root.position.y};
});

const fmt = (x) => Number(x).toFixed(3);
console.log('--- exploded pose (explode = 1, lid = 1, nose = 1), swept through a full rotor turn');
console.log(`blades z ${fmt(geom.bz[0])}..${fmt(geom.bz[1])}  ·  cover z ${fmt(geom.cz[0])}..${fmt(geom.cz[1])}  ·  axial daylight ${fmt(geom.zGap)} units`);
console.log(`blade→cover closest vertex pair (upper bound on the surface gap): ${fmt(geom.minPair)} units`);
console.log(`nose dome z ${fmt(geom.domeZ[0])}..${fmt(geom.domeZ[1])}  ·  hub z ${fmt(geom.hubZ[0])}..${fmt(geom.hubZ[1])}  ·  daylight ${fmt(geom.domeZ[0] - geom.hubZ[1])} units`);
console.log(`down-blade tip above the floor: exploded ${fmt(geom.tip)}  ·  assembled ${fmt(geom.tip0)} units  (hub ${fmt(geom.hubY)} − radius ${fmt(geom.L.bladeTip)})`);

// --- 3/4. framing and labels, at the film's key moments
const MOMENTS = [
  ['hero', 0.5],
  ['xray', 5.5],
  ['hub', 10.5],
  ['gearbox', 15.0],
  ['generator', 20.5],
  ['explode @23.4', 23.4],
  ['explode @24.5', 24.5],
  ['explode @25.0', 25.0],
  ['explode @26.4', 26.4],
  ['explode @27.2', 27.2],
  ['reassemble', 28.6],
  ['reassemble', 29.4],
  ['reassemble', 29.9],
];
for (const [name, t] of MOMENTS) {
  const r = await page.evaluate((t) => {
    window.SIM.render(t);
    const st = window.WIND;
    const v = st.turbine.root.position.clone();
    const box = {lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity]};
    const e = [];
    st.turbine.root.traverse((m) => {
      if (!m.isMesh) return;
      let vis = true;
      for (let o = m; o; o = o.parent) if (!o.visible) vis = false;
      if (!vis) return;
      m.geometry.computeBoundingBox();
      const b = m.geometry.boundingBox;
      for (const cx of [b.min.x, b.max.x])
        for (const cy of [b.min.y, b.max.y])
          for (const cz of [b.min.z, b.max.z]) {
            const p = new (Object.getPrototypeOf(v).constructor)(cx, cy, cz).applyMatrix4(m.matrixWorld);
            const q = st.project(p.x, p.y, p.z);
            if (q) e.push(q);
          }
    });
    if (!e.length) return null;
    const xs = e.map((p) => p[0]);
    const ys = e.map((p) => p[1]);
    const labels = [...document.querySelectorAll('.call')].map((n) => {
      const b = n.getBoundingClientRect();
      return {text: n.textContent.trim(), x0: +b.left.toFixed(1), x1: +b.right.toFixed(1), y0: +b.top.toFixed(1), y1: +b.bottom.toFixed(1)};
    });
    const panels = [...document.querySelectorAll('.pn')].map((n) => {
      const b = n.getBoundingClientRect();
      return {x0: b.left, x1: b.right, y0: b.top, y1: b.bottom};
    });
    return {
      box: {x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys)},
      labels,
      panels,
    };
  }, t);
  if (!r) continue;
  const {x0, x1, y0, y1} = r.box;
  const fills = `w ${(((x1 - x0) / 1600) * 100).toFixed(0)}%  h ${(((y1 - y0) / 900) * 100).toFixed(0)}%  (x ${x0.toFixed(0)}..${x1.toFixed(0)}, y ${y0.toFixed(0)}..${y1.toFixed(0)})`;
  let clash = 0;
  let outside = 0;
  const rows = [];
  for (const l of r.labels) {
    const hit = r.panels.some((p) => l.x1 > p.x0 + 0.5 && l.x0 < p.x1 - 0.5 && l.y1 > p.y0 + 0.5 && l.y0 < p.y1 - 0.5);
    const oob = l.x0 < 312 || l.x1 > 1288;
    if (hit) clash++;
    if (oob) outside++;
    rows.push(`      ${hit ? 'PANEL' : oob ? 'EDGE ' : 'ok   '} x ${String(l.x0).padStart(6)}..${String(l.x1).padStart(6)}  ${l.text.replace(/\s+/g, ' ')}`);
  }
  console.log(`--- ${name.padEnd(11)} t=${t}s   subject ${fills}`);
  rows.forEach((x) => console.log(x));
  if (!r.labels.length) console.log('      (no callouts)');
}
await browser.close();
