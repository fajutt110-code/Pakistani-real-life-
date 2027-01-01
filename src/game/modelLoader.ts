import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLB_VEHICLE_SPECS, getGlbVehicleSpec } from './vehicleCatalog';

const loader = new GLTFLoader();
const templateCache = new Map<string, Promise<THREE.Group | null>>();
let manifestPromise: Promise<string[]> | null = null;
let cachedManifest: string[] | null = null;
let matchedMapCache: Record<string, string | null> | null = null;

const FLIP_STORAGE_KEY = 'pak_life_sim_model_flip_v1';

export function getModelFlipOverrides(): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(FLIP_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

export function toggleModelFlipOverride(vehicleId: string): boolean {
  const map = getModelFlipOverrides();
  const next = !map[vehicleId];
  map[vehicleId] = next;
  try {
    window.localStorage.setItem(FLIP_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function getEffectiveYawOffset(vehicleId: string): number {
  const spec = getGlbVehicleSpec(vehicleId);
  const flipped = Boolean(getModelFlipOverrides()[vehicleId]);
  return spec.defaultYawOffset + (flipped ? Math.PI : 0);
}

function encodeModelUrl(filename: string): string {
  return `/models/${encodeURIComponent(filename)}`;
}

/**
 * Loads the auto-generated /models/manifest.json listing every exact .glb filename inside public/models/.
 * Works 100% offline in both Capacitor Android APK and installed PWA!
 */
export async function loadVehicleManifest(): Promise<string[]> {
  if (cachedManifest) return cachedManifest;
  if (!manifestPromise) {
    manifestPromise = (async () => {
      try {
        const res = await fetch('/models/manifest.json', { cache: 'no-cache' });
        if (res.ok) {
          const ctype = (res.headers.get('content-type') || '').toLowerCase();
          if (!ctype.includes('text/html')) {
            const data = (await res.json()) as { files?: unknown };
            if (Array.isArray(data.files)) {
              cachedManifest = data.files.filter((x): x is string => typeof x === 'string' && /\.glb$/i.test(x));
              return cachedManifest;
            }
          }
        }
      } catch {
        // Fallback below
      }
      // Fallback: exact verified filenames present in public/models/
      cachedManifest = [
        'Bicycle by Poly by Google - 19VoUuA2pcN.glb',
        'Bus by Poly by Google - 4CPpvEmrMoF.glb',
        'CAR Model by Ignition Labs - 5zUWP5UsLg-.glb',
        'Car Hatchback by Kay Lousberg - BG0KAhmGDt.glb',
        'Dodge Charger by David Sirera - 4b80hRVxqvv.glb',
        'Motorcycle by Poly by Google - cFvmALDjMKw.glb',
        'Motorcycle by Poly by Google - dse64pqMKAR.glb',
        'Nissan GTR by David Sirera - a_HKCtYAv2W.glb',
        'Range Rover by IvOfficial - 8zk4o6nALW.glb',
        'SUV by Quaternius - xsMtZhBkxL.glb',
        'Taxi by Quaternius - x43lOScTpN.glb',
        'sedan_car.glb',
        'tractor.glb',
        'ybr_125.glb',
      ];
      return cachedManifest;
    })();
  }
  return manifestPromise;
}

/**
 * Matches each of the 13 vehicle IDs to its exact .glb filename in /models/manifest.json.
 * Specific multi-word matches claim files first so generic patterns (like "car") never steal "Car Hatchback".
 */
export async function resolveAllVehicleModels(): Promise<Record<string, string | null>> {
  if (matchedMapCache) return matchedMapCache;
  const files = await loadVehicleManifest();
  const charExclude = /(?:^|[\s_-])(hero|protagonist|main\s*char|player|doctor|doc|medic|nurse|surgeon|molvi|maulvi|imam|sheikh|mullah|cleric|woman|women|female|girl|lady|auntie|mother|sister|man|men|male|boy|guy|citizen|villager|worker|human|person|npc|character)(?:$|[\s_.-]|\d)/i;
  const normalized = files
    .filter((file) => {
      const low = file.toLowerCase();
      if (low.includes('school bus')) return false;
      if (charExclude.test(low.replace(/[_-]+/g, ' '))) return false;
      return true;
    })
    .map((file) => ({ file, low: file.toLowerCase() }));
  const result: Record<string, string | null> = {};
  const claimed = new Set<string>();

  // Assign from most specific vehicle IDs first so "extra_car" ("car") runs last
  const matchOrder = [
    'auto_rickshaw',
    'gt_race_car',
    'black_sedan',
    'ybr_125',
    'honda_70',
    'bicycle',
    'tractor',
    'nissan_gtr',
    'range_rover',
    'dodge_charger',
    'hatchback',
    'suv',
    'sedan_car',
    'bus',
    'taxi',
    'extra_car',
  ];

  // Pass 1: exact & specific pattern matching on unclaimed files
  for (const vid of matchOrder) {
    const spec = GLB_VEHICLE_SPECS.find((s) => s.id === vid);
    if (!spec) continue;
    let found: string | null = null;
    for (const pattern of spec.matchPatterns) {
      const p = pattern.toLowerCase();
      const hit = normalized.find((item) => !claimed.has(item.file) && item.low.includes(p));
      if (hit) {
        found = hit.file;
        break;
      }
    }
    if (found) {
      result[vid] = found;
      claimed.add(found);
    } else {
      result[vid] = null;
    }
  }

  matchedMapCache = result;
  return result;
}

export async function getMatchedFilename(vehicleId: string): Promise<string | null> {
  const map = await resolveAllVehicleModels();
  return map[vehicleId] ?? null;
}

async function fetchGlbTemplateByFilename(filename: string): Promise<THREE.Group | null> {
  const url = encodeModelUrl(filename);
  try {
    const res = await fetch(url, { method: 'GET', cache: 'default' });
    if (!res.ok) return null;
    const ctype = (res.headers.get('content-type') || '').toLowerCase();
    if (ctype.includes('text/html')) return null;

    const buf = await res.arrayBuffer();
    if (buf.byteLength < 12) return null;
    const magic = new DataView(buf).getUint32(0, true);
    if (magic !== 0x46546c67) return null; // "glTF" magic header

    return await new Promise<THREE.Group | null>((resolve) => {
      loader.parse(
        buf,
        '',
        (gltf) => {
          const root = gltf.scene;
          root.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              for (const m of mats) {
                if (m && 'map' in m && m.map instanceof THREE.Texture) {
                  m.map.colorSpace = THREE.SRGBColorSpace;
                }
              }
            }
          });
          resolve(root);
        },
        () => resolve(null),
      );
    });
  } catch {
    return null;
  }
}

function getCachedTemplate(filename: string): Promise<THREE.Group | null> {
  let promise = templateCache.get(filename);
  if (!promise) {
    promise = fetchGlbTemplateByFilename(filename);
    templateCache.set(filename, promise);
  }
  return promise;
}

function disposeNonProtectedChildren(group: THREE.Group): void {
  const toRemove: THREE.Object3D[] = [];
  for (const child of group.children) {
    if (!child.userData.keepOnGlbSwap) {
      toRemove.push(child);
    }
  }
  for (const child of toRemove) {
    group.remove(child);
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
    }
  }
}

