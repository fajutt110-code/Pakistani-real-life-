import type { Group } from 'three';

export type EnvironmentId = 'village' | 'city';

export type TimeOfDay = 'morning' | 'noon' | 'golden' | 'dusk';

export type CameraMode = 'follow' | 'closeup' | 'wide' | 'orbit';

export type GaitMode = 'idle' | 'walk' | 'run' | 'auto';

export type QualityMode = 'balanced' | 'high';

export interface OutfitPreset {
  id: string;
  label: string;
  kameez: string;
  shalwar: string;
  trim: string;
}

export const OUTFIT_PRESETS: OutfitPreset[] = [
  {
    id: 'ivory',
    label: 'Ivory Cotton',
    kameez: '#dcd6c8',
    shalwar: '#d5cfbf',
    trim: '#c4bba6',
  },
  {
    id: 'slate',
    label: 'Slate Blue',
    kameez: '#566b7d',
    shalwar: '#4b5d6c',
    trim: '#3f4e5b',
  },
  {
    id: 'olive',
    label: 'Olive Green',
    kameez: '#5f6b56',
    shalwar: '#525d4a',
    trim: '#434d3c',
  },
  {
    id: 'charcoal',
    label: 'Charcoal',
    kameez: '#3c4046',
    shalwar: '#33363b',
    trim: '#282b2f',
  },
  {
    id: 'sand',
    label: 'Warm Sand',
    kameez: '#b8a48b',
    shalwar: '#ad9980',
    trim: '#948169',
  },
  {
    id: 'maroon',
    label: 'Maroon Festive',
    kameez: '#6c2e32',
    shalwar: '#2f2d2c',
    trim: '#522024',
  },
  {
    id: 'navy',
    label: 'Navy Formal',
    kameez: '#26384d',
    shalwar: '#1e2c3d',
    trim: '#182330',
  },
];

export interface TimePreset {
  id: TimeOfDay;
  label: string;
  sunAzimuthDeg: number;
  sunElevationDeg: number;
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  fillColor: number;
  fillIntensity: number;
  skyTop: number;
  skyMid: number;
  skyHorizon: number;
  fogColor: number;
  fogDensityVillage: number;
  fogDensityCity: number;
  exposure: number;
  lampGlow: number;
}

export const TIME_PRESETS: Record<TimeOfDay, TimePreset> = {
  morning: {
    id: 'morning',
    label: 'Morning',
    sunAzimuthDeg: 118,
    sunElevationDeg: 28,
    sunColor: 0xffe6c2,
    sunIntensity: 2.55,
    hemiSky: 0x9ec4ea,
    hemiGround: 0x8f7455,
    hemiIntensity: 1.16,
    fillColor: 0xbad6f2,
    fillIntensity: 0.68,
    skyTop: 0x2b6ec4,
    skyMid: 0x7cb4e8,
    skyHorizon: 0xece3d4,
    fogColor: 0xe2d8c8,
    fogDensityVillage: 0.0014,
    fogDensityCity: 0.0012,
    exposure: 1.06,
    lampGlow: 0.1,
  },
  noon: {
    id: 'noon',
    label: 'Midday',
    sunAzimuthDeg: 150,
    sunElevationDeg: 58,
    sunColor: 0xfff5e4,
    sunIntensity: 2.9,
    hemiSky: 0x9bc4ee,
    hemiGround: 0x9a8668,
    hemiIntensity: 1.12,
    fillColor: 0xc2d8ee,
    fillIntensity: 0.5,
    skyTop: 0x2e6cb8,
    skyMid: 0x7cb0df,
    skyHorizon: 0xdce5ec,
    fogColor: 0xd8e0e6,
    fogDensityVillage: 0.0012,
    fogDensityCity: 0.0011,
    exposure: 1.02,
    lampGlow: 0.0,
  },
  golden: {
    id: 'golden',
    label: 'Golden',
    sunAzimuthDeg: 238,
    sunElevationDeg: 18,
    sunColor: 0xffc684,
    sunIntensity: 2.68,
    hemiSky: 0x89a8d4,
    hemiGround: 0x8e6542,
    hemiIntensity: 0.88,
    fillColor: 0x9ab8dc,
    fillIntensity: 0.52,
    skyTop: 0x35588e,
    skyMid: 0x9c8ea3,
    skyHorizon: 0xe8b98a,
    fogColor: 0xdcb48d,
    fogDensityVillage: 0.0022,
    fogDensityCity: 0.0018,
    exposure: 1.08,
    lampGlow: 0.45,
  },
  dusk: {
    id: 'dusk',
    label: 'Dusk',
    sunAzimuthDeg: 262,
    sunElevationDeg: 8,
    sunColor: 0xff9b66,
    sunIntensity: 1.35,
    hemiSky: 0x455a84,
    hemiGround: 0x3c3430,
    hemiIntensity: 0.78,
    fillColor: 0x627ba8,
    fillIntensity: 0.5,
    skyTop: 0x1b2947,
    skyMid: 0x4a4f6e,
    skyHorizon: 0xb97a63,
    fogColor: 0x5c535e,
    fogDensityVillage: 0.0028,
    fogDensityCity: 0.0024,
    exposure: 1.15,
    lampGlow: 1.85,
  },
};

