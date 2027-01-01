import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadVehicleManifest, resolveAllVehicleModels } from './modelLoader';

export type CharacterRole = 'hero' | 'doctor' | 'molvi' | 'man' | 'woman';

export const CHARACTER_FILE_EXCLUDED_RE =
  /(?:^|[\s_-])(hero|protagonist|main\s*char|player|doctor|doc|medic|nurse|surgeon|molvi|maulvi|imam|sheikh|mullah|cleric|woman|women|female|girl|lady|auntie|mother|sister|man|men|male|boy|guy|citizen|villager|worker|human|person|npc|character)(?:$|[\s_.-]|\d)/i;

const NON_CHARACTER_RE =
  /tree|palm|bush|grass|cow|bull|goat|hen|rooster|sheep|lamb|bench|lamp|street\s*light|traffic|mosque|barn|cabin|cottage|farm\s*house|school|bakery|shop|building|house|bus|car|bike|motor|bicycle|tractor|taxi|suv|hatchback|charger|gtr|rover|sedan|ybr|gas\s*pump|petrol|fuel|trash|garbage|dumpster|fence|railing/i;

const ROLE_PATTERNS: Record<CharacterRole, RegExp> = {
  hero: /(?:^|[\s_-])(hero|main\s*char|player|protagonist)(?:$|[\s_.-]|\d)/i,
  doctor: /(?:^|[\s_-])(doctor|doc|medic|nurse|surgeon)(?:$|[\s_.-]|\d)/i,
  molvi: /(?:^|[\s_-])(molvi|maulvi|imam|sheikh|mullah|scholar|cleric)(?:$|[\s_.-]|\d)/i,
  woman: /(?:^|[\s_-])(woman|women|female|girl|lady|auntie|mother|sister)(?:$|[\s_.-]|\d)/i,
  man: /(?:^|[\s_-])(man|men|male|boy|guy|citizen|villager|worker|human|person|npc|character)(?:$|[\s_.-]|\d)/i,
};

const ROLE_HEIGHT: Record<CharacterRole, number> = {
  hero: 1.72,
  doctor: 1.72,
  molvi: 1.72,
  man: 1.72,
  woman: 1.64,
};

const gltfLoader = new GLTFLoader();
const templateCache = new Map<string, Promise<THREE.Group | null>>();
let characterMapPromise: Promise<Record<CharacterRole, string[]>> | null = null;

function encodeModelUrl(filename: string): string {
  return `/models/${encodeURIComponent(filename)}`;
}

/**
 * Normalizes filenames like "doctor_01.glb" or "Woman-Casual.glb" so keyword regexes match reliably.
 */
function normalizeName(filename: string): string {
  return filename
    .replace(/\.glb$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
}

/**
 * Dynamically resolves character GLB filenames from /models/manifest.json.
 * When new character GLBs (hero, doctor, molvi, man, woman) are synced from GitHub into public/models/,
 * they are picked up automatically with zero hardcoding!
 */
export async function resolveAllCharacterModels(): Promise<Record<CharacterRole, string[]>> {
  if (!characterMapPromise) {
    characterMapPromise = (async () => {
      const result: Record<CharacterRole, string[]> = {
        hero: [],
        doctor: [],
        molvi: [],
        man: [],
        woman: [],
      };
      try {
        const [allFiles, vehicleMap] = await Promise.all([
          loadVehicleManifest(),
          resolveAllVehicleModels(),
        ]);
        const vehicleFiles = new Set(Object.values(vehicleMap).filter((f): f is string => Boolean(f)));
        const candidates = allFiles.filter((f) => {
          if (vehicleFiles.has(f)) return false;
          const norm = normalizeName(f);
          if (NON_CHARACTER_RE.test(norm)) return false;
          return true;
        });

        for (const f of candidates) {
          const norm = normalizeName(f);
          // Match specific roles first so "woman" never falls into "man" and "hero" stays dedicated
          if (ROLE_PATTERNS.hero.test(norm)) {
            result.hero.push(f);
          } else if (ROLE_PATTERNS.doctor.test(norm)) {
            result.doctor.push(f);
          } else if (ROLE_PATTERNS.molvi.test(norm)) {
            result.molvi.push(f);
          } else if (ROLE_PATTERNS.woman.test(norm)) {
            result.woman.push(f);
          } else if (ROLE_PATTERNS.man.test(norm)) {
            result.man.push(f);
          }
        }
      } catch {
        // Silent offline fallback to procedural characters
      }
      return result;
    })();
  }
  return characterMapPromise;
}

/**
 * Fetches & parses a character GLB, baking any SkinnedMesh poses into static meshes
 * so rigged models (e.g. Quaternius/Mixamo scale:100 armatures) never explode in size on mobile.
 */
async function fetchCharacterTemplate(filename: string): Promise<THREE.Group | null> {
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

function getCachedCharacterTemplate(filename: string): Promise<THREE.Group | null> {
  let p = templateCache.get(filename);
  if (!p) {
    p = fetchCharacterTemplate(filename);
    templateCache.set(filename, p);
  }
  return p;
}

/**
 * Attempts to mount the matching GLB character model inside `targetPivot`.
 * Keeps `castShadow = false` on NPCs for buttery smooth mobile FPS!
 */
export function tryMountCharacterGlb(
  targetPivot: THREE.Group,
  role: CharacterRole,
  variantSeed: number,
  isNpc: boolean,
  onMounted: () => void,
): void {
  void (async () => {
    const map = await resolveAllCharacterModels();
    let list = map[role];
    // For hero only: never accidentally grab an unrelated building/vehicle; if missing keep procedural hero
    if (!list || list.length === 0) return;

    const idx = Math.abs(Math.floor(variantSeed)) % list.length;
    const filename = list[idx];
    const template = await getCachedCharacterTemplate(filename);
    if (!template) return;

    const instance = template.clone(true);
    let meshCount = 0;
    instance.traverse((obj) => {
      if (obj instanceof THREE.Mesh) meshCount++;
    });

    // Zero shadow bloat on NPCs so mobile stays lag-free!
    const allowCast = !isNpc && meshCount <= 12;
    const allowReceive = meshCount <= 20;
    instance.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = allowCast;
        obj.receiveShadow = allowReceive;
      }
    });

    instance.updateMatrixWorld(true);
    const rawBox = new THREE.Box3().setFromObject(instance);
    const rawSize = new THREE.Vector3();
    rawBox.getSize(rawSize);
    if (rawSize.x <= 0.0001 || rawSize.y <= 0.0001 || rawSize.z <= 0.0001) return;

    const targetHeight = ROLE_HEIGHT[role];
    const maxFootprint = 0.95;
    let scale = targetHeight / rawSize.y;
    const horizMax = Math.max(rawSize.x, rawSize.z);
    if (horizMax * scale > maxFootprint) {
      scale = maxFootprint / horizMax;
    }
    instance.scale.multiplyScalar(scale);
    instance.updateMatrixWorld(true);

    const finalBox = new THREE.Box3().setFromObject(instance);
    const center = new THREE.Vector3();
    finalBox.getCenter(center);
    instance.position.set(
      instance.position.x - center.x,
      instance.position.y - finalBox.min.y,
      instance.position.z - center.z,
    );

    targetPivot.clear();
    targetPivot.add(instance);
    targetPivot.visible = true;
    targetPivot.userData.glbRole = role;
    targetPivot.userData.glbFilename = filename;
    onMounted();
  })();
}
