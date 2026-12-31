import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadVehicleManifest, resolveAllVehicleModels } from './modelLoader';

export type WorldAssetKey =
  | 'tree'
  | 'palm'
  | 'bush'
  | 'grass'
  | 'cow'
  | 'buffalo'
  | 'goat'
  | 'sheep'
  | 'hen'
  | 'street_lamp'
  | 'bench'
  | 'traffic_light'
  | 'trash_can'
  | 'petrol_pump'
  | 'fence'
  | 'house'
  | 'building'
  | 'shop'
  | 'barn'
  | 'mosque';

const ASSET_PATTERNS: Record<WorldAssetKey, string[]> = {
  palm: ['palm', 'coconut', 'date_tree', 'date tree'],
  tree: ['tree', 'oak', 'pine', 'neem', 'mango', 'maple', 'foliage'],
  bush: ['bush', 'shrub', 'hedge', 'plant'],
  grass: ['grass', 'fern', 'weed'],
  buffalo: ['buffalo', 'bull', 'ox'],
  cow: ['cow', 'cattle'],
  goat: ['goat'],
  sheep: ['sheep', 'lamb'],
  hen: ['chicken', 'hen', 'rooster', 'chick'],
  street_lamp: ['street lamp', 'street_lamp', 'streetlight', 'lamp post', 'lamppost', 'light pole', 'lamp'],
  bench: ['bench', 'park bench'],
  traffic_light: ['traffic light', 'traffic_light', 'traffic signal', 'stoplight', 'signal'],
  trash_can: ['trash', 'garbage', 'bin', 'dumpster'],
  petrol_pump: ['gas pump', 'gas_pump', 'petrol', 'fuel pump', 'gas station'],
  fence: ['fence', 'railing', 'gate'],
  mosque: ['mosque', 'masjid'],
  barn: ['barn', 'shed', 'farmhouse', 'stable'],
  shop: ['shop', 'store', 'market', 'cafe', 'bakery', 'restaurant', 'kiosk'],
  building: ['apartment', 'tower', 'building', 'office', 'skyline', 'block'],
  house: ['house', 'home', 'cottage', 'villa', 'bungalow'],
};

const gltfLoader = new GLTFLoader();
const templateCache = new Map<string, Promise<THREE.Group | null>>();
let matchesPromise: Promise<Record<WorldAssetKey, string[]>> | null = null;

function encodeModelUrl(filename: string): string {
  return `/models/${encodeURIComponent(filename)}`;
}

/**
 * Discovers all non-vehicle Step 2 & Step 3 GLB files automatically from /models/manifest.json.
 * Skips any filename already claimed by the 13 vehicles so cars/bikes never show up as trees or props!
 */
export async function resolveAllWorldAssets(): Promise<Record<WorldAssetKey, string[]>> {
  if (!matchesPromise) {
    matchesPromise = (async () => {
      const result = Object.keys(ASSET_PATTERNS).reduce((acc, k) => {
        acc[k as WorldAssetKey] = [];
        return acc;
      }, {} as Record<WorldAssetKey, string[]>);

      try {
        const [allFiles, vehicleMap] = await Promise.all([
          loadVehicleManifest(),
          resolveAllVehicleModels(),
        ]);
        const vehicleFiles = new Set(
          Object.values(vehicleMap).filter((f): f is string => Boolean(f)),
        );
        const candidates = allFiles.filter(
          (f) => !vehicleFiles.has(f) && !/motorcycle.*dse64pqmkar/i.test(f),
        );

        const keys = Object.keys(ASSET_PATTERNS) as WorldAssetKey[];
        for (const file of candidates) {
          const low = file.toLowerCase();
          for (const key of keys) {
            // Avoid matching "palm tree" inside generic "tree"
            if (key === 'tree' && (low.includes('palm') || low.includes('coconut'))) continue;
            if (ASSET_PATTERNS[key].some((pat) => low.includes(pat))) {
              result[key].push(file);
              break;
            }
          }
        }
      } catch {
        // Silent offline fallback
      }
      return result;
    })();
  }
  return matchesPromise;
}