function getEffectiveYawOffsetForFile(vehicleId: string, filename?: string | null): number {
  const spec = getGlbVehicleSpec(vehicleId);
  const flipped = Boolean(getModelFlipOverrides()[vehicleId]);
  let baseYaw = spec.defaultYawOffset;
  if (vehicleId === 'honda_70' && filename && filename.toLowerCase().includes('dse64pqmkar')) {
    baseYaw = Math.PI;
  }
  return baseYaw + (flipped ? Math.PI : 0);
}

function mountNormalizedTemplate(
  targetGroup: THREE.Group,
  template: THREE.Group,
  vehicleId: string,
  filename?: string | null,
): void {
  const spec = getGlbVehicleSpec(vehicleId);
  const wrapper = new THREE.Group();
  const instance = template.clone(true);

  let meshCount = 0;
  instance.traverse((obj) => {
    if (obj instanceof THREE.Mesh) meshCount++;
  });
  const allowCast = meshCount <= 6;
  instance.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = allowCast;
      obj.receiveShadow = true;
    }
  });

  const rawBox = new THREE.Box3().setFromObject(instance);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);
  const maxHoriz = Math.max(rawSize.x, rawSize.z);
  if (maxHoriz <= 0.0001) return;

  // Apply exact mathematically verified yaw offset (+X bikes rotate -PI/2 -> +Z; -Z bikes rotate PI -> +Z)
  instance.rotation.y = getEffectiveYawOffsetForFile(vehicleId, filename);
  instance.updateMatrixWorld(true);

  const orientedBox = new THREE.Box3().setFromObject(instance);
  const orientedSize = new THREE.Vector3();
  orientedBox.getSize(orientedSize);

  const scale = spec.targetLength / Math.max(0.0001, orientedSize.z);
  instance.scale.multiplyScalar(scale);
  instance.updateMatrixWorld(true);

  const finalBox = new THREE.Box3().setFromObject(instance);
  const finalCenter = new THREE.Vector3();
  finalBox.getCenter(finalCenter);
  instance.position.set(
    instance.position.x - finalCenter.x,
    instance.position.y - finalBox.min.y + spec.yOffset,
    instance.position.z - finalCenter.z,
  );

  wrapper.add(instance);
  // Play-Store zero-cost soft contact shadow oval directly under vehicle chassis (glues tires to the road!)
  const shadowTex = getVehicleContactShadowTex();
  if (shadowTex) {
    const sw = Math.max(0.85, orientedSize.x * scale * 1.18);
    const sd = Math.max(1.6, orientedSize.z * scale * 1.12);
    const sGeo = new THREE.PlaneGeometry(sw, sd);
    sGeo.rotateX(-Math.PI * 0.5);
    const sMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.34,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const sMesh = new THREE.Mesh(sGeo, sMat);
    sMesh.position.set(0, 0.025, 0);
    sMesh.renderOrder = 1;
    wrapper.add(sMesh);
  }
  wrapper.userData.isGlbModel = true;
  wrapper.userData.vehicleId = vehicleId;

  disposeNonProtectedChildren(targetGroup);
  targetGroup.add(wrapper);
  targetGroup.userData.glbLoaded = true;
  targetGroup.userData.glbVehicleId = vehicleId;
}

