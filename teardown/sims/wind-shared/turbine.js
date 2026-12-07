// The V90-3.0 MW itself, built from code. Nacelle frame: x right, y up, z toward the wind; the origin is where the
// shaft axis crosses the yaw axis. Model units are metres, all of them, so rotor, nacelle, hub and tower keep the
// machine's own proportions: Ø90 rotor (45 m radius, 44 m blades), Ø2.3 blade roots, 9.5 × 3.7 × 3.8 nacelle,
// 80 m hub, 77 m tower.
// update(state) poses everything; anchors() gives the world position of the parts the callouts name.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {G, TAU, V, gearAngles, gearOutline, meshAngle, ringOutline} from './aero.js';

const V3 = THREE.Vector3;
const D2R = Math.PI / 180;
const smoother = (x) => {
  const u = Math.min(1, Math.max(0, x));
  return u * u * u * (u * (u * 6 - 15) + 10);
};
const lerp = (a, b, k) => a + (b - a) * k;

/** Layout, in the nacelle frame. Every number the parts are placed with lives here. */
export const L = {
  hubY: 80, // world height of the shaft axis: the V90-3.0's 80 m hub height
  zF: 4.1, // nacelle cover, front
  zR: -5.4, // rear
  halfW: 1.85,
  yTop: 1.75,
  ySplit: -1.62, // the cover's lower edge; below it the bedplate and the yaw guard
  wall: 0.07,
  hubZ: 5.35,
  hubR: 1.35, // the cast hub's body
  pitchOff: 1.05, // each pitch axis stands this far off the rotor axis (three bearings, 120° apart)
  bladeR0: 1.15, // blade root Ø2.3 at the pitch bearing
  bladeTip: 45, // rotor radius: Ø90 rotor, 44 m blades
  shaftR: 0.32,
  brgZ: [3.15, 3.75], // main bearing
  gb: {z0: -1.5, z1: 2.6, rIn: 1.32, rOut: 1.41, ringZ: [1.55, 2.25], planetZ: [1.6, 2.2], s2Z: [0.45, 0.85], s3Z: [-0.85, -0.45], A: [0.15, 0.3], B: [-0.2, -0.05]},
  brakeZ: -1.85,
  gen: {z0: -4.9, z1: -2.6, r: 1.15},
  towerTop: -2.46,
  towerBot: -79.7, // 77.2 m of tower; the base sits 0.3 above the floor
  towerR: [1.2, 2.1], // tower top / base radius: Ø2.4 → Ø4.2, as the V90's own tower
};

