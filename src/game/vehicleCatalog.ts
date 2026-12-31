export type VehicleKind = 'bike' | 'tractor' | 'rickshaw' | 'car';
export type VehicleCategory = 'Bikes' | 'Cars' | 'SUV' | 'Sports' | 'Heavy';

export interface GlbVehicleSpec {
  /** Stable internal vehicle ID */
  id: string;
  /** Exact name displayed on screen & in the Car Select screen */
  name: string;
  /** Vehicle group category for quick filtering */
  category: VehicleCategory;
  /** Physics/rider pose class used by engine.ts */
  physicsType: VehicleKind;
  /** Short description shown on card */
  desc: string;
  /** Shop price in PKR (Car Select screen lets player drive any vehicle freely!) */
  price: number;
  /** Real-world scaled length along the Z (forward) axis in meters */
  targetLength: number;
  /** Default yaw correction (radians). Poly by Google Motorcycle faces -Z -> Math.PI. */
  defaultYawOffset: number;
  /** Vertical offset after bottom-centering at y = 0 */
  yOffset: number;
  /** Top speed in world units/sec (HUD displays ~x5.5 km/h) */
  maxSpeed: number;
  accel: number;
  turnRate: number;
  heavyHorn?: boolean;
  cameraDist: number;
  cameraHeight: number;
  seatOffset: { x: number; y: number; z: number };
  /** Whether to show the hero seated outside (bike/tractor/cycle) vs tucked inside car cab */
  hideRiderInside?: boolean;
  /** Ordered matching rules against lowercase .glb filenames in /models/ (exact or regex). */
  matchPatterns: string[];
}

/**
 * Exact 13 GLB vehicles requested from GitHub repo public/models/.
 * Every model loads exclusively from /models/<filename> via the auto-generated manifest.json.
 */
