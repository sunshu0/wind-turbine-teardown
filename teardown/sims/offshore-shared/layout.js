// Single source of truth for the 10.0 MW Offshore Monopile Wind Turbine teardown.
// World coordinate system:
//   1 unit = 1 metre
//   Y = 0.0  : Mean Sea Level (MSL)
//   +Y       : Upward (hub at +105 m, blade tip up to +187 m)
//   -Y       : Underwater (seabed at -30 m, monopile toe at -58 m, bedrock base at -62 m)
//   +Z       : Upwind (rotor faces +Z)
//   +X       : Right / cutaway open side & 66 kV subsea array cable export direction toward OSS

export const L = {
  // ---------------- vertical elevations (world Y, metres; 0 = Mean Sea Level)
  mslY: 0,
  hubY: 105.0,          // hub axis above MSL
  yawY: 100.5,          // tower top / yaw bearing elevation
  tpTopY: 16.0,         // transition piece top flange (tower base sits here)
  tpPlatformY: 14.2,    // external working platform elevation
  tpBotY: -2.0,         // transition piece bottom skirt below MSL
  mpTopY: 6.0,          // monopile top inside transition piece grout overlap (-2..+6 m)
  seabedY: -30.0,       // mudline elevation (30 m water depth)
  trenchY: -32.2,       // buried subsea cable elevation (2.2 m burial depth)
  mpToeY: -58.0,        // monopile embedded toe (28 m penetration into seabed)
  strataBaseY: -62.0,   // bottom of geological cutaway block

  // ---------------- geological strata boundaries (top -> bottom, world Y)
  strata: [
    {id: 'silt', name: '表层海相淤泥', en: 'SOFT MARINE SILT', yTop: -30.0, yBot: -34.0, color: '#6b6558'},
    {id: 'sand', name: '中密粉细砂层', en: 'SILTY SAND (CABLE TRENCH)', yTop: -34.0, yBot: -44.0, color: '#a8946e'},
    {id: 'clay', name: '密实砂砾/硬黏土', en: 'DENSE SAND & STIFF CLAY', yTop: -44.0, yBot: -53.0, color: '#7d6852'},
    {id: 'rock', name: '强风化持力基岩', en: 'WEATHERED BEDROCK', yTop: -53.0, yBot: -62.0, color: '#4d5259'},
  ],

  // ---------------- ocean & seabed diorama footprint (world X, Z)
  oceanHalfX: 56.0,
  oceanHalfZ: 46.0,

  // ---------------- rotor & blades (relative to hub center [0, hubY, hubZ])
  hubZ: 9.2,
  hubR: 2.4,
  pitchOff: 1.9,
  bladeR0: 1.9,         // blade root Ø3.8 m
  bladeTip: 82.0,       // rotor radius 82 m => Ø164 m

  // ---------------- nacelle (nacelle-local coords, origin at [0, hubY, 0])
  nacelle: {
    zF: 7.0,
    zR: -11.5,          // 18.5 m long
    halfW: 3.75,        // 7.5 m wide
    yTop: 3.9,
    ySplit: -3.4,       // 7.3 m tall
    wall: 0.14,
  },

  // ---------------- nacelle drivetrain (nacelle-local Z)
  shaftR: 0.62,
  brgZ: [5.0, 6.2],
  gb: {
    z0: -1.8,
    z1: 3.8,
    rIn: 2.15,
    rOut: 2.35,
    s1Z: [1.6, 3.0],    // 1st planetary stage
    s2Z: [-1.1, 0.3],   // 2nd planetary stage
  },
  brakeZ: -2.4,
  gen: {z0: -6.4, z1: -3.0, r: 2.1},        // medium-speed PMSG
  converter: {z0: -10.4, z1: -7.2, halfW: 2.2, y0: -2.4, y1: 1.8}, // full-scale power converter

  // ---------------- tower & tower-base electrical deck (world Y)
  towerRTop: 2.2,       // Ø4.4 m at yawY (+100.5 m)
  towerRBot: 3.4,       // Ø6.8 m at tpTopY (+16.0 m)
  towerBaseDeckY: 16.5, // transformer & GIS switchgear deck inside tower base (Y = +16.5 .. +23.5 m)
  trafoPos: {x: -1.2, y: 18.2, z: 0.2},     // 3.3 kV -> 66 kV dry-type step-up transformer
  gisPos: {x: 1.35, y: 18.2, z: 0.2},       // 66 kV GIS switchgear bay
  hangoffY: 12.2,       // TP internal hang-off platform for subsea cable

  // ---------------- transition piece, monopile, scour protection & J-tube
  tpR: 3.9,             // Ø7.8 m outer radius
  tpWall: 0.12,
  mpR: 3.75,            // Ø7.5 m monopile outer radius
  mpWall: 0.24,         // visual wall thickness (90 mm real steel, slightly emphasized for cutaway readability)
  groutTopY: 5.5,
  groutBotY: -1.5,
  scourOuterR: 16.5,
  scourHeight: 1.8,
  jTubeX: 4.18,         // exterior J-tube clamped along +X side of monopile
  jTubeZ: 0.0,
  jTubeR: 0.38,         // outer steel J-tube pipe radius
  jTubeTopY: 11.8,
  jTubeBendR: 4.5,      // bend radius near mudline transitioning horizontally toward +X
  cpsEndX: 17.5,        // Cable Protection System articulated sleeve ends at edge of scour mound
  jointBoxX: 34.0,      // underground subsea cable joint / monitoring box along trench
  exportEndX: 55.0,     // export array cable exits cutaway block toward Offshore Substation (OSS)
};

