// The 10 MW offshore turbine's high-voltage chain, built from the shared electrical contract in ./layout.js.
// Six staged cables carry the current generator-first: 690 V phase busbars in the nacelle, the 3.3 kV yaw drip loop
// and tower down-lead, the 3.3 -> 66 kV busbar and GIS, the 66 kV J-tube riser, and the buried array cable that leaves
// the cutaway toward the offshore substation. Direction is read from instanced arrow pulses that ride each curve on a
// fixed outward side, so the train never hides inside the sheath and always points the way the current flows.
// update(state) drives pulse speed, pulse size and glow from live power; anchors() names the points the callouts use.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {ELEC_STAGES, L, PALETTE} from './layout.js';

const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0);
const TAU = Math.PI * 2;
// An unpowered cable is not black: it keeps a cold, desaturated stand-by tint.
const STANDBY = new THREE.Color('#4b6472');
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const numOr = (x, d) => (Number.isFinite(x) ? x : d);
const v3 = (p) => new V3(p[0], p[1], p[2]);
const dir3 = (d) => new V3(d[0], d[1], d[2]).normalize();

/** Per stage dressing: the side of the cable the pulse train rides on, and its pitch in metres. */
const LOOK = {
  gen_to_conv: {dir: [0.55, 0.85, 0.15], spacing: 2.0},
  drip_loop: {dir: [0.95, 0.18, 0.6], spacing: 2.0},
  tower_drop: {dir: [1, 0, 0.36], spacing: 2.0},
  trafo_to_gis: {dir: [0.6, 0.8, 0.3], spacing: 2.0},
  jtube_subsea: {dir: [0.32, 0, 1], spacing: 2.0},
  buried_array: {dir: [0, 0.85, 0.52], spacing: 2.0},
};

// ------------------------------------------------------------------ geometry helpers
const segmentsFor = (curve, density = 2.2, min = 20, max = 480) =>
  Math.max(min, Math.min(max, Math.round(curve.getLength() * density)));

/** A round tube swept along a curve, with the resolution scaled to the run length. */
function tubeGeo(curve, radius, radial = 10) {
  return new THREE.TubeGeometry(curve, segmentsFor(curve), radius, radial, false);
}

/** A curve wound helically around another one: the lay of a multi-core cable or a spiral armour wire. */
function helixCurve(base, radius, turns, phase, samples = 240) {
  const frames = base.computeFrenetFrames(samples, false);
  const pts = [];
  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    const p = base.getPoint(u);
    const a = phase + turns * TAU * u;
    p.addScaledVector(frames.normals[i], Math.cos(a) * radius);
    p.addScaledVector(frames.binormals[i], Math.sin(a) * radius);
    pts.push(p);
  }
  return new THREE.CatmullRomCurve3(pts, false, 'centripetal');
}

/** One current pulse: a slim body with a sharp head, pointing along +Y so a tangent quaternion aims it downstream. */
function arrowGeometry() {
  const body = new THREE.CylinderGeometry(0.16, 0.16, 0.72, 8, 1, false);
  body.translate(0, -0.34, 0);
  const head = new THREE.ConeGeometry(0.5, 0.64, 12, 1, false);
  head.translate(0, 0.36, 0);
  return mergeGeometries([body, head], false);
}

/** A porcelain support strung around the 66 kV busbar, its skirted discs stacked along the conductor. */
function addInsulator(parent, pos, tangent, porcelain, steel) {
  const g = new THREE.Group();
  g.position.copy(pos);
  g.quaternion.setFromUnitVectors(UP, tangent.clone().normalize());
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.9, 10), porcelain));
  for (let i = 0; i < 4; i++) {
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.045, 18), porcelain);
    skirt.position.y = -0.3 + i * 0.19;
    g.add(skirt);
  }
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.09, 10), steel);
  cap.position.y = 0.46;
  g.add(cap);
  parent.add(g);
  return g;
}

