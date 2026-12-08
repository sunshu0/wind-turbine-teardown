// The 10.0 MW offshore machine above the transition piece, built from code: Ø164 m three-bladed rotor on a pitched
// hub, an 18.5 m nacelle with a two-stage planetary medium-speed drivetrain and a medium-speed PMSG, a full-scale
// converter at the back, and an 84.5 m conical tower whose base is the 3.3 → 66 kV step-up deck.
//
// Frame: the nacelle frame (x right, y up, z toward the wind) with its origin where the shaft axis crosses the yaw
// axis. root sits at world Y = L.hubY, so any local y is (world Y − 105.0) and the tower hangs down to the
// transition-piece flange at L.tpTopY. Units are metres throughout: Ø164 rotor on 80 m blades, Ø3.8 roots, 18.5 ×
// 7.5 × 7.3 nacelle, Ø6.8 → Ø4.4 tower.
//
// update(state) poses everything; anchors() gives the world position of the parts the callouts name.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {G, TAU, D2R, V, gearAngles, gearOutline, ringOutline} from './aero.js';
import {L} from './layout.js';

const V3 = THREE.Vector3;
const smoother = (x) => {
  const u = Math.min(1, Math.max(0, x));
  return u * u * u * (u * (u * 6 - 15) + 10);
};
const lerp = (a, b, k) => a + (b - a) * k;
const c01 = (x) => Math.min(1, Math.max(0, x));
/** Angle of a pinion (Zb teeth) meshing with an external gear (Za teeth, angle a) at direction phi from it. */
const meshAngle = (a, phi, Za, Zb) => phi + Math.PI - Math.PI / Zb + ((phi - a) * Za) / Zb;