// ---------------- shared electrical path stages & waypoints
// Nacelle-local paths rotate with yaw; world paths stay fixed to tower/monopile/seabed.
export const ELEC_STAGES = [
  {
    id: 'gen_to_conv',
    name: '发电机定子 → 变流器',
    en: 'PMSG STATOR TO CONVERTER',
    voltage: '690 V AC',
    voltageKV: 0.69,
    color: '#ff5a1f',
    glow: '#ff8a47',
    radius: 0.14,
    frame: 'nacelle',
    // Nacelle-local coordinates (origin = [0, L.hubY, 0])
    points: [
      [0.0, 1.4, -4.7],
      [1.35, 1.3, -5.6],
      [1.45, 0.8, -6.9],
      [1.1, 0.4, -8.5],
      [0.0, 0.2, -8.8],
    ],
  },
  {
    id: 'drip_loop',
    name: '偏航扭缆环 (Drip Loop)',
    en: 'YAW DRIP LOOP',
    voltage: '3.3 kV AC',
    voltageKV: 3.3,
    color: '#f59e0b',
    glow: '#fbbf24',
    radius: 0.13,
    frame: 'world',
    // World coordinates: converter exit -> yaw center -> helical/U drip loop -> tower wall tray
    points: [
      [0.0, 103.0, -7.8],
      [0.0, 102.0, -4.0],
      [0.0, 101.2, 0.0],
      [0.45, 97.5, 0.45],
      [-0.55, 93.8, 0.35],
      [-0.45, 90.2, -0.55],
      [0.55, 86.6, -0.35],
      [0.0, 83.2, 0.0],
      [-1.1, 79.0, 0.1],
    ],
  },
  {
    id: 'tower_drop',
    name: '塔筒高压垂缆 → 升压变压器',
    en: 'TOWER BUSWAY TO STEP-UP TRAFO',
    voltage: '3.3 kV AC',
    voltageKV: 3.3,
    color: '#f59e0b',
    glow: '#fcd34d',
    radius: 0.13,
    frame: 'world',
    points: [
      [-1.1, 79.0, 0.1],
      [-1.35, 62.0, 0.15],
      [-1.6, 44.0, 0.18],
      [-1.85, 28.0, 0.2],
      [-1.55, 22.0, 0.2],
      [-1.2, 19.8, 0.2],
    ],
  },
  {
    id: 'trafo_to_gis',
    name: '升压变 (3.3→66 kV) → GIS 开关柜',
    en: 'STEP-UP TRAFO TO 66 kV GIS',
    voltage: '66 kV AC',
    voltageKV: 66.0,
    color: '#00c8ff',
    glow: '#7dd3fc',
    radius: 0.14,
    frame: 'world',
    points: [
      [-1.2, 19.8, 0.2],
      [-0.4, 21.0, 0.2],
      [0.6, 21.0, 0.2],
      [1.35, 19.6, 0.2],
      [1.55, 16.8, 0.15],
      [2.2, 13.8, 0.08],
      [3.15, 12.2, 0.0],
    ],
  },
  {
    id: 'jtube_subsea',
    name: 'J型管穿海段 (66 kV 海缆)',
    en: 'J-TUBE SUBSEA RISER',
    voltage: '66 kV XLPE',
    voltageKV: 66.0,
    color: '#00d4ff',
    glow: '#38f2ff',
    radius: 0.15,
    frame: 'world',
    points: [
      [3.15, 12.2, 0.0],
      [4.18, 11.4, 0.0],
      [4.18, 4.0, 0.0],
      [4.18, 0.0, 0.0],      // crosses Mean Sea Level
      [4.18, -10.0, 0.0],
      [4.18, -22.0, 0.0],
      [4.18, -25.8, 0.0],
      [4.8, -28.0, 0.0],
      [6.4, -29.6, 0.0],
      [9.0, -30.1, 0.0],     // bellmouth exit onto seabed / CPS sleeve
    ],
  },
  {
    id: 'buried_array',
    name: '海底埋地阵列海缆 → 升压站 (OSS)',
    en: 'BURIED 66 kV ARRAY CABLE TO OSS',
    voltage: '66 kV XLPE',
    voltageKV: 66.0,
    color: '#00f5d4',
    glow: '#5eead4',
    radius: 0.16,
    frame: 'world',
    points: [
      [9.0, -30.1, 0.0],
      [13.5, -30.2, 0.0],
      [17.5, -30.8, 0.0],    // enters burial trench after scour protection
      [21.5, -32.2, 0.0],    // 2.2 m underground burial depth
      [28.0, -32.2, 0.0],
      [34.0, -32.2, 0.0],    // subsea cable joint / monitoring box
      [44.0, -32.2, 0.0],
      [55.0, -32.2, 0.0],    // export boundary toward Offshore Substation
    ],
  },
];

export const PALETTE = {
  accent: '#d4501a',
  tpYellow: '#eab308',
  oceanTop: '#1c7ea8',
  oceanDeep: '#0a3552',
  steelLight: '#e6e8eb',
  steelDark: '#3f454d',
  copper: '#c87038',
  elecLow: '#ff5a1f',
  elecMid: '#f59e0b',
  elecHigh: '#00d4ff',
  elecSubsea: '#00f5d4',
};

export const VIEWS = [
  'hero',
  'nacelle',
  'tower_elec',
  'sea_tp',
  'foundation',
  'subsurface',
  'electrical',
  'exploded',
];

export const VIEW_LABEL = {
  hero: '海陆全景',
  nacelle: '机舱传动',
  tower_elec: '塔筒变电',
  sea_tp: '海面过渡',
  foundation: '单桩地基',
  subsurface: '地下设施',
  electrical: '电流全链路',
  exploded: '爆炸拆解',
};

export const CUTS = ['solid', 'glass', 'section'];
export const CUT_LABEL = {solid: '实体', glass: '透视', section: '剖切'};
