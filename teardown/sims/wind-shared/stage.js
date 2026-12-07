// The turbine's stage: a pale studio, a soft shadow on the floor, soft boxes for the steel to catch, GTAO and a light
// bloom. frame(state, cam) poses the turbine for a state and draws one frame.
import * as THREE from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {GTAOPass} from 'three/addons/postprocessing/GTAOPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {Pass} from 'three/addons/postprocessing/Pass.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {buildTurbine, L} from './turbine.js';

const V3 = THREE.Vector3;
export const BG = {top: '#eceef0', mid: '#e3e5e8', low: '#d8dade'};

export function createWindStage({canvas, debug = {}, live = false}) {
  const renderer = new THREE.WebGLRenderer({canvas, antialias: live, stencil: true, preserveDrawingBuffer: !live, powerPreference: 'high-performance'});
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = live ? THREE.PCFSoftShadowMap : THREE.VSMShadowMap;
  renderer.localClippingEnabled = true;
  const scene = new THREE.Scene();
  {
    // a screen-space backdrop: pale at the top, a touch darker toward the floor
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
  const camera = new THREE.PerspectiveCamera(26, 16 / 9, 0.5, 900);
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, {type: THREE.HalfFloatType, samples: 8, stencilBuffer: true}));
  composer.addPass(new RenderPass(scene, camera));
  const gtao = new GTAOPass(scene, camera, 4, 4);
  gtao.output = GTAOPass.OUTPUT.Default;
  gtao.blendIntensity = 0.7;
  gtao.updateGtaoMaterial({radius: 0.32, distanceExponent: 1.5, thickness: 0.8, scale: 1.0, samples: 16, distanceFallOff: 1.0, screenSpaceRadius: false});
  gtao.updatePdMaterial({lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16});
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.16, 0.5, 1.25);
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
  composer.addPass(new Toggle(() => aoSkip(false)));
  composer.addPass(gtao);
  composer.addPass(new Toggle(() => aoSkip(true)));
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  if (debug.ao === false) gtao.enabled = false;
  if (debug.aoOut) gtao.output = GTAOPass.OUTPUT[debug.aoOut];
  if (debug.shadow === false) sun.castShadow = false;
  if (debug.bloom === false) bloom.enabled = false;

  {
    // a bright studio: a big top softbox, a strong strip on the open side of the cutaway, a weaker one opposite
    const env = new THREE.Scene();
    env.background = new THREE.Color('#d6d8db');
    const box = (w, h, pos, k) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({color: new THREE.Color(1, 1, 1).multiplyScalar(k), side: THREE.DoubleSide}));
      m.position.copy(pos);
      m.lookAt(0, 0, 0);
      env.add(m);
    };
    box(26, 26, new V3(0, 30, 4), 2.5);
    box(6, 30, new V3(26, 8, 6), 3.2);
    box(6, 30, new V3(-26, 8, -6), 1.8);
    box(36, 5, new V3(0, 4, 30), 1.6);
    const g = new THREE.Mesh(new THREE.CircleGeometry(80, 32), new THREE.MeshBasicMaterial({color: '#c4c6ca', side: THREE.DoubleSide}));
    g.rotation.x = -Math.PI / 2;
    g.position.y = -4;
    env.add(g);
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(env, 0.02).texture;
    scene.environmentIntensity = 1.0;
    pm.dispose();
  }
  // the key light comes from the open side of the cutaway, so the sectioned interior is lit, not in shadow
  const SUN = new V3(0.613, 0.788, -0.054).normalize();
  const sun = new THREE.DirectionalLight('#ffffff', 1.9);
  sun.castShadow = true;
  // the machine is 125 m tall, the close-ups look at half a metre of gearbox: the shadow frustum is fitted to the
  // camera's distance in frame() instead of being fixed, so both keep their shadow resolution
  Object.assign(sun.shadow.camera, {left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 400});
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.radius = 14;
  sun.shadow.blurSamples = 24;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
  scene.add(new THREE.HemisphereLight('#ffffff', '#cdcfd3', 0.65));

  // the floor: a faint pool of darker ground under the model and a shadow catcher on top of it
  const FLOOR_Y = 0;
  let pool;
  {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, 'rgba(196,199,204,0.75)');
    gr.addColorStop(0.45, 'rgba(196,199,204,0.38)');
    gr.addColorStop(1, 'rgba(196,199,204,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    pool = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), new THREE.MeshBasicMaterial({map: tex, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4}));
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = FLOOR_Y + 0.01;
    pool.renderOrder = -1;
    scene.add(pool);
  }
  const shade = new THREE.Mesh(
    new THREE.PlaneGeometry(520, 520),
    new THREE.ShadowMaterial({color: '#565c66', opacity: 0.3, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8}),
  );
  shade.rotation.x = -Math.PI / 2;
  shade.position.y = FLOOR_Y + 0.02;
  shade.receiveShadow = true;
  shade.renderOrder = -0.5;
  scene.add(shade);

  const turbine = buildTurbine();
  scene.add(turbine.root);
  const helpers = [];
  turbine.root.traverse((m) => m.isMesh && m.material.stencilWrite && m.material.colorWrite === false && helpers.push(m));
  const casings = turbine.casingMeshes;
  // the floor, the cut face and the glass stay out of the AO pass
  const aoSkip = (on) => {
    shade.visible = on;
    pool.visible = on;
    turbine.cap.visible = on && turbine.cut;
    for (const h of helpers) h.visible = on && turbine.cut;
    // in the AO pass the see-through casings step aside, so the parts inside them get their contact shadows
    for (const m of casings) m.visible = on ? m.userData.vis : m.userData.vis && m.material.opacity > 0.6;
  };

  const size = {w: 1600, h: 900};
  let useComposer = true;
  const resize = (w, h, pr) => {
    size.w = w;
    size.h = h;
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    if (useComposer) {
      composer.setPixelRatio(pr);
      composer.setSize(w, h);
    }
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  let aoCut = false;
  let shadowS = 26;
  /** state: what turbine.update takes. cam: target (tx, ty, tz) in the nacelle frame, az from +z toward +x, el, distance, sx/sy screen shift. */
  const frame = (state, cam) => {
    turbine.update(state);
    const cut = turbine.cut;
    if (useComposer && gtao.enabled && cut !== aoCut) {
      aoCut = cut;
      gtao.normalMaterial.clippingPlanes = cut ? [turbine.CLIP] : null;
      gtao.normalMaterial.needsUpdate = true;
    }
    const {tx, ty, tz, az, el, d} = cam;
    camera.position.set(tx + d * Math.cos(el) * Math.sin(az), ty + L.hubY + d * Math.sin(el), tz + d * Math.cos(el) * Math.cos(az));
    camera.lookAt(tx, ty + L.hubY, tz);
    camera.setViewOffset(size.w, size.h, -(cam.sx ?? 0), -(cam.sy ?? 0), size.w, size.h);
    camera.updateMatrixWorld();
    // the shadow frustum follows the camera's subject, and grows with the shot: a close-up on the gearbox keeps its
    // 1.3 cm shadow texels, the whole 125 m machine gets a 224 m box
    const s = Math.max(26, d * 0.3);
    if (Math.abs(s - shadowS) > 2) {
      shadowS = s;
      const sc = sun.shadow.camera;
      sc.left = -s;
      sc.right = s;
      sc.top = s;
      sc.bottom = -s;
      sc.far = Math.max(200, s * 2.2 + 90);
      sc.updateProjectionMatrix();
    }
    sun.target.position.set(tx * 0.5, L.hubY + ty * 0.5 - 2, tz * 0.5);
    sun.position.copy(sun.target.position).addScaledVector(SUN, Math.max(80, s));
    sun.target.updateMatrixWorld();
    if (useComposer) composer.render();
    else renderer.render(scene, camera);
  };
  const pv = new V3();
  const project = (x, y, z) => {
    pv.set(x, y, z).project(camera);
    if (pv.z > 1) return null;
    return [(pv.x * 0.5 + 0.5) * size.w, (-pv.y * 0.5 + 0.5) * size.h];
  };
  const setQuality = ({composer: comp, samples, ao, shadow, bloomOn}) => {
    if (comp !== undefined) useComposer = comp;
    if (samples !== undefined && useComposer)
      for (const t of [composer.renderTarget1, composer.renderTarget2]) {
        t.samples = samples;
        t.dispose();
      }
    if (ao !== undefined) gtao.enabled = ao;
    if (bloomOn !== undefined) bloom.enabled = bloomOn;
    if (shadow !== undefined) {
      sun.shadow.mapSize.set(shadow, shadow);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
  };
  return {renderer, scene, camera, turbine, composer, gtao, bloom, sun, resize, frame, project, size, FLOOR_Y, setQuality};
}