let cachedVehicleShadowTex: THREE.CanvasTexture | null = null;
function getVehicleContactShadowTex(): THREE.CanvasTexture | null {
  if (cachedVehicleShadowTex) return cachedVehicleShadowTex;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(64, 64, 12, 64, 64, 60);
  g.addColorStop(0, 'rgba(10,12,16,0.92)');
  g.addColorStop(0.6, 'rgba(12,14,18,0.52)');
  g.addColorStop(1, 'rgba(12,14,18,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedVehicleShadowTex = tex;
  return tex;
}

/**
 * Re-applies the 180° flip override immediately on all active instances of `vehicleId`
 * in the current scene without reloading the APK.
 */
export function reapplyVehicleFlip(root: THREE.Object3D, vehicleId: string): void {
  const newOffset = getEffectiveYawOffset(vehicleId);
  root.traverse((obj) => {
    if (obj instanceof THREE.Group && obj.userData.isGlbModel && obj.userData.vehicleId === vehicleId) {
      const instance = obj.children[0];
      if (!instance) return;
      // Rotate relative to current yaw by 180deg (clean instant flip!)
      instance.rotation.y += Math.PI;
      instance.updateMatrixWorld(true);
      const spec = getGlbVehicleSpec(vehicleId);
      const box = new THREE.Box3().setFromObject(instance);
      const center = new THREE.Vector3();
      box.getCenter(center);
      instance.position.set(
        instance.position.x - center.x,
        instance.position.y - box.min.y + spec.yOffset,
        instance.position.z - center.z,
      );
      obj.userData.yawApplied = newOffset;
    }
  });
}

/**
 * Creates a clean GLB-only vehicle group (NO dummy procedural box/car fallback!).
 * Displays only a subtle ground contact shadow until the .glb file finishes loading from /models/.
 */
export function createGlbVehicleGroup(vehicleId: string): THREE.Group {
  const spec = getGlbVehicleSpec(vehicleId);
  const g = new THREE.Group();
  g.userData.glbVehicleId = vehicleId;

  // Lightweight ground contact disc shown briefly while the GLB parses (zero dummy vehicle geometry!)
  const discW = spec.physicsType === 'bike' ? 0.65 : spec.id === 'bus' ? 2.4 : 1.75;
  const discL = spec.targetLength * 0.92;
  const shadowDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(discW, discL),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    }),
  );
  shadowDisc.rotation.x = -Math.PI * 0.5;
  shadowDisc.position.y = 0.03;
  g.add(shadowDisc);

  void (async () => {
    const filename = await getMatchedFilename(vehicleId);
    if (!filename) return;
    const template = await getCachedTemplate(filename);
    if (!template) return;
    mountNormalizedTemplate(g, template, vehicleId, filename);
  })();

  return g;
}
