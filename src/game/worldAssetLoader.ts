import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadVehicleManifest, resolveAllVehicleModels } from './modelLoader';

/**
 * Exact verified Step 2–5 GLB files from public/models/ (skips 5.3MB lamp post & vertical SCHOOL BUS).
 */
export const WORLD_GLB = {
  // Trees & Plants
  trees: [
    'Tree by Quaternius - aVOxaHRPWe.glb',
    'Tree by Quaternius - qZtx0AHhcy.glb',
    'Big Tree by 3Donimus - dNWh762PN-6.glb',
  ],
  palms: [
    'Palm tree by Poly by Google - 1l79utpMAy0.glb',
    'Queen Palm Tree by Poly by Google - ficLBIjGliK.glb',
  ],
  bush: 'Bush with Flowers by Quaternius - U1ymDy8tbY.glb',
  grass: 'Grass Patch by Danni Bittman - dz_TvM39dC7.glb',
  // Village Animals
  cows: [
    'Cow by madtrollstudio - mwlpZgsWHq.glb',
    'Cow by Poly by Google - 0OToIgkcVM7.glb',
  ],
  buffalo: 'Bull by Quaternius - a8PIIYwF7r.glb',
  goat: 'Goat by Poly by Google - d7dImmjtF8E.glb',
  hen: 'Rooster by Poly by Google - 6NTegstc5Jy.glb',
  // Street Props (lightweight 11–44 KB picks!)
  streetLights: [
    'Street Light by Quaternius - nFwrlcLvM5.glb',
    'Street Objects - Lamp Post by Ev Amitay - awUS2qoxeSa.glb',
  ],
  benches: [
    'Bench by Ev Amitay - dOSjmdmKaxi.glb',
    'Bench by Poly by Google - 6HQPOMqyQTv.glb',
  ],
  trafficLight: 'Traffic Light by Quaternius - apWcPbwhlq.glb',
  // Buildings & Houses
  mosque: 'Bang Luang Mosque by Kawin Kongwong - 6LBYo9zP3wI.glb',
  barn: 'Barn by Poly by Google - 6OQd70uscs-.glb',
  cabinShed: 'Cabin Shed by CreativeTrio - HTx7PZt6Zm.glb',
  cottage: 'Cottage by CreativeTrio - YDGLLT0emC.glb',
  farmhouse: 'Farm house by Poly by Google - bHyQe5jzdiQ.glb',
  schoolVillage: 'Schoolhouse by Poly by Google - ftnL_OvlkCx.glb',
  schoolSmall: 'Schoolhouse by jeremy - 5uBxCBp0os0.glb',
  bakery: 'Bakery by Poly by Google - d9J1yq_vg5X.glb',
  littleShop: 'Little Shop by Jakers_H - 96HQXGhe693.glb',
  shop: 'Shop by Shaun Glowa - 5qD-9AvW0eh.glb',
  smallBuilding: 'Small Building by Kenney - gyjF60t7CG.glb',
  bigBuilding: 'Big Building by Quaternius - AVCS8jUd2l.glb',
  britsHouse: "Brit's House by Anonymous - 2K3bGB-w2qa.glb",
  townHouse: 'Town House by Quaternius - imVkxz7oZD.glb',
  largeTownHouse: 'Large Town House by Quaternius - Sl3ZTrWRwn.glb',
  houseWithDriveway: 'House with driveway by Poly by Google - bnZkUs4qEdG.glb',
} as const;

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

const gltfLoader = new GLTFLoader();
const templateCache = new Map<string, Promise<THREE.Group | null>>();
let matchesPromise: Promise<Record<WorldAssetKey, string[]>> | null = null;

function encodeModelUrl(filename: string): string {
  return `/models/${encodeURIComponent(filename)}`;
}

const EXCLUDED_HEAVY_OR_BROKEN =
  /lamp post by anonymous|school bus|2evqdfgg1h3|(?:^|[\s_-])(hero|protagonist|main\s*char|player|doctor|doc|medic|nurse|surgeon|molvi|maulvi|imam|sheikh|mullah|cleric|woman|women|female|girl|lady|auntie|mother|sister|man|men|male|boy|guy|citizen|villager|worker|human|person|npc|character)(?:$|[\s_.-]|\d)/i;

/**
 * Resolves verified lightweight Step 2–5 GLB files from /models/manifest.json.
 */