export const GLB_VEHICLE_SPECS: GlbVehicleSpec[] = [
  {
    id: 'ybr_125',
    name: 'YBR 125 Bike',
    category: 'Bikes',
    physicsType: 'bike',
    desc: 'Yamaha YBR 125G touring bike',
    price: 32000,
    targetLength: 2.0,
    defaultYawOffset: -Math.PI * 0.5, // Verified: handlebars/mirrors face +X -> rotate -90° to +Z
    yOffset: 0,
    maxSpeed: 16.5,
    accel: 13.0,
    turnRate: 2.4,
    cameraDist: 5.0,
    cameraHeight: 1.65,
    seatOffset: { x: 0, y: 0.72, z: -0.22 },
    matchPatterns: ['ybr_125.glb', 'ybr_125', 'ybr'],
  },
  {
    id: 'honda_70',
    name: 'Honda 70 Bike',
    category: 'Bikes',
    physicsType: 'bike',
    desc: 'Everyday Pakistani motorcycle',
    price: 0,
    targetLength: 1.9,
    defaultYawOffset: 0, // Verified: Motorcycle cFvmALDjMKw.glb handlebars face +Z (dse64pqMKAR handled per-file in modelLoader)
    yOffset: 0,
    maxSpeed: 14.2,
    accel: 11.4,
    turnRate: 2.38,
    cameraDist: 5.0,
    cameraHeight: 1.65,
    seatOffset: { x: 0, y: 0.72, z: -0.28 },
    matchPatterns: ['motorcycle by poly by google - cfvmaldjmkw.glb', 'motorcycle by poly by google - dse64pqmkar.glb', 'motorcycle', 'honda_70', 'honda'],
  },
  {
    id: 'bicycle',
    name: 'Bicycle',
    category: 'Bikes',
    physicsType: 'bike',
    desc: 'Classic silent village/city cycle',
    price: 5500,
    targetLength: 1.72,
    defaultYawOffset: -Math.PI * 0.5, // Verified: handlebars (width 1.24 vs seat 0.54) face +X -> rotate -90° to +Z
    yOffset: 0,
    maxSpeed: 8.6,
    accel: 7.4,
    turnRate: 2.65,
    cameraDist: 4.6,
    cameraHeight: 1.6,
    seatOffset: { x: 0, y: 0.68, z: -0.18 },
    matchPatterns: ['bicycle', 'cycle'],
  },
  {
    id: 'tractor',
    name: 'Tractor',
    category: 'Heavy',
    physicsType: 'tractor',
    desc: 'Heavy Punjab farm tractor',
    price: 45000,
    targetLength: 3.5,
    defaultYawOffset: 0,
    yOffset: 0,
    maxSpeed: 9.8,
    accel: 6.8,
    turnRate: 1.55,
    heavyHorn: true,
    cameraDist: 7.4,
    cameraHeight: 2.5,
    seatOffset: { x: 0, y: 1.38, z: -0.6 },
    matchPatterns: ['tractor.glb', 'tractor'],
  },
  {
    id: 'sedan_car',
    name: 'Sedan Car',
    category: 'Cars',
    physicsType: 'car',
    desc: 'Smooth family sedan car',
    price: 85000,
    targetLength: 4.5,
    defaultYawOffset: 0,
    yOffset: 0,
    maxSpeed: 18.2,
    accel: 12.6,
    turnRate: 2.02,
    cameraDist: 6.8,
    cameraHeight: 2.05,
    seatOffset: { x: -0.34, y: 0.42, z: -0.08 },
    hideRiderInside: true,
    matchPatterns: ['sedan_car.glb', 'sedan_car', 'sedan'],
  },
  {
    id: 'suv',
    name: 'SUV',
    category: 'SUV',
    physicsType: 'car',
    desc: 'Tall off-road Quaternius SUV',
    price: 135000,
    targetLength: 4.8,
    defaultYawOffset: 0,
    yOffset: 0,
    maxSpeed: 18.6,
    accel: 12.8,
    turnRate: 1.92,
    heavyHorn: true,
    cameraDist: 7.4,
    cameraHeight: 2.35,
    seatOffset: { x: -0.36, y: 0.56, z: -0.1 },
    hideRiderInside: true,
    matchPatterns: ['suv by quaternius', 'quaternius', 'suv'],
  },
  {
    id: 'hatchback',
    name: 'Hatchback',
    category: 'Cars',
    physicsType: 'car',
    desc: 'Compact nimble city hatchback',
    price: 52000,
    targetLength: 3.9,
    defaultYawOffset: 0,
    yOffset: 0,
    maxSpeed: 16.4,
    accel: 12.0,
    turnRate: 2.18,
    cameraDist: 6.2,
    cameraHeight: 1.95,
    seatOffset: { x: -0.32, y: 0.42, z: -0.08 },
    hideRiderInside: true,
    matchPatterns: ['car hatchback', 'hatchback', 'hatch'],
  },
  {
    id: 'nissan_gtr',
    name: 'Nissan GTR',
    category: 'Sports',
    physicsType: 'car',
    desc: 'Twin-turbo super sports coupe',
    price: 260000,
    targetLength: 4.72,
    defaultYawOffset: 0,
    yOffset: 0,
    maxSpeed: 24.8,
    accel: 18.5,
    turnRate: 2.28,
    cameraDist: 6.9,
    cameraHeight: 1.92,
    seatOffset: { x: -0.34, y: 0.36, z: -0.12 },
    hideRiderInside: true,
    matchPatterns: ['nissan gtr', 'nissan', 'gtr'],
  },
  {
    id: 'range_rover',
    name: 'Range Rover',
    category: 'SUV',
    physicsType: 'car',
    desc: 'Luxury executive 4x4 SUV',
    price: 225000,
    targetLength: 5.0,
    defaultYawOffset: 0,
    yOffset: 0,
    maxSpeed: 20.8,
    accel: 14.8,
    turnRate: 1.9,
    heavyHorn: true,
    cameraDist: 7.6,
    cameraHeight: 2.4,
    seatOffset: { x: -0.38, y: 0.6, z: -0.1 },
    hideRiderInside: true,
    matchPatterns: ['range rover', 'rover'],
  },
  {
    id: 'bus',
    name: 'Bus',
    category: 'Heavy',
    physicsType: 'car',
    desc: 'Long highway passenger bus',
    price: 180000,
    targetLength: 8.6,
    defaultYawOffset: 0,
    yOffset: 0,
    maxSpeed: 13.8,
    accel: 7.8,
    turnRate: 1.25,
    heavyHorn: true,
    cameraDist: 10.6,
    cameraHeight: 3.4,
    seatOffset: { x: -0.5, y: 0.9, z: 2.0 },
    hideRiderInside: true,
    matchPatterns: ['bus'],
  },
  {
    id: 'taxi',
    name: 'Taxi',
    category: 'Cars',
    physicsType: 'car',
    desc: 'Yellow city passenger taxi',
    price: 68000,
    targetLength: 4.45,
    defaultYawOffset: 0,
    yOffset: 0,
    maxSpeed: 17.8,
    accel: 12.6,
    turnRate: 2.08,
    cameraDist: 6.7,
    cameraHeight: 2.05,
    seatOffset: { x: -0.34, y: 0.44, z: -0.08 },
    hideRiderInside: true,
    matchPatterns: ['taxi', 'cab'],
  },
  {
    id: 'dodge_charger',
    name: 'Dodge Charger',
    category: 'Sports',
    physicsType: 'car',
    desc: 'Powerful V8 muscle sports car',
    price: 240000,
    targetLength: 4.9,
    defaultYawOffset: 0,
    yOffset: 0,
    maxSpeed: 23.6,
    accel: 17.6,
    turnRate: 2.18,
    heavyHorn: false,
    cameraDist: 7.0,
    cameraHeight: 1.98,
    seatOffset: { x: -0.34, y: 0.38, z: -0.1 },
    hideRiderInside: true,
    matchPatterns: ['dodge charger', 'dodge', 'charger'],
  },
  {
    id: 'extra_car',
    name: 'CAR Model',
    category: 'Cars',
    physicsType: 'car',
    desc: 'Extra custom street car',
    price: 75000,
    targetLength: 4.4,
    defaultYawOffset: 0,
    yOffset: 0,
    maxSpeed: 17.2,
    accel: 12.2,
    turnRate: 2.05,
    cameraDist: 6.6,
    cameraHeight: 2.02,
    seatOffset: { x: -0.34, y: 0.42, z: -0.08 },
    hideRiderInside: true,
    matchPatterns: ['car model', 'extra_car', 'extra car', 'car.glb', 'car'],
  },
];

export function getGlbVehicleSpec(id: string): GlbVehicleSpec {
  return GLB_VEHICLE_SPECS.find((v) => v.id === id) ?? GLB_VEHICLE_SPECS[0];
}
