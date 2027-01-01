import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadVehicleManifest, resolveAllVehicleModels } from './modelLoader';

export type CharacterRole = 'hero' | 'doctor' | 'molvi' | 'man' | 'woman';
export type CharacterScope = 'city' | 'village' | 'any';
export type RigPose = 'stand' | 'bike' | 'tractor' | 'rickshaw' | 'car' | 'sit' | 'lie' | 'work';

export interface CharacterRigController {
  root: THREE.Group;
  updateAnimation: (elapsed: number, moveAmt: number, runBlend: number, gaitPhase: number, turnRate: number) => void;
  updatePose: (pose: RigPose, elapsed: number, steerInput: number) => void;
}

const BONE = {
  HIPS: 0,
  SPINE: 1,
  CHEST: 2,
  HEAD: 3,
  POS_UPPER_ARM: 4, // +X side arm (character's left when facing +Z)
  POS_LOWER_ARM: 5,
  NEG_UPPER_ARM: 6, // -X side arm (character's right when facing +Z)
  NEG_LOWER_ARM: 7,
  POS_UPPER_LEG: 8, // +X side leg
  POS_LOWER_LEG: 9,
  POS_FOOT: 10,
  NEG_UPPER_LEG: 11, // -X side leg
  NEG_LOWER_LEG: 12,
  NEG_FOOT: 13,
} as const;

interface RigProfile {
  hasSeparateArms: boolean;
  isRobeOrSkirt: boolean;
  armRelaxZ: number;
  legAdductZ?: number;
  legSwingScale: number;
  facingYaw: number;
}

const KNOWN_RIG_PROFILES: Record<string, RigProfile> = {
  'hero.glb': { hasSeparateArms: true, isRobeOrSkirt: false, armRelaxZ: 0.22, legAdductZ: 0.078, legSwingScale: 0.92, facingYaw: 0 },
  'a-pose-male-character.glb': { hasSeparateArms: true, isRobeOrSkirt: false, armRelaxZ: 0.26, legAdductZ: 0.08, legSwingScale: 0.94, facingYaw: 0 },
  'npc.glb': { hasSeparateArms: true, isRobeOrSkirt: false, armRelaxZ: 0.22, legAdductZ: 0.055, legSwingScale: 0.95, facingYaw: 0 },
  'realistic-man.glb': { hasSeparateArms: true, isRobeOrSkirt: false, armRelaxZ: 0.14, legAdductZ: 0.04, legSwingScale: 0.95, facingYaw: 0 },
  'realistic-young-arab-man.glb': { hasSeparateArms: true, isRobeOrSkirt: false, armRelaxZ: 0.13, legAdductZ: 0.035, legSwingScale: 0.95, facingYaw: 0 },
  'village man.glb': { hasSeparateArms: true, isRobeOrSkirt: false, armRelaxZ: 0.14, legAdductZ: 0.035, legSwingScale: 0.92, facingYaw: 0 },
  'village man 2.glb': { hasSeparateArms: true, isRobeOrSkirt: true, armRelaxZ: 0.08, legAdductZ: 0.0, legSwingScale: 0.72, facingYaw: 0 },
  'molvi for masjid.glb': { hasSeparateArms: true, isRobeOrSkirt: true, armRelaxZ: 0.08, legAdductZ: 0.0, legSwingScale: 0.68, facingYaw: 0 },
  'male-doctor-character.glb': { hasSeparateArms: false, isRobeOrSkirt: true, armRelaxZ: 0.0, legAdductZ: 0.0, legSwingScale: 0.62, facingYaw: 0 },
  'city woman.glb': { hasSeparateArms: false, isRobeOrSkirt: true, armRelaxZ: 0.0, legAdductZ: 0.0, legSwingScale: 0.62, facingYaw: 0 },
  'woman in city.glb': { hasSeparateArms: true, isRobeOrSkirt: false, armRelaxZ: 0.09, legAdductZ: 0.03, legSwingScale: 0.88, facingYaw: 0 },
  'woman in village.glb': { hasSeparateArms: true, isRobeOrSkirt: true, armRelaxZ: 0.08, legAdductZ: 0.0, legSwingScale: 0.68, facingYaw: 0 },
  'female for city.glb': { hasSeparateArms: true, isRobeOrSkirt: false, armRelaxZ: 0.08, legAdductZ: 0.02, legSwingScale: 0.42, facingYaw: 0 },
};

const EXACT_CITY_MEN = [
  'realistic-man.glb',
  'realistic-young-arab-man.glb',
  'npc.glb',
  'a-pose-male-character.glb',
];
const EXACT_CITY_WOMEN = [
  'city woman.glb',
  'female for city.glb',
  'woman in city.glb',
];
const EXACT_VILLAGE_MEN = [
  'village man.glb',
  'village man 2.glb',
];
const EXACT_VILLAGE_WOMEN = [
  'woman in village.glb',
];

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
  hero: 1.74,
  doctor: 1.74,
  molvi: 1.74,
  man: 1.73,
  woman: 1.65,
};

