import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CameraMode,
  DrivableVehicle,
  EnvironmentId,
  GaitMode,
  OUTFIT_PRESETS,
  QualityMode,
  TIME_PRESETS,
  TimeOfDay,
  WeatherMode,
  WorldContext,
} from './types';
import { createTextureBundle } from './textures';
import { createMaterialLibrary } from './materials';
import { createSkyDome } from './sky';
import { createPakistaniCharacter, HairStyleId } from './character';
import { buildVillageWorld } from './villageWorld';
import { buildCityWorld } from './cityWorld';
import { createSoundFX } from './audio';
import { FarmStage, NearbyInteraction } from './gameState';
import { createGlbVehicleGroup, reapplyVehicleFlip, toggleModelFlipOverride } from './modelLoader';
import { getGlbVehicleSpec } from './vehicleCatalog';

export interface DriveInput {
  left: boolean;
  right: boolean;
  throttle: boolean;
  brake: boolean;
}

export type RestMode = 'sit' | 'lie' | null;

export interface EngineHudSnapshot {
  mode: 'foot' | 'vehicle' | 'rest';
  restMode: RestMode;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  isMoving: boolean;
  isRunning: boolean;
  speedKmh: number;
  fuel: number;
  vehicleId: string | null;
  vehicleName: string | null;
  vehicleType: 'bike' | 'tractor' | 'rickshaw' | 'car' | null;
  nearbyInteraction: NearbyInteraction | null;
}

export interface EngineCallbacks {
  onContextLost?: (lost: boolean) => void;
  onHudUpdate?: (snap: EngineHudSnapshot) => void;
  onAutoTravel?: (targetEnv: EnvironmentId) => void;
}

export interface SimulatorEngine {
  setEnvironment: (env: EnvironmentId, fromHighway?: boolean) => void;
  setTimeOfDay: (time: TimeOfDay) => void;
  setWeather: (weather: WeatherMode) => void;
  setCameraMode: (mode: CameraMode) => void;
  cycleCameraMode: () => CameraMode;
  setGaitMode: (gait: GaitMode) => void;
  setOutfit: (outfitId: string) => void;
  setHairStyle: (style: HairStyleId) => void;
  setQuality: (quality: QualityMode) => void;
  setJoystick: (x: number, y: number, run?: boolean) => void;
  setDriveInput: (input: DriveInput) => void;
  enterVehicle: (vehicleId?: string) => DrivableVehicle | null;
  exitVehicle: () => boolean;
  startRest: (mode: 'sit' | 'lie') => boolean;
  stopRest: () => void;
  honkVehicle: () => void;
  refuelActiveVehicle: (amount: number) => boolean;
  setFarmVisual: (stage: FarmStage, growth: number, cropHex?: number) => void;
  setFarmPlotVisual: (plotIndex: number, owned: boolean, stage: FarmStage, growth: number, cropHex?: number) => void;
  setAudioMuted: (muted: boolean) => void;
  playSfx: (kind: 'cash' | 'water' | 'eat' | 'click') => void;
  setRotatedLandscape: (rotated: boolean) => void;
  summonBike: () => boolean;
  selectVehicle: (vehicleId: string) => DrivableVehicle | null;
  flipVehicleModel: (vehicleId: string) => boolean;
  assignJobVehicle: (type: 'bike' | 'rickshaw' | 'car' | 'tractor', preferredId?: string) => boolean;
  setWaypoint: (x: number, z: number) => void;
  clearWaypoint: () => void;
  setWorkingJob: (active: boolean) => void;
  resetView: () => void;
  dispose: () => void;
}

// Module-scope reusable scratch math objects (zero GC in render loop)
const _sunDir = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _desiredLookAt = new THREE.Vector3();
const _currentLookAt = new THREE.Vector3();
const _snappedTarget = new THREE.Vector3();

