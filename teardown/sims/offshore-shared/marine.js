// The sea side of the 10 MW offshore monopile: the moving sea surface over an ocean section, the traffic-yellow
// transition piece with its grout joint, boat landing and working platform, the thick-walled monopile with its soil
// plug, the four geological strata, the scour protection, the buried cable trench and its hardware, the J-tube and the
// articulated CPS. Units are metres; Y = 0 is Mean Sea Level, the seabed is at -30 m, the pile toe at -58 m and the
// bedrock base at -62 m. Every elevation comes from ./layout.js so the tower, the electrical path and this foundation
// cannot drift apart.
//
// update(state) animates the water from the sea state, fades the casings to glass, opens the section and lifts the
// parts for the exploded view; anchors() returns the world points the callouts name. The cut plane is the stage's
// single shared plane (normal -X): it keeps x < cutX, so section mode removes the +X half of the machine and ground.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {ELEC_STAGES, L, PALETTE} from './layout.js';

const V3 = THREE.Vector3;
const TAU = Math.PI * 2;
const D2R = Math.PI / 180;

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const clamp01 = (x) => clamp(x, 0, 1);
const lerp = (a, b, k) => a + (b - a) * k;
const num = (v, d) => (Number.isFinite(v) ? v : d);
/** smoothstep that also survives a > b (ANGLE returns 0 for the reversed form). */
const smooth01 = (a, b, x) => {
  if (a === b) return x < a ? 0 : 1;
  if (a > b) return 1 - smooth01(b, a, x);
  const u = clamp01((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};
const mulberry = (seed) => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// ---------------------------------------------------------------- canvas textures (deterministic, no network)
const canvas2d = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
};
const texFrom = (c, {repeat = [1, 1], srgb = true, aniso = 4, clampEdge = false} = {}) => {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = clampEdge ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
};
const rgb = (r, g, b, a) => `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${a})`;

/** Silt: mottled marine mud with fine laminae and a scatter of shell fragments. */
function paintSilt() {
  const rnd = mulberry(1107);
  const [c, g] = canvas2d(256, 256);
  g.fillStyle = L.strata[0].color;
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 520; i++) {
    const x = rnd() * 256, y = rnd() * 256, r = 1 + rnd() * 7;
    g.fillStyle = rgb(92 + rnd() * 52, 86 + rnd() * 46, 72 + rnd() * 38, 0.06 + rnd() * 0.1);
    g.beginPath();
    g.ellipse(x, y, r, r * (0.35 + rnd() * 0.5), rnd() * TAU, 0, TAU);
    g.fill();
  }
  for (let i = 0; i < 24; i++) {
    const y = rnd() * 256;
    g.strokeStyle = rgb(42, 38, 31, 0.06 + rnd() * 0.1);
    g.lineWidth = 1 + rnd() * 2;
    g.beginPath();
    for (let x = 0; x <= 256; x += 16) g.lineTo(x, y + Math.sin((x / 256) * TAU * 2 + i) * 1.4);
    g.stroke();
  }
  for (let i = 0; i < 46; i++) {
    const x = rnd() * 256, y = rnd() * 256;
    g.strokeStyle = rgb(214, 208, 190, 0.35 + rnd() * 0.3);
    g.lineWidth = 1;
    g.beginPath();
    g.arc(x, y, 1.4 + rnd() * 2.4, 0.2, Math.PI * 1.35);
    g.stroke();
  }
  return texFrom(c);
}

/** Silty fine sand: grain speckle, ripple laminae, a few small pebbles. */
function paintSand() {
  const rnd = mulberry(2203);
  const [c, g] = canvas2d(256, 256);
  g.fillStyle = L.strata[1].color;
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) {
    const v = 150 + rnd() * 74;
    g.fillStyle = rgb(v, v * 0.89, v * 0.67, 0.14 + rnd() * 0.3);
    g.beginPath();
    g.arc(rnd() * 256, rnd() * 256, 0.5 + rnd() * 1.5, 0, TAU);
    g.fill();
  }
  for (let i = 0; i < 22; i++) {
    g.fillStyle = rgb(86, 72, 48, 0.05 + rnd() * 0.08);
    g.fillRect(0, rnd() * 256, 256, 1 + rnd() * 3);
  }
  for (let i = 0; i < 54; i++) {
    const x = rnd() * 256, y = rnd() * 256, r = 1.4 + rnd() * 3;
    g.fillStyle = rgb(96, 84, 62, 0.18 + rnd() * 0.3);
    g.beginPath();
    g.ellipse(x, y, r, r * (0.6 + rnd() * 0.4), rnd() * TAU, 0, TAU);
    g.fill();
  }
  return texFrom(c);
}

/** Dense sand and gravel over stiff clay: pebbles, clay smears, diagonal bedding. */
function paintClay() {
  const rnd = mulberry(3319);
  const [c, g] = canvas2d(256, 256);
  g.fillStyle = L.strata[2].color;
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 140; i++) {
    const x = rnd() * 256, y = rnd() * 256, r = 2 + rnd() * 9;
    g.fillStyle = rgb(108 + rnd() * 46, 92 + rnd() * 38, 70 + rnd() * 30, 0.08 + rnd() * 0.16);
    g.beginPath();
    g.ellipse(x, y, r, r * (0.3 + rnd() * 0.5), rnd() * TAU, 0, TAU);
    g.fill();
  }
  for (let i = 0; i < 110; i++) {
    const x = rnd() * 256, y = rnd() * 256, r = 1.2 + rnd() * 3.4;
    g.fillStyle = rgb(132 + rnd() * 52, 118 + rnd() * 40, 96 + rnd() * 30, 0.25 + rnd() * 0.35);
    g.beginPath();
    g.ellipse(x, y, r, r * (0.55 + rnd() * 0.4), rnd() * TAU, 0, TAU);
    g.fill();
    g.strokeStyle = rgb(54, 46, 36, 0.25);
    g.lineWidth = 0.8;
    g.stroke();
  }
  for (let i = 0; i < 18; i++) {
    g.strokeStyle = rgb(74, 62, 48, 0.16 + rnd() * 0.14);
    g.lineWidth = 1 + rnd() * 2.5;
    const y = rnd() * 256;
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(256, y + (rnd() - 0.5) * 30);
    g.stroke();
  }
  return texFrom(c);
}

/** Weathered bedrock: blocky facets, joints and diagonal fractures. */
function paintRock() {
  const rnd = mulberry(4421);
  const [c, g] = canvas2d(256, 256);
  g.fillStyle = L.strata[3].color;
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 70; i++) {
    const x = rnd() * 256, y = rnd() * 256, r = 8 + rnd() * 34;
    g.fillStyle = rgb(70 + rnd() * 34, 74 + rnd() * 34, 80 + rnd() * 34, 0.1 + rnd() * 0.16);
    g.beginPath();
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TAU + rnd() * 0.5;
      const rr = r * (0.6 + rnd() * 0.6);
      if (k === 0) g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      else g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.closePath();
    g.fill();
  }
  for (let i = 0; i < 26; i++) {
    g.strokeStyle = rgb(28, 31, 36, 0.25 + rnd() * 0.35);
    g.lineWidth = 0.8 + rnd() * 1.8;
    g.beginPath();
    let x = rnd() * 256, y = rnd() * 256;
    g.moveTo(x, y);
    for (let k = 0; k < 4; k++) {
      x += (rnd() - 0.2) * 60;
      y += (rnd() - 0.5) * 50;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  for (let i = 0; i < 14; i++) {
    g.strokeStyle = rgb(146, 152, 160, 0.14 + rnd() * 0.12);
    g.lineWidth = 0.8;
    const y = rnd() * 256;
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(256, y + (rnd() - 0.5) * 10);
    g.stroke();
  }
  return texFrom(c);
}

/** Painted steel for the transition piece: a soft brush streak, four panel seams, weathering at both ends. */
function paintTp() {
  const rnd = mulberry(5527);
  const [c, g] = canvas2d(128, 256);
  g.fillStyle = PALETTE.tpYellow;
  g.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 130; i++) {
    g.fillStyle = rgb(150, 108, 0, 0.02 + rnd() * 0.05);
    g.fillRect(rnd() * 128, 0, 1 + rnd() * 2.5, 256);
  }
  g.fillStyle = rgb(96, 70, 0, 0.3);
  g.fillRect(0, 0, 2, 256);
  g.fillStyle = rgb(255, 235, 150, 0.16);
  g.fillRect(2, 0, 1.5, 256);
  const top = g.createLinearGradient(0, 0, 0, 34);
  top.addColorStop(0, rgb(120, 88, 12, 0.4));
  top.addColorStop(1, rgb(120, 88, 12, 0));
  g.fillStyle = top;
  g.fillRect(0, 0, 128, 34);
  const bot = g.createLinearGradient(0, 232, 0, 256);
  bot.addColorStop(0, rgb(60, 46, 12, 0));
  bot.addColorStop(1, rgb(60, 46, 12, 0.35));
  g.fillStyle = bot;
  g.fillRect(0, 232, 128, 24);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = rgb(90, 68, 10, 0.04 + rnd() * 0.07);
    g.beginPath();
    g.arc(rnd() * 128, rnd() * 256, 0.4 + rnd() * 1.2, 0, TAU);
    g.fill();
  }
  return texFrom(c, {repeat: [4, 1]});
}