// ---------------------------------------------------------------- geometry helpers
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Collects triangles, each wound so its normal agrees with a reference direction. */
class GB {
  constructor() {
    this.p = [];
  }
  tri(a, b, c, ref) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-20) return;
    const t = ref && nx * ref[0] + ny * ref[1] + nz * ref[2] < 0 ? [a, c, b] : [a, b, c];
    for (const v of t) this.p.push(v[0], v[1], v[2]);
  }
  quad(a, b, c, d, ref) {
    this.tri(a, b, c, ref);
    this.tri(a, c, d, ref);
  }
  /** A flat polygon in the plane z = const (points as [x, y]). */
  poly(pts, z, ref) {
    const tris = THREE.ShapeUtils.triangulateShape(pts.map(([x, y]) => new THREE.Vector2(x, y)), []);
    for (const [a, b, c] of tris) this.tri([pts[a][0], pts[a][1], z], [pts[b][0], pts[b][1], z], [pts[c][0], pts[c][1], z], ref);
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.computeVertexNormals();
    return g;
  }
}
/** Smooth-shaded grid from rows of points; ref (vector or fn(row, col)) fixes the winding. */
function gridGeo(rows, ref) {
  const R = rows.length;
  const C = rows[0].length;
  const pos = [];
  const idx = [];
  for (const row of rows) for (const p of row) pos.push(p[0], p[1], p[2]);
  for (let j = 0; j < R - 1; j++)
    for (let i = 0; i < C - 1; i++) {
      const a = j * C + i;
      const b = a + 1;
      const c = a + C;
      const d = c + 1;
      const A = rows[j][i], B = rows[j][i + 1], D = rows[j + 1][i + 1], E = rows[j + 1][i];
      const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2];
      const vx = D[0] - A[0], vy = D[1] - A[1], vz = D[2] - A[2];
      const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const r = typeof ref === 'function' ? ref(j, i) : ref;
      if (dot(n, r) >= 0) idx.push(a, b, d, a, d, c);
      else idx.push(a, d, b, a, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g.toNonIndexed();
}
const ccw = (prof) => {
  let a = 0;
  for (let i = 0; i < prof.length; i++) {
    const [x0, y0] = prof[i];
    const [x1, y1] = prof[(i + 1) % prof.length];
    a += x0 * y1 - x1 * y0;
  }
  return a < 0 ? prof.slice().reverse() : prof;
};
/**
 * Solid of revolution about z from a closed (r, z) profile, optionally only the sector phi0..phi1 (the two cut faces
 * are then added, so a half-lathe is still watertight). The profile's corners are creased; smooth: true instead
 * averages the normals along the profile for curved walls.
 */
function latheZ(profile, seg = 64, phi0 = 0, phi1 = TAU, smooth = false, open = false) {
  const prof = open ? profile : ccw(profile);
  const n = prof.length;
  const m = open ? n - 1 : n;
  const P = (r, z, phi) => [r * Math.cos(phi), r * Math.sin(phi), z];
  const N = (nr, nz, phi) => [nr * Math.cos(phi), nr * Math.sin(phi), nz];
  const pos = [];
  const nor = [];
  const en = [];
  for (let j = 0; j < n; j++) {
    const [r0, z0] = prof[j];
    const [r1, z1] = prof[(j + 1) % (open ? n - 1 : n)];
    const l = Math.hypot(r1 - r0, z1 - z0) || 1;
    en.push([(z1 - z0) / l, -(r1 - r0) / l]); // outward normal of this edge in the (r, z) plane
  }
  const vn = (j) => {
    if (!smooth) return en[j];
    const a = en[open ? Math.max(0, j - 1) : (j - 1 + n) % n];
    const b = en[open ? Math.min(n - 2, j) : j];
    const l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
    return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
  };
  for (let i = 0; i < seg; i++) {
    const a = phi0 + ((phi1 - phi0) * i) / seg;
    const b = phi0 + ((phi1 - phi0) * (i + 1)) / seg;
    for (let j = 0; j < m; j++) {
      const j1 = (j + 1) % n;
      const [r0, z0] = prof[j];
      const [r1, z1] = prof[j1];
      if (r0 < 1e-9 && r1 < 1e-9) continue;
      const n0 = vn(j);
      const n1 = vn(j1);
      const A = P(r0, z0, a), B = P(r1, z1, a), C = P(r1, z1, b), D = P(r0, z0, b);
      const nA = N(n0[0], n0[1], a), nB = N(n1[0], n1[1], a), nC = N(n1[0], n1[1], b), nD = N(n0[0], n0[1], b);
      const t = [];
      if (r0 < 1e-9) t.push([A, nA], [B, nB], [C, nC]);
      else if (r1 < 1e-9) t.push([A, nA], [B, nB], [D, nD]);
      else t.push([A, nA], [B, nB], [C, nC], [A, nA], [C, nC], [D, nD]);
      const ref = N(en[j][0], en[j][1], a);
      const ux = t[1][0][0] - t[0][0][0], uy = t[1][0][1] - t[0][0][1], uz = t[1][0][2] - t[0][0][2];
      const vx = t[2][0][0] - t[0][0][0], vy = t[2][0][1] - t[0][0][1], vz = t[2][0][2] - t[0][0][2];
      const flip = (uy * vz - uz * vy) * ref[0] + (uz * vx - ux * vz) * ref[1] + (ux * vy - uy * vx) * ref[2] < 0;
      if (flip) for (let k = 0; k < t.length; k += 3) t.splice(k, 3, t[k], t[k + 2], t[k + 1]);
      for (const [p, nn] of t) {
        pos.push(p[0], p[1], p[2]);
        nor.push(nn[0], nn[1], nn[2]);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  if (phi1 - phi0 < TAU - 1e-6) {
    // a half-lathe: close it with the profile as a flat polygon at each end
    const gb = new GB();
    const tris = THREE.ShapeUtils.triangulateShape(prof.map(([r, z]) => new THREE.Vector2(r, z)), []);
    for (const [phi, s] of [[phi0, -1], [phi1, 1]]) {
      const ref = [-Math.sin(phi) * s, Math.cos(phi) * s, 0];
      for (const [a, b, c] of tris) gb.tri(P(prof[a][0], prof[a][1], phi), P(prof[b][0], prof[b][1], phi), P(prof[c][0], prof[c][1], phi), ref);
    }
    return mergeGeometries([g, gb.geo()]);
  }
  return g;
}
/** A ring (washer) about z: r0..r1, z0..z1. */
const ringZ = (r0, r1, z0, z1, seg = 64) => latheZ([[r0, z0], [r1, z0], [r1, z1], [r0, z1]], seg);
/** A cylinder about z from z0 to z1 (radius r1 at z1). */
function cylZ(r, z0, z1, seg = 48, r1 = r) {
  const g = new THREE.CylinderGeometry(r1, r, z1 - z0, seg);
  g.rotateX(Math.PI / 2);
  g.translate(0, 0, (z0 + z1) / 2);
  return g;
}
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
/** A box standing at radius r from the z axis, turned to face outward at angle a. */
const radialBox = (w, h, d, r, a, z) => new THREE.BoxGeometry(w, h, d).translate(0, r, z).rotateZ(a);
/** Flat disc with holes, extruded along z, centred on z. */
function discZ(r, width, holes = [], z = 0) {
  const sh = new THREE.Shape();
  sh.absarc(0, 0, r, 0, TAU, false);
  for (const [hx, hy, hr] of holes) {
    const h = new THREE.Path();
    h.absarc(hx, hy, hr, 0, TAU, true);
    sh.holes.push(h);
  }
  const g = new THREE.ExtrudeGeometry(sh, {depth: width, bevelEnabled: false, curveSegments: 40});
  g.translate(0, 0, z - width / 2);
  g.deleteAttribute('uv');
  return g;
}
/** Spur or helical gear about z, tooth 0 on +x. internal: a ring gear with its rim at radius `rim`. */
function gearGeo(Z, m, width, o = {}) {
  const {internal = false, rim = 0, bore = 0, helix = 0, steps = 1} = o;
  const pts = (internal ? ringOutline(Z, m) : gearOutline(Z, m)).map(([x, y]) => new THREE.Vector2(x, y));
  let sh;
  if (internal) {
    sh = new THREE.Shape();
    sh.absarc(0, 0, rim, 0, TAU, false);
    sh.holes.push(new THREE.Path(pts));
  } else {
    sh = new THREE.Shape(pts);
    if (bore) {
      const h = new THREE.Path();
      h.absarc(0, 0, bore, 0, TAU, true);
      sh.holes.push(h);
    }
  }
  const g = new THREE.ExtrudeGeometry(sh, {depth: width, bevelEnabled: false, steps, curveSegments: 48});
  g.translate(0, 0, -width / 2);
  if (helix) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = (p.getZ(i) / width) * helix;
      const x = p.getX(i);
      const y = p.getY(i);
      p.setXY(i, x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a));
    }
  }
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}
/** Gear about y instead of z (yaw and pitch drives): tooth 0 on +x, 2D angle a → direction (cos a, 0, −sin a). */
const gearY = (Z, m, width, o) => gearGeo(Z, m, width, o).rotateX(-Math.PI / 2);

// ---------------------------------------------------------------- the cover's cross-section
const coverSec = (z) => {
  const k = smoother((-3.4 - z) / 2.0); // the tail tapers
  const a = 1.85 - 0.38 * k;
  const top = 1.75 - 0.28 * k;
  const rc = 0.5 - 0.08 * k;
  const pts = [[a, L.ySplit]];
  for (let i = 0; i <= 10; i++) {
    const t = (i / 10) * (Math.PI / 2);
    pts.push([a - rc + rc * Math.cos(t), top - rc + rc * Math.sin(t)]);
  }
  for (let i = 0; i <= 10; i++) {
    const t = Math.PI / 2 + (i / 10) * (Math.PI / 2);
    pts.push([-(a - rc) + rc * Math.cos(t), top - rc + rc * Math.sin(t)]);
  }
  pts.push([-a, L.ySplit]);
  return pts;
};
/** Offset an open polyline to its left by d (the inside of the cover, travelling right-bottom → top → left-bottom). */
function offsetLeft(pts, d) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] - ((b[1] - a[1]) / l) * d, p[1] + ((b[0] - a[0]) / l) * d];
  });
}
/** Thin-walled shell lofted along z from the cover's section: outer skin, inner skin, lower rims and end caps. */
function shellLoft(zs) {
  const O = zs.map((z) => coverSec(z).map(([x, y]) => [x, y, z]));
  const I = zs.map((z) => offsetLeft(coverSec(z), L.wall).map(([x, y]) => [x, y, z]));
  const N = O[0].length;
  const gb = new GB();
  for (let j = 0; j < zs.length - 1; j++) {
    gb.quad(O[j][0], O[j + 1][0], I[j + 1][0], I[j][0], [0, -1, 0]);
    gb.quad(O[j][N - 1], O[j + 1][N - 1], I[j + 1][N - 1], I[j][N - 1], [0, -1, 0]);
  }
  for (const [j, ref] of [[0, [0, 0, 1]], [zs.length - 1, [0, 0, -1]]])
    gb.poly([...O[j].map((p) => [p[0], p[1]]), ...[...I[j]].reverse().map((p) => [p[0], p[1]])], zs[j], ref);
  return {
    outer: gridGeo(O, (j, i) => [O[j][i][0], O[j][i][1] - 0.2, 0]),
    inner: mergeGeometries([gridGeo(I, (j, i) => [-I[j][i][0], 0.2 - I[j][i][1], 0]), gb.geo()]),
  };
}
/**
 * A thin shell from a grid of outer and inner points with holes: cells where keep(u, v) is false are left out and
 * walled, so the result is still watertight. u runs around (closed), v along.
 */
function gridShell(nu, nv, outer, inner, keep) {
  const gb = new GB();
  const go = new GB();
  const k = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) k.push(keep((i + 0.5) / nu, (j + 0.5) / nv));
  const on = (i, j) => i >= 0 && i < nu && j >= 0 && j < nv && k[j * nu + i];
  const O = (i, j) => outer((((i % nu) + nu) % nu) / nu, j / nv);
  const I = (i, j) => inner((((i % nu) + nu) % nu) / nu, j / nv);
  const mid = (a, b, c, d) => [(a[0] + b[0] + c[0] + d[0]) / 4, (a[1] + b[1] + c[1] + d[1]) / 4, (a[2] + b[2] + c[2] + d[2]) / 4];
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      if (!on(i, j)) continue;
      const c = mid(O(i, j), O(i + 1, j), O(i + 1, j + 1), O(i, j + 1));
      go.quad(O(i, j), O(i + 1, j), O(i + 1, j + 1), O(i, j + 1), [c[0], c[1], 0]);
      gb.quad(I(i, j), I(i + 1, j), I(i + 1, j + 1), I(i, j + 1), [-c[0], -c[1], 0]);
      // every edge with no cell behind it gets a wall between the skins
      for (const [a0, b0, a1, b1, ni, nj] of [[i, j, i + 1, j, i, j - 1], [i + 1, j, i + 1, j + 1, i + 1, j], [i + 1, j + 1, i, j + 1, i, j + 1], [i, j + 1, i, j, i - 1, j]]) {
        if (on(ni, nj)) continue;
        const w = mid(O(a0, b0), O(a1, b1), I(a1, b1), I(a0, b0));
        gb.quad(O(a0, b0), O(a1, b1), I(a1, b1), I(a0, b0), [w[0] - c[0], w[1] - c[1], w[2] - c[2]]);
      }
    }
  return {outer: go.geo(), inner: gb.geo()};
}