export async function resolveAllWorldAssets(): Promise<Record<WorldAssetKey, string[]>> {
  if (!matchesPromise) {
    matchesPromise = (async () => {
      const result: Record<WorldAssetKey, string[]> = {
        tree: [],
        palm: [],
        bush: [],
        grass: [],
        cow: [],
        buffalo: [],
        goat: [],
        sheep: [],
        hen: [],
        street_lamp: [],
        bench: [],
        traffic_light: [],
        trash_can: [],
        petrol_pump: [],
        fence: [],
        house: [],
        building: [],
        shop: [],
        barn: [],
        mosque: [],
      };
      try {
        const [allFiles, vehicleMap] = await Promise.all([
          loadVehicleManifest(),
          resolveAllVehicleModels(),
        ]);
        const vehicleFiles = new Set(Object.values(vehicleMap).filter((f): f is string => Boolean(f)));
        const available = new Set(
          allFiles.filter((f) => !vehicleFiles.has(f) && !EXCLUDED_HEAVY_OR_BROKEN.test(f)),
        );
        const pickExisting = (list: readonly string[]) => list.filter((f) => available.has(f));

        result.tree = pickExisting(WORLD_GLB.trees);
        result.palm = pickExisting(WORLD_GLB.palms);
        result.bush = pickExisting([WORLD_GLB.bush]);
        result.grass = pickExisting([WORLD_GLB.grass]);
        result.cow = pickExisting(WORLD_GLB.cows);
        result.buffalo = pickExisting([WORLD_GLB.buffalo]);
        result.goat = pickExisting([WORLD_GLB.goat]);
        result.hen = pickExisting([WORLD_GLB.hen]);
        result.street_lamp = pickExisting(WORLD_GLB.streetLights);
        result.bench = pickExisting(WORLD_GLB.benches);
        result.traffic_light = pickExisting([WORLD_GLB.trafficLight]);
        result.mosque = pickExisting([WORLD_GLB.mosque]);
        result.barn = pickExisting([WORLD_GLB.barn]);
        result.shop = pickExisting([WORLD_GLB.shop, WORLD_GLB.littleShop, WORLD_GLB.bakery]);
        result.building = pickExisting([WORLD_GLB.bigBuilding, WORLD_GLB.smallBuilding]);
        result.house = pickExisting([
          WORLD_GLB.britsHouse,
          WORLD_GLB.cottage,
          WORLD_GLB.farmhouse,
          WORLD_GLB.townHouse,
          WORLD_GLB.largeTownHouse,
          WORLD_GLB.houseWithDriveway,
        ]);

        // Generic keyword fallback for future uploads (petrol pump, sheep, trash can, fence)
        for (const f of available) {
          const low = f.toLowerCase();
          if (result.petrol_pump.length === 0 && /gas pump|petrol|fuel pump/.test(low)) result.petrol_pump.push(f);
          if (result.sheep.length === 0 && /sheep|lamb/.test(low)) result.sheep.push(f);
          if (result.trash_can.length === 0 && /trash|garbage|bin|dumpster/.test(low)) result.trash_can.push(f);
          if (result.fence.length === 0 && /fence|railing/.test(low)) result.fence.push(f);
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
          root.updateMatrixWorld(true);

          let hasSkinned = false;
          root.traverse((obj) => {
            if (obj instanceof THREE.SkinnedMesh) {
              hasSkinned = true;
            }
            if (obj instanceof THREE.Mesh) {
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              for (const m of mats) {
                if (m && 'map' in m && m.map instanceof THREE.Texture) {
                  m.map.colorSpace = THREE.SRGBColorSpace;
                }
              }
            }
          });

          if (!hasSkinned) {
            resolve(root);
            return;
          }

          // Bake SkinnedMesh poses (e.g. Quaternius Bull with scale:100 armature)
          // into static world-space meshes so Box3 scaling & phone FPS are exact!
          const bakedRoot = new THREE.Group();
          const tmpV = new THREE.Vector3();
          root.traverse((obj) => {
            if (obj instanceof THREE.SkinnedMesh) {
              obj.updateMatrixWorld(true);
              obj.skeleton.update();
              const srcGeo = obj.geometry;
              const posAttr = srcGeo.getAttribute('position');
              if (!posAttr) return;
              const bakedGeo = srcGeo.clone();
              const bakedPos = bakedGeo.getAttribute('position');
              for (let i = 0; i < posAttr.count; i++) {
                tmpV.fromBufferAttribute(posAttr, i);
                obj.applyBoneTransform(i, tmpV);
                tmpV.applyMatrix4(obj.matrixWorld);
                bakedPos.setXYZ(i, tmpV.x, tmpV.y, tmpV.z);
              }
              bakedPos.needsUpdate = true;
              bakedGeo.deleteAttribute('skinIndex');
              bakedGeo.deleteAttribute('skinWeight');
              bakedGeo.computeVertexNormals();
              bakedGeo.computeBoundingBox();
              bakedGeo.computeBoundingSphere();
              const staticMesh = new THREE.Mesh(bakedGeo, obj.material);
              staticMesh.name = obj.name;
              bakedRoot.add(staticMesh);
            } else if (obj instanceof THREE.Mesh) {
              obj.updateMatrixWorld(true);
              const bakedGeo = obj.geometry.clone();
              bakedGeo.applyMatrix4(obj.matrixWorld);
              bakedGeo.computeBoundingBox();
              bakedGeo.computeBoundingSphere();
              const staticMesh = new THREE.Mesh(bakedGeo, obj.material);
              staticMesh.name = obj.name;
              bakedRoot.add(staticMesh);
            }
          });
          resolve(bakedRoot.children.length > 0 ? bakedRoot : root);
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

function clearAndMount(
  targetGroup: THREE.Group,
  template: THREE.Group,
  opts: {
    targetHeight?: number;
    maxFootprint?: { w: number; d: number };
    yawOffset?: number;
    yOffset?: number;
    castShadow?: boolean;
    preserveRotation?: boolean;
    resetScale?: boolean;
  },
): void {
  const instance = template.clone(true);
  let meshCount = 0;
  instance.traverse((obj) => {
    if (obj instanceof THREE.Mesh) meshCount++;
  });
  const allowCast = opts.castShadow === true && meshCount <= 16;
  const allowReceive = meshCount <= 28;
  instance.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = allowCast;
      obj.receiveShadow = allowReceive;
    }
  });

  if (opts.yawOffset) instance.rotation.y = opts.yawOffset;
  instance.updateMatrixWorld(true);

  const rawBox = new THREE.Box3().setFromObject(instance);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);
  if (rawSize.x <= 0.0001 || rawSize.y <= 0.0001 || rawSize.z <= 0.0001) return;

  let scale = 1;
  if (opts.maxFootprint) {
    const sx = opts.maxFootprint.w / rawSize.x;
    const sz = opts.maxFootprint.d / rawSize.z;
    scale = Math.min(sx, sz);
    if (opts.targetHeight) {
      scale = Math.min(scale, opts.targetHeight / rawSize.y);
    }
  } else if (opts.targetHeight) {
    scale = opts.targetHeight / rawSize.y;
  }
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
  if (!opts.preserveRotation) {
    targetGroup.rotation.z = 0;
  }
}

/**
 * Mounts an exact named GLB file from public/models/ inside `targetGroup`,
 * keeping any child marked `userData.keepOnGlbSwap = true` (Urdu signs, flags, doors).
 */
export function mountExactGlb(
  targetGroup: THREE.Group,
  filename: string,
  opts: {
    targetHeight?: number;
    maxFootprint?: { w: number; d: number };
    yawOffset?: number;
    yOffset?: number;
    castShadow?: boolean;
    preserveRotation?: boolean;
    resetScale?: boolean;
  },
): void {
  void (async () => {
    const allFiles = await loadVehicleManifest();
    if (!allFiles.includes(filename)) return;
    const template = await getCachedWorldTemplate(filename);
    if (!template) return;
    clearAndMount(targetGroup, template, opts);
    targetGroup.userData.glbFilename = filename;
  })();
}

/**
 * Returns a group that loads a specific named GLB file directly from /models/.
 */
export function createExactGlbProp(
  filename: string,
  opts: {
    targetHeight?: number;
    maxFootprint?: { w: number; d: number };
    yawOffset?: number;
    yOffset?: number;
    castShadow?: boolean;
  },
): THREE.Group {
  const g = new THREE.Group();
  mountExactGlb(g, filename, opts);
  return g;
}

/**
 * Seamlessly swaps a procedural prop/tree/animal group with a matching verified Step 2–5 GLB.
 */
export function tryUpgradeWorldAsset(
  targetGroup: THREE.Group,
  assetKey: WorldAssetKey,
  opts: {
    targetHeight: number;
    maxFootprint?: { w: number; d: number };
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
    clearAndMount(targetGroup, template, {
      targetHeight: opts.targetHeight,
      maxFootprint: opts.maxFootprint,
      yawOffset: opts.yawOffset,
      yOffset: opts.yOffset,
      castShadow: assetKey !== 'grass',
      preserveRotation: opts.preserveRotation,
      resetScale: opts.resetScale,
    });
    targetGroup.userData.glbAssetKey = assetKey;
    targetGroup.userData.glbFilename = filename;
  })();
}

/**
 * Returns an empty group that populates itself with a matching GLB prop when available.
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