interface RiggedTemplate {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  height: number;
  hipsY: number;
  spineOffY: number;
  chestOffY: number;
  headOffY: number;
  shoulderX: number;
  shoulderOffY: number;
  elbowOffX: number;
  elbowOffY: number;
  hipX: number;
  hipOffY: number;
  kneeOffY: number;
  footOffY: number;
  profile: RigProfile;
}

interface CharacterPools {
  hero: string[];
  doctor: string[];
  molvi: string[];
  man: string[];
  woman: string[];
  cityMan: string[];
  cityWoman: string[];
  villageMan: string[];
  villageWoman: string[];
}

const gltfLoader = new GLTFLoader();
const riggedTemplateCache = new Map<string, Promise<RiggedTemplate | null>>();
let characterPoolsPromise: Promise<CharacterPools> | null = null;

function encodeModelUrl(filename: string): string {
  return `/models/${encodeURIComponent(filename)}`;
}

function normalizeName(filename: string): string {
  return filename
    .replace(/\.glb$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(0.00001, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Resolves exact character GLB pools from /models/manifest.json, routing City & Village NPCs
 * to their matching local models while supporting future uploads automatically.
 */
export async function resolveCharacterPools(): Promise<CharacterPools> {
  if (!characterPoolsPromise) {
    characterPoolsPromise = (async () => {
      const pools: CharacterPools = {
        hero: [],
        doctor: [],
        molvi: [],
        man: [],
        woman: [],
        cityMan: [],
        cityWoman: [],
        villageMan: [],
        villageWoman: [],
      };
      try {
        const [allFiles, vehicleMap] = await Promise.all([
          loadVehicleManifest(),
          resolveAllVehicleModels(),
        ]);
        const vehicleFiles = new Set(Object.values(vehicleMap).filter((f): f is string => Boolean(f)));
        const available = new Set(
          allFiles.filter((f) => {
            if (vehicleFiles.has(f)) return false;
            return !NON_CHARACTER_RE.test(normalizeName(f));
          }),
        );

        for (const f of available) {
          const norm = normalizeName(f);
          if (ROLE_PATTERNS.hero.test(norm)) pools.hero.push(f);
          else if (ROLE_PATTERNS.doctor.test(norm)) pools.doctor.push(f);
          else if (ROLE_PATTERNS.molvi.test(norm)) pools.molvi.push(f);
          else if (ROLE_PATTERNS.woman.test(norm)) pools.woman.push(f);
          else if (ROLE_PATTERNS.man.test(norm)) pools.man.push(f);
        }

        pools.cityMan = EXACT_CITY_MEN.filter((f) => available.has(f));
        pools.cityWoman = EXACT_CITY_WOMEN.filter((f) => available.has(f));
        pools.villageMan = EXACT_VILLAGE_MEN.filter((f) => available.has(f));
        pools.villageWoman = EXACT_VILLAGE_WOMEN.filter((f) => available.has(f));

        // Ensure scoped pools gracefully fall back to general pools if files are renamed later
        if (pools.cityMan.length === 0) pools.cityMan = [...pools.man];
        if (pools.villageMan.length === 0) pools.villageMan = [...pools.man];
        if (pools.cityWoman.length === 0) pools.cityWoman = [...pools.woman];
        if (pools.villageWoman.length === 0) pools.villageWoman = [...pools.woman];
      } catch {
        // Silent offline fallback
      }
      return pools;
    })();
  }
  return characterPoolsPromise;
}

function getProfileForFile(filename: string, rawPos: Float32Array, minY: number, h: number): RigProfile {
  const known = KNOWN_RIG_PROFILES[filename];
  if (known) return known;

  // Auto-detect silhouette properties for any future character GLBs added to public/models/
  const legXs: number[] = [];
  const waistXs: number[] = [];
  for (let i = 0; i < rawPos.length; i += 3) {
    const t = (rawPos[i + 1] - minY) / h;
    if (t > 0.23 && t < 0.27) legXs.push(rawPos[i]);
    if (t > 0.54 && t < 0.58 && rawPos[i] > 0) waistXs.push(rawPos[i]);
  }
  legXs.sort((a, b) => a - b);
  let maxLegGap = 0;
  for (let i = 1; i < legXs.length; i++) {
    const g = legXs[i] - legXs[i - 1];
    if (g > maxLegGap && Math.abs(legXs[i] + legXs[i - 1]) < 0.08 * h) maxLegGap = g;
  }
  waistXs.sort((a, b) => a - b);
  const maxWaistX = waistXs.length ? waistXs[waistXs.length - 1] / h : 0;
  return {
    hasSeparateArms: maxWaistX > 0.145,
    isRobeOrSkirt: maxLegGap < 0.025 * h,
    armRelaxZ: maxWaistX > 0.20 ? 0.2 : maxWaistX > 0.15 ? 0.12 : 0.05,
    legSwingScale: maxLegGap < 0.025 * h ? 0.68 : 0.96,
    facingYaw: 0,
  };
}

/**
 * Measures anatomical bone centers directly from normalized mesh vertices
 * so hips, knees, shoulders, and elbows pivot cleanly inside every character body!
 */
function buildAutoRiggedTemplate(
  root: THREE.Group,
  filename: string,
  role: CharacterRole,
): RiggedTemplate | null {
  let primaryMesh: THREE.Mesh | null = null;
  root.traverse((obj) => {
    if (!primaryMesh && obj instanceof THREE.Mesh) {
      primaryMesh = obj;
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
  if (!primaryMesh) return null;

  const mesh = primaryMesh as THREE.Mesh;
  mesh.updateMatrixWorld(true);
  const geom = mesh.geometry.clone();
  geom.applyMatrix4(mesh.matrixWorld);

  const rawBox = new THREE.Box3().setFromBufferAttribute(
    geom.getAttribute('position') as THREE.BufferAttribute,
  );
  const rawSize = new THREE.Vector3();
  const rawCenter = new THREE.Vector3();
  rawBox.getSize(rawSize);
  rawBox.getCenter(rawCenter);
  if (rawSize.y <= 0.001) return null;

  const profile = getProfileForFile(
    filename,
    (geom.getAttribute('position') as THREE.BufferAttribute).array as Float32Array,
    rawBox.min.y,
    rawSize.y,
  );

  // Normalize vertex coordinates directly to world meters (centered X/Z, soles flush at y = 0)
  const targetH = ROLE_HEIGHT[role];
  const maxFootprint = 0.98;
  let scale = targetH / rawSize.y;
  const horizMax = Math.max(rawSize.x, rawSize.z);
  if (horizMax * scale > maxFootprint) scale = maxFootprint / horizMax;

  geom.translate(-rawCenter.x, -rawBox.min.y, -rawCenter.z);
  geom.scale(scale, scale, scale);
  if (profile.facingYaw !== 0) {
    geom.rotateY(profile.facingYaw);
  }
  geom.computeBoundingBox();

  const posAttr = geom.getAttribute('position') as THREE.BufferAttribute;
  const vertCount = posAttr.count;
  const H = geom.boundingBox ? geom.boundingBox.max.y : targetH;

  // Measure actual limb centers from the normalized mesh
  let posHipSum = 0, posHipCnt = 0;
  let negHipSum = 0, negHipCnt = 0;
  let posElbowSum = 0, posElbowCnt = 0;
  let negElbowSum = 0, negElbowCnt = 0;
  let posShSum = 0, posShCnt = 0;
  let negShSum = 0, negShCnt = 0;

  for (let i = 0; i < vertCount; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const t = y / H;
    if (t > 0.24 && t < 0.36) {
      if (x > 0.015 * H) { posHipSum += x; posHipCnt++; }
      else if (x < -0.015 * H) { negHipSum += -x; negHipCnt++; }
    }
    if (t > 0.62 && t < 0.67 && Math.abs(x) > 0.115 * H) {
      if (x > 0) { posElbowSum += x; posElbowCnt++; }
      else { negElbowSum += -x; negElbowCnt++; }
    }
    if (t > 0.77 && t < 0.81 && Math.abs(x) > 0.095 * H) {
      if (x > 0) { posShSum += x; posShCnt++; }
      else { negShSum += -x; negShCnt++; }
    }
  }

  const hipX = THREE.MathUtils.clamp(
    ((posHipCnt ? posHipSum / posHipCnt : 0.055 * H) + (negHipCnt ? negHipSum / negHipCnt : 0.055 * H)) * 0.5,
    0.042 * H,
    0.072 * H,
  );
  const shoulderX = THREE.MathUtils.clamp(
    ((posShCnt ? posShSum / posShCnt : 0.112 * H) + (negShCnt ? negShSum / negShCnt : 0.112 * H)) * 0.5,
    0.095 * H,
    0.132 * H,
  );
  const avgElbowX = ((posElbowCnt ? posElbowSum / posElbowCnt : shoulderX + 0.025 * H) + (negElbowCnt ? negElbowSum / negElbowCnt : shoulderX + 0.025 * H)) * 0.5;
  const elbowOffX = THREE.MathUtils.clamp(avgElbowX - shoulderX, 0.005 * H, 0.048 * H);

  const hipsY = 0.51 * H;
  const spineY = 0.60 * H;
  const chestY = 0.74 * H;
  const headY = 0.84 * H;
  const shoulderY = 0.79 * H;
  const elbowY = 0.64 * H;
  const hipJointY = 0.49 * H;
  const kneeY = 0.265 * H;
  const footY = 0.06 * H;

  // Build smooth, tear-free 4-bone-max humanoid skinning weights for every vertex
  const skinIndices = new Uint16Array(vertCount * 4);
  const skinWeights = new Float32Array(vertCount * 4);

  const addWeight = (bufIdx: number[], bufW: number[], boneIdx: number, w: number) => {
    if (w <= 0.0005) return;
    const existing = bufIdx.indexOf(boneIdx);
    if (existing >= 0) {
      bufW[existing] += w;
    } else {
      bufIdx.push(boneIdx);
      bufW.push(w);
    }
  };

  for (let i = 0; i < vertCount; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const t = y / H;
    const ax = Math.abs(x);
    const isPosSide = x >= 0;

    // 1. Arm mask (cleanly captures upper arms, elbows, forearms & hands dipping to 0.37*H)
    let armW = 0;
    if (profile.hasSeparateArms && t >= 0.36 && t <= 0.835) {
      // Smoothly wider cutoff near thighs so thigh fabric never pulls with swinging hands!
      const thighCut = 0.122 * H;
      const waistCut = 0.106 * H;
      const armpitCut = 0.112 * H;
      const cutX =
        t < 0.54
          ? THREE.MathUtils.lerp(thighCut, waistCut, smoothstep(0.49, 0.55, t))
          : THREE.MathUtils.lerp(waistCut, armpitCut, smoothstep(0.66, 0.77, t));
      const xMask = smoothstep(cutX - 0.012 * H, cutX + 0.014 * H, ax);
      const yFadeTop = 1.0 - smoothstep(0.79, 0.835, t);
      const yFadeBot = smoothstep(0.36, 0.40, t);
      armW = xMask * yFadeTop * yFadeBot;
    }

    const coreW = 1.0 - armW;
    const bIdx: number[] = [];
    const bW: number[] = [];

    if (armW > 0.0005) {
      const lowerArmBlend = 1.0 - smoothstep(elbowY - 0.055 * H, elbowY + 0.055 * H, y);
      const uArm = isPosSide ? BONE.POS_UPPER_ARM : BONE.NEG_UPPER_ARM;
      const lArm = isPosSide ? BONE.POS_LOWER_ARM : BONE.NEG_LOWER_ARM;
      addWeight(bIdx, bW, uArm, armW * (1.0 - lowerArmBlend));
      addWeight(bIdx, bW, lArm, armW * lowerArmBlend);
    }

    if (coreW > 0.0005) {
      if (t >= 0.54) {
        // Upper body: Hips -> Spine -> Chest -> Head
        const headBlend = smoothstep(0.815, 0.86, t);
        const chestBlend = smoothstep(0.62, 0.71, t);
        const spineBlend = smoothstep(0.50, 0.58, t);

        const bodyW = coreW * (1.0 - headBlend);
        addWeight(bIdx, bW, BONE.HEAD, coreW * headBlend);
        addWeight(bIdx, bW, BONE.CHEST, bodyW * chestBlend);
        addWeight(bIdx, bW, BONE.SPINE, bodyW * (1.0 - chestBlend) * spineBlend);
        addWeight(bIdx, bW, BONE.HIPS, bodyW * (1.0 - chestBlend) * (1.0 - spineBlend));
      } else {
        // Lower body: Hips -> UpperLeg -> LowerLeg -> Foot (smooth robe/skirt drape when needed!)
        const hipToLeg = 1.0 - smoothstep(0.45, 0.535, t);
        const hipsW = coreW * (1.0 - hipToLeg);
        const legsTotalW = coreW * hipToLeg;

        addWeight(bIdx, bW, BONE.HIPS, hipsW);

        // Soft blend across x=0 for long coats/kurtas/abayas; tight crisp split for pants!
        const sideBand = profile.isRobeOrSkirt
          ? THREE.MathUtils.lerp(0.022 * H, 0.056 * H, smoothstep(0.10, 0.30, t))
          : 0.016 * H;
        const posSideRatio = smoothstep(-sideBand, sideBand, x);
        const negSideRatio = 1.0 - posSideRatio;

        const kneeBlend = 1.0 - smoothstep(kneeY - 0.05 * H, kneeY + 0.05 * H, y);
        const footBlend = 1.0 - smoothstep(footY - 0.028 * H, footY + 0.032 * H, y);

        const upperLegFrac = 1.0 - kneeBlend;
        const lowerLegFrac = kneeBlend * (1.0 - footBlend);
        const footFrac = kneeBlend * footBlend;

        const pW = legsTotalW * posSideRatio;
        const nW = legsTotalW * negSideRatio;

        addWeight(bIdx, bW, BONE.POS_UPPER_LEG, pW * upperLegFrac);
        addWeight(bIdx, bW, BONE.POS_LOWER_LEG, pW * lowerLegFrac);
        addWeight(bIdx, bW, BONE.POS_FOOT, pW * footFrac);

        addWeight(bIdx, bW, BONE.NEG_UPPER_LEG, nW * upperLegFrac);
        addWeight(bIdx, bW, BONE.NEG_LOWER_LEG, nW * lowerLegFrac);
        addWeight(bIdx, bW, BONE.NEG_FOOT, nW * footFrac);
      }
    }

    // Keep top 4 influences and normalize strictly to 1.0
    const pairs = bIdx.map((idx, k) => ({ idx, w: bW[k] })).sort((a, b) => b.w - a.w).slice(0, 4);
    const sum = pairs.reduce((s, p) => s + p.w, 0);
    const base = i * 4;
    if (sum <= 0.0001) {
      skinIndices[base] = BONE.HIPS;
      skinWeights[base] = 1.0;
    } else {
      for (let k = 0; k < 4; k++) {
        if (k < pairs.length) {
          skinIndices[base + k] = pairs[k].idx;
          skinWeights[base + k] = pairs[k].w / sum;
        } else {
          skinIndices[base + k] = 0;
          skinWeights[base + k] = 0;
        }
      }
    }
  }

  geom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  // Generous bounding sphere centered on body so animated limbs never frustum-cull out
  geom.boundingBox = new THREE.Box3(
    new THREE.Vector3(-0.75, -0.1, -0.75),
    new THREE.Vector3(0.75, H + 0.25, 0.75),
  );
  geom.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, H * 0.5, 0), H * 0.95);

  return {
    geometry: geom,
    material: mesh.material,
    height: H,
    hipsY,
    spineOffY: spineY - hipsY,
    chestOffY: chestY - spineY,
    headOffY: headY - chestY,
    shoulderX,
    shoulderOffY: shoulderY - chestY,
    elbowOffX,
    elbowOffY: elbowY - shoulderY,
    hipX,
    hipOffY: hipJointY - hipsY,
    kneeOffY: kneeY - hipJointY,
    footOffY: footY - kneeY,
    profile,
  };
}

function instantiateRig(tpl: RiggedTemplate, isNpc: boolean): CharacterRigController {
  const root = new THREE.Group();
  const bones: THREE.Bone[] = Array.from({ length: 14 }, () => new THREE.Bone());

  bones[BONE.HIPS].position.set(0, tpl.hipsY, 0);
  bones[BONE.SPINE].position.set(0, tpl.spineOffY, 0);
  bones[BONE.CHEST].position.set(0, tpl.chestOffY, 0);
  bones[BONE.HEAD].position.set(0, tpl.headOffY, 0);

  bones[BONE.POS_UPPER_ARM].position.set(tpl.shoulderX, tpl.shoulderOffY, 0);
  bones[BONE.POS_LOWER_ARM].position.set(tpl.elbowOffX, tpl.elbowOffY, 0);
  bones[BONE.NEG_UPPER_ARM].position.set(-tpl.shoulderX, tpl.shoulderOffY, 0);
  bones[BONE.NEG_LOWER_ARM].position.set(-tpl.elbowOffX, tpl.elbowOffY, 0);

  bones[BONE.POS_UPPER_LEG].position.set(tpl.hipX, tpl.hipOffY, 0);
  bones[BONE.POS_LOWER_LEG].position.set(0, tpl.kneeOffY, 0);
  bones[BONE.POS_FOOT].position.set(0, tpl.footOffY, 0);

  bones[BONE.NEG_UPPER_LEG].position.set(-tpl.hipX, tpl.hipOffY, 0);
  bones[BONE.NEG_LOWER_LEG].position.set(0, tpl.kneeOffY, 0);
  bones[BONE.NEG_FOOT].position.set(0, tpl.footOffY, 0);

  bones[BONE.HIPS].add(bones[BONE.SPINE]);
  bones[BONE.SPINE].add(bones[BONE.CHEST]);
  bones[BONE.CHEST].add(bones[BONE.HEAD]);

  bones[BONE.CHEST].add(bones[BONE.POS_UPPER_ARM]);
  bones[BONE.POS_UPPER_ARM].add(bones[BONE.POS_LOWER_ARM]);
  bones[BONE.CHEST].add(bones[BONE.NEG_UPPER_ARM]);
  bones[BONE.NEG_UPPER_ARM].add(bones[BONE.NEG_LOWER_ARM]);

  bones[BONE.HIPS].add(bones[BONE.POS_UPPER_LEG]);
  bones[BONE.POS_UPPER_LEG].add(bones[BONE.POS_LOWER_LEG]);
  bones[BONE.POS_LOWER_LEG].add(bones[BONE.POS_FOOT]);

  bones[BONE.HIPS].add(bones[BONE.NEG_UPPER_LEG]);
  bones[BONE.NEG_UPPER_LEG].add(bones[BONE.NEG_LOWER_LEG]);
  bones[BONE.NEG_LOWER_LEG].add(bones[BONE.NEG_FOOT]);

  const skinned = new THREE.SkinnedMesh(tpl.geometry, tpl.material);
  skinned.castShadow = !isNpc;
  skinned.receiveShadow = !isNpc;
  skinned.frustumCulled = true;

  root.add(skinned);
  root.add(bones[BONE.HIPS]);
  // CRITICAL: update world matrices while bones are in exact anatomical rest pose before computing inverses!
  root.updateMatrixWorld(true);

  const skeleton = new THREE.Skeleton(bones);
  skinned.bind(skeleton, new THREE.Matrix4());

  const hips = bones[BONE.HIPS];
  const spine = bones[BONE.SPINE];
  const chest = bones[BONE.CHEST];
  const head = bones[BONE.HEAD];
  const posUArm = bones[BONE.POS_UPPER_ARM];
  const posLArm = bones[BONE.POS_LOWER_ARM];
  const negUArm = bones[BONE.NEG_UPPER_ARM];
  const negLArm = bones[BONE.NEG_LOWER_ARM];
  const posULeg = bones[BONE.POS_UPPER_LEG];
  const posLLeg = bones[BONE.POS_LOWER_LEG];
  const posFoot = bones[BONE.POS_FOOT];
  const negULeg = bones[BONE.NEG_UPPER_LEG];
  const negLLeg = bones[BONE.NEG_LOWER_LEG];
  const negFoot = bones[BONE.NEG_FOOT];

  const relaxZ = tpl.profile.armRelaxZ;
  const legAdductZ = tpl.profile.legAdductZ ?? 0;
  const legScale = tpl.profile.legSwingScale;
  const hasArms = tpl.profile.hasSeparateArms;

  const resetAllRotations = () => {
    hips.position.set(0, tpl.hipsY, 0);
    hips.rotation.set(0, 0, 0);
    spine.rotation.set(0, 0, 0);
    chest.rotation.set(0, 0, 0);
    head.rotation.set(0, 0, 0);
    posUArm.rotation.set(0, 0, -relaxZ);
    posLArm.rotation.set(0, 0, 0);
    negUArm.rotation.set(0, 0, relaxZ);
    negLArm.rotation.set(0, 0, 0);
    // Slight inward hip Z adduction straightens A-pose splayed legs into a natural stance!
    posULeg.rotation.set(0, 0, -legAdductZ);
    posLLeg.rotation.set(0, 0, legAdductZ * 0.62);
    posFoot.rotation.set(0, 0, 0);
    negULeg.rotation.set(0, 0, legAdductZ);
    negLLeg.rotation.set(0, 0, -legAdductZ * 0.62);
    negFoot.rotation.set(0, 0, 0);
  };
  resetAllRotations();

  return {
    root,
    updateAnimation: (elapsed, moveAmt, runBlend, gaitPhase, turnRate) => {
      const sinP = Math.sin(gaitPhase);
      const cosP = Math.cos(gaitPhase);
      const breath = Math.sin(elapsed * 1.9);

      // REAL natural human leg stride (straight parallel knees, no splayed A-pose legs!)
      const hipSwingAmp = THREE.MathUtils.lerp(0.42, 0.78, runBlend) * moveAmt * legScale;
      const pHipX = -sinP * hipSwingAmp;
      const nHipX = sinP * hipSwingAmp;

      const pKneeSwing = Math.max(0, cosP) * THREE.MathUtils.lerp(0.68, 1.24, runBlend) * moveAmt * legScale;
      const nKneeSwing = Math.max(0, -cosP) * THREE.MathUtils.lerp(0.68, 1.24, runBlend) * moveAmt * legScale;
      const pKneeStance = Math.max(0, -sinP) * 0.08 * moveAmt * legScale;
      const nKneeStance = Math.max(0, sinP) * 0.08 * moveAmt * legScale;

      posULeg.rotation.set(pHipX, 0, -legAdductZ);
      negULeg.rotation.set(nHipX, 0, legAdductZ);
      posLLeg.rotation.set(pKneeSwing + pKneeStance + 0.025 * (1 - moveAmt), 0, legAdductZ * 0.62);
      negLLeg.rotation.set(nKneeSwing + nKneeStance + 0.025 * (1 - moveAmt), 0, -legAdductZ * 0.62);
      posFoot.rotation.set(-(pHipX * 0.42 + pKneeSwing * 0.34), 0, 0);
      negFoot.rotation.set(-(nHipX * 0.42 + nKneeSwing * 0.34), 0, 0);

      // Grounded stride bob (subtle weight shift — planted foot stays steady on the road/sidewalk!)
      const walkBob = Math.abs(sinP) * THREE.MathUtils.lerp(0.02, 0.048, runBlend) * moveAmt * legScale;
      const idleBreathY = breath * 0.003 * (1 - moveAmt);
      hips.position.set(0, tpl.hipsY - walkBob + idleBreathY, 0);
      hips.rotation.set(
        0,
        sinP * THREE.MathUtils.lerp(0.065, 0.12, runBlend) * moveAmt * legScale,
        THREE.MathUtils.lerp(Math.sin(elapsed * 0.7) * 0.005, cosP * 0.02 * legScale, moveAmt),
      );

      // Counter-rotating torso & natural running lean
      spine.rotation.set(
        THREE.MathUtils.lerp(0.02, 0.16, runBlend) * moveAmt + breath * 0.012 * (1 - moveAmt),
        0,
        0,
      );
      chest.rotation.set(
        breath * 0.008 * (1 - moveAmt),
        -hips.rotation.y * 1.45,
        -turnRate * 0.055,
      );
      head.rotation.set(
        THREE.MathUtils.lerp(0.0, -0.09, runBlend) * moveAmt,
        Math.sin(elapsed * 0.55) * 0.075 * (1 - moveAmt) + turnRate * 0.14,
        0,
      );

      // Real opposite arm swing with natural elbow bend (never distorts tucked-arm coat models!)
      if (hasArms) {
        const armAmp = THREE.MathUtils.lerp(0.42, 0.88, runBlend) * moveAmt;
        const elbowBase = THREE.MathUtils.lerp(-0.14, -1.16, runBlend * moveAmt);
        posUArm.rotation.set(sinP * armAmp, 0, -relaxZ - 0.035 * moveAmt);
        negUArm.rotation.set(-sinP * armAmp, 0, relaxZ + 0.035 * moveAmt);
        posLArm.rotation.set(elbowBase + Math.min(0, sinP * 0.45) * moveAmt - 0.08 * (1 - moveAmt), 0, 0);
        negLArm.rotation.set(elbowBase + Math.min(0, -sinP * 0.45) * moveAmt - 0.08 * (1 - moveAmt), 0, 0);
      } else {
        posUArm.rotation.set(0, 0, 0);
        negUArm.rotation.set(0, 0, 0);
        posLArm.rotation.set(0, 0, 0);
        negLArm.rotation.set(0, 0, 0);
      }
    },
    updatePose: (pose, elapsed, steerInput) => {
      const breath = Math.sin(elapsed * 1.85);
      resetAllRotations();

      if (pose === 'stand') {
        hips.position.y = tpl.hipsY + breath * 0.004;
        spine.rotation.x = breath * 0.012;
        head.rotation.y = Math.sin(elapsed * 0.55) * 0.06;
        if (hasArms) {
          posLArm.rotation.x = -0.08;
          negLArm.rotation.x = -0.08;
        }
        return;
      }

      if (pose === 'work') {
        const beat = Math.sin(elapsed * 5.2);
        const beat2 = Math.cos(elapsed * 5.2);
        const slow = Math.sin(elapsed * 1.9);
        hips.position.y = tpl.hipsY - 0.02 + Math.abs(beat) * 0.012;
        hips.rotation.y = slow * 0.12;
        spine.rotation.set(0.18 + Math.abs(beat) * 0.06, beat * 0.14, 0);
        head.rotation.set(0.18, -beat * 0.08, 0);
        posULeg.rotation.set(-0.14 * legScale, 0, 0);
        negULeg.rotation.set(0.1 * legScale, 0, 0);
        posLLeg.rotation.set(0.24 * legScale, 0, 0);
        negLLeg.rotation.set(0.14 * legScale, 0, 0);
        if (hasArms) {
          posUArm.rotation.set(-0.92 + beat * 0.36, 0, -relaxZ - 0.06);
          negUArm.rotation.set(-0.86 - beat2 * 0.32, 0, relaxZ + 0.06);
          posLArm.rotation.set(-1.05 + beat * 0.24, 0, 0);
          negLArm.rotation.set(-0.98 - beat2 * 0.22, 0, 0);
        }
        return;
      }

      if (pose === 'lie') {
        hips.position.set(0, 0.15, -0.02);
        hips.rotation.set(-Math.PI * 0.5, 0, 0);
        spine.rotation.x = breath * 0.012;
        head.rotation.set(0.16, Math.sin(elapsed * 0.35) * 0.08, 0);
        posLLeg.rotation.x = 0.12;
        negLLeg.rotation.x = 0.08;
        if (hasArms) {
          posUArm.rotation.set(-0.16, 0, -relaxZ * 0.6);
          negUArm.rotation.set(-0.2, 0, relaxZ * 0.6);
          posLArm.rotation.x = -0.65;
          negLArm.rotation.x = -0.7;
        }
        return;
      }

      // Seated poses: bike, tractor, car, rickshaw, sit
      // Hips stay near 0.06..0.08 relative to seatOffset so rider butt sits FLUSH on saddle/seat (never sunk in!)
      const isBike = pose === 'bike';
      const isTractor = pose === 'tractor';
      const isCar = pose === 'car';
      const isRickshaw = pose === 'rickshaw';
      const isSit = pose === 'sit';

      hips.position.set(0, isBike ? 0.08 : 0.06, 0);
      spine.rotation.x = isBike ? 0.24 : isTractor ? 0.06 : isRickshaw ? 0.1 : isCar ? -0.06 : 0.04 + breath * 0.01;
      chest.rotation.set(0, isSit ? Math.sin(elapsed * 0.45) * 0.04 : steerInput * 0.1, isBike ? steerInput * 0.08 : 0);
      head.rotation.set(isBike ? -0.18 : 0.04, isSit ? Math.sin(elapsed * 0.55) * 0.16 : steerInput * 0.2, 0);

      // Straddle tank naturally on bike, upright compact knees on tractor/rickshaw/car/sit
      const legSpread = isBike ? 0.24 : isTractor ? 0.16 : isRickshaw ? 0.14 : 0.08;
      const hipBend = isBike ? -1.04 : isCar ? -1.44 : isTractor ? -1.38 : -1.36;
      const kneeBend = isBike ? 1.32 : isCar ? 1.24 : isTractor ? 1.34 : 1.32;
      posULeg.rotation.set(hipBend, 0, legSpread);
      negULeg.rotation.set(hipBend, 0, -legSpread);
      posLLeg.rotation.set(kneeBend, 0, 0);
      negLLeg.rotation.set(kneeBend, 0, 0);
      posFoot.rotation.set(isBike ? -0.24 : -0.12, 0, 0);
      negFoot.rotation.set(isBike ? -0.24 : -0.12, 0, 0);

      if (hasArms) {
        if (isSit) {
          posUArm.rotation.set(-0.48, 0, -relaxZ * 0.7);
          negUArm.rotation.set(-0.48, 0, relaxZ * 0.7);
          posLArm.rotation.set(-0.7, 0, 0);
          negLArm.rotation.set(-0.7, 0, 0);
        } else {
          // Reach cleanly forward to hold handlebar grips / steering wheel rim
          const reach = isBike ? -1.2 : isRickshaw ? -1.1 : isTractor ? -1.02 : -0.96;
          const elbow = isBike ? -0.34 : isRickshaw ? -0.44 : isTractor ? -0.48 : -0.58;
          const gripZ = isBike ? 0.14 : isTractor ? -0.05 : 0.02;
          posUArm.rotation.set(reach + steerInput * 0.1, 0, -relaxZ * 0.4 + gripZ);
          negUArm.rotation.set(reach - steerInput * 0.1, 0, relaxZ * 0.4 - gripZ);
          posLArm.rotation.set(elbow, 0, 0);
          negLArm.rotation.set(elbow, 0, 0);
        }
      }
    },
  };
}

async function fetchRiggedTemplate(filename: string, role: CharacterRole): Promise<RiggedTemplate | null> {
  try {
    const res = await fetch(encodeModelUrl(filename));
    if (!res.ok) return null;
    const ctype = (res.headers.get('content-type') || '').toLowerCase();
    if (ctype.includes('text/html')) return null;

    const buf = await res.arrayBuffer();
    if (buf.byteLength < 12) return null;
    if (new DataView(buf).getUint32(0, true) !== 0x46546c67) return null;

    return await new Promise<RiggedTemplate | null>((resolve) => {
      gltfLoader.parse(
        buf,
        '',
        (gltf) => resolve(buildAutoRiggedTemplate(gltf.scene, filename, role)),
        () => resolve(null),
      );
    });
  } catch {
    return null;
  }
}

function getCachedRiggedTemplate(filename: string, role: CharacterRole): Promise<RiggedTemplate | null> {
  const key = `${filename}::${role}`;
  let p = riggedTemplateCache.get(key);
  if (!p) {
    p = fetchRiggedTemplate(filename, role);
    riggedTemplateCache.set(key, p);
  }
  return p;
}

/**
 * Loads, auto-rigs into a real 14-bone humanoid skeleton, and mounts a matching character GLB!
 * Keeps `castShadow = false` on NPCs for buttery smooth mobile FPS.
 */
export function tryMountCharacterGlb(
  targetPivot: THREE.Group,
  role: CharacterRole,
  scope: CharacterScope,
  variantSeed: number,
  isNpc: boolean,
  onMounted: (rig: CharacterRigController) => void,
  onFailed?: () => void,
): void {
  void (async () => {
    try {
      const pools = await resolveCharacterPools();
      let list: string[] = [];
      if (role === 'hero') list = pools.hero;
      else if (role === 'doctor') list = pools.doctor;
      else if (role === 'molvi') list = pools.molvi;
      else if (role === 'woman') {
        list = scope === 'city' ? pools.cityWoman : scope === 'village' ? pools.villageWoman : pools.woman;
      } else {
        list = scope === 'city' ? pools.cityMan : scope === 'village' ? pools.villageMan : pools.man;
      }

      if (!list || list.length === 0) {
        onFailed?.();
        return;
      }

      const idx = Math.abs(Math.floor(variantSeed)) % list.length;
      const filename = list[idx];
      const tpl = await getCachedRiggedTemplate(filename, role);
      if (!tpl) {
        onFailed?.();
        return;
      }

      const rig = instantiateRig(tpl, isNpc);
      targetPivot.clear();
      targetPivot.add(rig.root);
      targetPivot.visible = true;
      targetPivot.userData.glbRole = role;
      targetPivot.userData.glbFilename = filename;
      onMounted(rig);
    } catch {
      onFailed?.();
    }
  })();
}