// ---------------------------------------------------------------- blade
/** NACA 44xx half-thickness and camber at chord fraction x. */
const naca = (x, t) => 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
const camber = (x) => (x < 0.4 ? (0.04 / 0.16) * (0.8 * x - x * x) : (0.04 / 0.36) * (0.2 + 0.8 * x - x * x));
const BLADE_N = 30;
/**
 * One section of the V90's 44 m blade at radius r (metres from the rotor axis): [x, y, z] points, pitch axis on the
 * y axis, leading edge toward −x, suction side +z. Ø2.3 cylindrical root to r = 2.2, then the aerofoil grows to its
 * 4.2 m maximum chord at r = 12 and tapers to 0.35 m at the 45 m tip; 13.5° of twist at the root, 0 at the tip.
 */
function bladeSection(r) {
  const R0 = L.bladeR0;
  const R1 = L.bladeTip;
  const u = (r - R0) / (R1 - R0);
  const rC = 12; // station of the maximum chord
  let chord, thick, k;
  if (r <= 2.2) {
    chord = 2 * R0;
    thick = 1;
    k = 0;
  } else if (r < rC) {
    const s = (r - 2.2) / (rC - 2.2);
    chord = lerp(2.5, 4.2, smoother(s));
    thick = lerp(0.6, 0.22, s);
    k = smoother((r - 2.2) / 3.8);
  } else {
    const s = (r - rC) / (R1 - rC);
    chord = lerp(4.2, 0.35, Math.pow(s, 0.88));
    thick = lerp(0.22, 0.16, s);
    k = 1;
  }
  const tw = 13.5 * D2R * Math.pow(1 - u, 1.7); // twist, root to tip
  const pts = [];
  for (let i = 0; i <= BLADE_N; i++) {
    const s = (i % BLADE_N) / BLADE_N;
    const xc = 0.5 * (1 + Math.cos(TAU * s));
    const up = s < 0.5 ? 1 : -1;
    const yt = naca(xc, thick) * chord;
    const yc = thick < 1 ? camber(xc) * chord : 0;
    const ax = (xc - 0.3) * chord;
    const az = yc + up * yt;
    const cx = R0 * Math.cos(TAU * s);
    const cz = R0 * Math.sin(TAU * s);
    const x = lerp(cx, ax, k);
    const z = lerp(cz, az, k);
    // twist about the pitch axis: the leading edge (−x) swings toward +z
    pts.push([x * Math.cos(tw) + z * Math.sin(tw), r, -x * Math.sin(tw) + z * Math.cos(tw)]);
  }
  return pts;
}
function bladeGeo() {
  // dense at the root and the tip, where the section changes fastest
  const rs = [1.15, 1.6, 2.2, 2.7, 3.3, 4.0, 4.8, 5.8, 7.0, 8.4, 10.0, 12, 14, 16.5, 19, 22, 25, 28, 31, 34, 37, 40, 42, 43.6, 44.6, 45];
  const rows = rs.map(bladeSection);
  const gb = new GB();
  for (const [row, ref] of [[rows[0], [0, -1, 0]], [rows[rows.length - 1], [0, 1, 0]]]) {
    const c = [0, row[0][1], 0];
    for (let i = 1; i < row.length - 1; i++) gb.tri(c, row[i], row[i + 1], ref);
  }
  return mergeGeometries([gridGeo(rows, (j) => [rows[j][0][0] - 0.2, 0, rows[j][0][2]]), gb.geo()]);
}