// ---------------------------------------------------------------- frame constants (all read off layout.js)
const N = L.nacelle;
const GBL = L.gb;
const GEN = L.gen;
const CONV = L.converter;
const TY0 = L.tpTopY - L.hubY; // tower base flange, local y
const TY1 = L.yawY - L.hubY; // tower top / yaw bearing
const TH = TY1 - TY0;
const TWR = (y) => lerp(L.towerRBot, L.towerRTop, (y - TY0) / TH);
const TWW = 0.13; // tower wall
const DKY0 = L.towerBaseDeckY - L.hubY; // step-up deck floor
const DKY1 = DKY0 + 7.0; // and its ceiling
const BRG = L.brgZ;
/** Blade-root pitch drive: a Ø4.0 ring gear bolted round the Ø3.8 root, 14-tooth pinion. */
const PITCH = {m: 0.0265, Z: [151, 14]};
PITCH.a = (PITCH.Z[0] + PITCH.Z[1]) * PITCH.m / 2;
/** Yaw bearing: internal ring gear in the tower top, 6 pinions inside it. */
const YAW = {m: 0.028, Z: [138, 14], n: 6};
YAW.a = (YAW.Z[0] - YAW.Z[1]) * YAW.m / 2;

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
  geo(col) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    if (col) {
      const c = [];
      for (let i = 0; i < this.p.length / 3; i++) c.push(col.r, col.g, col.b);
      g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    }
    g.computeVertexNormals();
    return g;
  }
}
/** Smooth-shaded grid from rows of points; ref (vector or fn(row, col)) fixes the winding. */
function gridGeo(rows, ref, colAt) {
  const R = rows.length;
  const C = rows[0].length;
  const pos = [];
  const col = [];
  const idx = [];
  for (let j = 0; j < R; j++)
    for (const p of rows[j]) {
      pos.push(p[0], p[1], p[2]);
      if (colAt) {
        const c = colAt(j);
        col.push(c.r, c.g, c.b);
      }
    }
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
  if (colAt) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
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
  const Nn = (nr, nz, phi) => [nr * Math.cos(phi), nr * Math.sin(phi), nz];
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
      const nA = Nn(n0[0], n0[1], a), nB = Nn(n1[0], n1[1], a), nC = Nn(n1[0], n1[1], b), nD = Nn(n0[0], n0[1], b);
      const t = [];
      if (r0 < 1e-9) t.push([A, nA], [B, nB], [C, nC]);
      else if (r1 < 1e-9) t.push([A, nA], [B, nB], [D, nD]);
      else t.push([A, nA], [B, nB], [C, nC], [A, nA], [C, nC], [D, nD]);
      const ref = Nn(en[j][0], en[j][1], a);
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
/** The same about y, so a (r, y) profile stands upright: tower, bushings, platforms. */
const latheY = (prof, seg = 64, p0 = 0, p1 = TAU, smooth = false, open = false) => latheZ(prof, seg, p0, p1, smooth, open).rotateX(-Math.PI / 2);
/** A ring (washer) about z: r0..r1, z0..z1. */
const ringZ = (r0, r1, z0, z1, seg = 64) => latheZ([[r0, z0], [r1, z0], [r1, z1], [r0, z1]], seg);
const ringY = (r0, r1, y0, y1, seg = 64) => ringZ(r0, r1, y0, y1, seg).rotateX(-Math.PI / 2);
/** A cylinder about z from z0 to z1 (radius r1 at z1). */
function cylZ(r, z0, z1, seg = 48, r1 = r) {
  const g = new THREE.CylinderGeometry(r1, r, z1 - z0, seg);
  g.rotateX(Math.PI / 2);
  g.translate(0, 0, (z0 + z1) / 2);
  return g;
}
function cylY(r, y0, y1, seg = 48, r1 = r) {
  return new THREE.CylinderGeometry(r1, r, y1 - y0, seg).translate(0, (y0 + y1) / 2, 0);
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
/** A horizontal plate (platform, flange, deck) at y, with optional holes as THREE.Path in (x, −z). */
function plateY(r, thick, holes = [], y = 0) {
  const sh = new THREE.Shape();
  sh.absarc(0, 0, r, 0, TAU, false);
  for (const h of holes) sh.holes.push(h);
  const g = new THREE.ExtrudeGeometry(sh, {depth: thick, bevelEnabled: false, curveSegments: 56});
  g.translate(0, 0, -thick / 2);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  g.deleteAttribute('uv');
  return g;
}
/** A hole for plateY, given in the world (x, z) the caller thinks in. */
const holeAt = (x, z, r) => {
  const p = new THREE.Path();
  p.absarc(x, -z, r, 0, TAU, true);
  return p;
};
/** A rounded rectangle in the x-z plane, centred, as a Shape in (x, −z). */
function roundRect(w, d, r) {
  const x = w / 2, y = d / 2;
  const sh = new THREE.Shape();
  sh.moveTo(-x + r, -y);
  sh.lineTo(x - r, -y);
  sh.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
  sh.lineTo(x, y - r);
  sh.absarc(x - r, y - r, r, 0, Math.PI / 2, false);
  sh.lineTo(-x + r, y);
  sh.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
  sh.lineTo(-x, -y + r);
  sh.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
  return sh;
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
/** Gear about y instead of z (pitch and yaw drives): tooth 0 on +x, 2D angle a → direction (cos a, 0, −sin a). */
const gearY = (Z, m, width, o) => gearGeo(Z, m, width, o).rotateX(-Math.PI / 2);

// ---------------------------------------------------------------- the nacelle cover's cross-section
const coverSec = (z) => {
  const k = smoother((-8.0 - z) / 3.0); // the tail tapers
  const a = N.halfW - 0.5 * k;
  const top = N.yTop - 0.45 * k;
  const rc = 0.55 - 0.1 * k;
  const pts = [[a, N.ySplit]];
  for (let i = 0; i <= 10; i++) {
    const t = (i / 10) * (Math.PI / 2);
    pts.push([a - rc + rc * Math.cos(t), top - rc + rc * Math.sin(t)]);
  }
  for (let i = 0; i <= 10; i++) {
    const t = Math.PI / 2 + (i / 10) * (Math.PI / 2);
    pts.push([-(a - rc) + rc * Math.cos(t), top - rc + rc * Math.sin(t)]);
  }
  pts.push([-a, N.ySplit]);
  return pts;
};
const topAt = (z) => coverSec(z).reduce((m, p) => Math.max(m, p[1]), -9);
const halfAt = (z) => coverSec(z).reduce((m, p) => Math.max(m, Math.abs(p[0])), 0);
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
  const I = zs.map((z) => offsetLeft(coverSec(z), N.wall).map(([x, y]) => [x, y, z]));
  const K = O[0].length;
  const gb = new GB();
  for (let j = 0; j < zs.length - 1; j++) {
    gb.quad(O[j][0], O[j + 1][0], I[j + 1][0], I[j][0], [0, -1, 0]);
    gb.quad(O[j][K - 1], O[j + 1][K - 1], I[j + 1][K - 1], I[j][K - 1], [0, -1, 0]);
  }
  for (const [j, ref] of [[0, [0, 0, 1]], [zs.length - 1, [0, 0, -1]]])
    gb.poly([...O[j].map((p) => [p[0], p[1]]), ...[...I[j]].reverse().map((p) => [p[0], p[1]])], zs[j], ref);
  return {
    outer: gridGeo(O, (j, i) => [O[j][i][0], O[j][i][1] - 0.2, 0]),
    inner: mergeGeometries([gridGeo(I, (j, i) => [-I[j][i][0], 0.2 - I[j][i][1], 0]), gb.geo()]),
  };
}

// ---------------------------------------------------------------- blade
/** NACA 44xx half-thickness and camber at chord fraction x. */
const naca = (x, t) => 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
const camber44 = (x) => (x < 0.4 ? (0.04 / 0.16) * (0.8 * x - x * x) : (0.04 / 0.36) * (0.2 + 0.8 * x - x * x));
const BLADE_N = 32;
const ROOT_Z = 2.0; // the root flange plane, along the pitch axis
const BTIP = L.bladeTip - L.pitchOff; // the tip in arm-local y: with the pitch axis 1.9 m off the rotor axis the rotor radius is exactly L.bladeTip
const MAXC = 5.0; // maximum chord
const CHORD_R = 19; // station of the maximum chord
/** Red/white aviation bands along the tip, in metres along the blade. */
const BANDS = [[BTIP - 8.0, BTIP - 5.7], [BTIP - 3.4, BTIP - 1.1]];
const bandEdge = (r) => BANDS.some(([a, b]) => Math.abs(r - a) < 1e-6 || Math.abs(r - b) < 1e-6);
const isRed = (r) => BANDS.some(([a, b]) => r > a + 1e-6 && r < b - 1e-6);
/**
 * One section of the 80 m blade at radius r: [x, y, z] points, pitch axis on y, leading edge toward −x, suction
 * side +z. Ø3.8 cylindrical root, the aerofoil opens out to its 5.0 m chord at r = 19 and tapers to 0.9 m at the
 * 82 m tip; 14° of twist at the root to 0 at the tip, with 1.1 m of prebend.
 */
function bladeSection(r) {
  const R1 = BTIP;
  const RB = ROOT_Z + 4.0;
  let chord, thick, k;
  if (r <= RB) {
    chord = 2 * L.bladeR0;
    thick = 1;
    k = 0;
  } else if (r < CHORD_R) {
    const s = (r - RB) / (CHORD_R - RB);
    chord = lerp(2 * L.bladeR0 * 0.94, MAXC, smoother(s));
    thick = lerp(0.6, 0.26, s);
    k = smoother((r - RB) / 5.5);
  } else {
    const s = (r - CHORD_R) / (R1 - CHORD_R);
    chord = lerp(MAXC, 0.9, Math.pow(s, 0.82));
    thick = lerp(0.26, 0.14, s);
    k = 1;
  }
  const u = (r - ROOT_Z) / (R1 - ROOT_Z);
  const tw = 14 * D2R * Math.pow(1 - u, 1.6);
  const pb = 1.1 * Math.pow(Math.max(0, (r - 30) / (R1 - 30)), 2); // prebend, upwind
  const pts = [];
  for (let i = 0; i <= BLADE_N; i++) {
    const s = (i % BLADE_N) / BLADE_N;
    const xc = 0.5 * (1 + Math.cos(TAU * s));
    const up = s < 0.5 ? 1 : -1;
    const yt = naca(xc, thick) * chord;
    const yc = thick < 0.99 ? camber44(xc) * chord : 0;
    const ax = (xc - 0.3) * chord;
    const az = yc + up * yt;
    const cx = L.bladeR0 * Math.cos(TAU * s);
    const cz = L.bladeR0 * Math.sin(TAU * s);
    const x = lerp(cx, ax, k);
    const z = lerp(cz, az, k);
    pts.push([x * Math.cos(tw) + z * Math.sin(tw), r, -x * Math.sin(tw) + z * Math.cos(tw) + pb]);
  }
  return pts;
}
/** The blade as one shell with the warning bands coloured in, root and tip capped. */
function bladeGeo(colBody, colTip) {
  const rs = [
    ROOT_Z, 2.6, 3.4, 4.4, 5.6, 6.6, 8.0, 10.0, 12.5, 15.0, 19.0, 23.0, 27.0, 31.0, 35.0, 39.0, 43.0, 47.0,
    51.0, 55.0, 59.0, 63.0, 66.0, 68.0, 70.0,
    BANDS[0][0], BANDS[0][0], 73.6, BANDS[0][1], BANDS[0][1], 75.6, BANDS[1][0], BANDS[1][0], 77.9, BANDS[1][1],
    BANDS[1][1], BTIP - 0.4, BTIP,
  ];
  const rows = rs.map(bladeSection);
  const gb = new GB();
  for (const [row, ref] of [[rows[0], [0, -1, 0]], [rows[rows.length - 1], [0, 1, 0]]]) {
    const c = [0, row[0][1], 0];
    for (let i = 1; i < row.length - 1; i++) gb.tri(c, row[i], row[i + 1], ref);
  }
  return mergeGeometries([
    gridGeo(rows, (j) => [rows[j][0][0] - 0.2, 0, rows[j][0][2]], (j) => (isRed(rs[j]) ? colTip : colBody)),
    gb.geo(colBody),
  ]);
}

// ---------------------------------------------------------------- the machine
export function buildTurbine(clipPlane) {
  const root = new THREE.Group();
  root.position.y = L.hubY;
  const nacelle = new THREE.Group(); // the part that yaws
  root.add(nacelle);

  const std = (color, roughness, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({color, roughness, metalness, envMapIntensity: 0.55, ...extra});
  const phys = (color, roughness, extra = {}) => new THREE.MeshPhysicalMaterial({color, roughness, metalness: 0, clearcoat: 0.32, clearcoatRoughness: 0.42, envMapIntensity: 0.6, ...extra});
  const ACC = '#d4501a';
  const M = {
    // outer shells: they fade to glass and are cut by the section plane
    shell: phys('#e6e3dc', 0.52),
    shellIn: std('#8a8e94', 0.74, 0.1),
    spinner: phys('#eae7e1', 0.47),
    spinnerIn: std('#7c8087', 0.72, 0.15),
    tower: phys('#dcd8d0', 0.55, {clearcoat: 0.18}),
    gbCase: std('#8b9198', 0.56, 0.3),
    genCase: std('#79838d', 0.55, 0.32),
    // cut by the section plane only
    ringGear: std('#767d86', 0.5, 0.9),
    bulk: std('#7d828a', 0.6, 0.3),
    louvre: std('#4a4e54', 0.62, 0.3),
    cooler: phys('#c3c1bb', 0.56),
    // never cut
    cast: std('#4c5055', 0.66, 0.32),
    steel: std('#c2c6cb', 0.45, 1),
    steelDark: std('#80868d', 0.5, 1),
    bronze: std('#a8825a', 0.52, 0.85),
    planet: std('#adb2b8', 0.45, 1, {emissive: ACC, emissiveIntensity: 0}),
    sun: std('#d5d8db', 0.45, 1),
    bigGear: std('#9aa0a7', 0.46, 1),
    pinion: std('#d8dadd', 0.45, 1),
    hub: std('#8e9297', 0.55, 0.55),
    blade: phys('#dedbd4', 0.5, {clearcoat: 0.2, vertexColors: true}),
    pitchGear: std('#8f9297', 0.46, 1, {emissive: ACC, emissiveIntensity: 0}),
    copper: [0, 1, 2].map(() => std('#a8623a', 0.5, 0.9, {emissive: '#e08a3c', emissiveIntensity: 0.06})),
    rubber: std('#1d1e20', 0.86, 0),
    brakeDisc: std('#acafb3', 0.46, 1),
    caliper: std('#5d6267', 0.55, 0.6),
    rotor: std('#6b6f75', 0.5, 0.8),
    fan: std('#c2c5c9', 0.48, 0.8),
    magnet: std('#5b6473', 0.48, 0.7, {emissive: '#4c7bd8', emissiveIntensity: 0}),
    lam: std('#5b636d', 0.58, 0.75),
    // offshore bits
    deckGreen: std('#1f6b3a', 0.62, 0.15),
    deckYellow: std('#e8b51e', 0.54, 0.1),
    mark: std('#f2f1ec', 0.6, 0),
    beacon: std('#d8342a', 0.5, 0.2, {emissive: '#ff2d1e', emissiveIntensity: 0.8}),
    grating: std('#6c7278', 0.62, 0.6),
    porcelain: std('#cfc7b6', 0.46, 0.05),
    epoxy: std('#a9b3a6', 0.55, 0.05),
    coreSteel: std('#586270', 0.55, 0.8),
    gis: std('#9aa3ab', 0.46, 0.85),
    panel: std('#2e3338', 0.6, 0.2),
    ledGreen: std('#3ddc84', 0.4, 0, {emissive: '#3ddc84', emissiveIntensity: 0.9}),
    ledAmber: std('#f0a52a', 0.4, 0, {emissive: '#f0a52a', emissiveIntensity: 0.9}),
    busbar: std('#b98a52', 0.47, 0.95),
  };
  // the stator core fades with the generator frame, so glass mode shows the rotor poles and the copper end windings
  const glassy = [M.shell, M.spinner, M.tower, M.gbCase, M.genCase, M.lam];
  const glassyIn = [M.shellIn, M.spinnerIn];
  const clipOnly = [M.ringGear, M.bulk, M.louvre, M.cooler];
  const casingMeshes = [];
  const cutSolids = [];

  const mergeFlat = (geos) =>
    mergeGeometries(
      geos.map((g) => {
        const n = g.index ? g.toNonIndexed() : g;
        if (n.attributes.uv) n.deleteAttribute('uv');
        if (n.attributes.color) n.deleteAttribute('color');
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
    if (o.order) {
      m.userData.baseOrder = o.order;
      if (!glassy.includes(mat) && !glassyIn.includes(mat)) m.renderOrder = o.order;
    }
    return m;
  };
  const grp = (parent, x = 0, y = 0, z = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };

  // ================================================================ tower (fixed to the world, never yaws)
  const tower = grp(root);
  {
    const prof = [
      [L.towerRBot, TY0],
      [L.towerRTop, TY1],
      [L.towerRTop - TWW, TY1],
      [L.towerRBot - TWW, TY0],
    ];
    add(tower, latheY(prof, 96), M.tower, {cap: true, order: 5});
    // base flange onto the transition piece, and the bolted can joints up the shell
    add(tower, ringY(L.towerRBot - 0.02, L.towerRBot + 0.22, TY0 - 0.18, TY0 + 0.34, 96), M.steelDark);
    add(tower, ringY(L.towerRTop - 0.02, L.towerRTop + 0.12, TY1 - 0.36, TY1, 96), M.steelDark);
    for (const y of [-60.0, -31.0]) {
      const r = TWR(y);
      add(tower, ringY(r - 0.01, r + 0.07, y - 0.16, y + 0.16, 96), M.steelDark);
    }
    // lifting lugs near the top
    const lugs = [];
    for (const a of [0.4, 2.4, 4.2]) lugs.push(new THREE.BoxGeometry(0.14, 0.46, 0.3).translate(0, TWR(-9) + 0.12, 0).rotateY(a));
    add(tower, mergeFlat(lugs), M.steelDark, {shadow: false});

    // ---- internal platforms, the service lift shaft and the cable trays
    const PYS = [-75.0, -57.0, -39.0, -21.0];
    const LIFT_X = 0.92;
    const LIFT_Z = -0.5;
    for (const y of PYS) {
      const r = TWR(y) - TWW - 0.03;
      const holes = [holeAt(LIFT_X, LIFT_Z, 0.52), holeAt(-1.35, 1.35, 0.42)];
      add(tower, plateY(r, 0.07, holes, y), M.grating);
      const beams = [];
      for (let i = 0; i < 8; i++) beams.push(new THREE.BoxGeometry(0.09, 0.16, r * 0.94).translate(0, y - 0.1, r * 0.42).rotateY((i * TAU) / 8));
      add(tower, mergeFlat(beams), M.steelDark, {shadow: false});
      add(tower, ringY(r - 0.1, r + 0.02, y - 0.2, y + 0.06, 72), M.steelDark, {shadow: false});
      // handrail around the lift hole
      const rail = [];
      for (let i = 0; i < 10; i++) rail.push(new THREE.CylinderGeometry(0.022, 0.022, 1.0, 6).translate(LIFT_X + 0.62 * Math.cos((i * TAU) / 10), y + 0.5, LIFT_Z + 0.62 * Math.sin((i * TAU) / 10)));
      for (let i = 0; i < 10; i++)
        rail.push(new THREE.BoxGeometry(0.045, 0.045, 0.38).translate(LIFT_X + 0.62 * Math.cos((i * TAU) / 10 + TAU / 20), y + 1.0, LIFT_Z + 0.62 * Math.sin((i * TAU) / 10 + TAU / 20)).rotateY((i * TAU) / 10));
      add(tower, mergeFlat(rail), M.deckYellow, {shadow: false});
    }
    // service lift: four guide rails, ties every 3 m, and the car parked halfway up
    {
      const fr = [];
      for (const [dx, dz] of [[0.42, 0.42], [-0.42, 0.42], [-0.42, -0.42], [0.42, -0.42]])
        fr.push(new THREE.BoxGeometry(0.07, TY1 - DKY1 - 1.2, 0.07).translate(LIFT_X + dx, (DKY1 + TY1) / 2 - 0.6, LIFT_Z + dz));
      for (let y = DKY1 + 1.0; y < TY1 - 1.0; y += 3.0)
        for (const [dx, dz] of [[0, 0.42], [0, -0.42], [0.42, 0], [-0.42, 0]])
          fr.push(new THREE.BoxGeometry(dx ? 0.06 : 0.84, 0.06, dz ? 0.06 : 0.84).translate(LIFT_X + dx, y, LIFT_Z + dz));
      add(tower, mergeFlat(fr), M.steelDark);
      add(tower, box(0.78, 1.9, 0.78, LIFT_X, -52, LIFT_Z), M.steel);
      add(tower, box(0.62, 0.5, 0.02, LIFT_X, -52.4, LIFT_Z + 0.4), M.panel);
      // the ladder beside it, from the deck up to the yaw platform
      const ld = [];
      for (const dx of [-0.28, 0.28]) ld.push(new THREE.BoxGeometry(0.06, TY1 - DKY1 - 1.0, 0.06).translate(LIFT_X + 1.05 + dx, (DKY1 + TY1) / 2, LIFT_Z - 0.42));
      for (let y = DKY1 + 1.0; y < TY1 - 0.8; y += 0.3)
        ld.push(new THREE.BoxGeometry(0.56, 0.035, 0.035).translate(LIFT_X + 1.05, y, LIFT_Z - 0.42));
      add(tower, mergeFlat(ld), M.steel, {shadow: false});
    }
    // cable trays: 3.3 kV busway down the −x wall, following the tower drop, with its cables
    {
      const tray = [];
      const x = -1.78;
      for (const dx of [-0.22, 0.22]) tray.push(new THREE.BoxGeometry(0.03, TY1 - DKY1 - 1.4, 0.05).translate(x + dx, (DKY1 + TY1) / 2 - 0.4, 0.1));
      tray.push(new THREE.BoxGeometry(0.47, TY1 - DKY1 - 1.4, 0.03).translate(x, (DKY1 + TY1) / 2 - 0.4, -0.14));
      for (let y = DKY1 + 2.0; y < TY1 - 1.0; y += 2.4) tray.push(new THREE.BoxGeometry(0.5, 0.05, 0.34).translate(x, y, 0.02));
      add(tower, mergeFlat(tray), M.steelDark, {shadow: false});
      const cables = [];
      for (const [dx, mat] of [[-0.12, 0], [0.0, 1], [0.12, 2]])
        cables.push(new THREE.CylinderGeometry(0.045, 0.045, TY1 - DKY1 - 1.5, 10).translate(x + dx, (DKY1 + TY1) / 2 - 0.4, 0.12).toNonIndexed());
      add(tower, mergeFlat(cables), M.busbar, {shadow: false});
    }
  }

  // ================================================================ yaw bearing and the six yaw drives
  {
    const yb = grp(nacelle);
    // the bearing races sit on the tower's top flange; the internal ring gear is turned by the six pinions
    add(yb, ringY(2.05, 2.25, TY1, TY1 + 0.12, 96), M.steelDark);
    add(yb, gearGeo(YAW.Z[0], YAW.m, 0.3, {internal: true, rim: 2.18}).rotateX(-Math.PI / 2).translate(0, TY1 + 0.29, 0), M.ringGear, {cap: true}).rotation.y = Math.PI / YAW.Z[0];
    add(yb, ringY(2.05, 2.25, TY1 + 0.46, TY1 + 0.58, 96), M.steel);
  }
  const yawPins = [];
  for (let i = 0; i < YAW.n; i++) {
    const a = (i * TAU) / YAW.n + 0.26;
    const g = grp(nacelle, YAW.a * Math.cos(a), 0, YAW.a * Math.sin(a));
    // the drive hangs from the bedplate into the tower head: pinion up on the ring gear, gearbox and motor below
    const pin = add(g, gearY(YAW.Z[1], YAW.m, 0.28).translate(0, TY1 + 0.29, 0), M.steel);
    add(g, cylY(0.1, TY1 - 0.95, TY1 + 0.2, 20), M.steel);
    add(g, box(0.62, 0.44, 0.52, 0, TY1 - 0.72, 0), M.caliper);
    add(g, box(0.72, 0.06, 0.6, 0, TY1 - 0.48, 0), M.steelDark);
    add(g, cylY(0.18, TY1 - 1.85, TY1 - 0.92, 28), M.genCase);
    add(g, cylY(0.2, TY1 - 1.92, TY1 - 1.84, 28), M.steelDark);
    yawPins.push({pin, a: -a});
  }

  // ================================================================ bedplate
  const bed = grp(nacelle);
  const BED_BOT = N.ySplit - 0.46;
  {
    const sh = roundRect(5.6, 18.4, 0.7);
    const g = new THREE.ExtrudeGeometry(sh, {depth: 0.46, bevelEnabled: false, curveSegments: 8});
    g.rotateX(-Math.PI / 2);
    g.translate(0, BED_BOT, (N.zF + N.zR) / 2);
    g.deleteAttribute('uv');
    add(bed, g, M.cast);
    // stiffeners under it
    for (const x of [-2.3, 2.3]) add(bed, box(0.16, 0.26, 16.4, x, BED_BOT - 0.1, (N.zF + N.zR) / 2), M.cast);
    // yaw guard skirt between the bedplate and the bearing
    add(bed, latheY([[2.42, TY1 + 0.58], [2.47, TY1 + 0.58], [2.47, BED_BOT], [2.42, BED_BOT]], 72), M.cast, {cap: true, order: 4});
    // cast saddles carrying the gearbox, the generator and the converter
    add(bed, box(3.1, 0.82, 5.0, 0, -2.99, 0.55), M.cast);
    for (const z of [GEN.z0 + 0.3, GEN.z1 - 0.3]) {
      for (const x of [-1.35, 1.35]) add(bed, box(0.7, 1.2, 0.6, x, -2.8, z), M.cast);
    }
    add(bed, box(CONV.halfW * 2 - 0.3, 1.0, CONV.z1 - CONV.z0 - 0.3, 0, -2.9, (CONV.z0 + CONV.z1) / 2), M.cast);
  }

  // ================================================================ drivetrain
  const drive = grp(nacelle);
  const s1 = V.gear.s1;
  const s2 = V.gear.s2;
  const a1 = G.a1; // sun ↔ planet, stage 1
  const a2 = G.a2; // sun ↔ planet, stage 2
  const ring1Rim = 2.12;
  const ring2Rim = 1.62;

  // ---- gearbox casing: a split lathe, lower half and lid
  const gbProf = [
    [GBL.rOut, GBL.z0],
    [GBL.rOut, GBL.z1],
    [1.02, GBL.z1],
    [1.02, GBL.z1 - 0.1],
    [GBL.rIn, GBL.z1 - 0.1],
    [GBL.rIn, GBL.z0 + 0.1],
    [0.2, GBL.z0 + 0.1],
    [0.2, GBL.z0],
  ];
  const gbLower = grp(drive);
  const gbLid = grp(drive);
  add(gbLower, latheZ(gbProf, 56, Math.PI, TAU), M.gbCase, {cap: true, order: 5});
  add(gbLid, latheZ(gbProf, 56, 0, Math.PI), M.gbCase, {cap: true, order: 5});
  add(gbLower, box(3.0, 0.24, 5.3, 0, -2.46, 0.55), M.gbCase);
  // the split line: a bolted flange each side of the casing, and the inspection plate on the lid's crown
  for (const sx of [1, -1]) add(gbLower, box(0.46, 0.16, GBL.z1 - GBL.z0 + 0.06, sx * 2.24, -0.05, (GBL.z0 + GBL.z1) / 2), M.gbCase);
  {
    const bolts = [];
    for (let i = 0; i < 14; i++)
      for (const sx of [1, -1]) bolts.push(new THREE.CylinderGeometry(0.045, 0.045, 0.2, 8).translate(sx * 2.24, 0.04, GBL.z0 + 0.22 + (i * (GBL.z1 - GBL.z0 - 0.44)) / 13));
    add(gbLower, mergeFlat(bolts), M.steelDark, {shadow: false});
  }
  add(gbLid, box(0.62, 0.07, 0.86, 0, 2.33, 2.45), M.steelDark, {shadow: false});
  add(gbLid, cylY(0.34, 2.3, 2.52, 28).translate(0, 0, -1.35), M.steelDark, {shadow: false}); // breather
  // bearing bulkheads between the stages, bored for the shaft that passes through each
  add(gbLower, discZ(GBL.rIn, 0.14, [[0, 0, 0.2]], 0.9), M.bulk, {cap: true}); // stage-1 sun shaft
  add(gbLower, discZ(GBL.rIn, 0.14, [[0, 0, 0.2]], GBL.z0 + 0.24), M.bulk, {cap: true}); // output shaft
  add(gbLower, discZ(GBL.rIn, 0.14, [[0, 0, 0.36]], GBL.z1 - 0.24), M.bulk, {cap: true}); // carrier drive
  // the fixed ring gears; ringPhase is 0 for 42-tooth planets, so a whole pitch meshes all three at once
  add(gbLower, gearGeo(s1.ring, G.m1, GBL.s1Z[1] - GBL.s1Z[0], {internal: true, rim: ring1Rim}).translate(0, 0, (GBL.s1Z[0] + GBL.s1Z[1]) / 2), M.ringGear, {cap: true}).rotation.z = G.ringPhase1;
  add(gbLower, gearGeo(s2.ring, G.m2, GBL.s2Z[1] - GBL.s2Z[0], {internal: true, rim: ring2Rim}).translate(0, 0, (GBL.s2Z[0] + GBL.s2Z[1]) / 2), M.ringGear, {cap: true}).rotation.z = G.ringPhase2;
  // the stage-2 ring sits in a smaller bore: a cast adapter closes the gap to the housing
  add(gbLower, latheZ([[ring2Rim, GBL.s2Z[0]], [GBL.rIn, GBL.s2Z[0]], [GBL.rIn, GBL.s2Z[1]], [ring2Rim, GBL.s2Z[1]]], 56), M.bulk, {cap: true});

  // ---- stage 1: a cage carrier driven straight off the main shaft, three planets, sun
  const stage1 = grp(drive);
  const car1 = grp(stage1);
  const Z1 = (GBL.s1Z[0] + GBL.s1Z[1]) / 2;
  const P1 = [GBL.s1Z[0] + 0.03, GBL.s1Z[1] - 0.03]; // the carrier's two end plates, clear of the planet faces
  {
    add(car1, discZ(1.24, 0.12, [[0, 0, 0.24]], P1[0] + 0.06), M.steelDark); // bored for the sun shaft
    add(car1, discZ(1.24, 0.12, [], P1[1] - 0.06), M.steelDark);
    add(car1, cylZ(0.3, P1[1], GBL.z1 - 0.14, 32), M.steel); // the drive stub the main shaft bolts to
    const planets1 = [];
    for (let i = 0; i < s1.planets; i++) {
      const a = (i * TAU) / s1.planets;
      const px = a1 * Math.cos(a);
      const py = a1 * Math.sin(a);
      add(car1, cylZ(0.12, P1[0], P1[1], 18).translate(px, py, 0), M.steel);
      add(car1, radialBox(0.2, 0.16, P1[1] - P1[0] - 0.2, 1.02, a + TAU / 6, Z1), M.steelDark);
      const pg = grp(car1, px, py, 0);
      add(pg, gearGeo(s1.planet, G.m1, GBL.s1Z[1] - GBL.s1Z[0] - 0.34, {bore: 0.13}).translate(0, 0, Z1), M.planet);
      add(pg, ringZ(0.11, 0.16, GBL.s1Z[0] + 0.24, GBL.s1Z[1] - 0.24, 24), M.bronze);
      planets1.push(pg);
    }
    const sun1 = grp(stage1);
    add(sun1, gearGeo(s1.sun, G.m1, 0.86, {bore: 0.12}).translate(0, 0, Z1), M.sun);
    add(sun1, cylZ(0.15, GBL.s2Z[1] - 0.03, GBL.s1Z[1] - 0.3, 32), M.steel);
    stage1.userData.planets = planets1;
    stage1.userData.sun = sun1;
  }

  // ---- stage 2: the carrier is the stage-1 sun's shaft, three planets, output sun
  const stage2 = grp(drive);
  const car2 = grp(stage2);
  const Z2 = (GBL.s2Z[0] + GBL.s2Z[1]) / 2;
  const P2 = [GBL.s2Z[0] + 0.03, GBL.s2Z[1] - 0.03];
  {
    add(car2, discZ(0.86, 0.12, [[0, 0, 0.2]], P2[0] + 0.06), M.steelDark); // bored for the output shaft
    add(car2, discZ(0.86, 0.12, [], P2[1] - 0.06), M.steelDark); // the flange the stage-1 sun shaft ends in
    const planets2 = [];
    for (let i = 0; i < s2.planets; i++) {
      // gearAngles puts planet i at carrier + i·120°, so the cage must not be clocked
      const a = (i * TAU) / s2.planets;
      const px = a2 * Math.cos(a);
      const py = a2 * Math.sin(a);
      add(car2, cylZ(0.1, P2[0], P2[1], 18).translate(px, py, 0), M.steel);
      add(car2, radialBox(0.16, 0.12, P2[1] - P2[0] - 0.2, 0.72, a + TAU / 6, Z2), M.steelDark);
      const pg = grp(car2, px, py, 0);
      add(pg, gearGeo(s2.planet, G.m2, GBL.s2Z[1] - GBL.s2Z[0] - 0.3, {bore: 0.11}).translate(0, 0, Z2), M.planet);
      add(pg, ringZ(0.095, 0.14, GBL.s2Z[0] + 0.2, GBL.s2Z[1] - 0.2, 24), M.bronze);
      planets2.push(pg);
    }
    const sun2 = grp(stage2);
    add(sun2, gearGeo(s2.sun, G.m2, 0.8, {bore: 0.1}).translate(0, 0, Z2), M.sun);
    add(sun2, cylZ(0.12, L.brakeZ - 0.1, GBL.s2Z[1] - 0.25, 28), M.steel);
    stage2.userData.planets = planets2;
    stage2.userData.sun = sun2;
  }

  // ---- brake disc on the output shaft, with its hydraulic calipers on the casing
  const hs = grp(drive);
  const hsRot = grp(hs);
  {
    add(hsRot, cylZ(0.18, L.brakeZ - 0.16, L.brakeZ + 0.16, 28), M.steel);
    const holes = [];
    for (let i = 0; i < 14; i++) holes.push([0.6 * Math.cos((i * TAU) / 14), 0.6 * Math.sin((i * TAU) / 14), 0.07]);
    add(hsRot, discZ(0.86, 0.055, holes, L.brakeZ - 0.035), M.brakeDisc);
    add(hsRot, discZ(0.86, 0.055, holes, L.brakeZ + 0.035), M.brakeDisc);
    const vanes = [];
    for (let i = 0; i < 28; i++) vanes.push(radialBox(0.3, 0.02, 0.056, 0.7, ((i + 0.5) * TAU) / 28, L.brakeZ));
    add(hsRot, mergeFlat(vanes), M.steelDark, {shadow: false});
    // flexible coupling off to the generator
    add(hsRot, cylZ(0.22, GBL.z0 - 0.62, GBL.z0 - 0.4, 28), M.steel);
    add(hsRot, cylZ(0.3, GBL.z0 - 0.4, GBL.z0 - 0.12, 36), M.rubber);
    const bolts = [];
    for (let i = 0; i < 10; i++) {
      const a = (i * TAU) / 10;
      bolts.push(cylZ(0.028, GBL.z0 - 0.64, GBL.z0 - 0.1, 10).translate(0.16 * Math.cos(a), 0.16 * Math.sin(a), 0));
    }
    add(hsRot, mergeFlat(bolts), M.steelDark, {shadow: false});
    const br = grp(hs);
    add(br, box(0.1, 2.1, 0.34, -0.98, -0.6, L.brakeZ), M.caliper);
    for (const s of [1, -1]) {
      add(br, box(0.72, 0.12, 0.3, -0.6, 0.9 * s, L.brakeZ), M.caliper);
      add(br, box(0.4, 0.26, 0.4, -0.02, 0.9 * s, L.brakeZ), M.caliper);
      add(br, cylZ(0.09, L.brakeZ - 0.15, L.brakeZ + 0.15, 18).translate(0.3, 0.9 * s, 0), M.steelDark);
    }
  }

  // ---- medium-speed PMSG: stator core and windings, surface-magnet rotor, end shields, cooler
  const genFrame = grp(drive);
  const genRotor = grp(drive);
  const rotorRot = grp(genRotor);
  {
    add(genFrame, ringZ(1.86, GEN.r, GEN.z0, GEN.z1, 72), M.genCase, {cap: true, order: 5});
    const fins = [];
    for (let i = 0; i < 44; i++) {
      const d = Math.abs((((i * 360) / 44 + 180) % 360) - 180);
      if (d < 20 || d > 160) continue; // the terminal box on top, the feet below
      fins.push(radialBox(0.035, 0.1, 3.3, GEN.r + 0.05, (i * TAU) / 44, -4.7));
    }
    add(genFrame, mergeFlat(fins), M.genCase, {shadow: false});
    add(genFrame, box(0.9, 0.5, 0.7, 0, GEN.r - 0.1, -4.7), M.genCase, {cap: true, order: 5});
    for (const z of [GEN.z0 + 0.3, GEN.z1 - 0.3]) add(genFrame, box(3.4, 0.6, 0.42, 0, -1.92, z), M.genCase);
    // stator laminations and the hairpin windings
    add(genFrame, ringZ(1.34, 1.86, GEN.z0 + 0.18, GEN.z1 - 0.18, 72), M.lam, {cap: true, order: 5});
    const phases = [[], [], []];
    for (let i = 0; i < 48; i++) phases[i % 3].push(radialBox(0.05, 0.03, 2.9, 1.32, (i * TAU) / 48, -4.7));
    for (const z of [GEN.z0 + 0.09, GEN.z1 - 0.09])
      for (let i = 0; i < 48; i++)
        phases[i % 3].push(new THREE.SphereGeometry(0.1, 10, 8).scale(1.3, 0.85, 0.9).translate(0, 1.33, z).rotateZ((i * TAU) / 48).rotateY(0));
    for (let p = 0; p < 3; p++) add(genFrame, mergeFlat(phases[p]), M.copper[p], {shadow: false});
    // end shields
    add(genFrame, latheZ([[0.24, GEN.z1], [GEN.r, GEN.z1], [GEN.r, GEN.z1 - 0.12], [0.34, GEN.z1 - 0.12], [0.34, GEN.z1 - 0.5], [0.24, GEN.z1 - 0.5]], 72), M.genCase, {cap: true, order: 5});
    add(genFrame, latheZ([[0.24, GEN.z0 + 0.5], [0.34, GEN.z0 + 0.5], [0.34, GEN.z0 + 0.12], [GEN.r, GEN.z0 + 0.12], [GEN.r, GEN.z0], [0.24, GEN.z0]], 72), M.genCase, {cap: true, order: 5});
    // rotor: core, 28 surface magnets, the shaft
    add(rotorRot, ringZ(0.2, 1.28, GEN.z0 + 0.24, GEN.z1 - 0.24, 64), M.rotor);
    const mags = [];
    for (let i = 0; i < 28; i++) mags.push(radialBox(0.11, 0.03, 2.4, 1.29, (i * TAU) / 28, -4.7));
    add(rotorRot, mergeFlat(mags), M.magnet, {shadow: false});
    add(rotorRot, cylZ(0.2, GEN.z0 - 0.5, GEN.z1 + 0.5, 32), M.steel, {shadow: false});
    for (const z of [GEN.z0 + 0.3, GEN.z1 - 0.3]) add(rotorRot, ringZ(0.22, 0.42, z - 0.12, z + 0.12, 40), M.steelDark, {shadow: false});
  }
  // roof-mounted heat exchanger over the generator
  {
    const cl = grp(drive);
    add(cl, box(2.4, 0.44, 2.2, 0, N.yTop - 0.3, -4.6), M.cooler);
    const lv = [];
    for (let i = 0; i < 18; i++) lv.push(box(2.2, 0.05, 0.03, 0, N.yTop - 0.16, -5.6 + i * 0.11));
    add(cl, mergeFlat(lv), M.louvre, {shadow: false});
    for (const x of [-0.85, 0.85]) add(cl, new THREE.CylinderGeometry(0.24, 0.24, 0.2, 20).rotateZ(Math.PI / 2).translate(x, N.yTop - 0.5, -8.4), M.louvre);
  }

  // ---- main bearings: two housings on pedestals, with two rows of rollers
  const mainBearing = grp(drive);
  const mbRoll = grp(mainBearing);
  {
    for (const z of BRG) {
      add(mainBearing, ringZ(0.76, 1.02, z - 0.46, z + 0.46, 56), M.cast, {cap: true, order: 5});
      add(mainBearing, ringZ(L.shaftR, 0.66, z - 0.4, z + 0.4, 56), M.steelDark, {shadow: false});
      add(mainBearing, box(1.4, 2.46, 0.36, 0, -2.18, z), M.cast);
      add(mainBearing, box(1.9, 0.16, 0.5, 0, -3.42, z), M.cast);
    }
    const rl = [];
    for (const z of BRG)
      for (let i = 0; i < 20; i++) rl.push(cylZ(0.075, z - 0.28, z + 0.28, 10).translate(0.71 * Math.cos((i * TAU) / 20), 0.71 * Math.sin((i * TAU) / 20), 0));
    add(mbRoll, mergeFlat(rl), M.bronze, {shadow: false});
  }
  const front = grp(drive);
  const shaftRot = grp(front);
  add(shaftRot, latheZ([[0, GBL.z1 - 0.14], [0.5, GBL.z1 - 0.14], [0.5, GBL.z1 + 0.06], [L.shaftR, GBL.z1 + 0.06], [L.shaftR, L.hubZ - 2.0], [0.92, L.hubZ - 2.0], [0.92, L.hubZ - 1.6], [0, L.hubZ - 1.6]], 56), M.steel);
  const rotor = grp(front, 0, 0, L.hubZ);

  // ================================================================ hub, spinner and the three blades
  add(rotor, latheZ([[0, -2.0], [1.5, -2.0], [2.22, -1.62], [2.36, -0.9], [2.38, 0.2], [2.3, 1.2], [1.8, 1.85], [0, 1.95]], 64, 0, TAU, true), M.hub, {cap: true});
  // three arms: bearing bosses, pitch bearings, ring gears, drives, blades
  const arms = [];
  const blades = [];
  const BLADE_WHITE = new THREE.Color('#dedbd4');
  const BLADE_RED = new THREE.Color('#c8271f');
  const oneBlade = bladeGeo(BLADE_WHITE, BLADE_RED);
  for (let i = 0; i < 3; i++) {
    const ang = Math.PI / 2 + (i * TAU) / 3;
    const arm = grp(rotor, L.pitchOff * Math.cos(ang), L.pitchOff * Math.sin(ang), 0);
    arm.rotation.z = (i * TAU) / 3;
    arms.push(arm);
    // fixed to the hub: the cast boss and the bearing's outer ring
    add(arm, latheY([[0, 0.1], [1.42, 0.1], [1.98, 0.65], [2.02, 1.0], [2.02, 1.14], [1.95, 1.14], [1.95, 0.9], [1.36, 0.18], [0, 0.18]], 56), M.hub);
    add(arm, ringY(1.9, 2.02, 1.06, 1.2, 56), M.steelDark);
    // electric pitch drive: motor, gearbox and the pinion on the ring gear
    add(arm, cylY(0.21, 0.98, 1.72, 24).translate(0, 0, PITCH.a), M.genCase);
    add(arm, cylY(0.23, 1.72, 1.8, 24).translate(0, 0, PITCH.a), M.steelDark);
    add(arm, box(0.42, 0.44, 0.36, 0, 1.94, PITCH.a), M.caliper);
    add(arm, box(0.5, 0.12, 0.5, 0, 1.2, PITCH.a - 0.28), M.caliper);
    const pin = add(arm, gearY(PITCH.Z[1], PITCH.m, 0.14).translate(0, 2.16, PITCH.a), M.pitchGear);
    // moves with the blade: the rotating bearing ring, the ring gear and the 80 m blade
    const slide = grp(arm, 0, 0, 0);
    const pitch = grp(slide, 0, 0, 0);
    add(pitch, ringY(1.86, 1.98, 1.2, 2.0, 56), M.steel);
    add(pitch, gearY(PITCH.Z[0], PITCH.m, 0.15, {bore: 1.9}).translate(0, 2.08, 0), M.pitchGear);
    add(pitch, ringY(1.92, 2.0, 1.96, 2.01, 56), M.steelDark);
    add(pitch, oneBlade, M.blade);
    blades.push({slide, pitch, pin});
  }
  // the spinner: a thin shell that starts just in front of the Ø3.8 blade roots and covers the hub's nose
  const nose = grp(rotor);
  {
    const RB = 2.62;
    const LEN = 5.5;
    const Z0 = L.bladeR0 + 0.15; // the roots reach +1.9 along z, so the shell opens just ahead of them
    const prof = [];
    for (let i = 0; i <= 44; i++) {
      const s = i / 44;
      prof.push([RB * Math.sqrt(Math.max(0, 1 - Math.pow(s, 2.3))), Z0 + LEN * s]);
    }
    const inner = prof.map(([r, z], i) => {
      const a = prof[Math.max(0, i - 1)];
      const b = prof[Math.min(44, i + 1)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [Math.max(0, r - ((b[1] - a[1]) / l) * 0.07), z + ((b[0] - a[0]) / l) * 0.07];
    });
    inner[44] = [0, prof[44][1] - 0.07];
    add(nose, latheZ(prof, 72, 0, TAU, true, true), M.spinner, {order: 6});
    add(nose, mergeGeometries([latheZ(inner, 72, 0, TAU, true, true), ringZ(RB - 0.075, RB, Z0 - 0.002, Z0 + 0.004, 72)]), M.spinnerIn, {order: 6});
    // lightning receptor at the tip
    add(nose, new THREE.SphereGeometry(0.09, 12, 8).translate(0, 0, Z0 + LEN + 0.02), M.steel);
  }

  // ================================================================ nacelle cover
  const cover = grp(nacelle);
  const zs = [N.zF, 3.0, 1.0, -1.5, -4.0, -6.5, -8.6, -10.2, N.zR];
  {
    const sh = shellLoft(zs);
    add(cover, sh.outer, M.shell, {cap: true, order: 6});
    add(cover, sh.inner, M.shellIn, {cap: true, order: 6});
    // a dark gasket along the cover's lower edge
    const gb2 = new GB();
    for (let j = 0; j < zs.length - 1; j++)
      for (const sx of [1, -1]) {
        const a0 = halfAt(zs[j]) + 0.012;
        const a1 = halfAt(zs[j + 1]) + 0.012;
        gb2.quad([sx * a0, N.ySplit, zs[j]], [sx * a1, N.ySplit, zs[j + 1]], [sx * a1, N.ySplit + 0.1, zs[j + 1]], [sx * a0, N.ySplit + 0.1, zs[j]], [sx, 0, 0]);
      }
    add(cover, gb2.geo(), M.louvre);
    // front wall with a slot for the main shaft (open at the bottom, so the cover can lift off)
    {
      const sh2 = new THREE.Shape(coverSec(N.zF).map(([x, y]) => new THREE.Vector2(x, y)));
      sh2.lineTo(-0.86, N.ySplit);
      sh2.lineTo(-0.86, 0);
      for (let i = 1; i <= 24; i++) {
        const t = Math.PI - (i / 24) * Math.PI;
        sh2.lineTo(0.86 * Math.cos(t), 0.86 * Math.sin(t));
      }
      sh2.lineTo(0.86, N.ySplit);
      sh2.closePath();
      const g = new THREE.ExtrudeGeometry(sh2, {depth: 0.08, bevelEnabled: false});
      g.translate(0, 0, N.zF - 0.08);
      g.deleteAttribute('uv');
      add(cover, g, M.shell, {cap: true, order: 6});
    }
    // rear wall with its louvres
    {
      const gr = new THREE.ExtrudeGeometry(new THREE.Shape(coverSec(N.zR).map(([x, y]) => new THREE.Vector2(x, y))), {depth: 0.08, bevelEnabled: false});
      gr.translate(0, 0, N.zR - 0.08);
      gr.deleteAttribute('uv');
      add(cover, gr, M.shell, {cap: true, order: 6});
      const lv = [];
      for (let i = 0; i < 14; i++) lv.push(box(3.6, 0.06, 0.07, 0, -2.2 + i * 0.28, N.zR - 0.12));
      add(cover, mergeFlat(lv), M.louvre, {shadow: false});
    }
    // side cooling louvres and a couple of seam lines
    {
      const lv = [];
      for (const sx of [1, -1])
        for (let i = 0; i < 10; i++) lv.push(box(0.05, 0.07, 1.9, sx * (N.halfW + 0.005), -1.4 + i * 0.26, -9.2));
      add(cover, mergeFlat(lv), M.louvre, {shadow: false});
    }
  }

  // ---- helideck on the roof
  const deck = grp(cover, 0, topAt(-4.4), -4.4);
  {
    const g = new THREE.ExtrudeGeometry(roundRect(6.7, 4.8, 0.55), {depth: 0.14, bevelEnabled: false, curveSegments: 10});
    g.rotateX(-Math.PI / 2);
    g.deleteAttribute('uv');
    add(deck, g, M.deckGreen);
    // yellow perimeter ring and the aiming circle
    const ring = new THREE.TorusGeometry(2.05, 0.075, 8, 72);
    ring.rotateX(Math.PI / 2);
    ring.translate(0, 0.17, 0);
    add(deck, ring, M.deckYellow, {shadow: false});
    // a yellow rim round the plate, drawn as a frame so the green deck still reads
    const frame = roundRect(6.92, 5.02, 0.6);
    frame.holes.push(new THREE.Path().setFromPoints(roundRect(6.6, 4.7, 0.5).getPoints(10)));
    const edge = new THREE.ExtrudeGeometry(frame, {depth: 0.07, bevelEnabled: false, curveSegments: 10});
    edge.rotateX(-Math.PI / 2);
    edge.translate(0, 0.1, 0);
    edge.deleteAttribute('uv');
    add(deck, edge, M.deckYellow, {shadow: false});
    // the H
    add(deck, mergeFlat([box(0.3, 0.04, 1.7, -0.62, 0.17, 0), box(0.3, 0.04, 1.7, 0.62, 0.17, 0), box(1.24, 0.04, 0.34, 0, 0.17, 0)]), M.mark, {shadow: false});
    // support posts down to the roof
    const posts = [];
    for (const [x, z] of [[-2.9, -2.0], [2.9, -2.0], [-2.9, 2.0], [2.9, 2.0], [0, -2.2], [0, 2.2]])
      posts.push(box(0.16, 0.42, 0.16, x, -0.26, z));
    add(deck, mergeFlat(posts), M.steelDark, {shadow: false});
    // corner lights
    const cl = [];
    for (const [x, z] of [[-3.1, -2.1], [3.1, -2.1], [-3.1, 2.1], [3.1, 2.1]]) cl.push(new THREE.SphereGeometry(0.11, 12, 8).translate(x, 0.16, z));
    add(deck, mergeFlat(cl), M.beacon, {shadow: false});
  }
  // red aviation beacons on the rear roof and the tail
  const beaconMeshes = [];
  {
    const bc = grp(cover);
    for (const [x, z] of [[0, -9.4], [-2.2, -10.6], [2.2, -10.6]]) {
      add(bc, cylY(0.09, topAt(z), topAt(z) + 0.34, 12).translate(x, 0, z), M.steelDark, {shadow: false});
      beaconMeshes.push(add(bc, new THREE.SphereGeometry(0.15, 14, 10).translate(x, topAt(z) + 0.46, z), M.beacon, {shadow: false}));
    }
  }
  // met mast: cup anemometer and wind vane
  const cups = grp(cover, 0.62, topAt(-10.9), -10.9);
  const vane = grp(cover, -0.62, topAt(-10.9), -10.9);
  {
    add(cups, cylY(0.045, 0, 0.9, 12), M.steelDark);
    add(cups, cylY(0.05, 0.9, 0.96, 12), M.louvre);
    for (let i = 0; i < 3; i++) {
      const arm = grp(cups, 0, 1.02, 0);
      arm.rotation.y = (i * TAU) / 3;
      add(arm, box(0.2, 0.015, 0.015, 0.11, 0, 0), M.louvre);
      const cup = new THREE.SphereGeometry(0.07, 14, 8, 0, Math.PI).rotateX(Math.PI / 2).translate(0.22, 0, 0);
      cup.deleteAttribute('uv');
      add(arm, cup, M.steelDark);
    }
    add(vane, cylY(0.045, 0, 0.86, 12), M.steelDark);
    add(vane, box(0.016, 0.016, 0.52, 0, 0.9, -0.04), M.louvre);
    add(vane, box(0.016, 0.2, 0.22, 0, 0.9, -0.3), M.steelDark);
    add(vane, new THREE.ConeGeometry(0.045, 0.16, 12).rotateX(-Math.PI / 2).translate(0, 0.9, 0.26), M.steelDark);
  }

  // ================================================================ full-scale power converter, in the tail
  const conv = grp(nacelle, 0, 0, 0);
  {
    const w = CONV.halfW * 2;
    const h = CONV.y1 - CONV.y0;
    const yc = (CONV.y0 + CONV.y1) / 2;
    const d = CONV.z1 - CONV.z0;
    const zc = (CONV.z0 + CONV.z1) / 2;
    add(conv, box(w, h, d, 0, yc, zc), M.genCase);
    // three door bays per side, with a hinge line and a handle
    const doors = [];
    for (let i = 0; i < 3; i++) {
      const z = CONV.z0 + d * (i + 0.5) / 3;
      doors.push(box(0.05, h - 0.28, d / 3 - 0.09, CONV.halfW + 0.02, yc, z));
      doors.push(box(0.05, h - 0.28, d / 3 - 0.09, -CONV.halfW - 0.02, yc, z));
      doors.push(box(0.06, 0.1, 0.3, CONV.halfW + 0.06, yc - 0.5, z + 0.4));
    }
    add(conv, mergeFlat(doors), M.steelDark, {shadow: false});
    // control panel, display and status lamps on the +x face
    add(conv, box(0.04, 0.6, 0.9, CONV.halfW + 0.05, yc + 0.7, CONV.z0 + 0.9), M.panel, {shadow: false});
    add(conv, box(0.02, 0.26, 0.42, CONV.halfW + 0.08, yc + 0.82, CONV.z0 + 0.92), M.ledGreen, {shadow: false});
    const leds = [];
    for (let i = 0; i < 4; i++) leds.push(box(0.02, 0.05, 0.05, CONV.halfW + 0.08, yc + 0.5, CONV.z0 + 0.7 + i * 0.12));
    add(conv, mergeFlat(leds), M.ledAmber, {shadow: false});
    // heat sink at the back and the busbars on top
    const fins = [];
    for (let i = 0; i < 22; i++) fins.push(box(0.04, 1.5, 0.06, -CONV.halfW - 0.1, yc, CONV.z0 + 0.2 + i * 0.14));
    add(conv, mergeFlat(fins), M.louvre, {shadow: false});
    const bars = [];
    for (let i = 0; i < 3; i++) bars.push(cylZ(0.05, CONV.z0 + 0.4, CONV.z1 - 0.4, 10).translate(-0.8 + i * 0.8, CONV.y1 + 0.18, 0));
    add(conv, mergeFlat(bars), M.busbar, {shadow: false});
    add(conv, box(w - 0.4, 0.05, 0.5, 0, CONV.y1 + 0.02, zc), M.steelDark, {shadow: false});
  }

  // ================================================================ tower-base step-up deck: 3.3 → 66 kV
  const PLINTH = 0.78;
  // ---- dry-type step-up transformer
  const trafo = grp(root, L.trafoPos.x, L.trafoPos.y - L.hubY, L.trafoPos.z);
  {
    const y0 = -1.7; // the deck floor
    // plinth
    add(trafo, box(2.5, PLINTH, 1.9, 0, y0 + PLINTH / 2, 0), M.grating);
    add(trafo, box(2.36, 0.1, 1.76, 0, y0 + PLINTH + 0.05, 0), M.steelDark, {shadow: false});
    const base = y0 + PLINTH + 0.1; // −0.82
    // three limbs and the yokes
    const core = grp(trafo);
    add(core, box(2.0, 0.24, 0.56, 0, base + 0.12, 0), M.coreSteel);
    add(core, box(2.0, 0.24, 0.56, 0, base + 1.42, 0), M.coreSteel);
    for (const x of [-0.66, 0, 0.66]) add(core, box(0.34, 1.34, 0.56, x, base + 0.8, 0), M.coreSteel);
    // laminations: thin bright step-lap lines on the visible faces
    {
      const lam = [];
      for (let i = 0; i < 26; i++) lam.push(box(0.36, 0.012, 0.58, -0.66, base + 0.2 + i * 0.05, 0));
      add(core, mergeFlat(lam), M.steelDark, {shadow: false});
    }
    // windings: an LV copper cylinder inside the epoxy HV cylinder, with cooling ducts between the packs
    for (const x of [-0.66, 0, 0.66]) {
      add(core, cylY(0.3, base + 0.3, base + 1.4, 40).translate(x, 0, 0), M.copper[0], {shadow: false});
      add(core, latheY([[0.34, base + 0.34], [0.46, base + 0.4], [0.48, base + 1.28], [0.42, base + 1.36], [0.33, base + 1.36], [0.33, base + 0.34]], 40).translate(x, 0, 0), M.epoxy);
      const packs = [];
      for (let i = 0; i < 7; i++) packs.push(ringY(0.48, 0.5, base + 0.48 + i * 0.13, base + 0.56 + i * 0.13, 40).translate(x, 0, 0));
      add(core, mergeFlat(packs), M.epoxy, {shadow: false});
    }
    // cooling radiators either side
    {
      const fins = [];
      for (const sx of [-1, 1])
        for (let i = 0; i < 12; i++) fins.push(box(0.5, 1.06, 0.035, sx * 1.14, base + 0.78, -0.44 + i * 0.08));
      add(core, mergeFlat(fins), M.steelDark);
    }
    // HV bushings: three porcelain stacks rising to the busbar
    const bush = [];
    for (const x of [-0.66, 0, 0.66]) {
      const prof = [[0.05, base + 1.5], [0.12, base + 1.62]];
      for (let i = 0; i < 5; i++) {
        prof.push([0.2 - i * 0.014, base + 1.68 + i * 0.13]);
        prof.push([0.13 - i * 0.01, base + 1.76 + i * 0.13]);
      }
      prof.push([0.06, base + 2.36], [0, base + 2.4]);
      add(trafo, latheY(prof, 24, 0, TAU, false, true).translate(x, 0, 0), M.porcelain);
      add(trafo, cylY(0.07, base + 2.34, base + 2.46, 14).translate(x, 0, 0), M.busbar);
    }
    // LV side: three copper bars coming up from the tower busway
    add(trafo, mergeFlat([box(0.06, 0.9, 0.06, -0.5, base - 0.05, 0.82), box(0.06, 0.9, 0.06, 0, base - 0.05, 0.86), box(0.06, 0.9, 0.06, 0.5, base - 0.05, 0.84)]), M.busbar, {shadow: false});
    add(trafo, box(1.5, 0.5, 0.24, 0, base + 0.1, 0.86), M.panel);
    // controls, gauges and the nameplate
    add(trafo, box(0.42, 0.6, 0.06, 1.0, base + 1.4, -0.46), M.panel, {shadow: false});
  }
  // ---- 66 kV GIS bay
  const gis = grp(root, L.gisPos.x, L.gisPos.y - L.hubY, L.gisPos.z);
  {
    const y0 = -1.7;
    add(gis, box(1.8, PLINTH, 1.5, 0, y0 + PLINTH / 2, 0), M.grating);
    const base = y0 + PLINTH;
    // metal-clad enclosure
    add(gis, box(1.5, 1.78, 1.24, 0, base + 0.89, 0), M.gis);
    add(gis, box(1.56, 0.1, 1.3, 0, base + 1.78, 0), M.gis);
    add(gis, box(1.56, 0.1, 1.3, 0, base + 0.05, 0), M.steelDark);
    // front panel: mimic diagram, pressure gauge, indicators
    add(gis, box(1.3, 1.3, 0.04, 0, base + 0.95, 0.64), M.panel, {shadow: false});
    const diag = [];
    for (let i = 0; i < 3; i++) diag.push(box(0.86, 0.035, 0.02, 0, base + 1.42 - i * 0.3, 0.67));
    for (const x of [-0.42, 0, 0.42]) diag.push(box(0.035, 0.85, 0.02, x, base + 1.12, 0.67));
    add(gis, mergeFlat(diag), M.ledGreen, {shadow: false});
    const gauge = new THREE.TorusGeometry(0.12, 0.022, 6, 24).translate(-0.42, base + 0.55, 0.67);
    add(gis, gauge, M.steelDark, {shadow: false});
    const ind = [];
    for (let i = 0; i < 3; i++) ind.push(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 12).rotateX(Math.PI / 2).translate(-0.1 + i * 0.16, base + 0.5, 0.68));
    add(gis, mergeFlat(ind), M.ledAmber, {shadow: false});
    // three bushing interfaces on top, feeding the trafo busbars
    for (const x of [-0.45, 0, 0.45]) {
      add(gis, cylY(0.1, base + 1.8, base + 2.12, 20).translate(x, 0, 0), M.gis);
      add(gis, cylY(0.055, base + 2.1, base + 2.3, 14).translate(x, 0, 0), M.busbar);
    }
    // cable termination down to the hang-off, and the earthing switch
    add(gis, cylY(0.12, base - 0.7, base + 0.05, 16), M.steelDark);
    add(gis, box(0.1, 0.36, 0.1, -0.62, base + 0.9, 0.68), M.deckYellow, {shadow: false});
    add(gis, box(0.24, 0.14, 0.12, -0.62, base + 1.1, 0.68), M.caliper, {shadow: false});
  }
  // copper busbars from the transformer's HV bushings across to the GIS, in world coordinates
  {
    const links = [];
    const posts = [];
    const yT = L.trafoPos.y - L.hubY + 1.58; // the bushing terminals
    const yG = L.gisPos.y - L.hubY + 1.48; // the GIS studs
    const yRun = Math.max(yT, yG) + 0.42;
    const xs = [L.trafoPos.x - 0.66, L.trafoPos.x, L.trafoPos.x + 0.66];
    const xg = [L.gisPos.x - 0.45, L.gisPos.x, L.gisPos.x + 0.45];
    for (let i = 0; i < 3; i++) {
      const z = L.trafoPos.z;
      links.push(cylY(0.05, yT - 0.06, yRun, 12).translate(xs[i], 0, z));
      links.push(new THREE.CylinderGeometry(0.05, 0.05, Math.abs(xg[i] - xs[i]), 12).rotateZ(Math.PI / 2).translate((xs[i] + xg[i]) / 2, yRun, z));
      links.push(cylY(0.05, yG, yRun + 0.02, 12).translate(xg[i], 0, z));
      // a porcelain suspension insulator hanging the run from the deck above
      const xm = (xs[i] + xg[i]) / 2;
      const prof = [[0.03, yRun + 0.04]];
      for (let k = 0; k < 6; k++) {
        const y = yRun + 0.16 + k * 0.42;
        if (y + 0.3 > DKY1) break;
        prof.push([0.13, y], [0.06, y + 0.2]);
      }
      prof.push([0.03, Math.min(DKY1 - 0.06, yRun + 0.16 + 6 * 0.42)]);
      posts.push(latheY(prof, 20, 0, TAU, false, true).translate(xm, 0, z));
    }
    add(grp(root), mergeFlat(links), M.busbar, {shadow: false});
    add(grp(root), mergeFlat(posts), M.porcelain, {shadow: false});
  }
  // the deck itself: floor grating, cable trays, ceiling beams and the walkway between the two bays
  {
    const dk = grp(root);
    const r = TWR(DKY0) - TWW - 0.02;
    add(dk, plateY(r, 0.08, [holeAt(-1.9, 1.9, 0.35)], DKY0), M.grating);
    add(dk, ringY(r - 0.16, r + 0.02, DKY0 - 0.18, DKY0 + 0.02, 72), M.steelDark, {shadow: false});
    const beams = [];
    for (let i = 0; i < 8; i++) beams.push(new THREE.BoxGeometry(0.12, 0.22, r * 1.95).translate(0, DKY0 - 0.16, 0).rotateY((i * TAU) / 8));
    add(dk, mergeFlat(beams), M.steelDark, {shadow: false});
    // walkway between the transformer and the GIS, and the LV/HV cable trays under the ceiling
    add(dk, box(0.5, 0.05, 3.0, 0.1, DKY0 + 0.06, -1.1), M.steelDark, {shadow: false});
    const trays = [];
    for (const [x, y] of [[-2.5, DKY0 + 4.2], [2.6, DKY0 + 4.2], [-1.0, DKY0 + 6.4]]) {
      trays.push(box(0.7, 0.06, 2.2, x, y, 0.4));
      // hanger rods up to the ceiling deck, so the trays read as suspended rather than floating
      for (const dz of [-0.95, 0.95]) for (const dx of [-0.3, 0.3]) trays.push(box(0.03, DKY1 - y, 0.03, x + dx, (DKY1 + y) / 2, 0.4 + dz));
    }
    add(dk, mergeFlat(trays), M.steelDark, {shadow: false});
    // the ceiling deck at the top of the bay
    add(dk, plateY(TWR(DKY1) - TWW - 0.02, 0.1, [holeAt(0.92, -0.5, 0.55)], DKY1), M.grating);
  }

  // ================================================================ section cut: stencil twins and the cap plane
  // The plane is shared with the rest of the diorama and given in world x (the frame is un-rotated in x).
  const CLIP = clipPlane ?? new THREE.Plane(new V3(-1, 0, 0), 60);
  CLIP.set(new V3(-1, 0, 0), 60);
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
    new THREE.PlaneGeometry(34, 104),
    new THREE.MeshStandardMaterial({
      color: '#3d4045',
      roughness: 0.64,
      metalness: 0,
      side: THREE.FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
      stencilWrite: true,
      stencilRef: 0,
      stencilFunc: THREE.NotEqualStencilFunc,
      stencilFail: rep,
      stencilZFail: rep,
      stencilZPass: rep,
      envMapIntensity: 0.3,
    }),
  );
  cap.rotation.y = Math.PI / 2;
  cap.position.set(0, -42, 0.5);
  cap.renderOrder = 1.1;
  cap.castShadow = false;
  cap.receiveShadow = false;
  cap.onAfterRender = (r) => r.clearStencil();
  root.add(cap);
  for (const mat of [...helpers, cap.material]) mat.visible = false;

  const cutMats = [...glassy, ...glassyIn, ...clipOnly];
  for (const m of glassy) m.userData.r0 = m.roughness;
  const DARK = new THREE.Color('#2a2c30');
  M.pitchGear.userData.c0 = M.pitchGear.color.clone();
  M.planet.userData.c0 = M.planet.color.clone();
  M.copper.forEach((m) => (m.userData.c0 = m.color.clone()));
  const ACCEL = new THREE.Color('#e8842e');
  let cutNow = null;
  let glassNow = -1;
  let coverNow = -1;
  /**
   * cutX: the section plane's x (60 = nothing cut, 0 = half the machine); glass: 1 solid … 0.14 see-through;
   * cv: the nacelle cover's own opacity.
   */
  const setCut = (cutX, glass, cv = 1) => {
    // the stage adds up the same way: below +50 m the section is live
    const cut = cutX < 50;
    cap.position.x = cutX - 0.01;
    CLIP.set(new V3(-1, 0, 0), cutX);
    const cutChanged = cut !== cutNow;
    if (cutChanged) {
      cutNow = cut;
      for (const m of cutMats) {
        // the spinner is a thin moulded cover: slicing it only shows its dark underside, so it stays whole
        if (m === M.spinner || m === M.spinnerIn) continue;
        m.clippingPlanes = cut ? [CLIP] : null;
        m.needsUpdate = true;
      }
      for (const mat of [...helpers, cap.material]) mat.visible = cut;
    }
    const g = glass >= 0.96 ? 1 : Math.round(glass * 100) / 100;
    const c = cv >= 0.96 ? 1 : Math.round(cv * 100) / 100;
    if (g !== glassNow || c !== coverNow || cutChanged) {
      glassNow = g;
      coverNow = c;
      const see = g < 0.96;
      for (const m of glassy) {
        const isCover = m === M.shell;
        const raw = isCover ? Math.min(g, c) : g;
        const o = raw >= 0.96 ? 1 : raw;
        const tr = o < 1;
        m.transparent = tr;
        m.opacity = o;
        m.depthWrite = !tr;
        m.roughness = see ? 0.12 : m.userData.r0;
        m.envMapIntensity = see ? 1.05 : 0.6;
        m.needsUpdate = true;
      }
      const cRaw = Math.min(g, c);
      const cOp = cRaw >= 0.96 ? 1 : cRaw;
      M.shellIn.transparent = cOp < 1;
      M.shellIn.opacity = cOp;
      M.shellIn.depthWrite = cOp >= 1;
      M.shellIn.needsUpdate = true;
      M.spinnerIn.transparent = g < 1;
      M.spinnerIn.opacity = g;
      M.spinnerIn.depthWrite = g >= 1;
      M.spinnerIn.needsUpdate = true;

      cover.visible = c > 0.01;
      for (const m of casingMeshes) {
        const isCover = m.material === M.shell || m.material === M.shellIn;
        const o = isCover ? cOp : g;
        m.castShadow = o > 0.6;
        m.renderOrder = o < 1 ? (m.userData.baseOrder ?? 5) : 0;
        // When the outer shell is completely closed & opaque, hide its thin inner lining so it can never bleed through.
        if (m.material === M.shellIn) m.userData.vis = o > 0.6 && (cut || cOp < 1);
        else if (m.material === M.spinnerIn) m.userData.vis = false;
        else m.userData.vis = true;
        m.visible = m.userData.vis;
      }
    }
  };

  // ================================================================ pose
  const lay = (e, a, d = 0.45) => smoother((e - a) / d);
  const update = (s = {}) => {
    const e = c01(s.explode ?? 0);
    const lid = c01(s.lid ?? 0);
    const noseK = c01(s.nose ?? 0);
    const cv = c01(s.cover ?? 1);
    const glass = s.glass ?? 1;
    // explode: the cover lifts and backs off, the rotor comes forward, every gear stage leaves its neighbour
    const openK = smoother(1 - cv);
    cover.position.y = 3.0 * openK + 10.5 * lay(e, 0, 0.5);
    cover.position.z = -1.5 * lay(e, 0, 0.5);
    bed.position.y = 0.9 * lay(e, 0.25);
    drive.position.y = 1.45 * lay(e, 0.25);
    mainBearing.position.y = 1.2 * lay(e, 0.2);
    // the lid clears the casing radius, so an open lid shows both ring gears and the sun shafts from above; the
    // planets themselves only read along the axis, which is what the section cut is for
    gbLid.position.y = 2.2 * lid + 0.55 * lay(e, 0.15);
    stage1.position.z = 2.5 * lay(e, 0.35);
    stage2.position.z = -0.15 * lay(e, 0.4);
    hs.position.z = -1.7 * lay(e, 0.4);
    genRotor.position.z = -3.3 * lay(e, 0.5);
    genFrame.position.z = -3.0 * lay(e, 0.45);
    conv.position.z = -4.8 * lay(e, 0.5);
    conv.position.y = 0.7 * lay(e, 0.5);
    front.position.z = 1.1 * lay(e, 0.3, 0.5);
    rotor.position.z = L.hubZ + 2.6 * lay(e, 0.3, 0.55);
    nose.position.z = 3.4 * noseK + 1.4 * lay(e, 0.1);
    for (const b of blades) b.slide.position.y = 1.7 * lay(e, 0, 0.4);

    // kinematics
    const th = s.theta ?? 0;
    const ga = gearAngles(th);
    rotor.rotation.z = th;
    shaftRot.rotation.z = th;
    mbRoll.rotation.z = th / 2;
    car1.rotation.z = ga.carrier1;
    stage1.userData.planets.forEach((p, i) => (p.rotation.z = ga.planets1[i] - ga.carrier1));
    stage1.userData.sun.rotation.z = ga.sun1;
    car2.rotation.z = ga.carrier2;
    stage2.userData.planets.forEach((p, i) => (p.rotation.z = ga.planets2[i] - ga.carrier2));
    stage2.userData.sun.rotation.z = ga.sun2;
    hsRot.rotation.z = ga.gen;
    rotorRot.rotation.z = ga.gen;

    const beta = s.pitch ?? 0;
    for (const b of blades) {
      b.pitch.rotation.y = beta;
      b.pin.rotation.y = meshAngle(beta, -Math.PI / 2, PITCH.Z[0], PITCH.Z[1]);
    }
    const yaw = s.yaw ?? 0;
    nacelle.rotation.y = yaw;
    for (const p of yawPins) p.pin.rotation.y = meshAngle(-yaw, p.a, YAW.Z[0], YAW.Z[1]);
    cups.rotation.y = s.cups ?? 0;
    vane.rotation.y = -yaw;

    // highlight the part under the microscope
    const f = s.focus ?? {};
    const fg = f.gearbox ?? 0;
    const fp = f.pitch ?? 0;
    const fgen = f.generator ?? 0;
    M.pitchGear.emissiveIntensity = 0.6 * fp;
    M.pitchGear.color.lerpColors(M.pitchGear.userData.c0, DARK, fp);
    M.planet.emissiveIntensity = 0.6 * fg;
    M.planet.color.lerpColors(M.planet.userData.c0, DARK, fg);

    // electrical state: the copper breathes with the power and the three phases
    const pw = c01(s.power ?? 0);
    const ph = s.phase ?? 0;
    M.copper.forEach((m, i) => {
      const pulse = 0.5 + 0.5 * Math.cos(ph - (i * TAU) / 3);
      m.emissiveIntensity = Math.min(0.8, 0.02 + 0.16 * pw + 0.2 * pw * pulse + 0.15 * fgen);
      m.color.lerpColors(m.userData.c0, ACCEL, 0.35 * fgen);
    });
    const lit = 0.55 + 0.45 * (0.5 + 0.5 * Math.cos(ph * 0.35));
    for (const m of beaconMeshes) m.material.emissiveIntensity = 0.35 + 0.75 * lit;
    M.magnet.emissiveIntensity = 0.25 * pw + 0.3 * fgen;

    // keep the tower solid in solid mode (never force unwanted transparency during explode)
    setCut(s.cutX ?? 60, glass, cv);
    root.updateMatrixWorld(true);
  };

  // ================================================================ where the callouts point
  const v = new V3();
  const at = (g, x, y, z) => g.localToWorld(v.set(x, y, z)).toArray();
  const anchors = () => ({
    hub: at(rotor, 0, 0, 2.2),
    bladeTip: at(blades[0].pitch, 0, BTIP, 0),
    nacelle: at(nacelle, 0, N.yTop, -2.0),
    helideck: at(deck, 0, 0.1, 0),
    gearbox: at(gbLower, 0, 1.6, 2.3),
    generator: at(genFrame, 0, GEN.r, (GEN.z0 + GEN.z1) / 2),
    converter: at(conv, 0, CONV.y1, (CONV.z0 + CONV.z1) / 2),
    yawRing: at(nacelle, 0, TY1 + 0.4, 2.2),
    towerMid: at(root, 0, (TY0 + TY1) / 2, lerp(L.towerRBot, L.towerRTop, 0.5)),
    transformer: at(trafo, 0, 0.4, 0),
    gis: at(gis, 0, 0.9, 0.65),
  });

  return {
    root,
    nacelle,
    update,
    anchors,
    casingMeshes,
    M,
    L,
    setCut,
    CLIP,
    cap,
    get cut() {
      return cutNow;
    },
  };
}