function isRendererSoftwareGL(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export function createSimulatorEngine(
  container: HTMLElement,
  callbacks: EngineCallbacks = {},
): SimulatorEngine {
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const sfx = createSoundFX();

  // Create a SINGLE WebGL context (avoids double-context blank screens on mobile Google App WebView)
  const renderer = new THREE.WebGLRenderer({
    antialias: !isMobile,
    powerPreference: 'high-performance',
  });
  const isSoftwareGl = isRendererSoftwareGL(renderer);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = TIME_PRESETS.morning.exposure;
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  let currentQuality: QualityMode = 'balanced';
  let shadowMapSize = isMobile ? 512 : 1024;
  const shadowBound = 32;

  const applyPixelRatio = () => {
    if (isSoftwareGl) renderer.setPixelRatio(1);
    else if (isMobile) {
      renderer.setPixelRatio(
        currentQuality === 'balanced'
          ? 1.0
          : Math.min(window.devicePixelRatio || 1, 1.25),
      );
    } else if (currentQuality === 'balanced') {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    } else {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.55));
    }
  };
  applyPixelRatio();

  const initW = Math.max(1, container.clientWidth);
  const initH = Math.max(1, container.clientHeight);
  renderer.setSize(initW, initH);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.touchAction = 'none';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const fog = new THREE.FogExp2(TIME_PRESETS.morning.fogColor, TIME_PRESETS.morning.fogDensityVillage);
  scene.fog = fog;
  scene.background = new THREE.Color(TIME_PRESETS.morning.skyHorizon);

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 0.85;
  pmremGenerator.dispose();

  const baseFov = isMobile ? 52 : 50;
  const camera = new THREE.PerspectiveCamera(baseFov, initW / initH, 0.2, 480);

  const sky = createSkyDome();
  scene.add(sky.mesh);

  // Balanced 3-Point Outdoor Lighting Rig (clean, light, non-flickering soft shadows)
  const sunLight = new THREE.DirectionalLight(0xffe8c8, 2.05);
  sunLight.castShadow = !isSoftwareGl;
  sunLight.shadow.mapSize.set(shadowMapSize, shadowMapSize);
  sunLight.shadow.camera.left = -shadowBound;
  sunLight.shadow.camera.right = shadowBound;
  sunLight.shadow.camera.top = shadowBound;
  sunLight.shadow.camera.bottom = -shadowBound;
  sunLight.shadow.camera.near = 4;
  sunLight.shadow.camera.far = 140;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.055;
  sunLight.shadow.radius = 3.0;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const hemiLight = new THREE.HemisphereLight(0xb8d8f8, 0xa38b6d, 1.28);
  scene.add(hemiLight);

  const fillLight = new THREE.DirectionalLight(0xcbe2fa, 0.82);
  fillLight.position.set(-22, 16, -18);
  scene.add(fillLight);

  // Ultra-lightweight Rain Particle System (single draw call, zero lag)
  const RAIN_COUNT = 260;
  const rainPositions = new Float32Array(RAIN_COUNT * 3);
  for (let i = 0; i < RAIN_COUNT; i++) {
    rainPositions[i * 3] = (Math.random() - 0.5) * 28;
    rainPositions[i * 3 + 1] = Math.random() * 14;
    rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 28;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  const rainMat = new THREE.PointsMaterial({
    color: 0xd0e4f2,
    size: 0.14,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
  });
  const rainPoints = new THREE.Points(rainGeo, rainMat);
  rainPoints.visible = false;
  rainPoints.castShadow = false;
  scene.add(rainPoints);

  // Subtle sunlit dust motes for crisp 3D depth parallax & living atmosphere (1 draw call!)
  const DUST_COUNT = 68;
  const dustPositions = new Float32Array(DUST_COUNT * 3);
  for (let i = 0; i < DUST_COUNT; i++) {
    dustPositions[i * 3] = (Math.random() - 0.5) * 26;
    dustPositions[i * 3 + 1] = 0.6 + Math.random() * 5.2;
    dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 26;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xfff0cc,
    size: 0.09,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.castShadow = false;
  scene.add(dustPoints);

  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const textures = createTextureBundle(maxAniso);
  const materials = createMaterialLibrary(textures, isSoftwareGl);

  const hero = createPakistaniCharacter({
    textures,
    outfit: OUTFIT_PRESETS[0],
    hasBeard: true,
    isNpc: false,
    role: 'hero',
  });
  hero.root.userData.keepOnGlbSwap = true;
  scene.add(hero.root);

  // --- 3D Ground GPS Path Arrow Trail & Destination Beacon ---
  const gpsGroup = new THREE.Group();
  gpsGroup.visible = false;
  scene.add(gpsGroup);
  const ARROW_COUNT = 22;
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(0, 0.56);
  arrowShape.lineTo(0.46, -0.18);
  arrowShape.lineTo(0.24, -0.18);
  arrowShape.lineTo(0, 0.22);
  arrowShape.lineTo(-0.24, -0.18);
  arrowShape.lineTo(-0.46, -0.18);
  arrowShape.closePath();
  const arrowGeo = new THREE.ShapeGeometry(arrowShape);
  arrowGeo.rotateX(-Math.PI * 0.5);
  const arrowMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const arrowMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < ARROW_COUNT; i++) {
    const m = new THREE.Mesh(arrowGeo, arrowMat);
    m.visible = false;
    gpsGroup.add(m);
    arrowMeshes.push(m);
  }
  const gpsLineGeo = new THREE.BufferGeometry();
  gpsLineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const gpsLineMat = new THREE.LineBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.72,
  });
  const gpsLine = new THREE.Line(gpsLineGeo, gpsLineMat);
  gpsGroup.add(gpsLine);
  const beaconGeo = new THREE.RingGeometry(1.15, 1.48, 28);
  beaconGeo.rotateX(-Math.PI * 0.5);
  const beaconMat = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beaconMesh = new THREE.Mesh(beaconGeo, beaconMat);
  gpsGroup.add(beaconMesh);
  const beaconBeamGeo = new THREE.CylinderGeometry(0.14, 0.22, 5.2, 12, 1, true);
  const beaconBeamMat = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.26,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beaconBeam = new THREE.Mesh(beaconBeamGeo, beaconBeamMat);
  gpsGroup.add(beaconBeam);
  let activeWaypoint: { x: number; z: number } | null = null;

  // Runtime state
  let currentEnv: EnvironmentId = 'village';
  let currentTime: TimeOfDay = 'morning';
  let currentWeather: WeatherMode = 'clear';
  let currentCameraMode: CameraMode = 'follow';
  let currentGait: GaitMode = 'idle';
  let activeWorld: WorldContext | null = null;
  let activeVehicle: DrivableVehicle | null = null;
  let restMode: RestMode = null;
  let workingJob = false;

  let lastFarmStage: FarmStage = 'empty';
  let lastFarmGrowth = 0;
  let lastFarmHex = 0xc8a448;
  const lastPlotStates: Array<{ owned: boolean; stage: FarmStage; growth: number; hex: number }> = [
    { owned: true, stage: 'empty', growth: 0, hex: 0xc8a448 },
    { owned: false, stage: 'empty', growth: 0, hex: 0xc8a448 },
    { owned: false, stage: 'empty', growth: 0, hex: 0xc8a448 },
    { owned: false, stage: 'empty', growth: 0, hex: 0xc8a448 },
  ];

  const playerPos = new THREE.Vector3(0.4, 0, 4.5);
  let playerYaw = Math.PI;
  let playerSpeed = 0;
  let visualMoveSpeed = 0;
  let lastYaw = playerYaw;
  let autoDir = -1;
  let stepAccum = 0;

  const defaultFollowDist = isMobile ? 5.6 : 5.4;
  let camWorldYaw = 0.14;
  let camPitch = 0.22;
  let camDist = defaultFollowDist;
  let targetCamDist = defaultFollowDist;
  let orbitAngle = 0;
  let camInitialized = false;
  let lastDragTime = 0;
  let cachedDynObs: Array<{ x: number; z: number; rx: number; rz: number; kind?: 'vehicle' | 'npc'; id?: string }> = [];
  const parkedVehiclesBuf: Array<{ id: string; x: number; z: number; rx: number; rz: number }> = [];

  const keys: Record<string, boolean> = {};
  const joystick = { x: 0, y: 0, run: false };
  const driveInput: DriveInput = { left: false, right: false, throttle: false, brake: false };
  let activeDragPointerId: number | null = null;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let isRotatedLandscape = false;

  const applyTimePreset = (timeId: TimeOfDay) => {
    currentTime = timeId;
    const preset = TIME_PRESETS[timeId];
    const az = THREE.MathUtils.degToRad(preset.sunAzimuthDeg);
    const el = THREE.MathUtils.degToRad(preset.sunElevationDeg);

    _sunDir.set(
      Math.cos(el) * Math.sin(az),
      Math.sin(el),
      Math.cos(el) * Math.cos(az),
    ).normalize();

    const rainDim = currentWeather === 'rain' ? 0.68 : currentWeather === 'breezy' ? 0.9 : 1.0;
    sunLight.color.setHex(currentWeather === 'rain' ? 0x9aaec2 : preset.sunColor);
    sunLight.intensity = preset.sunIntensity * rainDim;
    hemiLight.color.setHex(currentWeather === 'rain' ? 0x7c8e9e : preset.hemiSky);
    hemiLight.groundColor.setHex(preset.hemiGround);
    hemiLight.intensity = preset.hemiIntensity;
    fillLight.color.setHex(preset.fillColor);
    fillLight.intensity = preset.fillIntensity;

    renderer.toneMappingExposure = preset.exposure;
    fog.color.setHex(currentWeather === 'rain' ? 0x7d8a96 : preset.fogColor);
    const baseFog = currentEnv === 'village' ? preset.fogDensityVillage : preset.fogDensityCity;
    fog.density = currentWeather === 'rain' ? baseFog * 2.1 : baseFog;
    scene.background = new THREE.Color(currentWeather === 'rain' ? 0x6f7d8a : preset.skyHorizon);

    sky.updateTime(preset, _sunDir);
    rainPoints.visible = currentWeather === 'rain';
    dustPoints.visible = currentWeather !== 'rain';
    dustMat.color.setHex(currentTime === 'dusk' ? 0xf5d6b0 : currentTime === 'golden' ? 0xffdfb0 : 0xfff4d6);
  };

  const detatchHeroToScene = () => {
    if (hero.root.parent !== scene) {
      scene.add(hero.root);
    }
    hero.root.visible = true;
    hero.root.rotation.set(0, playerYaw, 0);
  };

  let highwayCooldownUntil = 0;
  let nextTrafficHornAllowedAt = 0;

  const loadWorld = (envId: EnvironmentId, fromHighway = false) => {
    const carryType = fromHighway ? activeVehicle?.type ?? null : null;
    detatchHeroToScene();
    activeVehicle = null;
    restMode = null;
    activeWaypoint = null;
    gpsGroup.visible = false;
    sfx.updateEngine(false, 0);
    highwayCooldownUntil = performance.now() + 2600;

    if (activeWorld) {
      scene.remove(activeWorld.group);
      activeWorld.dispose();
      activeWorld = null;
    }

    currentEnv = envId;
    activeWorld =
      envId === 'village'
        ? buildVillageWorld(materials, textures)
        : buildCityWorld(materials, textures);
    scene.add(activeWorld.group);
    activeWorld.setFarmVisual?.(lastFarmStage, lastFarmGrowth, lastFarmHex);
    lastPlotStates.forEach((ps, idx) => {
      activeWorld?.setFarmPlotVisual?.(idx, ps.owned, ps.stage, ps.growth, ps.hex);
    });

    const spawnX = fromHighway ? 0 : activeWorld.spawn.x;
    const spawnZ = fromHighway
      ? envId === 'city'
        ? 52
        : -68
      : activeWorld.spawn.z;
    const spawnYaw = fromHighway
      ? envId === 'city'
        ? Math.PI // Driving North into City Boulevard
        : 0 // Driving South into Village Chowk
      : activeWorld.spawn.yaw;

    playerPos.set(
      spawnX,
      activeWorld.groundHeightAt(spawnX, spawnZ),
      spawnZ,
    );
    playerYaw = spawnYaw;
    lastYaw = playerYaw;
    autoDir = -1;
    playerSpeed = 0;
    visualMoveSpeed = 0;

    hero.root.position.copy(playerPos);
    hero.root.rotation.set(0, playerYaw, 0);
    hero.updatePose('stand', 0.016, elapsed, 0);

    // If the player drove straight through GT Road toll, carry their ride seamlessly!
    if (carryType) {
      const carryV =
        activeWorld.vehicles.find((v) => v.type === carryType) ??
        activeWorld.vehicles.find((v) => v.type === 'bike') ??
        null;
      if (carryV) {
        carryV.x = spawnX;
        carryV.z = spawnZ;
        carryV.yaw = spawnYaw;
        carryV.speed = carryV.maxSpeed * 0.42;
        carryV.mesh.position.set(spawnX, activeWorld.groundHeightAt(spawnX, spawnZ), spawnZ);
        carryV.mesh.rotation.y = spawnYaw;
        carryV.mesh.add(hero.root);
        hero.root.position.set(carryV.seatOffset.x, carryV.seatOffset.y, carryV.seatOffset.z);
        hero.root.rotation.set(0, 0, 0);
        hero.updatePose(carryV.type, 0.016, elapsed, 0);
        activeVehicle = carryV;
      }
    }

    camWorldYaw = spawnYaw + Math.PI + (fromHighway ? 0 : activeWorld.cameraYaw);
    camPitch = currentCameraMode === 'closeup' ? 0.08 : 0.2;
    camInitialized = false;

    applyTimePreset(currentTime);
  };

  let elapsed = 0;
  loadWorld('village');

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  const getVehicleHalfExtents = (v: DrivableVehicle): [number, number] => {
    if (v.id === 'bus') return [4.15, 1.26];
    if (v.id === 'taxi') return [2.05, 0.96];
    if (v.id === 'suv' || v.id === 'range_rover') return [2.38, 1.08];
    if (v.id === 'gt_race_car') return [2.25, 1.05];
    if (v.type === 'bike') return [0.95, 0.44];
    if (v.type === 'rickshaw') return [1.45, 0.88];
    if (v.type === 'tractor') return [1.9, 1.12];
    return [2.15, 1.02];
  };

  const resolveCollisions = (
    nextX: number,
    nextZ: number,
    pad = 0.42,
    ignoreVehicleId?: string | null,
  ): [number, number] => {
    if (!activeWorld) return [nextX, nextZ];
    let x = THREE.MathUtils.clamp(nextX, activeWorld.bounds.minX, activeWorld.bounds.maxX);
    let z = THREE.MathUtils.clamp(nextZ, activeWorld.bounds.minZ, activeWorld.bounds.maxZ);
    const dynObs = cachedDynObs;

    // 3 relaxation passes eliminate corner tunneling, prop squeezing & wall ghosting
    for (let iter = 0; iter < 3; iter++) {
      for (const box of activeWorld.colliders) {
        if (x > box.minX - pad && x < box.maxX + pad && z > box.minZ - pad && z < box.maxZ + pad) {
          const dLeft = Math.abs(x - (box.minX - pad));
          const dRight = Math.abs(box.maxX + pad - x);
          const dTop = Math.abs(z - (box.minZ - pad));
          const dBottom = Math.abs(box.maxZ + pad - z);
          const min = Math.min(dLeft, dRight, dTop, dBottom);
          if (min === dLeft) x = box.minX - pad;
          else if (min === dRight) x = box.maxX + pad;
          else if (min === dTop) z = box.minZ - pad;
          else z = box.maxZ + pad;
        }
      }

      // Solid parked player/showroom vehicles (exact per-vehicle bounding extents!)
      for (const ov of activeWorld.vehicles) {
        if (ignoreVehicleId && ov.id === ignoreVehicleId) continue;
        const alongX = Math.abs(Math.sin(ov.yaw)) > 0.7;
        const [halfLen, halfWid] = getVehicleHalfExtents(ov);
        const rx = (alongX ? halfLen : halfWid) + pad;
        const rz = (alongX ? halfWid : halfLen) + pad;
        const dx = x - ov.x;
        const dz = z - ov.z;
        if (Math.abs(dx) < rx && Math.abs(dz) < rz) {
          const penX = rx - Math.abs(dx);
          const penZ = rz - Math.abs(dz);
          if (penX < penZ) x += dx >= 0 ? penX : -penX;
          else z += dz >= 0 ? penZ : -penZ;
        }
      }

      // Solid moving traffic vehicles & solid NPCs (never pass through each other!)
      for (const ob of dynObs) {
        const rx = ob.rx + pad;
        const rz = ob.rz + pad;
        const dx = x - ob.x;
        const dz = z - ob.z;
        if (Math.abs(dx) < rx && Math.abs(dz) < rz) {
          const penX = rx - Math.abs(dx);
          const penZ = rz - Math.abs(dz);
          if (penX < penZ) x += dx >= 0 ? penX : -penX;
          else z += dz >= 0 ? penZ : -penZ;
        }
      }

      x = THREE.MathUtils.clamp(x, activeWorld.bounds.minX, activeWorld.bounds.maxX);
      z = THREE.MathUtils.clamp(z, activeWorld.bounds.minZ, activeWorld.bounds.maxZ);
    }
    return [x, z];
  };

  const findNearbyInteraction = (): NearbyInteraction | null => {
    if (!activeWorld || activeVehicle || restMode) return null;

    let best: NearbyInteraction | null = null;
    let bestDist = Infinity;

    for (const z of activeWorld.interactions) {
      const dist = Math.hypot(playerPos.x - z.x, playerPos.z - z.z);
      if (dist <= z.radius && dist < bestDist) {
        bestDist = dist;
        best = {
          id: z.id,
          kind: z.kind,
          label: z.label,
          shopType: z.shopType,
          propertyId: z.propertyId,
          plotIndex: z.plotIndex,
          jobId: z.jobId,
          targetEnv: z.targetEnv,
          distance: dist,
        };
      }
    }

    for (const v of activeWorld.vehicles) {
      const dist = Math.hypot(playerPos.x - v.x, playerPos.z - v.z);
      const radius = v.type === 'bike' ? 2.8 : 3.8;
      if (dist <= radius && dist < bestDist + 0.6) {
        bestDist = dist;
        best = {
          id: v.id,
          kind: 'vehicle',
          label: `Drive ${v.name}`,
          vehicleId: v.id,
          distance: dist,
        };
      }
    }

    const nearTraffic = activeWorld.getNearestTrafficVehicle?.(playerPos.x, playerPos.z, 4.9);
    if (nearTraffic && nearTraffic.dist < bestDist + 0.4) {
      bestDist = nearTraffic.dist;
      best = {
        id: nearTraffic.id,
        kind: 'vehicle',
        label: `Take ${nearTraffic.name}`,
        vehicleId: nearTraffic.id,
        distance: nearTraffic.dist,
      };
    }

    return best;
  };

  // --- VISIBLE RIDER/DRIVER MOUNTING (incl. GTA-style NPC vehicle takeover!) ---
  const enterVehicle = (vehicleId?: string): DrivableVehicle | null => {
    if (!activeWorld) return null;
    let target: DrivableVehicle | null = null;
    if (vehicleId) {
      target = activeWorld.vehicles.find((v) => v.id === vehicleId) ?? null;
      if (!target) {
        target = activeWorld.hijackTrafficVehicle?.(vehicleId) ?? null;
      }
    } else {
      let minDist = 4.2;
      for (const v of activeWorld.vehicles) {
        const d = Math.hypot(playerPos.x - v.x, playerPos.z - v.z);
        if (d < minDist) {
          minDist = d;
          target = v;
        }
      }
      if (!target) {
        const nearTraffic = activeWorld.getNearestTrafficVehicle?.(playerPos.x, playerPos.z, 5.2);
        if (nearTraffic) {
          target = activeWorld.hijackTrafficVehicle?.(nearTraffic.id) ?? null;
        }
      }
    }
    if (!target) return null;

    restMode = null;
    activeVehicle = target;
    playerSpeed = 0;

    // Attach hero directly to vehicle mesh; hide inside solid enclosed GLB cars/SUV/bus so nothing pokes out.
    const hideInside = target.type === 'car';
    target.mesh.add(hero.root);
    hero.root.visible = !hideInside;
    hero.root.position.set(target.seatOffset.x, target.seatOffset.y, target.seatOffset.z);
    hero.root.rotation.set(0, 0, 0);
    hero.updatePose(target.type, 0.016, elapsed, 0);

    camWorldYaw = target.yaw + Math.PI;
    camPitch = target.type === 'car' ? 0.16 : 0.22;
    sfx.playClick();
    return target;
  };

  const exitVehicle = (): boolean => {
    if (!activeVehicle || !activeWorld) return false;
    const v = activeVehicle;
    const sideOffset = v.type === 'bike' ? 1.15 : 1.75;
    const exitX = v.x + Math.cos(v.yaw) * sideOffset;
    const exitZ = v.z - Math.sin(v.yaw) * sideOffset;
    const [rx, rz] = resolveCollisions(exitX, exitZ, 0.45);

    detatchHeroToScene();
    playerPos.set(rx, activeWorld.groundHeightAt(rx, rz), rz);
    playerYaw = v.yaw;
    hero.root.position.copy(playerPos);
    hero.root.rotation.set(0, playerYaw, 0);
    hero.updatePose('stand', 0.016, elapsed, 0);

    v.speed = 0;
    v.mesh.rotation.z = 0;
    playerSpeed = 0;
    visualMoveSpeed = 0;
    activeVehicle = null;
    sfx.updateEngine(false, 0);
    sfx.playClick();
    return true;
  };

  // --- CHARPAI SIT / LIE DOWN ---
  const startRest = (mode: 'sit' | 'lie'): boolean => {
    if (!activeWorld?.restAnchor) return false;
    if (activeVehicle) exitVehicle();

    const anchor = activeWorld.restAnchor;
    restMode = mode;
    playerSpeed = 0;
    detatchHeroToScene();

    if (mode === 'sit') {
      // Sit naturally on the side edge facing out toward the road
      playerPos.set(anchor.x - 0.18, anchor.y, anchor.z);
      playerYaw = anchor.yaw - Math.PI * 0.5;
    } else {
      // Lie cleanly along the length of the woven rope bed
      playerPos.set(anchor.x, anchor.y + 0.04, anchor.z);
      playerYaw = anchor.yaw;
    }

    hero.root.position.copy(playerPos);
    hero.root.rotation.set(0, playerYaw, 0);
    hero.updatePose(mode, 0.016, elapsed, 0);

    // Side-angled camera so user sees themselves clearly relaxing on the charpai
    camWorldYaw = anchor.yaw - Math.PI * 0.35;
    camPitch = mode === 'lie' ? 0.38 : 0.24;
    sfx.playClick();
    return true;
  };

  const stopRest = () => {
    if (!restMode || !activeWorld) return;
    const anchor = activeWorld.restAnchor;
    const ex = anchor ? anchor.exitX : playerPos.x - 1.1;
    const ez = anchor ? anchor.exitZ : playerPos.z;
    const [rx, rz] = resolveCollisions(ex, ez, 0.45);
    restMode = null;
    playerPos.set(rx, activeWorld.groundHeightAt(rx, rz), rz);
    hero.root.position.copy(playerPos);
    hero.root.rotation.set(0, playerYaw, 0);
    hero.updatePose('stand', 0.016, elapsed, 0);
    sfx.playClick();
  };

  const clearDrag = () => {
    activeDragPointerId = null;
    activeTouches.clear();
    lastPinchDist = null;
  };
  const onVisibilityChange = () => {
    if (document.hidden) clearDrag();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    sfx.unlock();
    keys[e.code] = true;
  };
  const onKeyUp = (e: KeyboardEvent) => {
    keys[e.code] = false;
  };
  const activeTouches = new Map<number, { x: number; y: number }>();
  let lastPinchDist: number | null = null;
  const onPointerDown = (e: PointerEvent) => {
    sfx.unlock();
    activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activeTouches.size === 2) {
      const pts = Array.from(activeTouches.values());
      lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      activeDragPointerId = null;
      return;
    }
    if (activeDragPointerId !== null) return;
    activeDragPointerId = e.pointerId;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    lastDragTime = performance.now();
    try {
      renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };
  const onPointerMove = (e: PointerEvent) => {
    if (activeTouches.has(e.pointerId)) {
      activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (activeTouches.size === 2) {
      const pts = Array.from(activeTouches.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (lastPinchDist !== null) {
        const deltaPinch = lastPinchDist - dist;
        if (Math.abs(deltaPinch) > 6) {
          // Gentle, Play-Store clamped pinch zoom (never flies away or jams inside head!)
          targetCamDist = THREE.MathUtils.clamp(targetCamDist + deltaPinch * 0.0085, 4.2, 8.2);
          lastPinchDist = dist;
        }
      } else {
        lastPinchDist = dist;
      }
      return;
    }
    if (activeDragPointerId !== e.pointerId) return;
    const rawDx = e.clientX - lastPointerX;
    const rawDy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    const dx = isRotatedLandscape ? rawDy : rawDx;
    const dy = isRotatedLandscape ? -rawDx : rawDy;
    lastDragTime = performance.now();
    camWorldYaw -= dx * 0.0046;
    camPitch = THREE.MathUtils.clamp(camPitch + dy * 0.0034, 0.08, 0.56);
  };
  const onPointerUp = (e: PointerEvent) => {
    activeTouches.delete(e.pointerId);
    if (activeTouches.size < 2) lastPinchDist = null;
    if (activeDragPointerId === e.pointerId) activeDragPointerId = null;
  };
  const onWheel = (e: WheelEvent) => {
    targetCamDist = THREE.MathUtils.clamp(targetCamDist + e.deltaY * 0.003, 4.2, 8.2);
  };
  const onResize = () => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  let isContextLost = false;
  const onContextLost = (e: Event) => {
    e.preventDefault();
    isContextLost = true;
    clearDrag();
    callbacks.onContextLost?.(true);
  };
  const onContextRestored = () => {
    isContextLost = false;
    prevTime = performance.now();
    callbacks.onContextLost?.(false);
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('resize', onResize);
  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => onResize()) : null;
  resizeObserver?.observe(container);
  window.addEventListener('blur', clearDrag);
  document.addEventListener('visibilitychange', onVisibilityChange);
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('pointercancel', onPointerUp);
  renderer.domElement.addEventListener('wheel', onWheel, { passive: true });
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);
  renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

  const computeCameraTarget = (dt: number) => {
    camDist = THREE.MathUtils.damp(camDist, targetCamDist, 10, dt);

    if (activeVehicle) {
      const dist = activeVehicle.cameraDist + 0.65;
      const heightOffset = activeVehicle.cameraHeight + 0.2;
      const horiz = Math.cos(camPitch) * dist;
      const vert = Math.sin(camPitch) * dist;
      const lookAhead = 1.6;
      const fwdX = Math.sin(activeVehicle.yaw);
      const fwdZ = Math.cos(activeVehicle.yaw);

      _desiredLookAt.set(
        playerPos.x + fwdX * lookAhead,
        playerPos.y + heightOffset * 0.72,
        playerPos.z + fwdZ * lookAhead,
      );
      _desiredCamPos.set(
        playerPos.x + Math.sin(camWorldYaw) * horiz,
        playerPos.y + heightOffset + vert,
        playerPos.z + Math.cos(camWorldYaw) * horiz,
      );
    } else if (restMode) {
      const dist = 3.8;
      const heightOffset = restMode === 'lie' ? 0.65 : 1.0;
      const horiz = Math.cos(camPitch) * dist;
      const vert = Math.sin(camPitch) * dist;

      _desiredLookAt.set(playerPos.x, playerPos.y + heightOffset, playerPos.z);
      _desiredCamPos.set(
        playerPos.x + Math.sin(camWorldYaw) * horiz,
        playerPos.y + heightOffset + vert,
        playerPos.z + Math.cos(camWorldYaw) * horiz,
      );
    } else {
      let dist = camDist;
      let heightOffset = 1.48;
      let yawAngle = camWorldYaw;
      let pitchAngle = camPitch;
      let lookAhead = 0.95;

      if (currentCameraMode === 'closeup') {
        dist = 3.5;
        heightOffset = 1.42;
        yawAngle = playerYaw + 0.28;
        pitchAngle = Math.min(pitchAngle, 0.14);
        lookAhead = 0.3;
      } else if (currentCameraMode === 'wide') {
        dist = 8.2;
        heightOffset = 1.95;
        pitchAngle = 0.3;
        lookAhead = 1.3;
      } else if (currentCameraMode === 'orbit') {
        orbitAngle += dt * 0.24;
        dist = 5.8;
        heightOffset = 1.48;
        yawAngle = orbitAngle;
        pitchAngle = 0.22;
        lookAhead = 0;
      }

      const horiz = Math.cos(pitchAngle) * dist;
      const vert = Math.sin(pitchAngle) * dist;
      const viewFwdX = -Math.sin(yawAngle);
      const viewFwdZ = -Math.cos(yawAngle);

      // Forward lookahead puts hero cleanly in lower-third like GTA / BGMI mobile!
      _desiredLookAt.set(
        playerPos.x + viewFwdX * lookAhead,
        playerPos.y + heightOffset,
        playerPos.z + viewFwdZ * lookAhead,
      );
      _desiredCamPos.set(
        playerPos.x + Math.sin(yawAngle) * horiz,
        playerPos.y + heightOffset + vert,
        playerPos.z + Math.cos(yawAngle) * horiz,
      );
    }

    if (activeWorld) {
      const gAtCam = activeWorld.groundHeightAt(_desiredCamPos.x, _desiredCamPos.z);
      _desiredCamPos.y = Math.max(_desiredCamPos.y, gAtCam + 0.55);

      // Smooth camera wall pullback so buildings never block view or crowd the hero
      let maxT = 1.0;
      const sx = _desiredLookAt.x;
      const sz = _desiredLookAt.z;
      const dx = _desiredCamPos.x - sx;
      const dz = _desiredCamPos.z - sz;
      const camPad = 0.42;
      for (const box of activeWorld.colliders) {
        if (box.maxX - box.minX < 2.2 && box.maxZ - box.minZ < 2.2) continue;
        for (let step = 1; step <= 8; step++) {
          const t = step / 8;
          if (t >= maxT) break;
          const cx = sx + dx * t;
          const cz = sz + dz * t;
          if (cx > box.minX - camPad && cx < box.maxX + camPad && cz > box.minZ - camPad && cz < box.maxZ + camPad) {
            maxT = Math.max(0.52, (step - 1) / 8);
            break;
          }
        }
      }
      if (maxT < 1.0) {
        _desiredCamPos.x = sx + dx * maxT;
        _desiredCamPos.z = sz + dz * maxT;
        _desiredCamPos.y = Math.max(_desiredCamPos.y, _desiredLookAt.y + 0.55);
      }
    }
  };

  let disposed = false;
  let frameId = 0;
  let prevTime = performance.now();
  let hudTimer = 0;

  function afterDraw(cb: () => void) {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 5);
  }

  function tick() {
    if (disposed) return;

    const now = performance.now();
    const delta = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
    prevTime = now;
    if (isContextLost) {
      if (!isSoftwareGl) frameId = requestAnimationFrame(tick);
      return;
    }
    elapsed += delta;

    // Cache dynamic obstacles ONCE per frame (zero GC inside driving/walking sub-steps!)
    cachedDynObs = activeWorld?.getDynamicObstacles?.() ?? [];

    let isMoving = false;
    let isRunning = false;

    if (activeVehicle && activeWorld) {
      const v = activeVehicle;
      const throttle = driveInput.throttle || Boolean(keys['KeyW'] || keys['ArrowUp']);
      const brake = driveInput.brake || Boolean(keys['KeyS'] || keys['ArrowDown']);
      const left = driveInput.left || Boolean(keys['KeyA'] || keys['ArrowLeft']);
      const right = driveInput.right || Boolean(keys['KeyD'] || keys['ArrowRight']);

      const hasFuel = v.fuel > 0.05;
      if (throttle && hasFuel) {
        v.speed += v.accel * delta;
        v.fuel = Math.max(0, v.fuel - delta * 0.36);
      } else if (brake) {
        if (v.speed > 0.6) {
          v.speed -= v.accel * 1.9 * delta;
        } else if (hasFuel) {
          v.speed -= v.accel * 0.72 * delta;
          v.fuel = Math.max(0, v.fuel - delta * 0.18);
        } else {
          v.speed = THREE.MathUtils.damp(v.speed, 0, 5, delta);
        }
      } else {
        v.speed = THREE.MathUtils.damp(v.speed, 0, 2.4, delta);
      }

      const maxRev = -v.maxSpeed * 0.42;
      v.speed = THREE.MathUtils.clamp(v.speed, maxRev, v.maxSpeed);

      const steerDir = (left ? 1 : 0) - (right ? 1 : 0);
      if (Math.abs(v.speed) > 0.18 && steerDir !== 0) {
        const speedFactor = THREE.MathUtils.clamp(Math.abs(v.speed) / 3.5, 0.35, 1.0);
        const reverseSign = v.speed >= 0 ? 1 : -1;
        v.yaw += steerDir * v.turnRate * speedFactor * reverseSign * delta;
      }

      const rawDx = Math.sin(v.yaw) * v.speed * delta;
      const rawDz = Math.cos(v.yaw) * v.speed * delta;
      const moveDist = Math.hypot(rawDx, rawDz);
      const pad = v.id === 'bus' ? 1.4 : v.id === 'taxi' ? 1.05 : v.type === 'bike' ? 0.58 : v.type === 'rickshaw' ? 0.95 : v.type === 'tractor' ? 1.38 : 1.15;
      const steps = Math.max(1, Math.ceil(moveDist / 0.32));
      const startX = v.x;
      const startZ = v.z;
      let rx = v.x;
      let rz = v.z;
      let collided = false;
      for (let s = 0; s < steps; s++) {
        const tryX = rx + rawDx / steps;
        const tryZ = rz + rawDz / steps;
        const [cx, cz] = resolveCollisions(tryX, tryZ, pad, v.id);
        if (Math.abs(cx - tryX) > 0.02 || Math.abs(cz - tryZ) > 0.02) {
          collided = true;
        }
        rx = cx;
        rz = cz;
      }
      if (collided) {
        // Real-life solid stop & sliding speed reduction (NO rubber-band reverse bounce / camera shake!)
        const actualDx = rx - startX;
        const actualDz = rz - startZ;
        const fwdDot = Math.sin(v.yaw) * actualDx + Math.cos(v.yaw) * actualDz;
        const alignedSpeed = fwdDot / Math.max(0.001, delta);
        if (Math.abs(alignedSpeed) < Math.abs(v.speed) * 0.28) {
          v.speed = 0;
        } else {
          v.speed = Math.sign(v.speed) * Math.min(Math.abs(v.speed), Math.abs(alignedSpeed) * 0.85);
        }
      }
      v.x = rx;
      v.z = rz;
      const vy = activeWorld.groundHeightAt(rx, rz);
      v.mesh.position.set(v.x, vy, v.z);
      v.mesh.rotation.y = v.yaw;

      const speedRatio = Math.min(1, Math.abs(v.speed) / Math.max(1, v.maxSpeed));
      const targetLean =
        Math.abs(v.speed) > 0.3
          ? steerDir * speedRatio * (v.type === 'bike' ? 0.14 : v.type === 'rickshaw' ? 0.045 : 0.028)
          : 0;
      v.mesh.rotation.z = THREE.MathUtils.damp(v.mesh.rotation.z, targetLean, 9, delta);

      // Keep seated rider/driver actively animated inside/on the vehicle!
      hero.updatePose(v.type, delta, elapsed, steerDir);

      playerPos.set(v.x, vy, v.z);
      playerYaw = v.yaw;
      isMoving = Math.abs(v.speed) > 0.25;

      if (activeDragPointerId === null && now - lastDragTime > 1200) {
        const desiredCamYaw = v.yaw + Math.PI;
        let yawDiff = desiredCamYaw - camWorldYaw;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        camWorldYaw += yawDiff * (1 - Math.exp(-3.4 * delta));
      }

      sfx.updateEngine(
        true,
        Math.abs(v.speed) / Math.max(0.1, v.maxSpeed),
        v.id === 'bicycle' ? 'bicycle' : v.type,
      );
    } else if (workingJob) {
      // Physically working on-site during an active job shift!
      playerSpeed = 0;
      if (activeWorld) {
        playerPos.y = activeWorld.groundHeightAt(playerPos.x, playerPos.z);
      }
      hero.root.position.copy(playerPos);
      hero.root.rotation.set(0, playerYaw, 0);
      hero.updatePose('work', delta, elapsed, 0);
      sfx.updateEngine(false, 0);
    } else if (restMode) {
      // Relaxed breathing & gentle movement while sitting or lying on the charpai
      hero.updatePose(restMode, delta, elapsed, 0);
      sfx.updateEngine(false, 0);
      const joyMag = Math.hypot(joystick.x, joystick.y);
      if (joyMag > 0.45) {
        stopRest();
      }
    } else {
      // ON-FOOT MODE (crisp, GTA-responsive natural speed: 4.6 m/s walk, 7.8 m/s run!)
      let inputForward = 0;
      let inputRight = 0;
      if (keys['KeyW'] || keys['ArrowUp']) inputForward += 1;
      if (keys['KeyS'] || keys['ArrowDown']) inputForward -= 1;
      if (keys['KeyD'] || keys['ArrowRight']) inputRight += 1;
      if (keys['KeyA'] || keys['ArrowLeft']) inputRight -= 1;

      inputForward -= joystick.y;
      inputRight += joystick.x;

      const inputMag = Math.hypot(inputForward, inputRight);
      const hasManualInput = inputMag > 0.1;
      const wantsRun = Boolean(keys['ShiftLeft'] || keys['ShiftRight'] || joystick.run);

      let targetSpeed = 0;
      let desiredYaw = playerYaw;

      if (hasManualInput) {
        const mag = Math.min(1, inputMag);
        const fNorm = inputForward / inputMag;
        const rNorm = inputRight / inputMag;

        const activeCamYaw = currentCameraMode === 'orbit' ? orbitAngle : camWorldYaw;
        const fwdX = -Math.sin(activeCamYaw);
        const fwdZ = -Math.cos(activeCamYaw);
        const rightX = Math.cos(activeCamYaw);
        const rightZ = -Math.sin(activeCamYaw);

        const moveX = fwdX * fNorm + rightX * rNorm;
        const moveZ = fwdZ * fNorm + rightZ * rNorm;
        desiredYaw = Math.atan2(moveX, moveZ);
        targetSpeed = (wantsRun ? 8.6 : 5.1) * mag;
        isRunning = wantsRun && mag > 0.3;
      } else if (currentGait === 'walk' || currentGait === 'run' || currentGait === 'auto') {
        const zMin = currentEnv === 'village' ? -28 : -32;
        const zMax = currentEnv === 'village' ? 10 : 14;
        if (playerPos.z < zMin) autoDir = 1;
        if (playerPos.z > zMax) autoDir = -1;
        desiredYaw = autoDir < 0 ? Math.PI : 0;
        targetSpeed = currentGait === 'run' ? 8.2 : 4.8;
        isRunning = currentGait === 'run';
      }

      playerSpeed = THREE.MathUtils.damp(playerSpeed, targetSpeed, 14.0, delta);

      let diff = desiredYaw - playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      playerYaw += diff * (1 - Math.exp(-10.5 * delta));
      let yawDelta = playerYaw - lastYaw;
      while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
      while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
      const turnRate = THREE.MathUtils.clamp(yawDelta / delta, -2.5, 2.5);
      lastYaw = playerYaw;

      let actualSpeed = 0;
      if (playerSpeed > 0.02 && activeWorld) {
        const prevX = playerPos.x;
        const prevZ = playerPos.z;
        const nextX = prevX + Math.sin(playerYaw) * playerSpeed * delta;
        const nextZ = prevZ + Math.cos(playerYaw) * playerSpeed * delta;
        const [rx, rz] = resolveCollisions(nextX, nextZ, 0.42);
        const actualDist = Math.hypot(rx - prevX, rz - prevZ);
        actualSpeed = actualDist / delta;
        playerPos.x = rx;
        playerPos.z = rz;
        playerPos.y = THREE.MathUtils.damp(
          playerPos.y,
          activeWorld.groundHeightAt(rx, rz),
          14,
          delta,
        );

        // Stop hero smoothly when blocked by a wall, car, prop, or NPC (no running in place / wall jitter!)
        if (actualSpeed < playerSpeed * 0.35) {
          playerSpeed = THREE.MathUtils.damp(playerSpeed, actualSpeed, 14, delta);
        }

        if (actualSpeed > 0.25) {
          isMoving = true;
          stepAccum += actualSpeed * delta;
          const stride = isRunning ? 1.85 : 1.38;
          if (stepAccum >= stride) {
            stepAccum = 0;
            sfx.playStep();
          }
        } else {
          stepAccum = 0;
        }
      } else if (activeWorld) {
        playerPos.y = activeWorld.groundHeightAt(playerPos.x, playerPos.z);
        stepAccum = 0;
      }

      visualMoveSpeed = THREE.MathUtils.damp(
        visualMoveSpeed,
        actualSpeed > 0.16 ? Math.min(1.0, actualSpeed / 6.8) : 0,
        12,
        delta,
      );
      if (visualMoveSpeed < 0.015) visualMoveSpeed = 0;

      hero.root.position.copy(playerPos);
      hero.root.rotation.set(0, playerYaw, 0);
      hero.updateAnimation(delta, elapsed, visualMoveSpeed, visualMoveSpeed > 0.05 ? turnRate : 0);

      // Gentle Play-Store on-foot camera assist (never fights manual touch dragging!)
      if (
        isMoving &&
        currentCameraMode === 'follow' &&
        activeDragPointerId === null &&
        now - lastDragTime > 1500
      ) {
        const desiredCamYaw = playerYaw + Math.PI;
        let yawDiff = desiredCamYaw - camWorldYaw;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        if (Math.abs(yawDiff) < Math.PI * 0.65) {
          camWorldYaw += yawDiff * (1 - Math.exp(-0.85 * delta));
        }
      }

      sfx.updateEngine(false, 0);
    }

    // Update rain streaks if raining
    if (rainPoints.visible) {
      rainPoints.position.set(playerPos.x, 0, playerPos.z);
      const posAttr = rainGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < RAIN_COUNT; i++) {
        let py = posAttr.getY(i) - delta * 18;
        if (py < 0) py = 13.5;
        posAttr.setY(i, py);
      }
      posAttr.needsUpdate = true;
    }

    // Gentle sunlit breeze dust motes around the player
    if (dustPoints.visible) {
      dustPoints.position.set(
        playerPos.x + Math.sin(elapsed * 0.18) * 1.4,
        0,
        playerPos.z + Math.cos(elapsed * 0.14) * 1.4,
      );
      dustPoints.rotation.y = elapsed * 0.018;
    }

    // Texel-grid-snapped shadow camera target (ZERO shadow shimmer/flicker or moving edge!)
    const texelWorldSize = (shadowBound * 2) / shadowMapSize;
    _snappedTarget.set(
      Math.round(playerPos.x / texelWorldSize) * texelWorldSize,
      0,
      Math.round(playerPos.z / texelWorldSize) * texelWorldSize,
    );
    sunLight.target.position.copy(_snappedTarget);
    sunLight.position.copy(_snappedTarget).addScaledVector(_sunDir, 56);

    const timePreset = TIME_PRESETS[currentTime];
    parkedVehiclesBuf.length = 0;
    if (activeWorld) {
      for (const ov of activeWorld.vehicles) {
        if (activeVehicle && ov.id === activeVehicle.id) continue;
        const alongX = Math.abs(Math.sin(ov.yaw)) > 0.7;
        const [halfLen, halfWid] = getVehicleHalfExtents(ov);
        parkedVehiclesBuf.push({
          id: ov.id,
          x: ov.x,
          z: ov.z,
          rx: alongX ? halfLen : halfWid,
          rz: alongX ? halfWid : halfLen,
        });
      }
    }
    const playerRadius = activeVehicle ? (activeVehicle.type === 'bike' ? 0.85 : 1.55) : 0.44;
    activeWorld?.update(elapsed, delta, timePreset.lampGlow, {
      playerX: playerPos.x,
      playerZ: playerPos.z,
      playerR: playerRadius,
      parkedVehicles: parkedVehiclesBuf,
      onTrafficHorn: (hx, hz, heavy) => {
        if (now < nextTrafficHornAllowedAt) return;
        const dist = Math.hypot(hx - playerPos.x, hz - playerPos.z);
        if (dist > 28) return;
        nextTrafficHornAllowedAt = now + 1800;
        const vol = Math.max(0.18, 1 - dist / 28) * 0.65;
        sfx.playHorn(heavy, vol);
      },
    });

    // Living outdoor soundscape + passing NPC traffic hum
    sfx.updateAmbient(currentEnv, currentWeather, elapsed);
    let nearestTrafficDist = 999;
    for (let i = 0; i < cachedDynObs.length; i++) {
      const o = cachedDynObs[i];
      if (o.kind !== 'vehicle') continue;
      const d = Math.hypot(o.x - playerPos.x, o.z - playerPos.z);
      if (d < nearestTrafficDist) nearestTrafficDist = d;
    }
    sfx.updatePassingTraffic(nearestTrafficDist);

    // Update 3D Ground GPS Path Arrow Line & Destination Beacon
    if (activeWaypoint && activeWorld) {
      const dx = activeWaypoint.x - playerPos.x;
      const dz = activeWaypoint.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 3.2) {
        gpsGroup.visible = true;
        const dirX = dx / dist;
        const dirZ = dz / dist;
        const angle = Math.atan2(dirX, dirZ);
        const spacing = 2.9;
        const scroll = (elapsed * 4.2) % spacing;

        const lp = gpsLineGeo.attributes.position as THREE.BufferAttribute;
        lp.setXYZ(0, playerPos.x, activeWorld.groundHeightAt(playerPos.x, playerPos.z) + 0.14, playerPos.z);
        lp.setXYZ(1, activeWaypoint.x, activeWorld.groundHeightAt(activeWaypoint.x, activeWaypoint.z) + 0.14, activeWaypoint.z);
        lp.needsUpdate = true;

        for (let i = 0; i < ARROW_COUNT; i++) {
          const d = 1.6 + i * spacing + scroll;
          const m = arrowMeshes[i];
          if (d < dist - 1.2) {
            const ax = playerPos.x + dirX * d;
            const az = playerPos.z + dirZ * d;
            m.position.set(ax, activeWorld.groundHeightAt(ax, az) + 0.18, az);
            m.rotation.set(0, angle + Math.PI, 0);
            const fade = Math.min(1, d / 4) * Math.max(0.45, 1 - d / (ARROW_COUNT * spacing + 4));
            m.scale.setScalar(0.85 + Math.sin(elapsed * 5 - i * 0.65) * 0.12);
            m.visible = fade > 0.1;
          } else {
            m.visible = false;
          }
        }
        const by = activeWorld.groundHeightAt(activeWaypoint.x, activeWaypoint.z);
        beaconMesh.position.set(activeWaypoint.x, by + 0.16, activeWaypoint.z);
        const pulse = 0.85 + Math.sin(elapsed * 4.5) * 0.22;
        beaconMesh.scale.setScalar(pulse);
        beaconBeam.position.set(activeWaypoint.x, by + 2.6, activeWaypoint.z);
      } else {
        gpsGroup.visible = false;
      }
    } else {
      gpsGroup.visible = false;
    }

    computeCameraTarget(delta);
    if (!camInitialized) {
      camera.position.copy(_desiredCamPos);
      _currentLookAt.copy(_desiredLookAt);
      camInitialized = true;
    } else {
      camera.position.x = THREE.MathUtils.damp(camera.position.x, _desiredCamPos.x, 11.5, delta);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _desiredCamPos.y, 11.5, delta);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _desiredCamPos.z, 11.5, delta);
      _currentLookAt.x = THREE.MathUtils.damp(_currentLookAt.x, _desiredLookAt.x, 15, delta);
      _currentLookAt.y = THREE.MathUtils.damp(_currentLookAt.y, _desiredLookAt.y, 15, delta);
      _currentLookAt.z = THREE.MathUtils.damp(_currentLookAt.z, _desiredLookAt.z, 15, delta);
    }
    // Dynamic speed FOV juice (subtle cinematic punch when sprinting or driving fast!)
    const speedFovBoost = activeVehicle
      ? Math.min(5.0, (Math.abs(activeVehicle.speed) / Math.max(1, activeVehicle.maxSpeed)) * 5.0)
      : isRunning
        ? 2.6
        : 0;
    const nextFov = THREE.MathUtils.damp(camera.fov, baseFov + speedFovBoost, 6.5, delta);
    if (Math.abs(nextFov - camera.fov) > 0.02) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }

    // Subtle grounded head-bob while walking/sprinting on foot for tactile Play-Store feel
    const footBob =
      !activeVehicle && !restMode && visualMoveSpeed > 0.08 && currentCameraMode === 'follow'
        ? Math.sin(elapsed * (isRunning ? 13.0 : 8.5)) * (isRunning ? 0.036 : 0.02) * visualMoveSpeed
        : 0;
    camera.position.y += footBob * 0.35;
    camera.lookAt(_currentLookAt.x, _currentLookAt.y + footBob * 0.55, _currentLookAt.z);
    sky.updateCamera(camera.position, elapsed);

    renderer.render(scene, camera);

    hudTimer += delta;
    if (hudTimer >= 0.12 && callbacks.onHudUpdate) {
      hudTimer = 0;
      callbacks.onHudUpdate({
        mode: activeVehicle ? 'vehicle' : restMode ? 'rest' : 'foot',
        restMode,
        playerX: playerPos.x,
        playerZ: playerPos.z,
        playerYaw,
        isMoving,
        isRunning,
        speedKmh: activeVehicle ? Math.round(Math.abs(activeVehicle.speed) * 6.5) : 0,
        fuel: activeVehicle ? Math.round(activeVehicle.fuel) : 0,
        vehicleId: activeVehicle ? activeVehicle.id : null,
        vehicleName: activeVehicle ? activeVehicle.name : null,
        vehicleType: activeVehicle ? activeVehicle.type : null,
        nearbyInteraction: findNearbyInteraction(),
      });
    }

    // Seamless GT Road Drive-Through Auto-Travel (Village <-> City!)
    if (now > highwayCooldownUntil && callbacks.onAutoTravel) {
      if (currentEnv === 'village' && Math.abs(playerPos.x) < 6.8 && playerPos.z <= -78) {
        highwayCooldownUntil = now + 3500;
        callbacks.onAutoTravel('city');
      } else if (currentEnv === 'city' && Math.abs(playerPos.x) < 6.8 && playerPos.z >= 68) {
        highwayCooldownUntil = now + 3500;
        callbacks.onAutoTravel('village');
      }
    }

    if (isSoftwareGl) afterDraw(tick);
    else frameId = requestAnimationFrame(tick);
  }

  tick();

  return {
    setEnvironment: (env, fromHighway = false) => {
      if (env === currentEnv) return;
      loadWorld(env, fromHighway);
    },
    setTimeOfDay: (time) => {
      applyTimePreset(time);
    },
    setWeather: (weather) => {
      currentWeather = weather;
      applyTimePreset(currentTime);
    },
    setCameraMode: (mode) => {
      currentCameraMode = mode;
      if (mode === 'follow') {
        targetCamDist = defaultFollowDist;
        camPitch = 0.22;
      } else if (mode === 'closeup') {
        targetCamDist = 3.5;
        camPitch = 0.14;
      } else if (mode === 'wide') {
        targetCamDist = 8.2;
        camPitch = 0.3;
      } else if (mode === 'orbit') {
        orbitAngle = camWorldYaw;
      }
    },
    cycleCameraMode: () => {
      const order: CameraMode[] = ['follow', 'wide', 'closeup'];
      const next = order[(order.indexOf(currentCameraMode) + 1) % order.length];
      currentCameraMode = next;
      if (next === 'follow') {
        targetCamDist = defaultFollowDist;
        camPitch = 0.22;
      } else if (next === 'wide') {
        targetCamDist = 8.2;
        camPitch = 0.3;
      } else {
        targetCamDist = 3.5;
        camPitch = 0.14;
      }
      sfx.playClick();
      return next;
    },
    setGaitMode: (gait) => {
      currentGait = gait;
    },
    setOutfit: (outfitId) => {
      const preset = OUTFIT_PRESETS.find((o) => o.id === outfitId) ?? OUTFIT_PRESETS[0];
      hero.setOutfit(preset);
    },
    setHairStyle: (style) => {
      hero.setHairStyle(style);
    },
    setQuality: (quality) => {
      currentQuality = quality;
      applyPixelRatio();
      if (!isSoftwareGl) {
        shadowMapSize = quality === 'high' ? 1024 : 512;
        sunLight.shadow.mapSize.set(shadowMapSize, shadowMapSize);
        sunLight.shadow.map?.dispose();
        sunLight.shadow.map = null;
      }
    },
    setJoystick: (x, y, run = false) => {
      joystick.x = x;
      joystick.y = y;
      joystick.run = run;
    },
    setDriveInput: (input) => {
      driveInput.left = input.left;
      driveInput.right = input.right;
      driveInput.throttle = input.throttle;
      driveInput.brake = input.brake;
    },
    enterVehicle,
    exitVehicle,
    startRest,
    stopRest,
    honkVehicle: () => {
      sfx.playHorn(activeVehicle?.heavyHorn ?? false);
    },
    refuelActiveVehicle: (amount) => {
      if (!activeVehicle) return false;
      activeVehicle.fuel = Math.min(100, activeVehicle.fuel + amount);
      sfx.playWater();
      return true;
    },
    setFarmVisual: (stage, growth, cropHex) => {
      lastFarmStage = stage;
      lastFarmGrowth = growth;
      if (cropHex !== undefined) lastFarmHex = cropHex;
      activeWorld?.setFarmVisual?.(stage, growth, lastFarmHex);
    },
    setFarmPlotVisual: (plotIndex, owned, stage, growth, cropHex) => {
      const hex = cropHex ?? 0xc8a448;
      if (plotIndex >= 0 && plotIndex < lastPlotStates.length) {
        lastPlotStates[plotIndex] = { owned, stage, growth, hex };
      }
      activeWorld?.setFarmPlotVisual?.(plotIndex, owned, stage, growth, hex);
    },
    setAudioMuted: (muted) => {
      sfx.setMuted(muted);
    },
    playSfx: (kind) => {
      if (kind === 'cash') sfx.playCash();
      else if (kind === 'water') sfx.playWater();
      else if (kind === 'eat') sfx.playEat();
      else sfx.playClick();
    },
    setRotatedLandscape: (rotated) => {
      isRotatedLandscape = rotated;
      requestAnimationFrame(onResize);
      window.setTimeout(onResize, 80);
    },
    summonBike: () => {
      if (!activeWorld) return false;
      const bike = activeWorld.vehicles.find((v) => v.type === 'bike');
      if (!bike) return false;
      const nx = playerPos.x + Math.sin(playerYaw + Math.PI * 0.5) * 2.1;
      const nz = playerPos.z + Math.cos(playerYaw + Math.PI * 0.5) * 2.1;
      const [bx, bz] = resolveCollisions(nx, nz, 0.72, bike.id);
      bike.x = bx;
      bike.z = bz;
      bike.yaw = playerYaw;
      bike.speed = 0;
      bike.mesh.position.set(bike.x, activeWorld.groundHeightAt(bike.x, bike.z), bike.z);
      bike.mesh.rotation.y = bike.yaw;
      sfx.playClick();
      return true;
    },
    selectVehicle: (vehicleId: string) => {
      if (!activeWorld) return null;
      const spec = getGlbVehicleSpec(vehicleId);
      if (!spec) return null;
      // Cleanly exit any currently driven vehicle first
      const spawnYaw = activeVehicle ? activeVehicle.yaw : playerYaw;
      const originX = activeVehicle ? activeVehicle.x : playerPos.x;
      const originZ = activeVehicle ? activeVehicle.z : playerPos.z;
      if (activeVehicle) {
        detatchHeroToScene();
        activeVehicle.speed = 0;
        activeVehicle.mesh.rotation.z = 0;
        activeVehicle = null;
      }

      // Remove previous dynamically selected slot to keep the world clean and fast
      const prevIdx = activeWorld.vehicles.findIndex((v) => Boolean(v.mesh.userData.isDynamicSelected));
      if (prevIdx >= 0) {
        const old = activeWorld.vehicles[prevIdx];
        activeWorld.group.remove(old.mesh);
        activeWorld.vehicles.splice(prevIdx, 1);
      }

      const existing = activeWorld.vehicles.find((v) => v.id === vehicleId);
      const pad = spec.physicsType === 'bike' ? 0.75 : spec.id === 'bus' ? 2.6 : 1.45;
      const [vx, vz] = resolveCollisions(originX, originZ, pad, existing?.id);

      let chosen: DrivableVehicle;
      if (existing) {
        chosen = existing;
        chosen.name = spec.name;
        chosen.type = spec.physicsType;
        chosen.maxSpeed = spec.maxSpeed;
        chosen.accel = spec.accel;
        chosen.turnRate = spec.turnRate;
        chosen.heavyHorn = spec.heavyHorn;
        chosen.cameraDist = spec.cameraDist;
        chosen.cameraHeight = spec.cameraHeight;
        chosen.seatOffset = { ...spec.seatOffset };
        chosen.fuel = 100;
        chosen.x = vx;
        chosen.z = vz;
        chosen.yaw = spawnYaw;
        chosen.speed = 0;
        chosen.mesh.position.set(vx, activeWorld.groundHeightAt(vx, vz), vz);
        chosen.mesh.rotation.y = spawnYaw;
      } else {
        const mesh = createGlbVehicleGroup(spec.id);
        mesh.userData.isDynamicSelected = true;
        mesh.position.set(vx, activeWorld.groundHeightAt(vx, vz), vz);
        mesh.rotation.y = spawnYaw;
        activeWorld.group.add(mesh);
        chosen = {
          id: spec.id,
          name: spec.name,
          type: spec.physicsType,
          mesh,
          x: vx,
          z: vz,
          yaw: spawnYaw,
          speed: 0,
          maxSpeed: spec.maxSpeed,
          accel: spec.accel,
          turnRate: spec.turnRate,
          fuel: 100,
          heavyHorn: spec.heavyHorn,
          cameraDist: spec.cameraDist,
          cameraHeight: spec.cameraHeight,
          seatOffset: { ...spec.seatOffset },
        };
        activeWorld.vehicles.push(chosen);
      }

      enterVehicle(chosen.id);
      return chosen;
    },
    flipVehicleModel: (vehicleId: string) => {
      const flipped = toggleModelFlipOverride(vehicleId);
      reapplyVehicleFlip(scene, vehicleId);
      sfx.playClick();
      return flipped;
    },
    assignJobVehicle: (vehicleType, preferredId) => {
      if (!activeWorld) return false;
      if (preferredId) {
        const spec = getGlbVehicleSpec(preferredId);
        if (spec) {
          const spawnYaw = activeVehicle ? activeVehicle.yaw : playerYaw;
          const originX = activeVehicle ? activeVehicle.x : playerPos.x;
          const originZ = activeVehicle ? activeVehicle.z : playerPos.z;
          if (activeVehicle) {
            detatchHeroToScene();
            activeVehicle.speed = 0;
            activeVehicle.mesh.rotation.z = 0;
            activeVehicle = null;
          }
          const prevIdx = activeWorld.vehicles.findIndex((v) => Boolean(v.mesh.userData.isDynamicSelected));
          if (prevIdx >= 0) {
            const old = activeWorld.vehicles[prevIdx];
            activeWorld.group.remove(old.mesh);
            activeWorld.vehicles.splice(prevIdx, 1);
          }
          const existing = activeWorld.vehicles.find((v) => v.id === preferredId);
          const pad = spec.physicsType === 'bike' ? 0.7 : spec.id === 'bus' ? 2.5 : 1.4;
          const nx = originX + Math.sin(spawnYaw + Math.PI * 0.5) * 1.9;
          const nz = originZ + Math.cos(spawnYaw + Math.PI * 0.5) * 1.9;
          const [vx, vz] = resolveCollisions(nx, nz, pad, existing?.id);
          let chosen: DrivableVehicle;
          if (existing) {
            chosen = existing;
            chosen.name = spec.name;
            chosen.type = spec.physicsType;
            chosen.maxSpeed = spec.maxSpeed;
            chosen.accel = spec.accel;
            chosen.turnRate = spec.turnRate;
            chosen.heavyHorn = spec.heavyHorn;
            chosen.cameraDist = spec.cameraDist;
            chosen.cameraHeight = spec.cameraHeight;
            chosen.seatOffset = { ...spec.seatOffset };
            chosen.fuel = Math.max(chosen.fuel, 100);
            chosen.x = vx;
            chosen.z = vz;
            chosen.yaw = spawnYaw;
            chosen.speed = 0;
            chosen.mesh.position.set(vx, activeWorld.groundHeightAt(vx, vz), vz);
            chosen.mesh.rotation.y = spawnYaw;
          } else {
            const mesh = createGlbVehicleGroup(spec.id);
            mesh.userData.isDynamicSelected = true;
            mesh.position.set(vx, activeWorld.groundHeightAt(vx, vz), vz);
            mesh.rotation.y = spawnYaw;
            activeWorld.group.add(mesh);
            chosen = {
              id: spec.id,
              name: spec.name,
              type: spec.physicsType,
              mesh,
              x: vx,
              z: vz,
              yaw: spawnYaw,
              speed: 0,
              maxSpeed: spec.maxSpeed,
              accel: spec.accel,
              turnRate: spec.turnRate,
              fuel: 100,
              heavyHorn: spec.heavyHorn,
              cameraDist: spec.cameraDist,
              cameraHeight: spec.cameraHeight,
              seatOffset: { ...spec.seatOffset },
            };
            activeWorld.vehicles.push(chosen);
          }
          enterVehicle(chosen.id);
          return true;
        }
      }
      const target = activeWorld.vehicles.find((v) => v.type === vehicleType);
      if (!target) return false;
      // Place job vehicle cleanly right beside player on open road & mount automatically!
      const nx = playerPos.x + Math.sin(playerYaw + Math.PI * 0.5) * 1.9;
      const nz = playerPos.z + Math.cos(playerYaw + Math.PI * 0.5) * 1.9;
      const pad = vehicleType === 'bike' ? 0.65 : vehicleType === 'rickshaw' ? 1.05 : 1.3;
      const [vx, vz] = resolveCollisions(nx, nz, pad, target.id);
      target.x = vx;
      target.z = vz;
      target.yaw = playerYaw;
      target.speed = 0;
      target.fuel = Math.max(target.fuel, 100);
      target.mesh.position.set(target.x, activeWorld.groundHeightAt(target.x, target.z), target.z);
      target.mesh.rotation.y = target.yaw;
      enterVehicle(target.id);
      return true;
    },
    setWaypoint: (x, z) => {
      activeWaypoint = { x, z };
    },
    clearWaypoint: () => {
      activeWaypoint = null;
      gpsGroup.visible = false;
    },
    setWorkingJob: (active) => {
      workingJob = active;
      if (active) {
        playerSpeed = 0;
        restMode = null;
      }
    },
    resetView: () => {
      if (activeVehicle) {
        camWorldYaw = activeVehicle.yaw + Math.PI;
        camPitch = activeVehicle.type === 'car' ? 0.17 : 0.22;
      } else if (activeWorld) {
        camWorldYaw = activeWorld.spawn.yaw + Math.PI + activeWorld.cameraYaw;
        camPitch = 0.22;
      } else {
        camWorldYaw = 0.14;
        camPitch = 0.22;
      }
      targetCamDist = defaultFollowDist;
      currentCameraMode = 'follow';
    },
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObserver?.disconnect();

      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('blur', clearDrag);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      sfx.dispose();
      rainGeo.dispose();
      rainMat.dispose();
      dustGeo.dispose();
      dustMat.dispose();
      arrowGeo.dispose();
      arrowMat.dispose();
      gpsLineGeo.dispose();
      gpsLineMat.dispose();
      beaconGeo.dispose();
      beaconMat.dispose();
      beaconBeamGeo.dispose();
      beaconBeamMat.dispose();
      activeWorld?.dispose();
      hero.dispose();
      sky.dispose();
      envTarget.dispose();
      materials.dispose();
      textures.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
