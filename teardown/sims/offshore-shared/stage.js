// The offshore machine's stage: a pale sea-and-sky horizon, a soft studio sky for the white blades to catch, a key sun
// from the open side of the cutaway, a cool fill under the waterline, GTAO kept off the water surface and the glowing
// current, and a light bloom that only lifts the current pulses. One cut plane is shared by the machine, the sea body,
// the seabed strata and the buried trench. frame(state, cam) poses the turbine, the marine diorama and the electrical
// path for a state and draws one frame. All coordinates are world metres, Y = 0 is mean sea level.
import * as THREE from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {GTAOPass} from 'three/addons/postprocessing/GTAOPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {Pass} from 'three/addons/postprocessing/Pass.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {L} from './layout.js';
import {buildTurbine} from './turbine.js';
import {buildMarine} from './marine.js';
import {buildElectrical} from './electrical.js';

const V3 = THREE.Vector3;
export const BG = {top: '#e4edf4', mid: '#d9e5ef', low: '#cad6e1'};

// the diorama's vertical extent: bedrock base -62 m up to the blade tip +187 m
const BOT_Y = L.strataBaseY;
const TOP_Y = L.hubY + L.bladeTip;

export function createOffshoreStage({canvas, debug = {}, live = false}) {
  const renderer = new THREE.WebGLRenderer({canvas, antialias: live, stencil: true, preserveDrawingBuffer: !live, powerPreference: 'high-performance'});
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = live ? THREE.PCFSoftShadowMap : THREE.VSMShadowMap;
  renderer.localClippingEnabled = true;

  // one cut plane, shared by every module: normal -X, constant cutX (solid mode parks it at +60 m, well outside the
  // machine; section mode brings it to X = 0 and slices the whole machine and the ground)
  const CLIP = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 60);

  const scene = new THREE.Scene();
  {
    // a screen-space backdrop: pale sky at the top, sea haze through the middle, a little deeper toward the bottom
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 512;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 512);
    gr.addColorStop(0, BG.top);
    gr.addColorStop(0.55, BG.mid);
    gr.addColorStop(1, BG.low);
    g.fillStyle = gr;
    g.fillRect(0, 0, 4, 512);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    scene.background = tex;
  }
  // the far plane has to hold the whole hero shot: the camera sits ~450 m out and still sees -62 m to +187 m
  const camera = new THREE.PerspectiveCamera(28, 16 / 9, 0.5, 1600);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, {type: THREE.HalfFloatType, samples: live ? 4 : 8, stencilBuffer: true}));
  composer.addPass(new RenderPass(scene, camera));
  const gtao = new GTAOPass(scene, camera, 4, 4);
  gtao.output = GTAOPass.OUTPUT.Default;
  gtao.blendIntensity = 0.62;
  gtao.updateGtaoMaterial({radius: 1.2, distanceExponent: 1.5, thickness: 2.6, scale: 1.0, samples: live ? 12 : 16, distanceFallOff: 1.0, screenSpaceRadius: false});
  gtao.updatePdMaterial({lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: live ? 10 : 14});
  // the bloom threshold sits above white, so only the emissive current pulses (and nothing of the blades) glow
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.2, 0.45, 1.15);

  {
    // a soft studio sky rather than an outdoor sky: a wide top softbox, the strong strip on the cutaway's open
    // (+X/+Z) side, weaker panels opposite, and a cool sea-toned floor bounce. Kept below blow-out so the white blades
    // keep their shading and the steel underwater still reads its form.
    const env = new THREE.Scene();
    env.background = new THREE.Color('#cfdce7');
    const box = (w, h, pos, k) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({color: new THREE.Color(1, 1, 1).multiplyScalar(k), side: THREE.DoubleSide}));
      m.position.copy(pos);
      m.lookAt(0, 0, 0);
      env.add(m);
    };
    box(44, 44, new V3(0, 46, 8), 2.2);
    box(10, 48, new V3(38, 12, 12), 2.7);
    box(10, 48, new V3(-38, 10, -10), 1.35);
    box(56, 8, new V3(0, 6, 44), 1.5);
    const sea = new THREE.Mesh(new THREE.CircleGeometry(92, 32), new THREE.MeshBasicMaterial({color: '#9fb5c7', side: THREE.DoubleSide}));
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = -9;
    env.add(sea);
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(env, 0.02).texture;
    scene.environmentIntensity = 0.9;
    pm.dispose();
  }

  // the key sun comes from the cutaway's open side (+X/+Z), so the nacelle interior, the tower-base transformer, the
  // monopile plug and the buried cable trench are lit rather than lost in shadow
  const SUN = new V3(0.62, 0.76, 0.18).normalize();
  const sun = new THREE.DirectionalLight('#fffaf1', 1.95);
  sun.castShadow = true;
  // the shadow box is fitted to the shot in frame(); this is only the stand-in before the first frame
  Object.assign(sun.shadow.camera, {left: -140, right: 140, top: 140, bottom: -140, near: 0.5, far: 720});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(live ? 2048 : 4096, live ? 2048 : 4096);
  sun.shadow.radius = 8;
  sun.shadow.blurSamples = 16;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.14;
  scene.add(sun, sun.target);
  scene.add(new THREE.HemisphereLight('#eef7ff', '#7f8b95', 0.55));
  {
    // a cool fill under the waterline, from the side the sun does not reach: the seabed and the monopile's shaded
    // (-X/-Z) face keep some form through 30 m of water instead of going black in the subsurface shots
    const fill = new THREE.DirectionalLight('#8ed4ee', 0.42);
    fill.position.set(-52, 12, -44);
    fill.target.position.set(0, L.seabedY - 4, 0);
    scene.add(fill, fill.target);
  }

  const turbine = buildTurbine(CLIP);
  const marine = buildMarine(CLIP);
  const electrical = buildElectrical();
  scene.add(turbine.root, marine.root, electrical.root);

  // The AO pass hides what AO cannot reason about: the water surface (a moving sheet), the emissive current (a glow,
  // not a surface) and the see-through casings of the cutaway. Restored right after, so the visible frame is untouched.
  const aoStash = [];
  const opacityOf = (mesh) => {
    const mat = mesh.material;
    if (Array.isArray(mat)) return Math.min(...mat.map((m) => m?.opacity ?? 1));
    return mat?.opacity ?? 1;
  };
  const stash = (mesh) => {
    if (!mesh.visible) return;
    mesh.visible = false;
    aoStash.push(mesh);
  };
  const aoShow = (on) => {
    if (on) {
      for (const mesh of aoStash) mesh.visible = true;
      aoStash.length = 0;
      return;
    }
    if (!gtao.enabled) return;
    for (const mesh of marine.oceanMeshes) stash(mesh);
    for (const mesh of electrical.glowMeshes) stash(mesh);
    for (const mesh of turbine.casingMeshes) if (opacityOf(mesh) < 0.6) stash(mesh);
    for (const mesh of marine.casingMeshes) if (opacityOf(mesh) < 0.6) stash(mesh);
  };
  class Toggle extends Pass {
    constructor(fn) {
      super();
      this.needsSwap = false;
      this.fn = fn;
    }
    render() {
      this.fn();
    }
  }
  composer.addPass(new Toggle(() => aoShow(false)));
  composer.addPass(gtao);
  composer.addPass(new Toggle(() => aoShow(true)));
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // the AO normal pass has to obey the same cut plane, or the inside of the section reads as a solid wall
  let aoClip = null;
  let cutOn = false;
  const syncAoClip = (cut) => {
    if (aoClip === cut) return;
    aoClip = cut;
    gtao.normalMaterial.clippingPlanes = cut ? [CLIP] : null;
    gtao.normalMaterial.needsUpdate = true;
  };
  syncAoClip(false);

  const size = {w: 1600, h: 900};
  let useComposer = true;
  let pixelRatio = 1;
  const resize = (w, h, pr) => {
    size.w = w;
    size.h = h;
    pixelRatio = pr ?? 1;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(w, h, false);
    if (useComposer) {
      composer.setPixelRatio(pixelRatio);
      composer.setSize(w, h);
    }
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };

  let shadowS = 140;
  const MID_Y = (BOT_Y + TOP_Y) * 0.5;   // +62.5 m, the middle of the 249 m from bedrock to blade tip
  // Snap the shadow box and target in coarse world increments so orbiting never causes shadow-map swimming.
  const fitShadow = (tx, ty, tz, d) => {
    const s = Math.max(32, Math.ceil((d * 0.38) / 8) * 8);
    if (Math.abs(s - shadowS) > Math.max(8, shadowS * 0.14)) {
      shadowS = s;
      const sc = sun.shadow.camera;
      sc.left = -s;
      sc.right = s;
      sc.top = s;
      sc.bottom = -s;
      sc.near = 2;
      sc.far = Math.max(360, s * 4 + 180);
      sc.updateProjectionMatrix();
    }
    const wide = Math.min(1, Math.max(0, (d - 90) / 220));
    const cy = ty + (MID_Y - ty) * wide;
    // Quantize shadow target to ~2 texels so small camera pans do not crawl shadows across flat seabed/sea faces.
    const step = Math.max(0.5, (2 * shadowS) / 256);
    const q = (v) => Math.round(v / step) * step;
    sun.target.position.set(q(tx * (1 - wide * 0.8)), q(Math.min(TOP_Y, Math.max(BOT_Y, cy))), q(tz * (1 - wide * 0.8)));
    sun.position.copy(sun.target.position).addScaledVector(SUN, shadowS * 1.4 + 80);
    sun.target.updateMatrixWorld();
  };

  // Tighten camera.near proportionally to distance so 24-bit depth precision stays 10-16x sharper in wide shots.
  const fitDepthRange = (d) => {
    const wantNear = Math.max(0.5, Math.min(8.0, d * 0.015));
    const wantFar = Math.max(900, d * 3.5 + 450);
    if (Math.abs(wantNear - camera.near) / camera.near > 0.12 || Math.abs(wantFar - camera.far) / camera.far > 0.15) {
      camera.near = wantNear;
      camera.far = wantFar;
      camera.updateProjectionMatrix();
    }
  };

  // GTAO's radius is in view-space metres, so it follows the shot: metres around the foundation at a close-up,
  // the whole pile and seabed at a hero shot
  let aoR = 0;
  const fitAo = (d) => {
    const r = Math.min(3.6, Math.max(0.14, d * 0.018));
    if (Math.abs(r - aoR) > Math.max(0.02, aoR * 0.25)) {
      aoR = r;
      gtao.updateGtaoMaterial({radius: r, thickness: Math.min(7, Math.max(0.4, r * 2.2))});
    }
  };

  /**
   * state: what turbine/marine/electrical update takes (cutX selects the section). cam: world-space target
   * (tx, ty, tz), azimuth toward +X from +Z and elevation in radians, distance d, and a screen shift sx/sy.
   */
  const frame = (state, cam) => {
    turbine.update(state);
    marine.update(state);
    electrical.update(state);
    cutOn = (state.cutX ?? 60) < 50;
    if (useComposer && gtao.enabled) syncAoClip(cutOn);
    const {tx, ty, tz, az, el, d} = cam;
    fitDepthRange(d);
    camera.position.set(tx + d * Math.cos(el) * Math.sin(az), ty + d * Math.sin(el), tz + d * Math.cos(el) * Math.cos(az));
    camera.lookAt(tx, ty, tz);
    camera.setViewOffset(size.w, size.h, -(cam.sx ?? 0), -(cam.sy ?? 0), size.w, size.h);
    camera.updateMatrixWorld();
    fitShadow(tx, ty, tz, d);
    if (useComposer && gtao.enabled) fitAo(d);
    if (useComposer) composer.render();
    else renderer.render(scene, camera);
  };

  const pv = new V3();
  const project = (x, y, z) => {
    pv.set(x, y, z).project(camera);
    if (pv.z > 1) return null;
    return [(pv.x * 0.5 + 0.5) * size.w, (-pv.y * 0.5 + 0.5) * size.h];
  };

  // the 3D callout anchors of all three modules, in one flat map
  const anchors = () => ({...turbine.anchors(), ...marine.anchors(), ...electrical.anchors()});

  const setQuality = ({composer: comp, samples, ao, shadow, bloomOn}) => {
    if (comp !== undefined && comp !== useComposer) {
      useComposer = comp;
      if (!useComposer) aoShow(true);
      else {
        composer.setPixelRatio(pixelRatio);
        composer.setSize(size.w, size.h);
      }
    }
    if (samples !== undefined && useComposer)
      for (const t of [composer.renderTarget1, composer.renderTarget2]) {
        t.samples = samples;
        t.dispose();
      }
    if (ao !== undefined) {
      gtao.enabled = ao;
      if (ao) syncAoClip(cutOn);
    }
    if (bloomOn !== undefined) bloom.enabled = bloomOn;
    if (shadow !== undefined) {
      sun.shadow.mapSize.set(shadow, shadow);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
  };

  if (debug.ao === false) gtao.enabled = false;
  if (debug.aoOut) {
    const out = GTAOPass.OUTPUT[debug.aoOut];
    if (out !== undefined) gtao.output = out;
  }
  if (debug.shadow === false) sun.castShadow = false;
  if (debug.bloom === false) bloom.enabled = false;
  if (debug.composer === false) useComposer = false;

  return {renderer, scene, camera, turbine, marine, electrical, CLIP, composer, gtao, bloom, sun, resize, frame, project, anchors, size, setQuality};
}
