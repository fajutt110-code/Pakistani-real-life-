import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface GlbAttachOptions {
  /** Candidate URLs under /models/ checked in order (spaces are safely URL-encoded). */
  urls: string[];
  /** Desired length along the forward Z axis after scaling. */
  targetLength: number;
  /** Optional Y rotation (radians) to face forward (+Z). */
  yawOffset?: number;
  /** Optional vertical fine-tune (meters) after bottom-centering at y = 0. */
  yOffset?: number;
  /** Optional max width clamp factor relative to targetLength. */
  castShadow?: boolean;
}

const loader = new GLTFLoader();
const templateCache = new Map<string, Promise<THREE.Group | null>>();

function encodeModelUrl(rawPath: string): string {
  return rawPath
    .split('/')
    .map((part, idx) => (idx === 0 ? part : encodeURIComponent(decodeURIComponent(part))))
    .join('/');
}

async function fetchGlbTemplate(rawUrl: string): Promise<THREE.Group | null> {
  const url = encodeModelUrl(rawUrl);
  try {
    // Guard against Vite/Capacitor SPA fallback returning index.html (200 OK text/html) for missing files.
    const res = await fetch(url, { method: 'GET', cache: 'default' });
    if (!res.ok) return null;
    const ctype = (res.headers.get('content-type') || '').toLowerCase();
    if (ctype.includes('text/html')) return null;

    const buf = await res.arrayBuffer();
    // Valid GLB files start with ASCII magic bytes "glTF" (0x46546C67).
    if (buf.byteLength < 12) return null;
    const magic = new DataView(buf).getUint32(0, true);
    if (magic !== 0x46546c67) return null;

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

function getCachedTemplate(rawUrl: string): Promise<THREE.Group | null> {
  let promise = templateCache.get(rawUrl);
  if (!promise) {
    promise = fetchGlbTemplate(rawUrl);
    templateCache.set(rawUrl, promise);
  }
  return promise;
}

/**
 * Loads the first valid .glb model from `opts.urls`, normalizes its scale so its
 * longest horizontal dimension matches `targetLength`, aligns it along the Z axis,
 * sits its bottom flush on y = 0, and replaces the procedural fallback children of `targetGroup`.
 *
 * If no .glb file exists yet (e.g. before uploading to public/models/), the procedural
 * fallback stays untouched with zero console errors.
 */
export function tryReplaceWithGlbModel(targetGroup: THREE.Group, opts: GlbAttachOptions): void {
  const { urls, targetLength, yawOffset = 0, yOffset = 0, castShadow = true } = opts;

  void (async () => {
    for (const url of urls) {
      const template = await getCachedTemplate(url);
      if (!template) continue;

      const wrapper = new THREE.Group();
      const instance = template.clone(true);

      instance.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = castShadow;
          obj.receiveShadow = true;
        }
      });

      // Compute raw bounding box to orient longest horizontal side along Z (forward).
      const rawBox = new THREE.Box3().setFromObject(instance);
      const rawSize = new THREE.Vector3();
      rawBox.getSize(rawSize);
      const horizontalMax = Math.max(rawSize.x, rawSize.z);
      if (horizontalMax <= 0.0001) return;

      // Auto-rotate 90deg if the source model was exported facing along X instead of Z.
      const autoYaw = rawSize.x > rawSize.z * 1.15 ? Math.PI * 0.5 : 0;
      instance.rotation.y = autoYaw + yawOffset;
      instance.updateMatrixWorld(true);

      const orientedBox = new THREE.Box3().setFromObject(instance);
      const orientedSize = new THREE.Vector3();
      const orientedCenter = new THREE.Vector3();
      orientedBox.getSize(orientedSize);
      orientedBox.getCenter(orientedCenter);

      const scale = targetLength / Math.max(0.0001, orientedSize.z);
      instance.scale.multiplyScalar(scale);
      instance.updateMatrixWorld(true);

      const finalBox = new THREE.Box3().setFromObject(instance);
      const finalCenter = new THREE.Vector3();
      finalBox.getCenter(finalCenter);
      instance.position.set(
        instance.position.x - finalCenter.x,
        instance.position.y - finalBox.min.y + yOffset,
        instance.position.z - finalCenter.z,
      );

      wrapper.add(instance);
      wrapper.userData.isGlbModel = true;

      // Remove procedural fallback meshes while preserving any attached rider child (hero/NPC).
      const toRemove: THREE.Object3D[] = [];
      for (const child of targetGroup.children) {
        if (!child.userData.keepOnGlbSwap) {
          toRemove.push(child);
        }
      }
      for (const child of toRemove) {
        targetGroup.remove(child);
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose();
        }
      }

      targetGroup.add(wrapper);
      targetGroup.userData.glbLoaded = true;
      return;
    }
  })();
}