// ================================================================== the chain
export function buildElectrical() {
  const root = new THREE.Group();
  root.name = 'electrical';

  // The generator busbars live in the nacelle frame and yaw with the machine; every other stage is tower-fixed.
  const yawRig = new THREE.Group();
  yawRig.name = 'electrical-nacelle';
  yawRig.position.set(0, L.hubY, 0);
  root.add(yawRig);
  const genRig = new THREE.Group();
  genRig.name = 'electrical-generator-busbars';
  yawRig.add(genRig);

  const glowMeshes = [];
  const lit = (mesh) => {
    glowMeshes.push(mesh);
    return mesh;
  };
  const sheathMats = []; // semi-metallic cable jackets
  const coreMats = []; // soft glowing phase stripes / inner cores
  const halos = []; // outer energy sleeves around a cable
  const pulseStages = []; // instanced current arrows, one mesh per stage
  const rings = []; // voltage / node energy rings
  const ripples = []; // sea-surface ripple discs
  const exports = []; // the big outbound arrows toward the OSS

  const steelMat = new THREE.MeshStandardMaterial({color: '#5a636e', metalness: 0.85, roughness: 0.42});
  const porcelain = new THREE.MeshStandardMaterial({color: '#c8b28f', roughness: 0.5, metalness: 0.06});

  // A soft additive sleeve seen from its far wall only: the near face is culled, so it leaves a rim of light
  // around the cable instead of a film across the parts behind it. It only exists while current is shown.
  const addHalo = (parent, curve, radius, stage) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(stage.glow),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.BackSide,
    });
    const mesh = new THREE.Mesh(tubeGeo(curve, radius, 8), mat);
    mesh.renderOrder = 3;
    parent.add(lit(mesh));
    halos.push({mesh, mat});
    return mesh;
  };

  // The direction pulses: one InstancedMesh per stage, all aimed by the curve tangent.
  const addPulses = (parent, curve, stage, look, len) => {
    const count = Math.max(3, Math.min(42, Math.round(len / look.spacing)));
    const hot = new THREE.Color(stage.glow);
    const mat = new THREE.MeshStandardMaterial({
      color: hot.clone().multiplyScalar(0.6),
      emissive: hot.clone(),
      emissiveIntensity: 0.9,
      roughness: 0.34,
      metalness: 0.05,
    });
    const mesh = new THREE.InstancedMesh(arrowGeometry(), mat, count);
    mesh.name = `current-pulses-${stage.id}`;
    mesh.frustumCulled = false; // instances travel the whole path, the base geometry's bounds mean nothing
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    parent.add(lit(mesh));
    const jitter = [];
    for (let i = 0; i < count; i++) jitter.push(0.9 + 0.2 * ((i * 0.6180339887) % 1));
    pulseStages.push({
      id: stage.id,
      curve,
      mesh,
      mat,
      hot,
      count,
      jitter,
      length: len,
      spacing: look.spacing,
      offset: dir3(look.dir).multiplyScalar(stage.radius * 2 + 0.22),
      travel: 0,
    });
  };

  // A ring of light standing across the cable: voltage steps, sea crossing, joint box, export gate.
  const addRing = ({parent = root, pos, normal = UP, color, radius = 0.6, tube = 0.032, arc = TAU * 0.34, spin = 0}) => {
    const g = new THREE.Group();
    g.position.copy(pos);
    g.quaternion.setFromUnitVectors(new V3(0, 0, 1), normal.clone().normalize());
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(color).multiplyScalar(0.32),
      emissive: new THREE.Color(color),
      emissiveIntensity: 0.8,
      metalness: 0.4,
      roughness: 0.28,
    });
    const a = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 8, 56, arc), mat);
    g.add(lit(a));
    const b = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 8, 56, arc), mat);
    b.rotation.z = Math.PI; // the second arc turns the ring into a pair of moving caliper segments
    g.add(lit(b));
    parent.add(g);
    rings.push({mesh: a, mat, spin});
    return g;
  };

  const addRipple = (pos, color, phase) => {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.04, 64), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.copy(pos);
    root.add(lit(mesh));
    ripples.push({mesh, mat, phase});
    return mesh;
  };

  // ------------------------------------------------------------------ stage 1: 690 V phase busbars
  for (const stage of ELEC_STAGES) {
    const curve = new THREE.CatmullRomCurve3(stage.points.map(v3), false, 'centripetal');
    const len = curve.getLength();
    const look = LOOK[stage.id] ?? {dir: [0.7, 0.5, 0.5], spacing: 2.0};
    const parent = stage.frame === 'nacelle' ? genRig : root;
    const tint = new THREE.Color(stage.color);
    const hot = new THREE.Color(stage.glow);

    // A semi-metallic jacket tinted with the stage colour: it reads against steel and water without hiding the pulses.
    const sheath = (radius, opts = {}) => {
      const mat = new THREE.MeshStandardMaterial({
        color: tint.clone().lerp(new THREE.Color(PALETTE.steelLight), opts.steel ?? 0.5).multiplyScalar(opts.shade ?? 0.72),
        metalness: opts.metalness ?? 0.88,
        roughness: opts.roughness ?? 0.38,
        emissive: hot.clone(),
        emissiveIntensity: 0.02,
      });
      sheathMats.push(mat);
      const mesh = new THREE.Mesh(tubeGeo(curve, radius, opts.radial ?? 10), mat);
      parent.add(mesh);
      return mesh;
    };

    // A soft self-lit stripe lying on (or just under) the jacket: the phase core that stays legible in solid view.
    const hotLine = (c, radius, radial = 6, level = 0.5) => {
      const mat = new THREE.MeshStandardMaterial({
        color: '#171a1f',
        emissive: hot.clone(),
        emissiveIntensity: level,
        metalness: 0.25,
        roughness: 0.4,
      });
      coreMats.push(mat);
      parent.add(lit(new THREE.Mesh(tubeGeo(c, radius, radial), mat)));
    };

    if (stage.id === 'gen_to_conv') {
      // Three parallel copper phase bars: the 690 V side carries 8,367 A, so it is built as solid bus, not a cable.
      for (const dx of [-0.27, 0, 0.27]) {
        const pts = stage.points.map(([x, y, z]) => new V3(x + dx, y, z));
        const bar = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
        const mat = new THREE.MeshStandardMaterial({
          color: PALETTE.copper,
          metalness: 1.0,
          roughness: 0.32,
          emissive: hot.clone(),
          emissiveIntensity: 0.05,
        });
        sheathMats.push(mat);
        parent.add(new THREE.Mesh(tubeGeo(bar, 0.105, 10), mat));
        const stripePts = pts.map((p) => p.clone().add(new V3(0, 0.098, 0)));
        hotLine(new THREE.CatmullRomCurve3(stripePts, false, 'centripetal'), 0.028, 6, 0.5);
      }
    } else if (stage.id === 'drip_loop') {
      // The yaw drip loop: three flexible 3.3 kV cores wound around each other, sags and all, so the machine can
      // keep yawing without twisting the down-lead off.
      const turns = Math.max(6, Math.round(len / 2.7));
      for (let k = 0; k < 3; k++) {
        const strand = helixCurve(curve, 0.16, turns, (k * TAU) / 3, 260);
        const mat = new THREE.MeshStandardMaterial({
          color: '#23262c',
          metalness: 0.3,
          roughness: 0.62,
          emissive: hot.clone(),
          emissiveIntensity: 0.12,
        });
        sheathMats.push(mat);
        parent.add(new THREE.Mesh(tubeGeo(strand, 0.078, 7), mat));
      }
      // A bright core glimpsed through the lay gaps reads as the live conductor inside the bundle.
      hotLine(curve, 0.05, 6, 0.5);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.05, 8, 28), steelMat);
      collar.position.set(0, 101.2, 0);
      collar.quaternion.setFromUnitVectors(new V3(0, 0, 1), UP);
      parent.add(collar);
      addHalo(parent, curve, 0.34, stage);
    } else if (stage.id === 'tower_drop') {
      // The 3.3 kV down-lead, clamped to the tower shell every 10 m.
      sheath(0.13, {steel: 0.55, shade: 0.7});
      const turns = Math.max(4, Math.round(len / 6.2));
      for (let k = 0; k < 3; k++) hotLine(helixCurve(curve, 0.142, turns, (k * TAU) / 3, 280), 0.019, 5, 0.5);
      for (let d = 9; d < len - 4; d += 10) {
        const u = d / len;
        const p = curve.getPointAt(u);
        const t = curve.getTangentAt(u).normalize();
        const clamp = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.045, 8, 24), steelMat);
        clamp.position.copy(p);
        clamp.quaternion.setFromUnitVectors(new V3(0, 0, 1), t);
        root.add(clamp);
      }
      addHalo(root, curve, 0.21, stage);
    } else if (stage.id === 'trafo_to_gis') {
      // 66 kV busbar between the step-up transformer and the GIS bay, held on porcelain supports.
      sheath(0.14, {steel: 0.35, shade: 0.8, metalness: 0.75, roughness: 0.3});
      const turns = Math.max(2, Math.round(len / 5));
      for (let k = 0; k < 3; k++) hotLine(helixCurve(curve, 0.153, turns, (k * TAU) / 3, 160), 0.017, 5, 0.55);
      for (const u of [0.06, 0.5, 0.9]) {
        addInsulator(root, curve.getPointAt(u), curve.getTangentAt(u).normalize(), porcelain, steelMat);
      }
      addHalo(root, curve, 0.23, stage);
    } else if (stage.id === 'jtube_subsea') {
      // 66 kV three-core XLPE cable in its armour, following the exterior J-tube down through the water line.
      sheath(0.15, {steel: 0.6, shade: 0.62, metalness: 0.92, roughness: 0.34});
      const turns = Math.max(4, Math.round(len / 5.5));
      for (let k = 0; k < 3; k++) hotLine(helixCurve(curve, 0.162, turns, (k * TAU) / 3, 320), 0.018, 5, 0.5);
      const lay = helixCurve(curve, 0.155, Math.max(8, Math.round(len / 1.6)), 0.4, 360);
      const layMat = new THREE.MeshStandardMaterial({color: '#48515c', metalness: 0.95, roughness: 0.5});
      parent.add(new THREE.Mesh(tubeGeo(lay, 0.014, 4), layMat));
      for (let d = 6; d < len - 3; d += 7) {
        const u = d / len;
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.028, 6, 20), steelMat);
        band.position.copy(curve.getPointAt(u));
        band.quaternion.setFromUnitVectors(new V3(0, 0, 1), curve.getTangentAt(u).normalize());
        root.add(band);
      }
      addHalo(root, curve, 0.24, stage);
    } else if (stage.id === 'buried_array') {
      // The buried array cable: same 66 kV three-core family, laid 2.2 m under the seabed out to the OSS.
      sheath(0.16, {steel: 0.55, shade: 0.66, metalness: 0.9, roughness: 0.36});
      const turns = Math.max(5, Math.round(len / 5.6));
      for (let k = 0; k < 3; k++) hotLine(helixCurve(curve, 0.172, turns, (k * TAU) / 3, 320), 0.019, 5, 0.5);
      const lay = helixCurve(curve, 0.165, Math.max(8, Math.round(len / 1.7)), 1.1, 360);
      const layMat = new THREE.MeshStandardMaterial({color: '#46535a', metalness: 0.92, roughness: 0.5});
      parent.add(new THREE.Mesh(tubeGeo(lay, 0.013, 4), layMat));

      // Subsea joint / monitoring box straddling the cable at the trench node.
      const joint = new THREE.Group();
      joint.position.set(L.jointBoxX, L.trenchY, 0);
      const boxMat = new THREE.MeshStandardMaterial({
        color: '#39414b',
        metalness: 0.72,
        roughness: 0.45,
        emissive: new THREE.Color(stage.glow),
        emissiveIntensity: 0.04,
      });
      joint.add(new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.0, 1.2), boxMat));
      const lid = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.1, 1.32), steelMat);
      lid.position.y = 0.55;
      joint.add(lid);
      const seamMat = new THREE.MeshStandardMaterial({
        color: '#0b1c20',
        emissive: new THREE.Color(stage.glow),
        emissiveIntensity: 0.65,
        roughness: 0.4,
      });
      for (const z of [-0.605, 0.605]) {
        const seam = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.035, 0.02), seamMat);
        seam.position.set(0, 0.06, z);
        joint.add(lit(seam));
      }
      root.add(joint);
      addHalo(root, curve, 0.25, stage);
    }

    addPulses(parent, curve, stage, look, len);
  }

  // ------------------------------------------------------------------ voltage steps and node markers
  // The step-up chain 3.3 -> 66 kV, called out on the busbar that leaves the transformer for the GIS bay.
  const stepCurve = new THREE.CatmullRomCurve3(ELEC_STAGES.find((s) => s.id === 'trafo_to_gis').points.map(v3), false, 'centripetal');
  [
    {u: 0.04, color: PALETTE.elecLow, radius: 0.52},
    {u: 0.5, color: PALETTE.elecMid, radius: 0.58},
    {u: 0.94, color: PALETTE.elecHigh, radius: 0.64},
  ].forEach((v, i) => {
    addRing({
      pos: stepCurve.getPointAt(v.u),
      normal: stepCurve.getTangentAt(v.u).normalize(),
      color: v.color,
      radius: v.radius,
      tube: 0.032,
      arc: TAU * 0.34,
      spin: (i % 2 ? -1 : 1) * (0.6 + i * 0.18),
    });
  });

  // The converter exit, where the 690 V side hands over to the drip loop.
  const genCurve = new THREE.CatmullRomCurve3(ELEC_STAGES.find((s) => s.id === 'gen_to_conv').points.map(v3), false, 'centripetal');
  addRing({
    parent: genRig,
    pos: genCurve.getPointAt(1),
    normal: genCurve.getTangentAt(1).normalize(),
    color: PALETTE.elecLow,
    radius: 0.42,
    tube: 0.03,
    arc: TAU * 0.3,
    spin: -0.9,
  });

  // The sea crossing: a ring on the water line plus two spreading ripples around the J-tube.
  addRing({
    pos: new V3(L.jTubeX, L.mslY, L.jTubeZ),
    normal: UP,
    color: '#00d4ff',
    radius: 0.8,
    tube: 0.035,
    arc: TAU * 0.4,
    spin: 0.7,
  });
  addRipple(new V3(L.jTubeX, L.mslY + 0.04, L.jTubeZ), '#38f2ff', 0);
  addRipple(new V3(L.jTubeX, L.mslY + 0.02, L.jTubeZ), '#38f2ff', 0.5);

  // The seabed joint box: a halo ring standing across the cable at the box face.
  addRing({
    pos: new V3(L.jointBoxX, L.trenchY, 0),
    normal: new V3(1, 0, 0),
    color: '#5eead4',
    radius: 1.05,
    tube: 0.03,
    arc: TAU * 0.36,
    spin: -0.55,
  });

  // The export face: three large pulsing chevrons marching toward +X and the 66 kV OSS.
  const chevronGeo = new THREE.ConeGeometry(1.15, 3.4, 4, 1, false);
  chevronGeo.rotateZ(-Math.PI / 2); // the cone's +Y apex now points along +X
  const exportSpots = [
    {x: 56.2, s: 1.0},
    {x: 58.8, s: 0.85},
    {x: 61.2, s: 0.7},
  ];
  exportSpots.forEach((spot) => {
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#0f2b2c'),
      emissive: new THREE.Color('#5eead4'),
      emissiveIntensity: 0.8,
      metalness: 0.3,
      roughness: 0.35,
    });
    const mesh = new THREE.Mesh(chevronGeo, mat);
    mesh.position.set(spot.x, L.trenchY, 0);
    mesh.scale.setScalar(spot.s);
    root.add(lit(mesh));
    exports.push({mesh, mat, x: spot.x, s: spot.s});
  });
  addRing({
    pos: new V3(L.exportEndX + 0.5, L.trenchY, 0),
    normal: new V3(1, 0, 0),
    color: '#5eead4',
    radius: 1.4,
    tube: 0.035,
    arc: TAU * 0.3,
    spin: 0.65,
  });

  // ------------------------------------------------------------------ live state
  const tmpP = new V3();
  const tmpT = new V3();
  const tmpS = new V3();
  const tmpQ = new THREE.Quaternion();
  const tmpM = new THREE.Matrix4();
  let lastT = 0;

  /** state: {time, yaw, power, phase, showCurrent, explode, focus:{electrical}} */
  const update = (s = {}) => {
    const t = Number.isFinite(s.time) ? s.time : lastT + 1 / 60;
    // Integrating the travelled distance (never jumping to a phase) keeps the train fluid when power drops or pauses.
    let dt = t - lastT;
    if (!Number.isFinite(dt) || dt < 0) dt = 0;
    dt = Math.min(dt, 0.1);
    lastT = t;

    const pw = clamp01(numOr(s.power, 0));
    const ex = clamp01(numOr(s.explode, 0));
    const fcIn = s.focus?.electrical;
    const fc = clamp01(typeof fcIn === 'boolean' ? (fcIn ? 1 : 0) : numOr(fcIn, 0));
    const sc = s.showCurrent === false ? 0 : clamp01(numOr(s.showCurrent, 1));
    const running = pw > 0.002;
    const showFlow = sc > 0.02;

    // Yaw carries the nacelle busbars with it; explode nudges them out with the rest of the drivetrain.
    yawRig.rotation.y = numOr(s.yaw, 0);
    genRig.position.set(0, 0.5 * ex, -0.22 * ex);

    const speed = running ? (1.6 + 13.0 * pw) * (0.9 + 0.35 * fc) : 0;
    const pulseW = (0.26 + 0.14 * pw) * (1 + 0.12 * fc);
    const pulseL = (0.72 + 0.5 * pw) * (1 + 0.12 * fc);
    const pulseGlow = Math.min(0.95, (0.36 + 0.56 * pw) * (0.7 + 0.3 * fc) * (0.72 + 0.28 * sc));

    for (const st of pulseStages) {
      st.travel = (st.travel + speed * dt) % st.length;
      st.mesh.visible = showFlow;
      st.mat.emissiveIntensity = running ? pulseGlow : 0.1;
      st.mat.color.copy(running ? st.hot : STANDBY).multiplyScalar(running ? 0.6 : 0.75);
      st.mat.emissive.copy(running ? st.hot : STANDBY);
      if (!showFlow) continue;
      for (let i = 0; i < st.count; i++) {
        const u = ((i * st.spacing + st.travel) % st.length) / st.length;
        st.curve.getPointAt(u, tmpP);
        tmpP.add(st.offset);
        st.curve.getTangentAt(u, tmpT);
        tmpQ.setFromUnitVectors(UP, tmpT);
        const j = st.jitter[i];
        tmpS.set(pulseW * j, pulseL * j, pulseW * j);
        tmpM.compose(tmpP, tmpQ, tmpS);
        st.mesh.setMatrixAt(i, tmpM);
      }
      st.mesh.instanceMatrix.needsUpdate = true;
    }

    for (const m of coreMats) m.emissiveIntensity = running ? Math.min(0.85, (0.18 + 0.5 * pw) * (0.78 + 0.3 * fc)) : 0.08;

    for (const m of sheathMats) m.emissiveIntensity = 0.02 + (running ? 0.09 : 0.06) * (0.4 + 0.6 * fc);

    for (const h of halos) {
      h.mat.opacity = showFlow && running ? Math.min(0.12, (0.025 + 0.07 * pw) * (0.55 + 0.55 * fc) * sc) : 0;
      h.mesh.visible = h.mat.opacity > 0.002;
    }

    for (let i = 0; i < rings.length; i++) {
      const r = rings[i];
      const wave = 0.82 + 0.18 * Math.sin(t * 2.2 + i * 1.3);
      r.mat.emissiveIntensity = running ? Math.min(0.9, (0.24 + 0.52 * pw) * wave * (0.75 + 0.25 * sc)) : 0.12;
      r.mesh.rotation.z = t * r.spin;
    }

    for (const r of ripples) {
      const k = (t * 0.38 + r.phase) % 1;
      r.mat.opacity = showFlow && running ? (1 - k) * (0.08 + 0.2 * pw) * sc : 0;
      r.mesh.visible = r.mat.opacity > 0.003;
      r.mesh.scale.setScalar(0.55 + 1.7 * k);
    }

    for (let i = 0; i < exports.length; i++) {
      const e = exports[i];
      const wave = 0.5 + 0.5 * Math.sin(t * 2.6 - i * 1.05);
      e.mat.emissiveIntensity = running ? 0.16 + 0.66 * wave * (0.5 + 0.5 * pw) : 0.12;
      e.mesh.visible = showFlow;
      e.mesh.position.x = e.x + (running ? 0.5 * wave * (0.5 + 0.5 * pw) : 0);
      e.mesh.scale.setScalar(e.s * (0.94 + 0.1 * wave));
    }
  };

  // ================================================================ where the callouts point
  const byId = (id) => ELEC_STAGES.find((s) => s.id === id);
  const genExit = v3(byId('gen_to_conv').points[byId('gen_to_conv').points.length - 1]);

  const anchors = () => {
    root.updateMatrixWorld(true);
    const gen = genExit.clone();
    genRig.localToWorld(gen);
    return {
      genCable: gen.toArray(),
      dripLoop: v3(byId('drip_loop').points[4]).toArray(),
      towerCable: v3(byId('tower_drop').points[2]).toArray(),
      hvBus: v3(byId('trafo_to_gis').points[2]).toArray(),
      seaCrossing: [L.jTubeX, L.mslY, L.jTubeZ],
      arrayExport: [L.exportEndX, L.trenchY, 0],
    };
  };

  // Pose the train and the glow once, so the first rendered frame is already in a sensible state.
  update({time: 0, yaw: 0, power: 0.82, phase: 0, showCurrent: true, explode: 0, focus: {electrical: 0}});

  return {root, glowMeshes, update, anchors};
}