export type WeatherMode = 'clear' | 'breezy' | 'rain';

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface DrivableVehicle {
  id: string;
  name: string;
  type: 'bike' | 'tractor' | 'rickshaw' | 'car';
  mesh: Group;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  maxSpeed: number;
  accel: number;
  turnRate: number;
  fuel: number; // 0..100
  heavyHorn?: boolean;
  cameraDist: number;
  cameraHeight: number;
  seatOffset: { x: number; y: number; z: number };
}

export interface InteractionZone {
  id: string;
  kind:
    | 'shop'
    | 'farm'
    | 'farm_plot'
    | 'home'
    | 'home_kitchen'
    | 'home_nalka'
    | 'home_bed'
    | 'home_bath'
    | 'home_wardrobe'
    | 'home_tv'
    | 'water'
    | 'travel'
    | 'dairy'
    | 'milk_point'
    | 'egg_nest'
    | 'goat_pen'
    | 'dairy_shop'
    | 'mandi'
    | 'showroom'
    | 'new_car_market'
    | 'used_car_market'
    | 'garage'
    | 'jobs'
    | 'bank'
    | 'property';
  label: string;
  x: number;
  z: number;
  radius: number;
  shopType?:
    | 'grocery'
    | 'restaurant'
    | 'dhaba'
    | 'mart'
    | 'fast_food'
    | 'outfit'
    | 'farm'
    | 'pharmacy'
    | 'barber'
    | 'pump'
    | 'electronics'
    | 'furniture';
  propertyId?: string;
  plotIndex?: number;
  jobId?: string;
  targetEnv?: EnvironmentId;
}

export interface RestAnchor {
  x: number;
  y: number;
  z: number;
  yaw: number;
  exitX: number;
  exitZ: number;
}

export interface WorldContext {
  group: Group;
  groundHeightAt: (x: number, z: number) => number;
  colliders: ColliderBox[];
  vehicles: DrivableVehicle[];
  interactions: InteractionZone[];
  restAnchor?: RestAnchor;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  spawn: { x: number; z: number; yaw: number };
  cameraYaw: number;
  setFarmVisual?: (
    stage: 'empty' | 'plowed' | 'planted' | 'watered' | 'ready',
    growth: number,
    cropHex?: number,
  ) => void;
  setFarmPlotVisual?: (
    plotIndex: number,
    owned: boolean,
    stage: 'empty' | 'plowed' | 'planted' | 'watered' | 'ready',
    growth: number,
    cropHex?: number,
  ) => void;
  getDynamicObstacles?: () => Array<{ x: number; z: number; rx: number; rz: number; kind?: 'vehicle' | 'npc'; id?: string }>;
  getNearestTrafficVehicle?: (
    x: number,
    z: number,
    maxDist: number,
  ) => { id: string; name: string; type: 'bike' | 'tractor' | 'rickshaw' | 'car'; x: number; z: number; dist: number } | null;
  hijackTrafficVehicle?: (id: string) => DrivableVehicle | null;
  update: (
    elapsed: number,
    delta: number,
    lampGlow: number,
    actorState?: {
      playerX: number;
      playerZ: number;
      playerR: number;
      parkedVehicles: Array<{ id: string; x: number; z: number; rx: number; rz: number }>;
      onTrafficHorn?: (x: number, z: number, heavy: boolean) => void;
    },
  ) => void;
  dispose: () => void;
}