/** The monopile's steel: submerged growth, a rusted splash band, weld seams every 8 m and a vertical seam. */
function paintPile() {
  const rnd = mulberry(6613);
  const [c, g] = canvas2d(128, 512);
  const grd = g.createLinearGradient(0, 0, 0, 512);
  grd.addColorStop(0, '#7d848c');
  grd.addColorStop(1, '#626a72');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 512);
  // submerged growth: y -1 .. -13 m -> canvas 56 .. 152 (canvas top is the pile top at +6 m)
  const grow = g.createLinearGradient(0, 56, 0, 168);
  grow.addColorStop(0, rgb(58, 74, 56, 0.5));
  grow.addColorStop(0.55, rgb(54, 72, 58, 0.34));
  grow.addColorStop(1, rgb(58, 74, 58, 0));
  g.fillStyle = grow;
  g.fillRect(0, 56, 128, 112);
  // rusted splash band just above and below the waterline (canvas 0..56 is +6 .. -1 m)
  const splash = g.createLinearGradient(0, 0, 0, 56);
  splash.addColorStop(0, rgb(118, 84, 50, 0.12));
  splash.addColorStop(0.75, rgb(136, 92, 48, 0.36));
  splash.addColorStop(1, rgb(108, 78, 46, 0.22));
  g.fillStyle = splash;
  g.fillRect(0, 0, 128, 56);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = rgb(90 + rnd() * 50, 94 + rnd() * 46, 96 + rnd() * 40, 0.03 + rnd() * 0.09);
    g.beginPath();
    g.arc(rnd() * 128, rnd() * 512, 0.4 + rnd() * 1.3, 0, TAU);
    g.fill();
  }
  for (let y = 16; y < 512; y += 64) {
    g.fillStyle = rgb(205, 210, 216, 0.22);
    g.fillRect(0, y, 128, 2);
    g.fillStyle = rgb(28, 32, 36, 0.32);
    g.fillRect(0, y + 2, 128, 1);
  }
  g.fillStyle = rgb(28, 32, 36, 0.28);
  g.fillRect(64, 0, 1.5, 512);
  return texFrom(c);
}

/** The ocean section's vertical gradient: bright sea blue at MSL, deep blue at the mudline. */
function paintWater() {
  const [c, g] = canvas2d(16, 512);
  const grd = g.createLinearGradient(0, 0, 0, 512);
  grd.addColorStop(0, '#1c7ea8');
  grd.addColorStop(0.4, '#15688f');
  grd.addColorStop(1, '#0a3552');
  g.fillStyle = grd;
  g.fillRect(0, 0, 16, 512);
  return texFrom(c, {clampEdge: true});
}

/** White breakwater foam: a speckled annulus, eaten through with holes. */
function paintFoam() {
  const rnd = mulberry(7727);
  const [c, g] = canvas2d(512, 512);
  for (let i = 0; i < 460; i++) {
    const a = rnd() * TAU;
    const rr = 148 + rnd() * 108;
    const x = 256 + Math.cos(a) * rr;
    const y = 256 + Math.sin(a) * rr;
    const s = 2 + rnd() * 9;
    g.fillStyle = `rgba(255,255,255,${0.12 + rnd() * 0.62})`;
    g.beginPath();
    g.ellipse(x, y, s, s * (0.45 + rnd() * 0.6), a, 0, TAU);
    g.fill();
  }
  for (let i = 0; i < 150; i++) {
    const a = rnd() * TAU;
    const rr = 128 + rnd() * 24;
    g.fillStyle = `rgba(255,255,255,${0.08 + rnd() * 0.26})`;
    g.beginPath();
    g.arc(256 + Math.cos(a) * rr, 256 + Math.sin(a) * rr, 1 + rnd() * 4, 0, TAU);
    g.fill();
  }
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 90; i++) {
    const a = rnd() * TAU;
    const rr = 140 + rnd() * 116;
    const s = 2 + rnd() * 7;
    g.fillStyle = `rgba(0,0,0,${0.35 + rnd() * 0.45})`;
    g.beginPath();
    g.ellipse(256 + Math.cos(a) * rr, 256 + Math.sin(a) * rr, s, s * 0.6, a, 0, TAU);
    g.fill();
  }
  g.globalCompositeOperation = 'source-over';
  return texFrom(c, {clampEdge: true});
}

/** Steel grating for the platforms and the deck: dark bearing bars on a light frame. */
function paintGrating() {
  const [c, g] = canvas2d(128, 128);
  g.fillStyle = '#8d949b';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(52,58,64,0.82)';
  g.lineWidth = 3;
  for (let i = 0; i <= 128; i += 16) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i, 128);
    g.stroke();
    g.beginPath();
    g.moveTo(0, i);
    g.lineTo(128, i);
    g.stroke();
  }
  g.strokeStyle = 'rgba(200,208,214,0.45)';
  g.lineWidth = 1;
  for (let i = 3; i <= 128; i += 16) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i, 128);
    g.stroke();
  }
  return texFrom(c);
}

/** Concrete: mattress and grout speckle with formwork seams. */
function paintConcrete() {
  const rnd = mulberry(8831);
  const [c, g] = canvas2d(256, 256);
  g.fillStyle = '#b7b2a7';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1800; i++) {
    const v = 140 + rnd() * 70;
    g.fillStyle = rgb(v, v * 0.985, v * 0.93, 0.08 + rnd() * 0.2);
    g.beginPath();
    g.arc(rnd() * 256, rnd() * 256, 0.4 + rnd() * 1.8, 0, TAU);
    g.fill();
  }
  for (let i = 0; i < 6; i++) {
    g.strokeStyle = rgb(96, 92, 84, 0.12 + rnd() * 0.1);
    g.lineWidth = 1 + rnd() * 1.5;
    g.beginPath();
    g.moveTo(0, 20 + i * 42);
    g.lineTo(256, 20 + i * 42 + (rnd() - 0.5) * 8);
    g.stroke();
  }
  for (let i = 0; i < 40; i++) {
    g.fillStyle = rgb(150, 92, 54, 0.08 + rnd() * 0.12);
    g.beginPath();
    g.arc(rnd() * 256, rnd() * 256, 1 + rnd() * 3, 0, TAU);
    g.fill();
  }
  return texFrom(c);
}

function makeTextures() {
  return {
    silt: paintSilt(),
    sand: paintSand(),
    clay: paintClay(),
    rock: paintRock(),
    pile: paintPile(),
    paint: paintTp(),
    water: paintWater(),
    foam: paintFoam(),
    grating: paintGrating(),
    concrete: paintConcrete(),
  };
}

// ---------------------------------------------------------------- geometry helpers
/** Box whose UVs are scaled by face size, so one tile is roughly `tile` metres on every face. */
function boxUV(w, h, d, tile = 4) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [
    [d, h], [d, h],
    [w, d], [w, d],
    [w, h], [w, h],
  ];
  for (let f = 0; f < 6; f++) {
    const [du, dv] = dims[f];
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, (uv.getX(k) * du) / tile, (uv.getY(k) * dv) / tile);
    }
  }
  uv.needsUpdate = true;
  return g;
}
/** Plane whose UVs are scaled by size (for the cut faces). */
function planeUV(w, h, tile = 4) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / tile, (uv.getY(i) * h) / tile);
  return g;
}
const mergeFlat = (geos) => mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)));
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