export function buildTurbine() {
  const root = new THREE.Group();
  root.position.y = L.hubY; // the nacelle frame's origin sits on the shaft axis, hubY above the floor
  const nacelle = new THREE.Group();
  root.add(nacelle);
  const std = (color, roughness, metalness, extra = {}) => new THREE.MeshStandardMaterial({color, roughness, metalness, envMapIntensity: 0.55, ...extra});
  const phys = (color, roughness, extra = {}) => new THREE.MeshPhysicalMaterial({color, roughness, metalness: 0, clearcoat: 0.3, clearcoatRoughness: 0.45, envMapIntensity: 0.5, ...extra});
  const ACC = '#d4501a';
  const M = {
    // casings: fade to glass and are cut by the section plane
    shell: phys('#cbc7bf', 0.5),
    shellIn: std('#8c8f94', 0.72, 0),
    spinner: phys('#d0ccc4', 0.48),
    spinnerIn: std('#7f8287', 0.7, 0),
    gbCase: std('#8b8e91', 0.6, 0.25),
    genCase: std('#76818a', 0.55, 0.25),
    brgCase: std('#7c7f83', 0.62, 0.3),
    guard: std('#9b9ea2', 0.6, 0.2),
    lam: std('#59606a', 0.5, 0.75),
    // cut by the section plane only
    ringGear: std('#6b6f75', 0.42, 0.9),
    bulk: std('#7e8286', 0.6, 0.3),
    louvre: std('#4a4d52', 0.6, 0.3),
    cooler: phys('#c2c0ba', 0.55),
    // never cut
    cast: std('#4b4e53', 0.66, 0.35),
    tower: phys('#c6c6c1', 0.55, {clearcoat: 0.2}),
    plinth: std('#b7babf', 0.8, 0),
    steel: std('#c6c9cd', 0.28, 1),
    steelDark: std('#868a8f', 0.38, 1),
    bronze: std('#b08a55', 0.4, 0.9),
    planet: std('#b4b7bc', 0.3, 1, {emissive: ACC, emissiveIntensity: 0}),
    sun: std('#e2e3e5', 0.24, 1),
    bigGear: std('#a7abb1', 0.36, 1),
    pinion: std('#d8dadd', 0.26, 1),
    hub: std('#9a9da2', 0.5, 0.6),
    blade: phys('#d2cfc8', 0.46, {clearcoat: 0.25}),
    pitchGear: std('#8f9297', 0.34, 1, {emissive: ACC, emissiveIntensity: 0}),
    copper: [0, 1, 2].map(() => std('#a8623a', 0.42, 0.9, {emissive: '#e08a3c', emissiveIntensity: 0.08})),
    rubber: std('#1b1c1e', 0.85, 0),
    brakeDisc: std('#acafb3', 0.32, 1),
    caliper: std('#5d6267', 0.5, 0.6),
    rotor: std('#6a6e74', 0.45, 0.85),
    fan: std('#c2c5c9', 0.4, 0.8),
  };
  const glassy = [M.shell, M.spinner, M.gbCase, M.genCase, M.brgCase, M.guard, M.lam];
  const glassyIn = [M.shellIn, M.spinnerIn];
  const clipOnly = [M.ringGear, M.bulk, M.louvre, M.cooler];
  const casingMeshes = [];
  const cutSolids = []; // watertight meshes that get a painted cut face

  const mergeFlat = (geos) =>
    mergeGeometries(
      geos.map((g) => {
        const n = g.index ? g.toNonIndexed() : g;
        if (n.attributes.uv) n.deleteAttribute('uv');
        return n;
      }),
    );
  const add = (parent, geo, mat, o = {}) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = o.shadow !== false;
    m.receiveShadow = true;
    parent.add(m);
    if (glassy.includes(mat) || glassyIn.includes(mat)) casingMeshes.push(m);
    if (o.cap) cutSolids.push(m);
    if (o.order) m.renderOrder = o.order;
    return m;
  };
  const grp = (parent, x = 0, y = 0, z = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };

  // ================================================================ tower and yaw bearing (fixed to the ground)
  const tower = grp(root);
  add(tower, new THREE.CylinderGeometry(L.towerR[0], L.towerR[1], L.towerTop - L.towerBot, 72, 1, true).translate(0, (L.towerTop + L.towerBot) / 2, 0), M.tower);
  add(tower, new THREE.CylinderGeometry(L.towerR[1] + 0.12, L.towerR[1] + 0.12, 0.16, 72).translate(0, L.towerBot + 0.08, 0), M.tower);
  add(tower, new THREE.CylinderGeometry(L.towerR[0] + 0.1, L.towerR[0] + 0.1, 0.08, 72).translate(0, L.towerTop + 0.04, 0), M.steelDark);
  add(tower, new THREE.CylinderGeometry(4.6, 4.6, 0.35, 72).translate(0, L.towerBot - 0.17, 0), M.plinth);
  add(tower, gearY(G.yawZ[0], G.yawM, 0.28, {bore: 1.2}).translate(0, -2.26, 0), M.steelDark);
  add(tower, new THREE.CylinderGeometry(1.35, 1.35, 0.14, 64).translate(0, -2.05, 0), M.steel);

  // ================================================================ bedplate, yaw guard, yaw drives
  const bed = grp(nacelle);
  {
    const sh = new THREE.Shape();
    const x0 = -1.7, x1 = 1.7, z0 = -5.0, z1 = 3.95, r = 0.3;
    sh.moveTo(x0 + r, -z0);
    sh.lineTo(x1 - r, -z0);
    sh.absarc(x1 - r, -z0 - r, r, Math.PI / 2, 0, true);
    sh.lineTo(x1, -z1 + r);
    sh.absarc(x1 - r, -z1 + r, r, 0, -Math.PI / 2, true);
    sh.lineTo(x0 + r, -z1);
    sh.absarc(x0 + r, -z1 + r, r, -Math.PI / 2, -Math.PI, true);
    sh.lineTo(x0, -z0 - r);
    sh.absarc(x0 + r, -z0 - r, r, Math.PI, Math.PI / 2, true);
    const g = new THREE.ExtrudeGeometry(sh, {depth: 0.38, bevelEnabled: false, curveSegments: 12});
    g.rotateX(-Math.PI / 2);
    g.translate(0, -1.98, 0);
    g.deleteAttribute('uv');
    add(bed, g, M.cast);
    for (const x of [-1.45, 1.45]) add(bed, box(0.12, 0.1, 8.2, x, -1.55, -0.5), M.cast);
  }
  const yawGuard = grp(nacelle);
  add(yawGuard, latheZ([[1.92, -2.46], [1.95, -2.46], [1.95, -1.98], [1.92, -1.98]], 72).rotateX(-Math.PI / 2), M.guard, {cap: true, order: 4});
  const yawPins = [];
  for (const deg of [22, 158, 202, 338]) {
    const a = deg * D2R;
    const g = grp(bed, G.yawA * Math.cos(a), 0, G.yawA * Math.sin(a));
    const pin = add(g, gearY(G.yawZ[1], G.yawM, 0.28).translate(0, -2.26, 0), M.steel);
    add(g, new THREE.CylinderGeometry(0.06, 0.06, 0.2, 16).translate(0, -2.04, 0), M.steel);
    add(g, box(0.44, 0.14, 0.44, 0, -2.05, 0), M.caliper);
    add(g, new THREE.CylinderGeometry(0.18, 0.18, 0.6, 28).translate(0, -1.3, 0), M.genCase);
    add(g, new THREE.CylinderGeometry(0.2, 0.2, 0.06, 28).translate(0, -0.98, 0), M.steelDark);
    yawPins.push({pin, a: -a});
  }

  // ================================================================ drivetrain
  const drive = grp(nacelle);
  const gb = L.gb;
  const ix = G.a2 * Math.cos(G.psi);
  const iy = G.a2 * Math.sin(G.psi);

  // ---- gearbox casing: a split lathe, lower half and lid
  const gbProf = [
    [gb.rOut, gb.z0], [gb.rOut, gb.z1], [0.95, gb.z1], [0.95, gb.z1 - 0.08], [gb.rIn, gb.z1 - 0.08],
    [gb.rIn, gb.z0 + 0.08], [0.17, gb.z0 + 0.08], [0.17, gb.z0],
  ];
  const gbLower = grp(drive);
  const gbLid = grp(drive);
  add(gbLower, latheZ(gbProf, 48, Math.PI, TAU), M.gbCase, {cap: true, order: 5});
  add(gbLid, latheZ(gbProf, 48, 0, Math.PI), M.gbCase, {cap: true, order: 5});
  add(gbLower, box(2.4, 0.19, 3.7, 0, -1.505, 0.55), M.gbCase);
  // bearing bulkheads between the stages (bored for the shafts)
  add(gbLower, discZ(gb.rIn, gb.A[1] - gb.A[0], [[0, 0, 0.16], [ix, iy, 0.11]], (gb.A[0] + gb.A[1]) / 2), M.bulk, {cap: true});
  add(gbLower, discZ(gb.rIn, gb.B[1] - gb.B[0], [[0, 0, 0.16], [ix, iy, 0.11]], (gb.B[0] + gb.B[1]) / 2), M.bulk, {cap: true});
  // the fixed ring gear, half a tooth off so three planets mesh at once
  add(gbLower, gearGeo(V.gear.ring, G.m1, gb.ringZ[1] - gb.ringZ[0], {internal: true, rim: gb.rIn}).translate(0, 0, (gb.ringZ[0] + gb.ringZ[1]) / 2), M.ringGear, {cap: true}).rotation.z = G.ringPhase;

  // ---- planetary stage: carrier, planets, sun, sun shaft, stage-2 wheel
  const planetStage = grp(drive);
  const carrier = grp(planetStage);
  add(carrier, discZ(0.86, 0.16, [], 2.38), M.steelDark);
  add(carrier, discZ(0.86, 0.12, [[0, 0, 0.15]], 1.36), M.steelDark);
  const planets = [];
  for (let i = 0; i < 3; i++) {
    const a = (i * TAU) / 3;
    const px = G.a1 * Math.cos(a);
    const py = G.a1 * Math.sin(a);
    add(carrier, cylZ(0.09, 1.3, 2.46, 20).translate(px, py, 0), M.steel);
    add(carrier, radialBox(0.16, 0.12, 0.88, 0.78, a + TAU / 6, 1.86), M.steelDark);
    const pg = grp(carrier, px, py, 0);
    add(pg, gearGeo(V.gear.planet, G.m1, gb.planetZ[1] - gb.planetZ[0], {bore: 0.11}).translate(0, 0, (gb.planetZ[0] + gb.planetZ[1]) / 2), M.planet);
    add(pg, ringZ(0.09, 0.13, 1.58, 2.22, 24), M.bronze);
    planets.push(pg);
  }
  const sunShaft = grp(planetStage);
  add(sunShaft, gearGeo(V.gear.sun, G.m1, 0.64, {bore: 0.1}).translate(0, 0, 1.9), M.sun);
  add(sunShaft, cylZ(0.12, 0.15, 1.9, 32), M.steel);
  {
    const w = gb.s2Z[1] - gb.s2Z[0];
    const zc = (gb.s2Z[0] + gb.s2Z[1]) / 2;
    const rp = (G.m2 * V.gear.s2[0]) / 2;
    const holes = [];
    for (let i = 0; i < 6; i++) holes.push([0.33 * Math.cos((i * TAU) / 6), 0.33 * Math.sin((i * TAU) / 6), 0.085]);
    add(sunShaft, gearGeo(V.gear.s2[0], G.m2, w, {bore: rp - 0.07, helix: (Math.tan(G.helix) * w) / rp, steps: 8}).translate(0, 0, zc), M.bigGear);
    add(sunShaft, discZ(rp - 0.06, w * 0.4, holes, zc), M.bigGear);
    add(sunShaft, cylZ(0.19, zc - w * 0.62, zc + w * 0.62, 32), M.steel);
  }

  // ---- intermediate shaft: stage-2 pinion and stage-3 wheel
  const inter = grp(drive, ix, iy, 0);
  const interRot = grp(inter);
  {
    const w2 = gb.s2Z[1] - gb.s2Z[0];
    const z2 = (gb.s2Z[0] + gb.s2Z[1]) / 2;
    const rp2 = (G.m2 * V.gear.s2[1]) / 2;
    add(interRot, gearGeo(V.gear.s2[1], G.m2, w2, {helix: (-Math.tan(G.helix) * w2) / rp2, steps: 10}).translate(0, 0, z2), M.pinion);
    const w3 = gb.s3Z[1] - gb.s3Z[0];
    const z3 = (gb.s3Z[0] + gb.s3Z[1]) / 2;
    const rp3 = (G.m3 * V.gear.s3[0]) / 2;
    const holes = [];
    for (let i = 0; i < 6; i++) holes.push([0.31 * Math.cos((i * TAU) / 6), 0.31 * Math.sin((i * TAU) / 6), 0.08]);
    add(interRot, gearGeo(V.gear.s3[0], G.m3, w3, {bore: rp3 - 0.06, helix: (Math.tan(G.helix) * w3) / rp3, steps: 8}).translate(0, 0, z3), M.bigGear);
    add(interRot, discZ(rp3 - 0.05, w3 * 0.4, holes, z3), M.bigGear);
    add(interRot, cylZ(0.16, z3 - w3 * 0.62, z3 + w3 * 0.62, 28), M.steel);
    add(interRot, cylZ(0.085, gb.B[0], gb.A[1], 24), M.steel);
  }

  // ---- high-speed shaft: stage-3 pinion, brake disc, coupling
  const hs = grp(drive);
  const hsRot = grp(hs);
  {
    const w3 = gb.s3Z[1] - gb.s3Z[0];
    const z3 = (gb.s3Z[0] + gb.s3Z[1]) / 2;
    const rp3 = (G.m3 * V.gear.s3[1]) / 2;
    add(hsRot, gearGeo(V.gear.s3[1], G.m3, w3, {helix: (-Math.tan(G.helix) * w3) / rp3, steps: 10}).translate(0, 0, z3), M.pinion);
    add(hsRot, cylZ(0.075, -2.5, gb.B[1], 24), M.steel);
    // ventilated brake disc: two plates with vanes between them
    const holes = [];
    for (let i = 0; i < 12; i++) holes.push([0.37 * Math.cos((i * TAU) / 12), 0.37 * Math.sin((i * TAU) / 12), 0.065]);
    add(hsRot, discZ(0.55, 0.05, holes, L.brakeZ - 0.03), M.brakeDisc);
    add(hsRot, discZ(0.55, 0.05, holes, L.brakeZ + 0.03), M.brakeDisc);
    {
      const vanes = [];
      for (let i = 0; i < 24; i++) vanes.push(radialBox(0.2, 0.02, 0.05, 0.44, ((i + 0.5) * TAU) / 24, L.brakeZ));
      add(hsRot, mergeFlat(vanes), M.steelDark, {shadow: false});
    }
    add(hsRot, cylZ(0.17, L.brakeZ - 0.12, L.brakeZ + 0.12, 28), M.steel);
    // flexible coupling
    add(hsRot, cylZ(0.2, -2.2, -2.05, 28), M.steel);
    add(hsRot, cylZ(0.26, -2.28, -2.2, 36), M.rubber);
    add(hsRot, cylZ(0.2, -2.35, -2.28, 28), M.steel);
    {
      const bolts = [];
      for (let i = 0; i < 8; i++) {
        const a = (i * TAU) / 8;
        bolts.push(cylZ(0.025, -2.37, -2.03, 10).translate(0.15 * Math.cos(a), 0.15 * Math.sin(a), 0));
      }
      add(hsRot, mergeFlat(bolts), M.steelDark, {shadow: false});
    }
  }
  // brake calipers and their bracket (do not turn)
  {
    const br = grp(hs);
    add(br, box(0.08, 2.2, 0.3, -0.74, -0.5, L.brakeZ), M.caliper);
    for (const s of [1, -1]) {
      add(br, box(0.6, 0.1, 0.26, -0.44, 0.47 * s, L.brakeZ), M.caliper);
      add(br, box(0.34, 0.22, 0.34, 0, 0.47 * s, L.brakeZ), M.caliper);
      add(br, new THREE.CylinderGeometry(0.085, 0.085, 0.3, 20).rotateZ(Math.PI / 2).translate(0.3, 0.47 * s, L.brakeZ), M.steelDark);
    }
  }

  // ---- generator: frame with stator, rotor, end shields, fan, cowl
  const gen = L.gen;
  const genFrame = grp(drive);
  add(genFrame, ringZ(1.07, gen.r, gen.z0, gen.z1, 72), M.genCase, {cap: true, order: 5});
  {
    const fins = [];
    for (let i = 0; i < 36; i++) {
      const d = Math.abs((((i * 10) / D2R + 180) % 360) - 180);
      if (d < 22 || d > 158) continue; // the terminal box on top, the feet below
      fins.push(radialBox(0.03, 0.12, 2.0, 1.21, i * (TAU / 36), -3.75));
    }
    add(genFrame, mergeFlat(fins), M.genCase, {shadow: false});
  }
  add(genFrame, box(0.72, 0.34, 0.62, 0, 1.32, -3.75), M.genCase, {cap: true, order: 5});
  for (const z of [-3.0, -4.5]) add(genFrame, box(2.0, 0.45, 0.3, 0, -1.375, z), M.genCase);
  // stator core and its slots
  add(genFrame, ringZ(0.62, 1.07, -4.45, -3.05, 72), M.lam, {cap: true, order: 5});
  // stator bars + 36×2 end windings merged per phase (108 meshes → 3)
  {
    const phases = [[], [], []];
    for (let i = 0; i < 36; i++) phases[i % 3].push(radialBox(0.035, 0.02, 1.4, 0.612, (i * TAU) / 36, -3.75));
    for (const z of [-2.93, -4.57])
      for (let i = 0; i < 36; i++) {
        phases[i % 3].push(new THREE.SphereGeometry(0.15, 12, 8).scale(1.25, 0.92, 1.1).translate(0, 0.8, z).rotateZ((i * TAU) / 36));
      }
    for (let p = 0; p < 3; p++) add(genFrame, mergeFlat(phases[p]), M.copper[p], {shadow: false});
  }
  const genDE = grp(drive);
  add(genDE, latheZ([[0.12, -2.6], [gen.r, -2.6], [gen.r, -2.5], [0.27, -2.5], [0.27, -2.38], [0.12, -2.38]], 72), M.genCase, {cap: true, order: 5});
  const genNDE = grp(drive);
  add(genNDE, latheZ([[0.12, -5.05], [gen.r, -5.05], [gen.r, -4.9], [0.27, -4.9], [0.27, -4.84], [0.12, -4.84]], 72), M.genCase, {cap: true, order: 5});
  const genRotor = grp(drive);
  const rotorRot = grp(genRotor);
  add(rotorRot, cylZ(0.58, -4.4, -3.1, 64), M.rotor);
  {
    const bars = [];
    for (let i = 0; i < 28; i++) bars.push(radialBox(0.03, 0.02, 1.3, 0.585, (i * TAU) / 28, -3.75));
    add(rotorRot, mergeFlat(bars), M.steel, {shadow: false});
  }
  for (const z of [-3.1, -4.4]) add(rotorRot, ringZ(0.3, 0.6, z - 0.04, z + 0.04, 48), M.steel, {shadow: false});
  add(rotorRot, cylZ(0.105, -4.98, -2.45, 28), M.steel, {shadow: false});
  for (let i = 0; i < 3; i++) add(rotorRot, ringZ(0.13, 0.2, -4.58 - i * 0.11, -4.52 - i * 0.11, 40), M.copper[i], {shadow: false});
  const fan = grp(drive);
  const fanRot = grp(fan);
  add(fanRot, discZ(0.98, 0.025, [], -5.14), M.fan, {shadow: false});
  add(fanRot, cylZ(0.2, -5.2, -5.07, 28), M.steel, {shadow: false});
  {
    const fBlades = [];
    for (let i = 0; i < 12; i++) fBlades.push(radialBox(0.72, 0.02, 0.2, 0.6, (i * TAU) / 12, -5.14));
    add(fanRot, mergeFlat(fBlades), M.fan, {shadow: false});
  }
  const cowl = grp(drive);
  add(cowl, latheZ([[1.17, -5.32], [1.21, -5.32], [1.21, -4.95], [1.17, -4.95]], 72), M.genCase, {cap: true, order: 5});
  add(cowl, ringZ(0.4, 1.17, -5.32, -5.28, 72), M.genCase, {cap: true, order: 5});
  {
    const struts = [];
    for (let i = 0; i < 8; i++) struts.push(radialBox(0.06, 0.42, 0.04, 0.6, (i * TAU) / 8, -5.3));
    add(cowl, mergeFlat(struts), M.genCase, {shadow: false});
  }
  add(cowl, cylZ(0.42, -5.33, -5.27, 40), M.genCase, {cap: true, order: 5});

  // ---- main bearing: housing on a pedestal, rings, two rows of rollers
  const mainBearing = grp(drive);
  add(mainBearing, ringZ(0.62, 0.74, L.brgZ[0], L.brgZ[1], 64), M.brgCase, {cap: true, order: 5});
  add(mainBearing, box(1.4, 1.1, 0.6, 0, -1.05, 3.45), M.brgCase, {cap: true, order: 5});
  add(mainBearing, ringZ(0.54, 0.62, L.brgZ[0] + 0.02, L.brgZ[1] - 0.02, 64), M.steelDark, {shadow: false});
  add(mainBearing, ringZ(L.shaftR, 0.4, L.brgZ[0] + 0.02, L.brgZ[1] - 0.02, 64), M.steel, {shadow: false});
  const rollers = grp(mainBearing);
  add(rollers, ringZ(0.445, 0.495, 3.385, 3.515, 48), M.bronze, {shadow: false}); // the cage between the two rows
  {
    const rls = [];
    for (const z of [3.3, 3.6])
      for (let i = 0; i < 22; i++) {
        const a = (i * TAU) / 22;
        rls.push(cylZ(0.055, z - 0.07, z + 0.07, 12).translate(0.47 * Math.cos(a), 0.47 * Math.sin(a), 0));
      }
    add(rollers, mergeFlat(rls), M.steel, {shadow: false});
  }

  // ---- main shaft, hub, rotor
  const front = grp(drive);
  const shaft = grp(front);
  add(shaft, latheZ([[0, 2.46], [0.45, 2.46], [0.45, 2.6], [L.shaftR, 2.6], [L.shaftR, 4.15], [0.55, 4.15], [0.55, 4.55], [0, 4.55]], 48), M.steel);
  const rotor = grp(front, 0, 0, L.hubZ);
  // the cast hub: a body of revolution about the shaft axis; the three bearing bosses come with the arms
  add(rotor, latheZ([[0, -1.5], [1.0, -1.5], [1.32, -1.1], [L.hubR, -0.45], [L.hubR, 0.5], [1.22, 1.0], [0, 1.15]], 56, 0, TAU, true), M.hub);
  const nose = grp(rotor);
  {
    // the spinner: a Ø3.6 cone over the nose, opening behind the blade roots, a closed thin shell
    const RB = 1.8;
    const prof = [];
    for (let i = 0; i <= 40; i++) {
      const s = i / 40;
      prof.push([RB * Math.sqrt(Math.max(0, 1 - s ** 2.2)), 1.2 + 3.3 * s]);
    }
    const inner = prof.map(([r, z], i) => {
      const a = prof[Math.max(0, i - 1)];
      const b = prof[Math.min(40, i + 1)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [Math.max(0, r - ((b[1] - a[1]) / l) * 0.06), z + ((b[0] - a[0]) / l) * 0.06];
    });
    inner[40] = [0, prof[40][1] - 0.06];
    add(nose, latheZ(prof, 72, 0, TAU, true, true), M.spinner, {cap: true, order: 6});
    add(nose, mergeGeometries([latheZ(inner, 72, 0, TAU, true, true), ringZ(RB - 0.065, RB, 1.198, 1.202, 72)]), M.spinnerIn, {cap: true, order: 6});
  }
  const arms = [];
  const blades = [];
  for (let i = 0; i < 3; i++) {
    // each pitch axis stands L.pitchOff off the rotor axis, pointing outward; the group carries that offset
    const ang = Math.PI / 2 + (i * TAU) / 3;
    const arm = grp(rotor, L.pitchOff * Math.cos(ang), L.pitchOff * Math.sin(ang), 0);
    arm.rotation.z = (i * TAU) / 3;
    arms.push(arm);
    // fixed to the hub: the cast bearing boss, the bearing's outer ring, the pitch drive on the hub side
    add(arm, new THREE.CylinderGeometry(1.1, 1.2, 1.0, 48).translate(0, 0.5, 0), M.hub);
    add(arm, ringZ(1.12, 1.22, 1.0, 1.16, 56).rotateX(-Math.PI / 2), M.steelDark);
    add(arm, new THREE.CylinderGeometry(0.17, 0.17, 0.55, 24).translate(0, 0.62, G.pitchA), M.genCase);
    add(arm, box(0.36, 0.22, 0.36, 0, 0.95, G.pitchA), M.caliper);
    add(arm, box(0.26, 0.1, 0.42, 0, 0.6, 0.42), M.caliper);
    {
      const bolts = [];
      for (let k = 0; k < 24; k++) {
        const a = (k * TAU) / 24 + 0.26;
        bolts.push(new THREE.CylinderGeometry(0.045, 0.045, 0.07, 8).translate(1.06 * Math.cos(a), 1.2, 1.06 * Math.sin(a)).deleteAttribute('uv'));
      }
      add(arm, mergeGeometries(bolts), M.steel);
    }
    const pin = add(arm, gearY(G.pitchZ[1], G.pitchM, 0.16).translate(0, 1.08, G.pitchA), M.pitchGear);
    // moves with the blade: slides out along the radius, turns with the pitch
    const slide = grp(arm);
    const pitch = grp(slide);
    add(pitch, gearY(G.pitchZ[0], G.pitchM, 0.16, {bore: 0.95}).translate(0, 1.08, 0), M.pitchGear);
    add(pitch, ringZ(0.95, 1.0, 1.0, 1.16, 56).rotateX(-Math.PI / 2), M.steel);
    add(pitch, bladeGeo(), M.blade);
    const t = new THREE.TorusGeometry(1.15, 0.04, 8, 48).rotateX(Math.PI / 2).translate(0, 1.16, 0);
    t.deleteAttribute('uv');
    add(pitch, t, M.steelDark);
    blades.push({slide, pitch, pin});
  }

  // ================================================================ the nacelle cover
  const cover = grp(nacelle);
  const zs = [L.zF, 2.5, 0.5, -1.5, -3.4, -3.9, -4.4, -4.9, L.zR];
  {
    const sh = shellLoft(zs);
    add(cover, sh.outer, M.shell, {cap: true, order: 6});
    add(cover, sh.inner, M.shellIn, {cap: true, order: 6});
    // a dark gasket along the cover's lower edge: the contour between the cover and the bedplate
    const gb2 = new GB();
    for (let j = 0; j < zs.length - 1; j++)
      for (const sx of [1, -1]) {
        const a0 = 1.85 - 0.38 * smoother((-3.4 - zs[j]) / 2) + 0.012;
        const a1 = 1.85 - 0.38 * smoother((-3.4 - zs[j + 1]) / 2) + 0.012;
        gb2.quad([sx * a0, L.ySplit, zs[j]], [sx * a1, L.ySplit, zs[j + 1]], [sx * a1, L.ySplit + 0.09, zs[j + 1]], [sx * a0, L.ySplit + 0.09, zs[j]], [sx, 0, 0]);
      }
    add(cover, gb2.geo(), M.louvre);
  }
  {
    // front wall with a slot for the main shaft (open at the bottom, so the cover can lift off)
    const sh = new THREE.Shape(coverSec(L.zF).map(([x, y]) => new THREE.Vector2(x, y)));
    sh.lineTo(-0.95, L.ySplit);
    sh.lineTo(-0.95, 0);
    for (let i = 1; i <= 24; i++) {
      const t = Math.PI - (i / 24) * Math.PI;
      sh.lineTo(0.95 * Math.cos(t), 0.95 * Math.sin(t));
    }
    sh.lineTo(0.95, L.ySplit);
    sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, {depth: 0.06, bevelEnabled: false});
    g.translate(0, 0, L.zF - 0.06);
    g.deleteAttribute('uv');
    add(cover, g, M.shell, {cap: true, order: 6});
    // rear wall and its louvres
    const gr = new THREE.ExtrudeGeometry(new THREE.Shape(coverSec(L.zR).map(([x, y]) => new THREE.Vector2(x, y))), {depth: 0.06, bevelEnabled: false});
    gr.translate(0, 0, L.zR);
    gr.deleteAttribute('uv');
    add(cover, gr, M.shell, {cap: true, order: 6});
    const louvres = [];
    for (let i = 0; i < 8; i++) louvres.push(box(2.1, 0.05, 0.06, 0, -0.55 + i * 0.2, L.zR - 0.03));
    // roof cooler
    add(cover, box(2.3, 0.4, 1.7, 0, 1.95, -2.0), M.cooler);
    for (let i = 0; i < 16; i++) louvres.push(box(2.1, 0.06, 0.03, 0, 2.17, -2.75 + i * 0.1));
    // met mast
    louvres.push(new THREE.CylinderGeometry(0.035, 0.035, 0.76, 12).translate(0, 2.08, -4.0));
    louvres.push(box(1.0, 0.03, 0.03, 0, 2.44, -4.0));
    add(cover, mergeFlat(louvres), M.louvre, {shadow: false});
  }
  const cups = grp(cover, 0.45, 2.44, -4.0);
  add(cups, new THREE.CylinderGeometry(0.03, 0.03, 0.1, 12).translate(0, 0.06, 0), M.louvre);
  for (let i = 0; i < 3; i++) {
    const arm = grp(cups);
    arm.rotation.y = (i * TAU) / 3;
    add(arm, box(0.16, 0.012, 0.012, 0.09, 0.1, 0), M.louvre);
    const cup = new THREE.SphereGeometry(0.06, 14, 8, 0, Math.PI).rotateX(Math.PI / 2).translate(0.18, 0.1, 0);
    cup.deleteAttribute('uv');
    add(arm, cup, M.steelDark);
  }
  const vane = grp(cover, -0.45, 2.44, -4.0);
  add(vane, new THREE.CylinderGeometry(0.03, 0.03, 0.1, 12).translate(0, 0.06, 0), M.louvre);
  add(vane, box(0.012, 0.012, 0.4, 0, 0.1, -0.02), M.louvre);
  add(vane, box(0.012, 0.15, 0.16, 0, 0.12, -0.2), M.steelDark);
  add(vane, new THREE.ConeGeometry(0.03, 0.1, 12).rotateX(Math.PI / 2).translate(0, 0.1, 0.2), M.steelDark);

  // ================================================================ section cut: stencil twins and the cap plane
  // The plane is given in the nacelle's frame (keep x < cutX) and moved to world space every frame.
  const CLIP = new THREE.Plane(new V3(-1, 0, 0), 3);
  const inc = THREE.IncrementWrapStencilOp;
  const dec = THREE.DecrementWrapStencilOp;
  const helpers = [
    new THREE.MeshBasicMaterial({side: THREE.BackSide, colorWrite: false, depthWrite: false, depthTest: false, stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc, stencilFail: inc, stencilZFail: inc, stencilZPass: inc, clippingPlanes: [CLIP]}),
    new THREE.MeshBasicMaterial({side: THREE.FrontSide, colorWrite: false, depthWrite: false, depthTest: false, stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc, stencilFail: dec, stencilZFail: dec, stencilZPass: dec, clippingPlanes: [CLIP]}),
  ];
  for (const m of cutSolids)
    for (const mat of helpers) {
      const h = new THREE.Mesh(m.geometry, mat);
      h.renderOrder = 1;
      m.add(h);
    }
  const rep = THREE.ReplaceStencilOp;
  const cap = new THREE.Mesh(
    new THREE.PlaneGeometry(19, 6.4),
    new THREE.MeshStandardMaterial({color: '#3f4247', roughness: 0.62, metalness: 0, side: THREE.DoubleSide, stencilWrite: true, stencilRef: 0, stencilFunc: THREE.NotEqualStencilFunc, stencilFail: rep, stencilZFail: rep, stencilZPass: rep, envMapIntensity: 0.3}),
  );
  cap.rotation.y = Math.PI / 2;
  cap.position.set(3, 0.4, 3);
  cap.renderOrder = 1.1;
  cap.onAfterRender = (r) => r.clearStencil();
  nacelle.add(cap);
  for (const mat of [...helpers, cap.material]) mat.visible = false;
  for (const m of glassy) m.userData.r0 = m.roughness;
  const DARK = new THREE.Color('#2a2c30');
  M.pitchGear.userData.c0 = M.pitchGear.color.clone();
  M.planet.userData.c0 = M.planet.color.clone();
  let cutNow = false;
  let glassNow = 0;
  let coverNow = 1;
  /**
   * cutX: the section plane's x in the nacelle frame (3 = nothing cut, 0 = half the machine); glass: 1 solid … 0.14
   * see-through; cv: the nacelle cover's own opacity (the film takes it off for the gearbox and generator shots).
   */
  const setCut = (cutX, glass, cv = 1) => {
    const cut = cutX < 2.4;
    cap.position.x = cutX;
    if (cut !== cutNow) {
      cutNow = cut;
      for (const m of [...glassy, ...glassyIn, ...clipOnly]) {
        // the spinner is a thin moulded cover: slicing it only shows its dark underside, so it stays whole
        if (m === M.spinner || m === M.spinnerIn) continue;
        m.clippingPlanes = cut ? [CLIP] : null;
        m.needsUpdate = true;
      }
      for (const mat of [...helpers, cap.material]) mat.visible = cut;
    }
    const g = Math.round(glass * 100) / 100;
    const c = Math.round(cv * 100) / 100;
    if (g !== glassNow || c !== coverNow) {
      glassNow = g;
      coverNow = c;
      const see = g < 0.995;
      for (const m of glassy) {
        const isCover = m === M.shell;
        const o = isCover ? Math.min(g, c) : g;
        m.transparent = o < 0.995;
        m.opacity = o;
        m.depthWrite = o >= 0.995;
        m.roughness = see ? 0.1 : m.userData.r0;
        m.envMapIntensity = see ? 1.1 : 0.5;
        m.needsUpdate = true;
      }
      M.shellIn.transparent = Math.min(g, c) < 0.995;
      M.shellIn.opacity = Math.min(g, c);
      M.shellIn.depthWrite = Math.min(g, c) >= 0.995;
      cover.visible = c > 0.01;
      for (const m of casingMeshes) {
        const isCover = m.material === M.shell || m.material === M.shellIn;
        const o = isCover ? Math.min(g, c) : g;
        m.castShadow = o > 0.6;
        m.userData.vis = m.material === M.shellIn || m.material === M.spinnerIn ? o > 0.6 : true; // the linings go when their skin turns to glass
        m.visible = m.userData.vis;
      }
    }
  };

  // ================================================================ pose
  const lay = (e, a, d = 0.45) => smoother((e - a) / d);
  const update = (s) => {
    const e = s.explode ?? 0;
    const lid = s.lid ?? 0;
    const noseK = s.nose ?? 0;
    // the cover lifts and backs off; the rotor comes forward along the shaft, so no blade can pass close to it
    cover.position.y = 7.0 * lay(e, 0, 0.5);
    cover.position.z = -0.8 * lay(e, 0, 0.5);
    bed.position.y = 0.8 * lay(e, 0.2);
    drive.position.y = 1.3 * lay(e, 0.2);
    mainBearing.position.y = 1.1 * lay(e, 0.15);
    gbLid.position.y = 1.1 * lid + 0.4 * lay(e, 0.15);
    planetStage.position.z = 0.45 * lay(e, 0.4);
    inter.position.z = 0.15 * lay(e, 0.4);
    hs.position.z = -1.15 * lay(e, 0.4);
    genDE.position.z = -1.4 * lay(e, 0.45);
    genFrame.position.z = -1.75 * lay(e, 0.45);
    genRotor.position.z = -3.75 * lay(e, 0.5);
    genNDE.position.z = -4.25 * lay(e, 0.45);
    fan.position.z = -4.75 * lay(e, 0.45);
    cowl.position.z = -5.25 * lay(e, 0.45);
    front.position.z = 1.6 * lay(e, 0.35, 0.5);
    // the whole rotor (hub, nose, skirt, three blades) slides further forward: 6.3 units of axial daylight between
    // the blades and the lifted cover's front face, whatever the rotor angle (qa-geometry.mjs measures 6.25)
    rotor.position.z = L.hubZ + 3.0 * lay(e, 0.3, 0.55);
    nose.position.z = 2.6 * noseK + 0.8 * lay(e, 0.15);
    for (const b of blades) b.slide.position.y = 1.2 * lay(e, 0, 0.4);

    const th = s.theta ?? 0;
    const ga = gearAngles(th, G.psi);
    rotor.rotation.z = th;
    shaft.rotation.z = th;
    rollers.rotation.z = th / 2;
    carrier.rotation.z = ga.carrier;
    planets.forEach((p, i) => (p.rotation.z = ga.planets[i] - ga.carrier));
    sunShaft.rotation.z = ga.sun;
    interRot.rotation.z = ga.inter;
    hsRot.rotation.z = ga.hs;
    rotorRot.rotation.z = ga.hs;
    fanRot.rotation.z = ga.hs;

    const beta = s.pitch ?? 0;
    for (const b of blades) {
      b.pitch.rotation.y = beta;
      b.pin.rotation.y = meshAngle(beta, -Math.PI / 2, G.pitchZ[0], G.pitchZ[1]);
    }
    const yaw = s.yaw ?? 0;
    nacelle.rotation.y = yaw;
    for (const p of yawPins) p.pin.rotation.y = meshAngle(-yaw, p.a, G.yawZ[0], G.yawZ[1]);
    cups.rotation.y = s.cups ?? 0;
    vane.rotation.y = -yaw;

    const f = s.focus ?? {};
    // the part doing the work turns the accent colour: its steel darkens and the accent becomes its own light
    const fp = f.pitch ?? 0;
    const fg = f.gearbox ?? 0;
    M.pitchGear.emissiveIntensity = 0.55 * fp;
    M.pitchGear.color.lerpColors(M.pitchGear.userData.c0, DARK, fp);
    M.planet.emissiveIntensity = 0.55 * fg;
    M.planet.color.lerpColors(M.planet.userData.c0, DARK, fg);
    const pw = Math.min(1, Math.max(0, s.power ?? 0));
    const ph = s.phase ?? 0;
    M.copper.forEach((m, i) => (m.emissiveIntensity = Math.min(0.8, 0.02 + 0.2 * pw + 0.09 * pw * (0.5 + 0.5 * Math.cos(ph - (i * TAU) / 3)))));
    setCut(s.cutX ?? 3, s.glass ?? 1, s.cover ?? 1);
    root.updateMatrixWorld(true);
    CLIP.set(new V3(-1, 0, 0), s.cutX ?? 3).applyMatrix4(nacelle.matrixWorld);
  };

  // ================================================================ where the callouts point
  const v = new V3();
  const at = (g, x, y, z) => g.localToWorld(v.set(x, y, z)).toArray();
  const anchors = () => ({
    hub: at(rotor, 0, 0, 0.9),
    hubTop: at(rotor, 0, 1.25, 0.5),
    pitchDrive: at(arms[2], 0, 1.08, G.pitchA),
    pitchGear: at(arms[2], 0.55, 1.08, 0.95),
    bladeRoot: at(arms[1], 0, 2.4, 1.05),
    shaft: at(front, 0, 0.32, 3.95),
    bearing: at(mainBearing, 0, 0.74, 3.45),
    gearbox: at(gbLower, 0, 1.0, 2.3),
    ring: at(gbLower, 0, 1.15, 1.9),
    planet: at(planetStage, 0.62, 0.62, 1.9),
    sun: at(planetStage, 0, 0.26, 2.22),
    stage2: at(planetStage, -0.3, 0.5, 0.65),
    stage3: at(inter, 0, 0.55, -0.65),
    lid: at(gbLid, 0, 1.41, 0.6),
    brake: at(hs, 0, 0.55, L.brakeZ),
    coupling: at(hs, 0, 0.26, -2.2),
    generator: at(genFrame, 0, 1.15, -3.75),
    windings: at(genFrame, 0, 0.92, -2.9),
    rotorCore: at(genRotor, 0, 0.58, -3.75),
    slipRings: at(genRotor, 0, 0.2, -4.65),
    fan: at(fan, 0, 0.98, -5.14),
    yaw: at(nacelle, 0, -2.26, 1.5),
    yawDrive: at(bed, 1.47, -1.3, 0.6),
    cover: at(cover, 0, 1.75, 1.5),
    tower: at(nacelle, 0, -8, 1.6),
  });

  return {root, nacelle, update, anchors, M, L, setCut, CLIP, cap, casingMeshes, get cut() {
    return cutNow;
  }};
}