async function fetchWorldTemplate(filename: string): Promise<THREE.Group | null> {
  try {
    const res = await fetch(encodeModelUrl(filename));
    if (!res.ok) return null;
    const ctype = (res.headers.get('content-type') || '').toLowerCase();
    if (ctype.includes('text/html')) return null;

    const buf = await res.arrayBuffer();
    if (buf.byteLength < 12) return null;
    if (new DataView(buf).getUint32(0, true) !== 0x46546c67) return null;

    return await new Promise<THREE.Group | null>((resolve) => {
      gltfLoader.parse(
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

function getCachedWorldTemplate(filename: string): Promise<THREE.Group | null> {
  let p = templateCache.get(filename);
  if (!p) {
    p = fetchWorldTemplate(filename);
    templateCache.set(filename, p);
  }
  return p;
}

/**
 * Seamlessly swaps a procedural prop/tree/animal group with a matching Step 2/3 GLB
 * from /models/manifest.json if present. Scales to `targetHeight` meters and sits cleanly on y = 0.
 */
export function tryUpgradeWorldAsset(
  targetGroup: THREE.Group,
  assetKey: WorldAssetKey,
  opts: {
    targetHeight: number;
    variantSeed?: number;
    yawOffset?: number;
    yOffset?: number;
    preserveRotation?: boolean;
    resetScale?: boolean;
  },
): void {
  void (async () => {
    const map = await resolveAllWorldAssets();
    const list = map[assetKey];
    if (!list || list.length === 0) return;
    const idx = Math.abs(Math.floor(opts.variantSeed ?? 0)) % list.length;
    const filename = list[idx];
    const template = await getCachedWorldTemplate(filename);
    if (!template) return;

    const instance = template.clone(true);
    instance.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = assetKey !== 'grass';
        obj.receiveShadow = true;
      }
    });

    if (opts.yawOffset) instance.rotation.y = opts.yawOffset;
    instance.updateMatrixWorld(true);

    const rawBox = new THREE.Box3().setFromObject(instance);
    const rawSize = new THREE.Vector3();
    rawBox.getSize(rawSize);
    if (rawSize.y <= 0.0001) return;

    const scale = opts.targetHeight / rawSize.y;
    instance.scale.multiplyScalar(scale);
    instance.updateMatrixWorld(true);

    const finalBox = new THREE.Box3().setFromObject(instance);
    const center = new THREE.Vector3();
    finalBox.getCenter(center);
    instance.position.set(
      instance.position.x - center.x,
      instance.position.y - finalBox.min.y + (opts.yOffset ?? 0),
      instance.position.z - center.z,
    );

    // Clear old procedural meshes and mount GLB cleanly
    const toRemove = targetGroup.children.filter((c) => !c.userData.keepOnGlbSwap);
    for (const c of toRemove) {
      targetGroup.remove(c);
      if (c instanceof THREE.Mesh) {
        c.geometry.dispose();
      }
    }
    if (opts.resetScale) {
      targetGroup.scale.setScalar(1);
    }
    targetGroup.add(instance);
    targetGroup.userData.glbAssetKey = assetKey;
    targetGroup.userData.glbFilename = filename;
    if (!opts.preserveRotation) {
      targetGroup.rotation.z = 0;
    }
  })();
}

/**
 * Returns an empty group that populates itself with a matching GLB prop when available.
 * Zero dummy geometry is rendered if the file is not present in /models/.
 */
export function createOptionalGlbPropGroup(
  assetKey: WorldAssetKey,
  targetHeight: number,
  variantSeed = 0,
  yawOffset = 0,
): THREE.Group {
  const g = new THREE.Group();
  tryUpgradeWorldAsset(g, assetKey, { targetHeight, variantSeed, yawOffset });
  return g;
}