export function buildMarine(clipPlane) {
  const root = new THREE.Group();
  root.name = 'marineFoundation';
  const CLIP = clipPlane && clipPlane.isPlane ? clipPlane : new THREE.Plane(new V3(-1, 0, 0), L.exportEndX + 5);

  const TX = makeTextures();

  // materials that carry the section plane, and the meshes each subsystem exposes to the stage
  const cutMats = [];
  const clip = (m) => {
    if (m && !cutMats.includes(m)) cutMats.push(m);
    return m;
  };
  const casingMeshes = [];
  const oceanMeshes = [];
  const caps = [];
  const glassMats = [];
  const innerMats = [];

  const std = (color, roughness, metalness, extra = {}) => new THREE.MeshStandardMaterial({color, roughness, metalness, ...extra});
  const phys = (color, roughness, metalness, extra = {}) =>
    new THREE.MeshPhysicalMaterial({color, roughness, metalness, clearcoat: 0.3, clearcoatRoughness: 0.5, envMapIntensity: 0.5, ...extra});

  const M = {
    tp: phys('#ffffff', 0.52, 0.22, {map: TX.paint, envMapIntensity: 0.5, emissive: new THREE.Color('#6b4f00'), emissiveIntensity: 0}),
    tpIn: std('#8a6c14', 0.68, 0.3, {side: THREE.BackSide}),
    tpSteel: std('#565d65', 0.5, 0.72),
    bolt: std('#b9c1c9', 0.32, 1),
    grout: std('#ffffff', 0.95, 0, {map: TX.concrete}),
    deck: std('#ffffff', 0.62, 0.32, {map: TX.grating, side: THREE.DoubleSide}),
    rail: std(PALETTE.tpYellow, 0.55, 0.2),
    rubber: std('#1c1d1f', 0.9, 0),
    anode: std('#8f9599', 0.6, 0.3),
    bracket: std('#4a4f55', 0.6, 0.6),
    pile: std('#ffffff', 0.62, 0.48, {map: TX.pile}),
    pileIn: std('#3f444b', 0.7, 0.4, {side: THREE.BackSide}),
    seam: std('#9aa0a6', 0.5, 0.8),
    silt: std('#ffffff', 0.98, 0, {map: TX.silt, side: THREE.FrontSide}),
    sand: std('#ffffff', 0.98, 0, {map: TX.sand, side: THREE.FrontSide}),
    clay: std('#ffffff', 0.98, 0, {map: TX.clay, side: THREE.FrontSide}),
    rock: std('#ffffff', 0.96, 0, {map: TX.rock, side: THREE.FrontSide, emissive: new THREE.Color('#1b1f24'), emissiveIntensity: 0}),
    scour: std('#56534c', 0.96, 0.02, {flatShading: true}),
    rockChunk: std('#ffffff', 0.93, 0.02, {flatShading: true}),
    foam: new THREE.MeshBasicMaterial({map: TX.foam, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4}),
  };
  // The buried route is never cut. The section removes the ground around it and leaves the cable's own hardware
  // standing, exactly as the electrical path stays whole: the J-tube, the CPS, the trench furniture, the joint box and
  // the CP skid are what the "underground facilities" view is about, and they all sit on the +X side the plane takes.
  const K = {
    jtube: std('#828a92', 0.42, 0.6, {transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide}),
    bell: std('#788088', 0.48, 0.62, {side: THREE.DoubleSide}),
    bracket: std('#4a4f55', 0.6, 0.6),
    rubber: std('#1c1d1f', 0.9, 0),
    gravel: std('#ffffff', 0.95, 0, {map: TX.sand}),
    backfill: std('#ffffff', 0.98, 0, {map: TX.sand}),
    concrete: std('#ffffff', 0.92, 0, {map: TX.concrete}),
    seam: std('#9aa0a6', 0.5, 0.8),
    bolt: std('#b9c1c9', 0.32, 1),
    joint: std('#c9a227', 0.55, 0.3),
    jointD: std('#4a5057', 0.55, 0.55),
    sensor: std('#2f7d9a', 0.5, 0.4),
    cpsY: std(PALETTE.tpYellow, 0.55, 0.25),
    cpsD: std('#4c5258', 0.6, 0.45),
    anode: std('#8f9599', 0.6, 0.3),
    cpCable: std('#a8663a', 0.45, 0.8),
    rail: std(PALETTE.tpYellow, 0.55, 0.2),
  };
  // section faces (never clipped — sit slightly inside the kept half x < cutX facing +X)
  const capOpts = (f, extra = {}) => ({side: THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: f, polygonOffsetUnits: f * 2, ...extra});
  const cutSteel = std('#9aa1a8', 0.55, 0.55, capOpts(-3));
  const cutYellow = std('#d9a70a', 0.6, 0.3, capOpts(-4));
  const cutGrout = std('#d3d0c7', 0.96, 0, capOpts(-3));
  const capSilt = std('#ffffff', 0.98, 0, capOpts(-1, {map: TX.silt}));
  const capSand = std('#ffffff', 0.98, 0, capOpts(-1, {map: TX.sand}));
  const capClay = std('#ffffff', 0.98, 0, capOpts(-1, {map: TX.clay}));
  const capRock = std('#ffffff', 0.96, 0, capOpts(-1, {map: TX.rock}));
  // clipped soil-plug body materials (distinct from unclipped section-cap planes)
  const cutSilt = std('#ffffff', 0.98, 0, {map: TX.silt, side: THREE.FrontSide});
  const cutSand = std('#ffffff', 0.98, 0, {map: TX.sand, side: THREE.FrontSide});
  const cutClay = std('#ffffff', 0.98, 0, {map: TX.clay, side: THREE.FrontSide});
  const cutRock = std('#ffffff', 0.96, 0, {map: TX.rock, side: THREE.FrontSide});

  const add = (parent, geo, mat, o = {}) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = o.shadow !== false;
    m.receiveShadow = o.receive !== false;
    if (o.order !== undefined) m.renderOrder = o.order;
    if (o.name) m.name = o.name;
    parent.add(m);
    return m;
  };
  const addTube = (parent, a, b, r, mat, seg = 8, o = {}) => {
    const A = new V3(a[0], a[1], a[2]);
    const B = new V3(b[0], b[1], b[2]);
    const d = B.clone().sub(A);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), seg, 1, false), mat);
    m.position.copy(A).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(new V3(0, 1, 0), d.normalize());
    m.castShadow = o.shadow !== false;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const grp = (parent, name) => {
    const g = new THREE.Group();
    if (name) g.name = name;
    parent.add(g);
    return g;
  };
  /** A section-face quad or strip at the cut plane, angled to face +X (the open side). */
  const cutCap = (parent, geo, mat, y, z, off, limit = 999) => {
    const m = new THREE.Mesh(geo, mat);
    m.rotation.y = Math.PI / 2;
    m.position.set(off, y, z);
    m.castShadow = false;
    m.receiveShadow = false;
    m.userData.off = off;
    m.userData.limit = limit;
    m.visible = false;
    parent.add(m);
    caps.push(m);
    return m;
  };

  // ================================================================ ocean section (surface, body, depth scale)
  const ocean = grp(root, 'ocean');
  const halfX = L.oceanHalfX;
  const halfZ = L.oceanHalfZ;
  const depth = L.mslY - L.seabedY; // 30 m

  const SEG_X = 80;
  const SEG_Z = 64;
  const surfGeo = new THREE.PlaneGeometry(halfX * 2, halfZ * 2, SEG_X, SEG_Z).rotateX(-Math.PI / 2);
  const sPos = surfGeo.attributes.position;
  const sNrm = surfGeo.attributes.normal;
  const baseXZ = new Float32Array(sPos.count * 2);
  for (let i = 0; i < sPos.count; i++) {
    baseXZ[i * 2] = sPos.getX(i);
    baseXZ[i * 2 + 1] = sPos.getZ(i);
  }
  const surfMat = clip(
    phys(PALETTE.oceanTop, 0.5, 0.05, {
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 2,
      clearcoat: 0.7,
      clearcoatRoughness: 0.18,
      envMapIntensity: 0.85,
    }),
  );
  const surface = add(ocean, surfGeo, surfMat, {shadow: false, receive: false, order: 2.2, name: 'seaSurface'});
  oceanMeshes.push(surface);

  // Outer water walls use FrontSide (facing outward) and stop slightly clear of the seabed & wave troughs
  // so rotating the camera never flips front/back alpha sorting or Z-fights the seabed rim.
  const wallH = depth - 0.5;
  const wallY = -depth / 2 - 0.1;
  const wallMat = clip(
    new THREE.MeshBasicMaterial({map: TX.water, transparent: true, opacity: 0.34, side: THREE.FrontSide, depthWrite: false, toneMapped: true}),
  );
  const wall = (w, h, x, y, z, rotY) => {
    const m = add(ocean, new THREE.PlaneGeometry(w, h), wallMat, {shadow: false, receive: false, order: 1});
    m.position.set(x, y, z);
    m.rotation.y = rotY;
    oceanMeshes.push(m);
    return m;
  };
  wall((halfX - 0.08) * 2, wallH, 0, wallY, halfZ - 0.08, 0); // +Z
  wall((halfX - 0.08) * 2, wallH, 0, wallY, -(halfZ - 0.08), Math.PI); // -Z
  wall((halfZ - 0.08) * 2, wallH, halfX - 0.08, wallY, 0, Math.PI / 2); // +X
  wall((halfZ - 0.08) * 2, wallH, -(halfX - 0.08), wallY, 0, -Math.PI / 2); // -X

  // the body's cut face, facing +X inside the kept half so section mode reads as a clean slice of water
  const waterCapMat = new THREE.MeshBasicMaterial({map: TX.water, transparent: true, opacity: 0.3, side: THREE.FrontSide, depthWrite: false});
  const waterCap = new THREE.Mesh(new THREE.PlaneGeometry((halfZ - 0.1) * 2, wallH), waterCapMat);
  waterCap.rotation.y = Math.PI / 2;
  waterCap.position.set(-0.1, wallY, 0);
  waterCap.renderOrder = 1.5;
  waterCap.castShadow = false;
  waterCap.receiveShadow = false;
  waterCap.visible = false;
  oceanMeshes.push(waterCap);
  ocean.add(waterCap);

  // depth reference lines and a slim scale post on the open corner
  const lineMat = clip(new THREE.LineBasicMaterial({color: '#bfe7f5', transparent: true, opacity: 0.34, depthWrite: false}));
  const ringPts = [];
  const levelLoop = (y) => {
    const p = [
      [-halfX, y, halfZ],
      [halfX, y, halfZ],
      [halfX, y, -halfZ],
      [-halfX, y, -halfZ],
    ];
    for (let i = 0; i < 4; i++) {
      const a = p[i], b = p[(i + 1) % 4];
      ringPts.push(a[0], a[1], a[2], b[0], b[1], b[2]);
    }
  };
  levelLoop(0.02);
  levelLoop(-10);
  levelLoop(-20);
  levelLoop(-30.02);
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(ringPts, 3));
  const depthLines = new THREE.LineSegments(lineGeo, lineMat);
  depthLines.renderOrder = 1.2;
  ocean.add(depthLines);

  const POST_X = -halfX + 0.8;
  const POST_Z = halfZ - 0.7;
  const postMat = clip(std('#cfe4ee', 0.6, 0.15));
  add(ocean, new THREE.CylinderGeometry(0.09, 0.09, depth + 0.6, 10).translate(POST_X, -depth / 2 + 0.3, POST_Z), postMat, {shadow: false});
  const ticks = [];
  for (let y = 0; y >= -depth; y -= 2) {
    const big = Math.abs(y % 10) < 0.001;
    const w = big ? 3.0 : 1.5;
    ticks.push(new THREE.BoxGeometry(w, 0.05, 0.05).translate(POST_X + w / 2, y, POST_Z));
  }
  add(ocean, mergeFlat(ticks), postMat, {shadow: false});

  // readable depth labels, always facing the camera
  const labelSprites = [];
  const makeLabel = (text) => {
    const size = 44;
    const pad = 16;
    let c, g;
    [c, g] = canvas2d(8, 8);
    g.font = `600 ${size}px "Segoe UI", "Microsoft YaHei", Inter, sans-serif`;
    const w = Math.ceil(g.measureText(text).width) + pad * 2;
    [c, g] = canvas2d(w, Math.round(size * 1.55));
    g.font = `600 ${size}px "Segoe UI", "Microsoft YaHei", Inter, sans-serif`;
    g.fillStyle = 'rgba(5, 30, 45, 0.6)';
    g.beginPath();
    g.roundRect(0, 0, c.width, c.height, 10);
    g.fill();
    g.strokeStyle = 'rgba(190, 235, 250, 0.3)';
    g.lineWidth = 2;
    g.beginPath();
    g.roundRect(1, 1, c.width - 2, c.height - 2, 9);
    g.stroke();
    g.fillStyle = '#eaf7fc';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, c.width / 2, c.height / 2 + 1);
    const tex = texFrom(c, {clampEdge: true});
    const mat = new THREE.SpriteMaterial({map: tex, transparent: true, depthWrite: false, opacity: 0.92});
    const sp = new THREE.Sprite(mat);
    const h = 2.1;
    sp.scale.set((h * c.width) / c.height, h, 1);
    sp.position.set(POST_X + 4.4, 0, halfZ + 1.7);
    ocean.add(sp);
    labelSprites.push(mat);
    return sp;
  };
  makeLabel('0 m (MSL)').position.y = 0.6;
  makeLabel('-10 m').position.y = -10;
  makeLabel('-20 m').position.y = -20;
  makeLabel('-30 m (海床)').position.y = -30;

  // ================================================================ transition piece, grout joint, boat landing
  const tp = grp(root, 'transitionPiece');
  const TP_R = L.tpR; // 3.9
  const TP_W = 0.1; // visual wall
  const TP_IN = TP_R - TP_W; // 3.80
  const TP_H = L.tpTopY - L.tpBotY;
  const TP_YC = (L.tpTopY + L.tpBotY) / 2;

  const tpSkin = add(tp, new THREE.CylinderGeometry(TP_R, TP_R, TP_H, 80, 1, true).translate(0, TP_YC, 0), M.tp, {name: 'tpSleeve'});
  const tpLining = add(tp, new THREE.CylinderGeometry(TP_IN, TP_IN, TP_H, 80, 1, true).translate(0, TP_YC, 0), M.tpIn);
  clip(M.tp);
  clip(M.tpIn);
  casingMeshes.push(tpSkin);
  glassMats.push({mat: M.tp, r0: 0.52, e0: 0.5});
  innerMats.push({mat: M.tpIn, r0: 0.68});

  // a wet, darker band at the waterline (clear radial offset + polygonOffset to avoid Z-fighting at long range)
  const wetBandMat = clip(std('#8a6a12', 0.72, 0.2, {polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2}));
  add(tp, new THREE.CylinderGeometry(TP_R + 0.04, TP_R + 0.04, 0.38, 80, 1, true), wetBandMat, {shadow: false});
  glassMats.push({mat: wetBandMat, r0: 0.72, e0: 0.35});
  // weld seams
  const tpmSeams = [];
  for (const y of [-0.6, 3.2, 7.4, 11.6, 15.0]) tpmSeams.push(new THREE.TorusGeometry(TP_R + 0.032, 0.032, 5, 80).rotateX(Math.PI / 2).translate(0, y, 0));
  add(tp, mergeFlat(tpmSeams), M.tpSteel, {shadow: false});

  // top flange, tower-base bolts and the annulus the tower lands on
  add(tp, new THREE.RingGeometry(3.4, 4.0, 80).rotateX(-Math.PI / 2).translate(0, L.tpTopY + 0.03, 0), M.tpSteel);
  add(tp, new THREE.CylinderGeometry(TP_R + 0.12, TP_R + 0.12, 0.24, 80, 1, true).translate(0, L.tpTopY - 0.12, 0), M.tpSteel);
  {
    const boltGeo = mergeFlat([new THREE.CylinderGeometry(0.055, 0.055, 0.2, 8), new THREE.CylinderGeometry(0.095, 0.095, 0.08, 6).translate(0, 0.13, 0)]);
    const bolts = new THREE.InstancedMesh(boltGeo, M.bolt, 36);
    const mtx = new THREE.Matrix4();
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * TAU;
      mtx.makeTranslation(Math.cos(a) * 3.66, L.tpTopY + 0.12, Math.sin(a) * 3.66);
      bolts.setMatrixAt(i, mtx);
    }
    bolts.castShadow = true;
    tp.add(bolts);
  }

  // bottom skirt and the rubber seal around the pile
  const skirtMat = clip(std('#a07d11', 0.62, 0.3, {side: THREE.DoubleSide}));
  add(tp, new THREE.CylinderGeometry(4.08, 4.34, 0.66, 80, 1, true).translate(0, L.tpBotY - 0.3, 0), skirtMat);
  add(tp, new THREE.TorusGeometry(3.94, 0.1, 6, 80).rotateX(Math.PI / 2).translate(0, L.tpBotY + 0.05, 0), M.rubber, {shadow: false});

  // grout joint: non-overlapping annulus strictly between monopile (3.75) and TP inner lining (3.80)
  const GR_OUT = 3.79;
  const GR_IN = 3.76;
  const GROUT_T = L.groutTopY - L.groutBotY;
  const groutGrp = grp(tp, 'groutJoint');
  add(groutGrp, new THREE.CylinderGeometry(GR_OUT, GR_OUT, GROUT_T, 72, 1, true), M.grout);
  add(groutGrp, new THREE.CylinderGeometry(GR_IN, GR_IN, GROUT_T, 72, 1, true), M.grout, {shadow: false});
  add(groutGrp, new THREE.RingGeometry(GR_IN, GR_OUT, 72).rotateX(-Math.PI / 2).translate(0, L.groutTopY, 0), M.grout);
  add(groutGrp, new THREE.RingGeometry(GR_IN, GR_OUT, 72).rotateX(-Math.PI / 2).translate(0, L.groutBotY, 0), M.grout);
  clip(M.grout);

  // hang-off platform (cable deck) and the upper platform under the tower flange
  const hangoffDeck = grp(tp, 'hangoff');
  add(hangoffDeck, new THREE.RingGeometry(1.2, 3.76, 72).rotateX(-Math.PI / 2).translate(0, L.hangoffY, 0), M.deck);
  add(hangoffDeck, new THREE.CylinderGeometry(3.76, 3.76, 0.14, 72, 1, true).translate(0, L.hangoffY - 0.07, 0), M.tpSteel, {shadow: false});
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    addTube(hangoffDeck, [Math.cos(a) * 1.4, L.hangoffY - 0.1, Math.sin(a) * 1.4], [Math.cos(a) * 3.72, L.hangoffY - 0.1, Math.sin(a) * 3.72], 0.055, M.tpSteel, 6, {shadow: false});
  }
  {
    // the cable hang-off bracket: a steel cheek with three clamps where the 66 kV cable is seized
    add(hangoffDeck, box(0.5, 1.0, 0.2), M.tpSteel).position.set(3.0, L.hangoffY + 0.55, 0);
    const clamps = [];
    for (let i = 0; i < 3; i++) clamps.push(new THREE.TorusGeometry(0.19, 0.05, 6, 14).rotateX(Math.PI / 2).translate(3.0, L.hangoffY + 0.3 + i * 0.26, 0));
    add(hangoffDeck, mergeFlat(clamps), M.bracket, {shadow: false});
  }
  const upperDeck = grp(tp, 'upperDeck');
  add(upperDeck, new THREE.RingGeometry(0.78, 3.76, 72).rotateX(-Math.PI / 2).translate(0, 15.8, 0), M.deck);
  add(upperDeck, new THREE.CylinderGeometry(3.76, 3.76, 0.12, 72, 1, true).translate(0, 15.74, 0), M.tpSteel, {shadow: false});
  // internal ladder between the two decks
  {
    const rungs = [];
    for (let y = L.hangoffY + 0.3; y < 15.75; y += 0.32) rungs.push(box(0.44, 0.03, 0.03).translate(2.62, y, 2.62));
    add(tp, mergeFlat(rungs), M.rail, {shadow: false});
    addTube(tp, [2.4, L.hangoffY + 0.2, 2.62], [2.4, 15.76, 2.62], 0.03, M.rail, 6, {shadow: false});
    addTube(tp, [2.84, L.hangoffY + 0.2, 2.62], [2.84, 15.76, 2.62], 0.03, M.rail, 6, {shadow: false});
  }

  // external working platform at +14.2 m: grating ring, yellow railing, kick plate and support steel
  const deck = grp(tp, 'workingPlatform');
  add(deck, new THREE.RingGeometry(3.9, 5.5, 84).rotateX(-Math.PI / 2).translate(0, L.tpPlatformY, 0), M.deck);
  add(deck, new THREE.CylinderGeometry(5.5, 5.5, 0.16, 84, 1, true).translate(0, L.tpPlatformY - 0.08, 0), M.tpSteel);
  add(deck, new THREE.CylinderGeometry(5.46, 5.46, 0.2, 84, 1, true).translate(0, L.tpPlatformY + 0.1, 0), M.rail, {shadow: false});
  {
    const beams = [];
    const braces = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      beams.push(box(1.62, 0.16, 0.18).rotateY(-a).translate(Math.cos(a) * 4.68, L.tpPlatformY - 0.14, Math.sin(a) * 4.68));
      braces.push(new THREE.CylinderGeometry(0.05, 0.05, 1.78, 6));
      const b = braces[braces.length - 1];
      b.rotateZ(Math.PI / 2 - Math.atan2(0.9, 1.6));
      b.rotateY(-a);
      b.translate(Math.cos(a) * 4.62, L.tpPlatformY - 0.72, Math.sin(a) * 4.62);
    }
    add(deck, mergeFlat(beams), M.tpSteel);
    add(deck, mergeFlat(braces), M.tpSteel, {shadow: false});
    const posts = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      posts.push(new THREE.CylinderGeometry(0.035, 0.035, 1.16, 6).translate(Math.cos(a) * 5.4, L.tpPlatformY + 0.68, Math.sin(a) * 5.4));
    }
    add(deck, mergeFlat(posts), M.rail, {shadow: false});
  }
  add(deck, new THREE.TorusGeometry(5.4, 0.04, 6, 96).rotateX(Math.PI / 2).translate(0, 15.28, 0), M.rail, {shadow: false});
  add(deck, new THREE.TorusGeometry(5.4, 0.032, 6, 96).rotateX(Math.PI / 2).translate(0, 14.85, 0), M.rail, {shadow: false});

  // boat landing on the +Z / -X side: two collision posts, rubber fenders, a yellow-black ladder and a rest cage
  const landing = grp(tp, 'boatLanding');
  {
    const A = 135 * D2R;
    const dir = [Math.cos(A), Math.sin(A)];
    const tan = [-Math.sin(A), Math.cos(A)];
    const R = 4.45;
    const sep = 1.35;
    const P1 = [dir[0] * R + tan[0] * sep, dir[1] * R + tan[1] * sep];
    const P2 = [dir[0] * R - tan[0] * sep, dir[1] * R - tan[1] * sep];
    for (const P of [P1, P2]) {
      add(landing, new THREE.CylinderGeometry(0.16, 0.16, 16.8, 12).translate(P[0], 6.1, P[1]), M.rail);
      add(landing, new THREE.CylinderGeometry(0.19, 0.19, 0.2, 12).translate(P[0], 14.5, P[1]), M.bracket, {shadow: false});
    }
    for (const y of [-1.6, 0.3, 2.2, 4.1, 6.0, 7.9, 9.8, 11.7]) {
      addTube(landing, [P1[0], y, P1[1]], [P2[0], y, P2[1]], 0.06, M.rail, 6, {shadow: false});
    }
    for (const y of [0.2, 3.1, 6.0, 8.9]) {
      addTube(landing, [P1[0], y, P1[1]], [P2[0], y + 1.6, P2[1]], 0.045, M.rail, 6, {shadow: false});
      addTube(landing, [P2[0], y, P2[1]], [P1[0], y + 1.6, P1[1]], 0.045, M.rail, 6, {shadow: false});
    }
    // fenders face the sea
    const fer = [];
    for (const P of [P1, P2]) {
      for (let k = 0; k < 4; k++) {
        const y = -0.4 + k * 2.6;
        fer.push(new THREE.CapsuleGeometry(0.24, 0.9, 4, 10).translate(P[0] + dir[0] * 0.34, y, P[1] + dir[1] * 0.34));
        fer.push(box(0.18, 0.34, 0.18).translate(P[0] + dir[0] * 0.2, y, P[1] + dir[1] * 0.2));
      }
    }
    add(landing, mergeFlat(fer), M.rubber);

    // ladder: stringers, alternating yellow / black rungs, rest cage
    const mid = [(P1[0] + P2[0]) / 2, (P1[1] + P2[1]) / 2];
    const off = 0.24;
    const lx = [mid[0] + tan[0] * off, mid[1] + tan[1] * off];
    const rx = [mid[0] - tan[0] * off, mid[1] - tan[1] * off];
    addTube(landing, [lx[0], -1.9, lx[1]], [lx[0], 14.1, lx[1]], 0.045, M.rail, 6, {shadow: false});
    addTube(landing, [rx[0], -1.9, rx[1]], [rx[0], 14.1, rx[1]], 0.045, M.rail, 6, {shadow: false});
    const rungY = [];
    const rungB = [];
    for (let y = -1.6, i = 0; y < 13.9; y += 0.33, i++) (i % 2 ? rungB : rungY).push(box(0.55, 0.04, 0.06).rotateY(-A).translate(mid[0], y, mid[1]));
    add(landing, mergeFlat(rungY), M.rail, {shadow: false});
    add(landing, mergeFlat(rungB), M.rubber, {shadow: false});
    const cage = [];
    for (const y of [8.2, 9.6, 11.0, 12.4]) {
      cage.push(new THREE.TorusGeometry(0.62, 0.03, 5, 18, Math.PI).rotateX(Math.PI / 2).rotateY(-A).translate(mid[0] - dir[0] * 0.12, y, mid[1] - dir[1] * 0.12));
    }
    add(landing, mergeFlat(cage), M.rail, {shadow: false});
    for (const s of [-0.55, 0, 0.55]) {
      const a = A + Math.PI + s;
      addTube(
        landing,
        [mid[0] + Math.cos(a) * 0.58, 8.2, mid[1] + Math.sin(a) * 0.58],
        [mid[0] + Math.cos(a) * 0.58, 12.4, mid[1] + Math.sin(a) * 0.58],
        0.022,
        M.rail,
        5,
        {shadow: false},
      );
    }
  }

  // davit crane on the working platform
  const crane = grp(tp, 'davit');
  {
    const A = -52 * D2R;
    const bx = Math.cos(A) * 4.55;
    const bz = Math.sin(A) * 4.55;
    add(crane, new THREE.CylinderGeometry(0.34, 0.42, 0.5, 20).translate(bx, L.tpPlatformY + 0.3, bz), M.rail);
    add(crane, new THREE.CylinderGeometry(0.15, 0.15, 2.9, 14).translate(bx, L.tpPlatformY + 1.9, bz), M.rail);
    add(crane, new THREE.CylinderGeometry(0.3, 0.3, 0.42, 16).translate(bx, L.tpPlatformY + 3.2, bz), M.bracket);
    const arm = new THREE.CatmullRomCurve3([
      new V3(bx, L.tpPlatformY + 3.25, bz),
      new V3(bx + Math.cos(A) * 0.9, L.tpPlatformY + 3.7, bz + Math.sin(A) * 0.9),
      new V3(bx + Math.cos(A) * 2.1, L.tpPlatformY + 3.62, bz + Math.sin(A) * 2.1),
      new V3(bx + Math.cos(A) * 2.7, L.tpPlatformY + 3.4, bz + Math.sin(A) * 2.7),
    ]);
    add(crane, new THREE.TubeGeometry(arm, 24, 0.085, 8, false), M.rail);
    add(crane, new THREE.CylinderGeometry(0.17, 0.17, 0.42, 12).rotateX(Math.PI / 2).translate(bx + Math.cos(A) * 2.55, L.tpPlatformY + 3.4, bz + Math.sin(A) * 2.55), M.bracket);
    const tip = [bx + Math.cos(A) * 2.62, L.tpPlatformY + 3.4, bz + Math.sin(A) * 2.62];
    addTube(crane, tip, [tip[0], L.tpPlatformY - 1.6, tip[2]], 0.018, M.bracket, 5, {shadow: false});
    add(crane, new THREE.TorusGeometry(0.12, 0.032, 6, 12).translate(tip[0], L.tpPlatformY - 1.64, tip[2]), M.bolt, {shadow: false});
    add(crane, new THREE.CylinderGeometry(0.026, 0.026, 0.1, 8).translate(tip[0], L.tpPlatformY - 1.53, tip[2]), M.bolt, {shadow: false});
  }

  // sacrificial anodes: one ring on the submerged TP, four on the monopile
  {
    const makeRing = (parent, y, count, radius, phase) => {
      const blocks = [];
      const straps = [];
      for (let i = 0; i < count; i++) {
        const a = phase + (i / count) * TAU;
        blocks.push(box(0.24, 0.55, 0.74).rotateY(-a).translate(Math.cos(a) * radius, y, Math.sin(a) * radius));
        straps.push(box(0.12, 0.3, 0.26).rotateY(-a).translate(Math.cos(a) * (radius - 0.13), y, Math.sin(a) * (radius - 0.13)));
      }
      add(parent, mergeFlat(blocks), M.anode);
      add(parent, mergeFlat(straps), M.bracket, {shadow: false});
    };
    makeRing(tp, -1.62, 6, 3.99, 0.4);
    clip(M.anode);
    clip(M.bracket);
  }

  // ================================================================ monopile, soil plug and marine growth
  const pile = grp(root, 'monopile');
  const MP_R = L.mpR;
  const MP_W = L.mpWall;
  const MP_IN = MP_R - MP_W;
  const PILE_H = L.mpTopY - L.mpToeY;
  const PILE_YC = (L.mpTopY + L.mpToeY) / 2;

  const pileSkin = add(pile, new THREE.CylinderGeometry(MP_R, MP_R, PILE_H, 84, 1, true).translate(0, PILE_YC, 0), M.pile, {name: 'monopileShell'});
  const pileLining = add(pile, new THREE.CylinderGeometry(MP_IN, MP_IN, PILE_H, 84, 1, true).translate(0, PILE_YC, 0), M.pileIn);
  clip(M.pile);
  clip(M.pileIn);
  casingMeshes.push(pileSkin);
  glassMats.push({mat: M.pile, r0: 0.62, e0: 0.48});
  innerMats.push({mat: M.pileIn, r0: 0.7});

  add(pile, new THREE.RingGeometry(MP_IN, MP_R, 84).rotateX(-Math.PI / 2).translate(0, L.mpTopY, 0), M.seam);
  add(pile, new THREE.RingGeometry(MP_IN, MP_R, 84).rotateX(-Math.PI / 2).translate(0, L.mpToeY, 0), M.seam);
  // toe reinforcement band
  add(pile, new THREE.CylinderGeometry(MP_R + 0.04, MP_R + 0.04, 1.3, 84, 1, true).translate(0, L.mpToeY + 0.65, 0), M.seam);
  // ring seams
  {
    const seams = [];
    for (let y = -6; y > L.mpToeY + 2; y -= 8) seams.push(new THREE.TorusGeometry(MP_R + 0.03, 0.028, 5, 84).rotateX(Math.PI / 2).translate(0, y, 0));
    add(pile, mergeFlat(seams), M.seam, {shadow: false});
  }
  // marine growth: a scatter of barnacle clusters on the submerged face
  {
    const rnd = mulberry(9091);
    const n = 120;
    const geo = new THREE.IcosahedronGeometry(1, 0);
    const mat = clip(std('#78836d', 0.92, 0.02, {flatShading: true}));
    const inst = new THREE.InstancedMesh(geo, mat, n);
    const mtx = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new V3();
    const s = new V3();
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU;
      const y = -1.6 - rnd() * 14;
      p.set(Math.cos(a) * (MP_R + 0.045), y, Math.sin(a) * (MP_R + 0.045));
      q.setFromEuler(new THREE.Euler(rnd() * TAU, rnd() * TAU, rnd() * TAU));
      const k = 0.05 + rnd() * 0.09;
      s.set(k, k * (0.6 + rnd() * 0.5), k);
      mtx.compose(p, q, s);
      inst.setMatrixAt(i, mtx);
    }
    inst.castShadow = false;
    inst.receiveShadow = true;
    pile.add(inst);
  }
  // pile anodes (the shallow one sits on the splash zone, the rest down the water column)
  {
    const blocks = [];
    const straps = [];
    for (const ring of [
      {y: -5.5, n: 8, ph: 0},
      {y: -12.0, n: 8, ph: 0.35},
      {y: -18.5, n: 8, ph: 0.7},
      {y: -25.0, n: 8, ph: 0.1},
    ]) {
      for (let i = 0; i < ring.n; i++) {
        const a = ring.ph + (i / ring.n) * TAU;
        blocks.push(box(0.24, 0.58, 0.78).rotateY(-a).translate(Math.cos(a) * (MP_R + 0.14), ring.y, Math.sin(a) * (MP_R + 0.14)));
        straps.push(box(0.14, 0.3, 0.28).rotateY(-a).translate(Math.cos(a) * (MP_R + 0.02), ring.y, Math.sin(a) * (MP_R + 0.02)));
      }
    }
    add(pile, mergeFlat(blocks), M.anode);
    add(pile, mergeFlat(straps), M.bracket, {shadow: false});
    clip(M.anode);
    clip(M.bracket);
  }

  // slightly darker tint for soil-plug section caps so the buried monopile cavity reads clearly against outer strata
  const plugCapSilt = std('#c8c4bc', 0.98, 0, capOpts(-2, {map: TX.silt}));
  const plugCapSand = std('#c8c4bc', 0.98, 0, capOpts(-2, {map: TX.sand}));
  const plugCapClay = std('#c8c4bc', 0.98, 0, capOpts(-2, {map: TX.clay}));
  const plugCapRock = std('#c4c8ce', 0.96, 0, capOpts(-2, {map: TX.rock}));
  // the soil plug inside the driven pile, one band per stratum (distinct unclipped cap materials)
  const plug = grp(pile, 'soilPlug');
  for (const m of [cutSilt, cutSand, cutClay, cutRock]) clip(m);
  const plugMats = [
    {y0: -34, y1: -30, mat: cutSilt, cap: plugCapSilt},
    {y0: -44, y1: -34, mat: cutSand, cap: plugCapSand},
    {y0: -53, y1: -44, mat: cutClay, cap: plugCapClay},
    {y0: L.mpToeY, y1: -53, mat: cutRock, cap: plugCapRock},
  ];
  for (const p of plugMats) {
    const h = p.y1 - p.y0;
    const yc = (p.y0 + p.y1) / 2;
    add(plug, new THREE.CylinderGeometry(MP_IN - 0.08, MP_IN - 0.08, h - 0.06, 64, 1, false).translate(0, yc, 0), p.mat);
    cutCap(plug, planeUV(MP_IN * 2 - 0.16, h - 0.04, 3), p.cap, yc, 0, -0.09, 4.2);
  }
  clip(M.silt);
  clip(M.sand);
  clip(M.clay);
  clip(M.rock);

  // ================================================================ seabed: four strata, trench and buried hardware
  const soil = grp(root, 'seabed');
  const strata = L.strata;
  const [SILT, SAND, CLAY, ROCK] = strata;
  const TR_X0 = 17.0;
  const TR_X1 = L.oceanHalfX;
  const TR_HW = 3.5;
  const TR_FLOOR = -32.8;

  const layerBox = (parent, x0, x1, z0, z1, y0, y1, mat) => {
    const w = x1 - x0, d = z1 - z0, h = y1 - y0;
    const m = add(parent, boxUV(w, h, d, 3).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), mat);
    return m;
  };
  // Micro-insets (2 cm) eliminate every coplanar internal seam between adjacent strata & trench split blocks.
  const EPS = 0.025;
  layerBox(soil, -halfX, halfX, -halfZ, -TR_HW - EPS, SILT.yBot + EPS, SILT.yTop, M.silt);
  layerBox(soil, -halfX, halfX, TR_HW + EPS, halfZ, SILT.yBot + EPS, SILT.yTop, M.silt);
  layerBox(soil, -halfX, TR_X0 - EPS, -TR_HW, TR_HW, SILT.yBot + EPS, SILT.yTop, M.silt);
  layerBox(soil, TR_X0, TR_X1, -TR_HW, TR_HW, SILT.yBot + EPS, TR_FLOOR, M.silt);
  layerBox(soil, -halfX, halfX, -halfZ, halfZ, SAND.yBot + EPS, SAND.yTop - EPS, M.sand);
  layerBox(soil, -halfX, halfX, -halfZ, halfZ, CLAY.yBot + EPS, CLAY.yTop - EPS, M.clay);
  layerBox(soil, -halfX, halfX, -halfZ, halfZ, ROCK.yBot, ROCK.yTop - EPS, M.rock);

  // unclipped section faces of the four strata at x = cutX - 0.14 (behind pile/plug caps)
  cutCap(soil, planeUV(halfZ * 2 - 0.08, SILT.yTop - SILT.yBot - 0.02, 3), capSilt, (SILT.yTop + SILT.yBot) / 2, 0, -0.14);
  cutCap(soil, planeUV(halfZ * 2 - 0.08, SAND.yTop - SAND.yBot - 0.04, 3), capSand, (SAND.yTop + SAND.yBot) / 2, 0, -0.14);
  cutCap(soil, planeUV(halfZ * 2 - 0.08, CLAY.yTop - CLAY.yBot - 0.04, 3), capClay, (CLAY.yTop + CLAY.yBot) / 2, 0, -0.14);
  cutCap(soil, planeUV(halfZ * 2 - 0.08, ROCK.yTop - ROCK.yBot - 0.02, 3), capRock, (ROCK.yTop + ROCK.yBot) / 2, 0, -0.14);

  // gravel bedding on the trench floor
  layerBox(soil, TR_X0 + 0.05, TR_X1 - 0.05, -TR_HW + 0.06, TR_HW - 0.06, TR_FLOOR + 0.02, TR_FLOOR + 0.46, K.gravel);
  // trench contents: cable saddles, partial backfill, concrete mattresses, the joint box
  const trench = grp(soil, 'cableTrench');
  {
    const rnd = mulberry(3111);
    // rubber saddles that carry the cable until the backfill takes over
    const saddles = [];
    for (const x of [19.6, 24.8, 31.5, 43.6, 51.2]) {
      saddles.push(box(0.9, 0.2, 0.9).translate(x, TR_FLOOR + 0.58, 0));
      saddles.push(box(0.9, 0.24, 0.14).translate(x, TR_FLOOR + 0.7, 0.32));
      saddles.push(box(0.9, 0.24, 0.14).translate(x, TR_FLOOR + 0.7, -0.32));
    }
    add(trench, mergeFlat(saddles), K.rubber);
    // the mattress stretches: fill the trench under each mattress, leave the rest open so the cable reads
    const mats = [
      [18.5, 23.5],
      [26.0, 31.0],
      [37.0, 42.0],
      [45.0, 50.0],
      [52.0, 55.8],
    ];
    for (const [x0, x1] of mats) {
      layerBox(trench, x0 + 0.12, x1 - 0.12, -TR_HW + 0.14, TR_HW - 0.14, TR_FLOOR + 0.50, -30.10, K.backfill);
      const slab = add(trench, boxUV(x1 - x0, 0.5, 7.3, 2.4).translate((x0 + x1) / 2, -29.8, 0), K.concrete);
      slab.castShadow = true;
      const eyes = [];
      for (const dx of [-1.2, 1.2]) for (const dz of [-2.6, 2.6]) eyes.push(new THREE.TorusGeometry(0.16, 0.035, 5, 10).rotateX(Math.PI / 2).translate((x0 + x1) / 2 + dx, -29.53, dz));
      add(trench, mergeFlat(eyes), K.seam, {shadow: false});
    }
    // subsea joint / fibre-optic monitoring box at x = 34 m, sitting in the open gap between mattresses
    const jb = grp(trench, 'jointBox');
    const JBX = L.jointBoxX;
    add(jb, boxUV(2.6, 1.4, 2.2, 1.6).translate(JBX, TR_FLOOR + 0.82, 0), K.joint);
    add(jb, boxUV(2.7, 0.18, 2.3, 1.6).translate(JBX, TR_FLOOR + 1.6, 0), K.jointD);
    const glands = [];
    for (const s of [-1, 1]) {
      glands.push(new THREE.CylinderGeometry(0.22, 0.26, 0.5, 14).rotateZ(Math.PI / 2).translate(JBX + s * 1.45, -32.2, 0));
      glands.push(new THREE.TorusGeometry(0.24, 0.045, 6, 14).rotateY(Math.PI / 2).translate(JBX + s * 1.72, -32.2, 0));
    }
    add(jb, mergeFlat(glands), K.seam);
    add(jb, new THREE.CylinderGeometry(0.26, 0.26, 0.7, 14).translate(JBX - 0.6, TR_FLOOR + 2.0, 0.4), K.sensor);
    add(jb, new THREE.CylinderGeometry(0.3, 0.3, 0.12, 14).translate(JBX - 0.6, TR_FLOOR + 2.4, 0.4), K.bolt);
    const bolts = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      bolts.push(new THREE.CylinderGeometry(0.05, 0.05, 0.1, 6).translate(JBX + Math.cos(a) * 1.05, TR_FLOOR + 1.72, Math.sin(a) * 0.85));
    }
    add(jb, mergeFlat(bolts), K.bolt, {shadow: false});
    // lifting eyes
    for (const s of [-1, 1]) add(jb, new THREE.TorusGeometry(0.14, 0.035, 5, 10).rotateY(Math.PI / 2).translate(JBX + s * 0.9, TR_FLOOR + 1.85, 0), K.seam, {shadow: false});

    // CP grounding skid on the seabed, with a copper bonding cable up to the pile
    const skid = grp(soil, 'cpSkid');
    const SX = -18.5, SZ = 8.0;
    add(skid, box(3.4, 0.2, 0.22).translate(SX, -29.9, SZ - 0.9), K.bracket);
    add(skid, box(3.4, 0.2, 0.22).translate(SX, -29.9, SZ + 0.9), K.bracket);
    add(skid, box(0.2, 0.2, 2.1).translate(SX - 1.55, -29.9, SZ), K.bracket);
    add(skid, box(0.2, 0.2, 2.1).translate(SX + 1.55, -29.9, SZ), K.bracket);
    const an = [];
    for (const dx of [-1.0, 0, 1.0]) for (const dz of [-0.62, 0.62]) an.push(box(0.72, 0.26, 0.5).translate(SX + dx, -29.66, SZ + dz));
    add(skid, mergeFlat(an), K.anode);
    add(skid, box(0.72, 0.52, 0.55).translate(SX + 1.9, -29.7, SZ), K.bracket);
    add(skid, new THREE.CylinderGeometry(0.09, 0.09, 0.24, 10).translate(SX + 1.9, -29.38, SZ), K.seam);
    const bond = new THREE.CatmullRomCurve3([
      new V3(SX + 1.9, -29.55, SZ + 0.3),
      new V3(SX + 6.0, -29.7, SZ - 1.2),
      new V3(-9.6, -29.8, 4.6),
      new V3(-5.4, -29.2, 2.0),
      new V3(-3.55, -28.3, 1.15),
    ]);
    add(skid, new THREE.TubeGeometry(bond, 48, 0.055, 6, false), K.cpCable, {shadow: false});
    // a small sign plate so the skid reads at a glance
    add(skid, box(0.05, 0.34, 0.62).translate(SX + 2.2, -29.42, SZ), K.rail, {shadow: false});
  }

  // ================================================================ scour protection: a rock berm with a cable corridor
  const scour = grp(soil, 'scourProtection');
  {
    const prof = [
      [3.95, -28.0],
      [6.6, -28.55],
      [10.0, -29.2],
      [13.5, -29.72],
      [16.5, -30.25],
    ];
    const scourY = (r) => {
      for (let i = 1; i < prof.length; i++) {
        if (r <= prof[i][0]) {
          const [r0, y0] = prof[i - 1];
          const [r1, y1] = prof[i];
          return lerp(y0, y1, clamp01((r - r0) / (r1 - r0)));
        }
      }
      return prof[prof.length - 1][1];
    };
    const GAP = 26 * D2R;
    const phiStart = Math.PI / 2 + GAP;
    const phiLen = TAU - GAP * 2;
    const endMat = clip(std('#6e6b64', 0.95, 0.02, {side: THREE.DoubleSide, flatShading: true}));
    // LatheGeometry turns a profile into faces whose normals follow the profile's direction: listing the points from
    // the outer toe inward makes the normals point up, so the mound is the visible side from above.
    const lat = new THREE.LatheGeometry([...prof].reverse().map(([r, y]) => new THREE.Vector2(r, y)), 80, phiStart, phiLen);
    // roughen the berm so it reads as placed rock rather than a lathe
    const p = lat.attributes.position;
    const rnd = mulberry(7701);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const r = Math.hypot(x, z);
      if (r < 0.01) continue;
      const k = (rnd() - 0.5) * 0.16;
      p.setXYZ(i, x + (x / r) * k, y + (rnd() - 0.5) * 0.12, z + (z / r) * k);
    }
    lat.computeVertexNormals();
    const berm = add(scour, lat.toNonIndexed(), M.scour);
    berm.castShadow = true;
    // the open ends of the corridor: a filled wedge face from the surface down to the mudline
    for (const th of [Math.PI / 2 - GAP, Math.PI / 2 + GAP]) {
      const shape = new THREE.Shape();
      shape.moveTo(prof[0][0], -30);
      for (const [r, y] of [...prof].reverse()) shape.lineTo(r, y);
      const end = new THREE.Mesh(new THREE.ShapeGeometry(shape), endMat);
      end.rotation.y = -th;
      end.castShadow = false;
      end.receiveShadow = true;
      scour.add(end);
    }
    // scattered blocks on the berm
    const n = 900;
    const geo = new THREE.IcosahedronGeometry(1, 0);
    const rocks = new THREE.InstancedMesh(geo, M.rockChunk, n);
    const mtx = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new V3();
    const scl = new V3();
    const col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      let a = rnd() * TAU;
      while (Math.abs(((a + Math.PI) % TAU) - Math.PI) < GAP) a = rnd() * TAU; // keep the cable corridor clear
      const r = 4.2 + Math.pow(rnd(), 0.7) * 12.0;
      const s = 0.16 + Math.pow(rnd(), 2) * 0.46;
      pos.set(Math.cos(a) * r, scourY(r) - 0.08 + (rnd() - 0.5) * 0.12, Math.sin(a) * r);
      q.setFromEuler(new THREE.Euler(rnd() * TAU, rnd() * TAU, rnd() * TAU));
      scl.set(s, s * (0.55 + rnd() * 0.5), s * (0.8 + rnd() * 0.4));
      mtx.compose(pos, q, scl);
      rocks.setMatrixAt(i, mtx);
      const v = 0.085 + rnd() * 0.1;
      col.setRGB(v, v * 0.94, v * 0.84);
      rocks.setColorAt(i, col);
    }
    rocks.castShadow = false;
    rocks.receiveShadow = true;
    scour.add(rocks);
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    clip(M.scour);
  }

  // ================================================================ J-tube: clamped to the monopile, bellmouth at the mudline
  const jtube = grp(root, 'jTube');
  {
    const path = ELEC_STAGES.find((s) => s.id === 'jtube_subsea').points;
    const curve = new THREE.CatmullRomCurve3(path.map((p) => new V3(p[0], p[1], p[2])), false, 'catmullrom', 0.2);
    add(jtube, new THREE.TubeGeometry(curve, 150, L.jTubeR, 14, false), K.jtube, {order: 1.6, shadow: false});
    // clamp bands and their brackets, back to the pile wall
    const clamps = [];
    const brackets = [];
    for (const y of [10.6, 6.0, 1.5, -3.0, -7.5, -12.0, -16.5, -21.0, -24.6]) {
      clamps.push(new THREE.TorusGeometry(0.43, 0.055, 6, 16).rotateX(Math.PI / 2).translate(4.18, y, 0));
      brackets.push(box(0.52, 0.24, 0.34).translate(3.92, y, 0));
    }
    add(jtube, mergeFlat(clamps), K.bracket);
    add(jtube, mergeFlat(brackets), K.bracket);
    // flared bellmouth, aligned with the end tangent
    const end = curve.getPoint(1);
    const tan = curve.getTangent(1).normalize();
    const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.95, L.jTubeR, 1.5, 20, 1, true), K.bell);
    bell.position.copy(end).addScaledVector(tan, 0.55);
    bell.quaternion.setFromUnitVectors(new V3(0, 1, 0), tan);
    bell.castShadow = true;
    bell.receiveShadow = true;
    jtube.add(bell);
    add(jtube, new THREE.TorusGeometry(0.95, 0.05, 6, 20).rotateX(Math.PI / 2).applyMatrix4(new THREE.Matrix4().compose(bell.position, bell.quaternion, new V3(1, 1, 1))), K.bracket, {shadow: false});
    // top flange where the cable leaves the hang-off deck
    add(jtube, new THREE.CylinderGeometry(0.55, 0.55, 0.18, 18).translate(3.35, 12.0, 0), K.bracket, {shadow: false});
  }

  // ================================================================ CPS: articulated cable protection over the scour
  const cps = grp(soil, 'cps');
  {
    const curve = new THREE.CatmullRomCurve3([new V3(9.0, -30.05, 0), new V3(13.5, -30.2, 0), new V3(17.4, -30.8, 0)], false, 'catmullrom', 0.2);
    const N = 9;
    for (let i = 0; i < N; i++) {
      const t0 = i / N;
      const t1 = (i + 1) / N;
      const a = curve.getPoint(t0);
      const b = curve.getPoint(t1);
      const d = b.clone().sub(a);
      const len = d.length();
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, len * 0.9, 16, 1, false), i % 2 ? K.cpsD : K.cpsY);
      seg.position.copy(a).addScaledVector(d, 0.5);
      seg.quaternion.setFromUnitVectors(new V3(0, 1, 0), d.clone().normalize());
      seg.castShadow = true;
      seg.receiveShadow = true;
      cps.add(seg);
      // a hinge collar and lug at each joint
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.05, 6, 16), K.bracket);
      collar.position.copy(a);
      collar.quaternion.setFromUnitVectors(new V3(0, 0, 1), d.clone().normalize());
      collar.castShadow = false;
      cps.add(collar);
    }
    // end flange onto the buried cable
    const end = curve.getPoint(1);
    const endTan = curve.getTangent(1).normalize();
    const fl = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.16, 18), K.bracket);
    fl.position.copy(end).addScaledVector(endTan, 0.1);
    fl.quaternion.setFromUnitVectors(new V3(0, 1, 0), endTan);
    cps.add(fl);
  }
  // every material that belongs to the machine or the ground obeys the shared cut plane (K stays whole by design)
  for (const m of [M.tpSteel, M.bolt, M.deck, M.rail, M.rubber, M.seam, M.rockChunk]) clip(m);

  // ================================================================ section caps: the wall of the pile, TP and grout
  {
    // The pipe wall appears as two strips at z = ±(r - wall/2) when the plane passes through the axis. They sit a few
    // centimetres proud of the plane, in front of the soil cap, so the section reads pile over soil rather than the
    // other way round.
    const strip = (parent, h, yc, z, w, mat, off) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.02, h, w), mat);
      m.position.set(off, yc, z);
      m.castShadow = false;
      m.receiveShadow = false;
      m.userData.off = off;
      m.userData.limit = 4.2;
      m.visible = false;
      parent.add(m);
      caps.push(m);
      return m;
    };
    strip(pile, PILE_H, PILE_YC, MP_R - MP_W / 2, MP_W, cutSteel, -0.06);
    strip(pile, PILE_H, PILE_YC, -(MP_R - MP_W / 2), MP_W, cutSteel, -0.06);
    strip(tp, TP_H, TP_YC, TP_R - TP_W / 2, TP_W, cutYellow, -0.02);
    strip(tp, TP_H, TP_YC, -(TP_R - TP_W / 2), TP_W, cutYellow, -0.02);
    // the grout annulus and its shear keys at the pile interface
    const gw = GR_OUT - GR_IN;
    for (const s of [-1, 1]) {
      const g = new THREE.Mesh(new THREE.BoxGeometry(0.02, GROUT_T, gw), cutGrout);
      g.position.set(-0.04, (L.groutTopY + L.groutBotY) / 2, s * (GR_IN + gw / 2));
      g.castShadow = false;
      g.receiveShadow = false;
      g.userData.off = -0.04;
      g.userData.limit = 4.2;
      g.visible = false;
      tp.add(g);
      caps.push(g);
    }
    const keys = [];
    for (let y = L.groutBotY + 0.55; y < L.groutTopY; y += 1.0) {
      for (const s of [-1, 1]) keys.push(box(0.03, 0.09, 0.15).translate(0, y, s * (GR_IN + 0.03)));
    }
    const keyMesh = new THREE.Mesh(mergeFlat(keys), cutSteel);
    keyMesh.castShadow = false;
    keyMesh.receiveShadow = false;
    keyMesh.visible = false;
    keyMesh.userData.off = -0.01;
    keyMesh.userData.limit = 4.2;
    tp.add(keyMesh);
    caps.push(keyMesh);
  }

  // ================================================================ waves, foam and per-frame state
  const WAVES = [
    {amp: 0.24, len: 44, dx: 0.94, dz: 0.34, tp: 1.0, ph: 0.0},
    {amp: 0.12, len: 23, dx: -0.55, dz: 0.84, tp: 0.72, ph: 1.7},
    {amp: 0.06, len: 12.5, dx: 0.7, dz: -0.71, tp: 0.52, ph: 4.1},
  ];
  let waveParams = null;
  const waveHeight = (x, z, t) => {
    if (!waveParams) return 0;
    let y = 0;
    for (const w of waveParams) y += w.amp * Math.sin((x * w.dx + z * w.dz) * w.k - w.w * t + w.ph);
    return y;
  };
  const updateWaves = (t, hs, tp) => {
    const a = clamp(hs, 0, 8);
    const T = clamp(tp, 2, 20);
    waveParams = WAVES.map((w) => ({
      amp: w.amp * a,
      k: TAU / w.len,
      w: TAU / (T * w.tp),
      dx: w.dx,
      dz: w.dz,
      ph: w.ph,
    }));
    const n = sPos.count;
    const pArr = sPos.array;
    const nArr = sNrm.array;
    const [w1, w2, w3] = waveParams;
    for (let i = 0; i < n; i++) {
      const x = baseXZ[i * 2];
      const z = baseXZ[i * 2 + 1];
      const p1 = (x * w1.dx + z * w1.dz) * w1.k - w1.w * t + w1.ph;
      const p2 = (x * w2.dx + z * w2.dz) * w2.k - w2.w * t + w2.ph;
      const p3 = (x * w3.dx + z * w3.dz) * w3.k - w3.w * t + w3.ph;
      pArr[i * 3 + 1] = w1.amp * Math.sin(p1) + w2.amp * Math.sin(p2) + w3.amp * Math.sin(p3);
      const dx =
        w1.amp * w1.k * w1.dx * Math.cos(p1) + w2.amp * w2.k * w2.dx * Math.cos(p2) + w3.amp * w3.k * w3.dx * Math.cos(p3);
      const dz =
        w1.amp * w1.k * w1.dz * Math.cos(p1) + w2.amp * w2.k * w2.dz * Math.cos(p2) + w3.amp * w3.k * w3.dz * Math.cos(p3);
      const inv = 1 / Math.hypot(dx, 1, dz);
      nArr[i * 3] = -dx * inv;
      nArr[i * 3 + 1] = inv;
      nArr[i * 3 + 2] = -dz * inv;
    }
    sPos.needsUpdate = true;
    sNrm.needsUpdate = true;
    return waveHeight(0, 0, t);
  };

  // two foam sheets around the pile foot at the waterline, spinning slowly and breathing with the swell
  const foamA = add(ocean, new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2), M.foam, {shadow: false, receive: false, order: 2.6});
  const foamB = add(ocean, new THREE.PlaneGeometry(9.5, 9.5).rotateX(-Math.PI / 2), M.foam.clone(), {shadow: false, receive: false, order: 2.8});
  foamB.material.opacity = 0.5;
  foamA.position.y = 0.35;
  foamB.position.y = 0.46;
  foamB.rotation.y = 1.7;
  clip(M.foam);
  clip(foamB.material);
  oceanMeshes.push(foamA, foamB);

  const glassNow = {v: -1, cut: null};
  const applyGlass = (g, cut) => {
    const snapped = g >= 0.96 ? 1 : g;
    if (Math.abs(snapped - glassNow.v) < 0.004 && cut === glassNow.cut) return;
    glassNow.v = snapped;
    glassNow.cut = cut;
    const op = snapped >= 1 ? 1 : 0.14 + 0.86 * snapped;
    const see = op < 1;
    for (const e of glassMats) {
      e.mat.transparent = see;
      e.mat.opacity = op;
      e.mat.depthWrite = !see;
      e.mat.roughness = see ? 0.14 : e.r0;
      e.mat.envMapIntensity = see ? 1.15 : e.e0;
      e.mat.needsUpdate = true;
    }
    for (const e of innerMats) {
      e.mat.transparent = see;
      e.mat.opacity = op;
      e.mat.depthWrite = !see;
      e.mat.needsUpdate = true;
    }
    // Hide thin inner cylinder linings when closed & solid so they can never bleed through outer skin.
    tpLining.visible = cut || see;
    pileLining.visible = cut || see;
    for (const m of casingMeshes) m.castShadow = op > 0.6;
  };

  let cutNow = null;
  let cutXNow = 999;
  const applyCut = (cutX, cut) => {
    if (cut !== cutNow) {
      cutNow = cut;
      for (const m of cutMats) {
        m.clippingPlanes = cut ? [CLIP] : null;
        m.needsUpdate = true;
      }
    }
    if (Math.abs(cutX - cutXNow) > 0.002) {
      cutXNow = cutX;
      for (const c of caps) c.position.x = cutX + c.userData.off;
      waterCap.position.x = cutX - 0.1;
    }
    // a cap only belongs to the object the plane is actually passing through (the cut sweeps in over one second)
    for (const c of caps) c.visible = cut && Math.abs(cutX) <= (c.userData.limit ?? 999);
    waterCap.visible = cut;
  };

  let oceanK = -1;
  const applyOcean = (k) => {
    if (Math.abs(k - oceanK) < 0.004) return;
    oceanK = k;
    surfMat.opacity = 0.55 * k;
    wallMat.opacity = 0.34 * k;
    waterCapMat.opacity = 0.3 * k;
    lineMat.opacity = 0.34 * k;
    M.foam.opacity = 0.85 * k;
    foamB.material.opacity = 0.5 * k;
    for (const m of labelSprites) m.opacity = 0.92 * k;
    ocean.visible = k > 0.015;
  };

  let focusNow = -1;
  const update = (state = {}) => {
    const s = state || {};
    const t = num(s.time, 0);
    const hs = num(s.waveHs, 1.6);
    const waveTp = num(s.waveTp, 7.2);
    const glass = clamp01(num(s.glass, 1));
    const cutX = num(s.cutX, L.oceanHalfX + 4);
    const show = clamp01(num(s.showOcean, 1));
    const ex = clamp01(num(s.explode, 0));
    const focus = s.focus && typeof s.focus === 'object' ? s.focus : {};
    const fm = clamp01(num(focus.marine, 0));

    const cut = cutX < L.oceanHalfX - 4;
    const oceanFade = show * (1 - 0.55 * ex);
    if (oceanFade > 0.02) {
      const h0 = updateWaves(t, hs, waveTp);
      const pulse = 0.5 + 0.5 * Math.sin(t * 1.9 + 0.4);
      const crest = Math.max(0.28, hs * 0.22);
      foamA.position.y = h0 + crest;
      foamB.position.y = h0 + crest + 0.12;
      foamA.scale.setScalar(1 + 0.045 * pulse);
      foamB.scale.setScalar(1 + 0.07 * pulse);
      foamA.rotation.y = t * 0.045;
      foamB.rotation.y = 1.7 - t * 0.06;
    }
    applyOcean(oceanFade);
    applyGlass(glass, cut);
    applyCut(cutX, cut);

    tp.position.y = 4.6 * ex;
    pile.position.y = 0;
    soil.position.y = -6.5 * ex;

    if (Math.abs(fm - focusNow) > 0.01) {
      focusNow = fm;
      M.tp.emissiveIntensity = 0.42 * fm;
      M.rock.emissiveIntensity = 0.32 * fm;
      M.scour.emissive = new THREE.Color('#2a2620');
      M.scour.emissiveIntensity = 0.2 * fm;
    }
    root.updateMatrixWorld(true);
    CLIP.constant = cutX;
  };

  // ================================================================ where the callouts point
  const v = new V3();
  const at = (g, x, y, z) => g.localToWorld(v.set(x, y, z)).toArray();
  const anchors = () => {
    root.updateMatrixWorld(true);
    return {
      seaSurface: [0, 0.7, 0],
      transitionPiece: at(tp, TP_R, 9.0, 0),
      boatLanding: at(tp, -3.0, 7.5, 3.0),
      groutJoint: at(tp, 3.78, 2.0, 0),
      hangoff: at(tp, 3.15, L.hangoffY, 0),
      jTube: at(jtube, 4.18, -14.0, 0),
      monopileWater: at(pile, -MP_R, -14.0, 0),
      // the scour, the strata and the pile wall are named on the half the section keeps (x < cutX), so their
      // leaders land on visible material in the foundation view
      scourProtection: at(soil, -11.5, -29.3, 9.5),
      seabed: at(soil, -14.0, -30.05, 16.0),
      monopileBuried: at(pile, -MP_R, -44.0, 0),
      strataSilt: at(soil, 0.06, -32.0, 10.0),
      strataSand: at(soil, 0.06, -39.0, 10.0),
      strataRock: at(soil, 0.06, -57.5, 10.0),
      cableTrench: at(soil, 29.0, -31.6, 2.4),
      cps: at(cps, 13.3, -30.2, 0),
      jointBox: at(soil, L.jointBoxX, -31.0, 0),
      cpAnode: at(soil, -18.5, -29.6, 8.0),
    };
  };

  // one first pass so the surface and section are posed before the first frame
  update({});
  return {root, casingMeshes, oceanMeshes, update, anchors};
}
