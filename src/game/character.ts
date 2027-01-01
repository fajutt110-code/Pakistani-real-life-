import * as THREE from 'three';
import { OutfitPreset, OUTFIT_PRESETS } from './types';
import { TextureBundle } from './textures';
import { CharacterRigController, CharacterRole, CharacterScope, tryMountCharacterGlb } from './characterLoader';

export type CharacterPose = 'stand' | 'bike' | 'tractor' | 'rickshaw' | 'car' | 'sit' | 'lie' | 'work';

export type HairStyleId = 'classic' | 'short' | 'trimmed' | 'fade';

export interface HumanCharacter {
  root: THREE.Group;
  setOutfit: (preset: OutfitPreset) => void;
  setHairStyle: (style: HairStyleId) => void;
  updatePose: (
    pose: CharacterPose,
    delta: number,
    elapsed: number,
    steerInput?: number,
  ) => void;
  updateAnimation: (
    delta: number,
    elapsed: number,
    speedNorm: number, // 0 = idle, 0..0.55 = walk, 0.55..1 = run
    turnRate: number,
  ) => void;
  dispose: () => void;
}

interface CharacterOptions {
  textures: TextureBundle;
  outfit?: OutfitPreset;
  skinTint?: number;
  hairTint?: number;
  hasBeard?: boolean;
  isNpc?: boolean;
  scale?: number;
  casualTrousers?: boolean;
  role?: CharacterRole;
  scope?: CharacterScope;
  variantSeed?: number;
}

/**
 * Helper to loft a sculpted elliptical anatomical profile along Y.
 * Gives smooth organic human torsos, kameez tunics, thighs, calves, and arms
 * without looking like primitive cylinders or capsules.
 */
function createLoftedLimb(
  sections: Array<{ y: number; rx: number; rz: number; ox?: number; oz?: number }>,
  radialSegments = 18,
): THREE.BufferGeometry {
  const rings = sections.length;
  const cols = radialSegments + 1;
  const positions = new Float32Array(rings * cols * 3);
  const uvs = new Float32Array(rings * cols * 2);
  const indices: number[] = [];

  const minY = sections[0].y;
  const maxY = sections[rings - 1].y;
  const spanY = Math.max(0.0001, maxY - minY);

  for (let r = 0; r < rings; r++) {
    const s = sections[r];
    const ox = s.ox ?? 0;
    const oz = s.oz ?? 0;
    const v = (s.y - minY) / spanY;
    for (let c = 0; c <= radialSegments; c++) {
      const u = c / radialSegments;
      const theta = u * Math.PI * 2;
      const x = ox + Math.sin(theta) * s.rx;
      const z = oz + Math.cos(theta) * s.rz;
      const idx = (r * cols + c) * 3;
      positions[idx] = x;
      positions[idx + 1] = s.y;
      positions[idx + 2] = z;

      const uvIdx = (r * cols + c) * 2;
      uvs[uvIdx] = u;
      uvs[uvIdx + 1] = v;
    }
  }

  for (let r = 0; r < rings - 1; r++) {
    for (let c = 0; c < radialSegments; c++) {
      const a = r * cols + c;
      const b = a + cols;
      const d = b + 1;
      const e = a + 1;
      indices.push(a, e, b);
      indices.push(e, d, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds an articulated anatomical hand with sculpted palm and 5 distinct fingers.
 */
function buildHandGroup(
  side: 1 | -1, // 1 = right (+X), -1 = left (-X)
  skinMat: THREE.Material,
  geosToDispose: THREE.BufferGeometry[],
  detailed: boolean,
): THREE.Group {
  const hand = new THREE.Group();

  // Wrist joint pad
  const wristGeo = createLoftedLimb(
    [
      { y: 0.0, rx: 0.025, rz: 0.019 },
      { y: -0.025, rx: 0.032, rz: 0.016 },
      { y: -0.068, rx: 0.037, rz: 0.014, oz: 0.002 },
      { y: -0.088, rx: 0.034, rz: 0.011, oz: 0.004 },
    ],
    detailed ? 12 : 8,
  );
  geosToDispose.push(wristGeo);
  const palm = new THREE.Mesh(wristGeo, skinMat);
  palm.castShadow = true;
  hand.add(palm);

  // Rotate palm so fingers curl gently inward toward thigh
  const fingerSpecs = [
    { name: 'index', x: side * 0.024, y: -0.082, z: 0.007, len: 0.064, rad: 0.0076, spread: side * 0.06 },
    { name: 'middle', x: side * 0.008, y: -0.085, z: 0.006, len: 0.072, rad: 0.0078, spread: side * 0.01 },
    { name: 'ring', x: side * -0.009, y: -0.083, z: 0.004, len: 0.066, rad: 0.0072, spread: side * -0.03 },
    { name: 'pinky', x: side * -0.024, y: -0.078, z: 0.001, len: 0.052, rad: 0.0062, spread: side * -0.08 },
  ];

  const fingerSegs = detailed ? 8 : 6;
  for (const f of fingerSpecs) {
    const fBase = new THREE.Group();
    fBase.position.set(f.x, f.y, f.z);
    fBase.rotation.z = f.spread;
    fBase.rotation.x = 0.16;

    const proxLen = f.len * 0.56;
    const distLen = f.len * 0.44;
    const pGeo = new THREE.CylinderGeometry(f.rad * 0.88, f.rad, proxLen, fingerSegs);
    pGeo.translate(0, -proxLen * 0.5, 0);
    geosToDispose.push(pGeo);
    const prox = new THREE.Mesh(pGeo, skinMat);
    prox.castShadow = true;
    fBase.add(prox);

    const dJoint = new THREE.Group();
    dJoint.position.set(0, -proxLen, 0);
    dJoint.rotation.x = 0.24;
    const dGeo = new THREE.CylinderGeometry(f.rad * 0.62, f.rad * 0.84, distLen, fingerSegs);
    dGeo.translate(0, -distLen * 0.5, 0);
    geosToDispose.push(dGeo);
    const dist = new THREE.Mesh(dGeo, skinMat);
    dist.castShadow = true;
    dJoint.add(dist);

    const tipGeo = new THREE.SphereGeometry(f.rad * 0.62, fingerSegs, 6);
    geosToDispose.push(tipGeo);
    const tip = new THREE.Mesh(tipGeo, skinMat);
    tip.position.y = -distLen;
    dJoint.add(tip);

    fBase.add(dJoint);
    hand.add(fBase);
  }

  // Sculpted thumb with natural opposition
  const thumbPadGeo = new THREE.SphereGeometry(0.015, 8, 8);
  thumbPadGeo.scale(0.85, 1.35, 0.72);
  geosToDispose.push(thumbPadGeo);
  const thumbPad = new THREE.Mesh(thumbPadGeo, skinMat);
  thumbPad.position.set(side * 0.029, -0.042, 0.012);
  hand.add(thumbPad);

  const thumbBase = new THREE.Group();
  thumbBase.position.set(side * 0.032, -0.045, 0.014);
  thumbBase.rotation.set(0.32, side * -0.45, side * -0.42);

  const t1Geo = new THREE.CylinderGeometry(0.0085, 0.0102, 0.034, fingerSegs);
  t1Geo.translate(0, -0.017, 0);
  geosToDispose.push(t1Geo);
  const t1 = new THREE.Mesh(t1Geo, skinMat);
  thumbBase.add(t1);

  const t2Joint = new THREE.Group();
  t2Joint.position.set(0, -0.033, 0);
  t2Joint.rotation.x = 0.25;
  const t2Geo = new THREE.CylinderGeometry(0.0068, 0.0084, 0.028, fingerSegs);
  t2Geo.translate(0, -0.014, 0);
  geosToDispose.push(t2Geo);
  const t2 = new THREE.Mesh(t2Geo, skinMat);
  t2Joint.add(t2);

  const tTipGeo = new THREE.SphereGeometry(0.0068, fingerSegs, 6);
  geosToDispose.push(tTipGeo);
  const tTip = new THREE.Mesh(tTipGeo, skinMat);
  tTip.position.y = -0.028;
  t2Joint.add(tTip);

  thumbBase.add(t2Joint);
  hand.add(thumbBase);

  return hand;
}

/**
 * Builds realistic sculpted human head with nose, brow ridge, cheekbones,
 * jaw, ears, detailed eyes with blinking lids, groomed beard & layered wavy hair.
 */
function buildSculptedHead(
  skinMat: THREE.Material,
  hairMat: THREE.Material,
  beardMat: THREE.Material,
  hasBeard: boolean,
  detailed: boolean,
  geos: THREE.BufferGeometry[],
  mats: THREE.Material[],
): { group: THREE.Group; eyelids: THREE.Mesh[]; hairGroup: THREE.Group; beardGroup: THREE.Group } {
  const head = new THREE.Group();
  const hairGroup = new THREE.Group();
  const beardGroup = new THREE.Group();

  // Anatomically shaped skull / jaw lofted profile
  const headGeo = createLoftedLimb(
    [
      { y: 0.0, rx: 0.034, rz: 0.04, oz: 0.018 }, // chin tip
      { y: 0.02, rx: 0.056, rz: 0.068, oz: 0.015 }, // jawline
      { y: 0.05, rx: 0.072, rz: 0.088, oz: 0.01 }, // cheeks / lower face
      { y: 0.09, rx: 0.078, rz: 0.098, oz: 0.002 }, // cheekbones / nose base
      { y: 0.132, rx: 0.081, rz: 0.102, oz: -0.004 }, // brow / temples
      { y: 0.175, rx: 0.08, rz: 0.099, oz: -0.01 }, // forehead
      { y: 0.21, rx: 0.064, rz: 0.082, oz: -0.012 }, // upper cranium
      { y: 0.228, rx: 0.036, rz: 0.048, oz: -0.01 }, // crown
      { y: 0.236, rx: 0.006, rz: 0.008, oz: -0.01 }, // apex
    ],
    detailed ? 26 : 16,
  );
  geos.push(headGeo);
  const cranium = new THREE.Mesh(headGeo, skinMat);
  cranium.castShadow = true;
  cranium.receiveShadow = true;
  head.add(cranium);

  // Subtle brow ridge overhang for realistic light/shadow under eyebrows
  const browGeo = new THREE.SphereGeometry(0.055, detailed ? 14 : 10, 8);
  browGeo.scale(1.18, 0.26, 0.42);
  geos.push(browGeo);
  const browRidge = new THREE.Mesh(browGeo, skinMat);
  browRidge.position.set(0, 0.131, 0.08);
  head.add(browRidge);

  // Sculpted subtle cheekbones for natural facial depth under sunlight
  for (const s of [-1, 1]) {
    const cheekGeo = new THREE.SphereGeometry(0.032, detailed ? 12 : 8, 8);
    cheekGeo.scale(1.12, 0.72, 0.85);
    geos.push(cheekGeo);
    const cheek = new THREE.Mesh(cheekGeo, skinMat);
    cheek.position.set(s * 0.044, 0.088, 0.068);
    head.add(cheek);
  }

  // Sculpted nose bridge + tip + nostrils
  const bridgeGeo = new THREE.CylinderGeometry(0.0068, 0.0115, 0.048, 12);
  geos.push(bridgeGeo);
  const noseBridge = new THREE.Mesh(bridgeGeo, skinMat);
  noseBridge.position.set(0, 0.104, 0.097);
  noseBridge.rotation.x = -0.24;
  noseBridge.castShadow = true;
  head.add(noseBridge);

  const tipGeo = new THREE.SphereGeometry(0.012, 12, 10);
  tipGeo.scale(1.06, 0.84, 1.04);
  geos.push(tipGeo);
  const noseTip = new THREE.Mesh(tipGeo, skinMat);
  noseTip.position.set(0, 0.08, 0.109);
  head.add(noseTip);

  for (const s of [-1, 1]) {
    const alaGeo = new THREE.SphereGeometry(0.0072, 8, 6);
    geos.push(alaGeo);
    const ala = new THREE.Mesh(alaGeo, skinMat);
    ala.position.set(s * 0.011, 0.078, 0.099);
    head.add(ala);
  }

  // Contoured natural warm South Asian lips + soft philtrum shadow line
  const lipMat = new THREE.MeshStandardMaterial({
    color: 0x995d50,
    roughness: 0.48,
    metalness: 0.0,
  });
  mats.push(lipMat);
  const upperLipGeo = new THREE.SphereGeometry(0.0245, 14, 8);
  upperLipGeo.scale(1.18, 0.25, 0.48);
  geos.push(upperLipGeo);
  const upperLip = new THREE.Mesh(upperLipGeo, lipMat);
  upperLip.position.set(0, 0.0565, 0.0915);
  head.add(upperLip);

  const lowerLipGeo = new THREE.SphereGeometry(0.0225, 14, 8);
  lowerLipGeo.scale(1.12, 0.31, 0.47);
  geos.push(lowerLipGeo);
  const lowerLip = new THREE.Mesh(lowerLipGeo, lipMat);
  lowerLip.position.set(0, 0.048, 0.0895);
  head.add(lowerLip);

  // Realistic Eyes (sclera + dark iris + pupil + cornea highlight + eyelids)
  const scleraMat = new THREE.MeshStandardMaterial({
    color: 0xe6dfd6,
    roughness: 0.2,
    metalness: 0.0,
  });
  const irisMat = new THREE.MeshPhysicalMaterial({
    color: 0x2c1b12,
    roughness: 0.06,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x090706 });
  mats.push(scleraMat, irisMat, pupilMat);

  const eyelids: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(s * 0.029, 0.118, 0.086);

    const ballGeo = new THREE.SphereGeometry(0.0115, 12, 10);
    geos.push(ballGeo);
    const ball = new THREE.Mesh(ballGeo, scleraMat);
    ball.scale.set(1.08, 0.88, 0.85);
    eyeGroup.add(ball);

    const irisGeo = new THREE.CircleGeometry(0.0062, 12);
    geos.push(irisGeo);
    const iris = new THREE.Mesh(irisGeo, irisMat);
    iris.position.set(0, 0, 0.0099);
    eyeGroup.add(iris);

    const pupilGeo = new THREE.CircleGeometry(0.0029, 10);
    geos.push(pupilGeo);
    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.position.set(0, 0, 0.0102);
    eyeGroup.add(pupil);

    // Upper eyelid (animates closed during blinks)
    const lidGeo = new THREE.SphereGeometry(0.0126, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.54);
    geos.push(lidGeo);
    const lid = new THREE.Mesh(lidGeo, skinMat);
    lid.scale.set(1.12, 0.92, 0.92);
    lid.rotation.x = -0.35; // resting open position
    eyeGroup.add(lid);
    eyelids.push(lid);

    // Arched natural eyebrows
    const browCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * -0.015, 0.014, 0.011),
      new THREE.Vector3(0, 0.019, 0.014),
      new THREE.Vector3(s * 0.017, 0.014, 0.008),
    ]);
    const ebGeo = new THREE.TubeGeometry(browCurve, 8, 0.0032, 6, false);
    geos.push(ebGeo);
    const eyebrow = new THREE.Mesh(ebGeo, hairMat);
    eyeGroup.add(eyebrow);

    head.add(eyeGroup);
  }

  // Sculpted ears
  for (const s of [-1, 1]) {
    const earGeo = new THREE.TorusGeometry(0.018, 0.006, 8, 12, Math.PI * 1.35);
    geos.push(earGeo);
    const earOuter = new THREE.Mesh(earGeo, skinMat);
    earOuter.position.set(s * 0.079, 0.104, -0.006);
    earOuter.rotation.set(0.2, s * 1.32, s * -0.35);
    head.add(earOuter);

    const earInnerGeo = new THREE.SphereGeometry(0.014, 8, 8);
    earInnerGeo.scale(0.35, 1.35, 0.78);
    geos.push(earInnerGeo);
    const earInner = new THREE.Mesh(earInnerGeo, skinMat);
    earInner.position.set(s * 0.078, 0.102, -0.004);
    earInner.rotation.y = s * -0.22;
    head.add(earInner);
  }

  // Groomed Pakistani beard & mustache (subtle contoured shell hugging jaw)
  if (hasBeard) {
    const beardGeo = createLoftedLimb(
      [
        { y: 0.001, rx: 0.036, rz: 0.043, oz: 0.019 },
        { y: 0.018, rx: 0.059, rz: 0.071, oz: 0.015 },
        { y: 0.042, rx: 0.071, rz: 0.082, oz: 0.009 },
      ],
      detailed ? 20 : 12,
    );
    geos.push(beardGeo);
    const beard = new THREE.Mesh(beardGeo, beardMat);
    beard.castShadow = false;
    head.add(beardGroup);
    beardGroup.add(beard);

    // Mustache
    const musCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.029, 0.061, 0.088),
      new THREE.Vector3(-0.011, 0.068, 0.097),
      new THREE.Vector3(0.0, 0.065, 0.099),
      new THREE.Vector3(0.011, 0.068, 0.097),
      new THREE.Vector3(0.029, 0.061, 0.088),
    ]);
    const musGeo = new THREE.TubeGeometry(musCurve, 12, 0.0048, 6, false);
    geos.push(musGeo);
    const mustache = new THREE.Mesh(musGeo, beardMat);
    beardGroup.add(mustache);

    // Chin hair blend / soul patch
    const chinGeo = new THREE.SphereGeometry(0.022, 10, 8);
    chinGeo.scale(1.1, 0.65, 0.72);
    geos.push(chinGeo);
    const chinHair = new THREE.Mesh(chinGeo, beardMat);
    chinHair.position.set(0, 0.026, 0.077);
    beardGroup.add(chinHair);

    // Sideburns connecting beard to hair
    for (const s of [-1, 1]) {
      const sbGeo = new THREE.BoxGeometry(0.012, 0.068, 0.028);
      geos.push(sbGeo);
      const sb = new THREE.Mesh(sbGeo, beardMat);
      sb.position.set(s * 0.073, 0.088, 0.016);
      sb.rotation.x = 0.14;
      beardGroup.add(sb);
    }
  }

  // Layered dark wavy South Asian hair
  const hairCapGeo = new THREE.SphereGeometry(0.088, detailed ? 22 : 14, 16, 0, Math.PI * 2, 0, Math.PI * 0.62);
  hairCapGeo.scale(0.96, 1.06, 1.15);
  geos.push(hairCapGeo);
  const hairCap = new THREE.Mesh(hairCapGeo, hairMat);
  hairCap.position.set(0, 0.148, -0.012);
  hairCap.rotation.x = -0.22;
  hairCap.castShadow = true;
  hairGroup.add(hairCap);

  // Tapered sculpted volume locks swept slightly back and across forehead
  const lockCount = detailed ? 9 : 4;
  for (let i = 0; i < lockCount; i++) {
    const t = lockCount > 1 ? i / (lockCount - 1) - 0.5 : 0;
    const lockCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(t * 0.095, 0.175 + Math.abs(t) * -0.014, 0.084 - Math.abs(t) * 0.028),
      new THREE.Vector3(t * 0.088 + 0.008, 0.222, 0.032 - Math.abs(t) * 0.018),
      new THREE.Vector3(t * 0.075 + 0.005, 0.226, -0.048),
      new THREE.Vector3(t * 0.068, 0.155, -0.104),
    ]);
    const lockGeo = new THREE.TubeGeometry(lockCurve, 12, 0.017 - Math.abs(t) * 0.004, 7, false);
    geos.push(lockGeo);
    const lock = new THREE.Mesh(lockGeo, hairMat);
    lock.castShadow = true;
    hairGroup.add(lock);
  }

  // Back nape hair taper
  const napeGeo = new THREE.CylinderGeometry(0.068, 0.056, 0.078, 14);
  napeGeo.scale(1.0, 1.0, 0.85);
  geos.push(napeGeo);
  const nape = new THREE.Mesh(napeGeo, hairMat);
  nape.position.set(0, 0.115, -0.055);
  nape.rotation.x = 0.22;
  hairGroup.add(nape);

  head.add(hairGroup);

  return { group: head, eyelids, hairGroup, beardGroup };
}

/**
 * Builds a traditional Pakistani Peshawari leather chappal + grounded bare foot.
 */
function buildPeshawariFoot(
  side: 1 | -1,
  skinMat: THREE.Material,
  leatherMat: THREE.Material,
  brassMat: THREE.Material,
  geos: THREE.BufferGeometry[],
): THREE.Group {
  const foot = new THREE.Group();

  // Contoured leather sole resting EXACTLY at y = 0.0
  const soleShape = new THREE.Shape();
  soleShape.moveTo(-0.04, -0.075);
  soleShape.quadraticCurveTo(-0.048, 0.02, -0.044, 0.115);
  soleShape.quadraticCurveTo(-0.036, 0.165, 0.0, 0.172);
  soleShape.quadraticCurveTo(0.044, 0.162, 0.048, 0.105);
  soleShape.quadraticCurveTo(0.046, 0.01, 0.038, -0.075);
  soleShape.quadraticCurveTo(0.0, -0.092, -0.04, -0.075);

  const soleGeo = new THREE.ExtrudeGeometry(soleShape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.003,
    bevelSegments: 2,
  });
  soleGeo.rotateX(Math.PI * 0.5);
  soleGeo.translate(0, 0.019, 0);
  geos.push(soleGeo);
  const sole = new THREE.Mesh(soleGeo, leatherMat);
  sole.castShadow = true;
  sole.receiveShadow = true;
  foot.add(sole);

  // Inner sculpted foot
  const footGeo = createLoftedLimb(
    [
      { y: 0.018, rx: 0.036, rz: 0.09, oz: 0.038 },
      { y: 0.042, rx: 0.039, rz: 0.098, oz: 0.032 },
      { y: 0.068, rx: 0.035, rz: 0.068, oz: 0.002 },
      { y: 0.088, rx: 0.036, rz: 0.042, oz: -0.01 },
    ],
    14,
  );
  geos.push(footGeo);
  const instep = new THREE.Mesh(footGeo, skinMat);
  instep.castShadow = true;
  foot.add(instep);

  // Peshawari crossed leather straps + toe ring band
  const strap1Geo = new THREE.BoxGeometry(0.082, 0.018, 0.022);
  geos.push(strap1Geo);
  const strap1 = new THREE.Mesh(strap1Geo, leatherMat);
  strap1.position.set(0, 0.045, 0.098);
  strap1.rotation.y = side * 0.42;
  foot.add(strap1);

  const strap2 = new THREE.Mesh(strap1Geo, leatherMat);
  strap2.position.set(0, 0.048, 0.092);
  strap2.rotation.y = side * -0.42;
  foot.add(strap2);

  // Heel strap & buckle
  const heelStrapGeo = new THREE.TorusGeometry(0.041, 0.008, 6, 14, Math.PI * 1.15);
  geos.push(heelStrapGeo);
  const heelStrap = new THREE.Mesh(heelStrapGeo, leatherMat);
  heelStrap.position.set(0, 0.056, -0.022);
  heelStrap.rotation.x = Math.PI * 0.5;
  heelStrap.rotation.z = Math.PI * 0.92;
  foot.add(heelStrap);

  const buckleGeo = new THREE.BoxGeometry(0.008, 0.016, 0.016);
  geos.push(buckleGeo);
  const buckle = new THREE.Mesh(buckleGeo, brassMat);
  buckle.position.set(side * 0.041, 0.056, -0.016);
  foot.add(buckle);

  return foot;
}

export function createPakistaniCharacter(options: CharacterOptions): HumanCharacter {
  const {
    textures,
    outfit = OUTFIT_PRESETS[0],
    skinTint = 0xffffff,
    hairTint = 0xffffff,
    hasBeard = true,
    isNpc = false,
    scale = 1.0,
    casualTrousers = false,
    role,
    scope = 'any',
    variantSeed = 0,
  } = options;
  const resolvedRole: CharacterRole = role ?? (isNpc ? 'man' : 'hero');

  const detailed = !isNpc;
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const root = new THREE.Group();
  root.scale.setScalar(scale);

  // Ground contact shadow decal (sits flush at y=0.015 so zero floating illusion)
  const contactGeo = new THREE.PlaneGeometry(0.76, 0.54);
  contactGeo.rotateX(-Math.PI * 0.5);
  geos.push(contactGeo);
  const contactMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    depthWrite: false,
    opacity: 0.28,
  });
  mats.push(contactMat);
  const contactShadow = new THREE.Mesh(contactGeo, contactMat);
  contactShadow.position.y = 0.018;
  root.add(contactShadow);

  // Materials
  const skinMat = new THREE.MeshStandardMaterial({
    map: textures.skinMap,
    color: skinTint,
    roughness: 0.62,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    map: textures.hairMap,
    color: hairTint,
    roughness: 0.58,
    metalness: 0.05,
  });
  const beardMat = new THREE.MeshStandardMaterial({
    map: textures.hairMap,
    color: new THREE.Color(hairTint).multiplyScalar(0.88),
    roughness: 0.72,
    metalness: 0.02,
  });
  const kameezMat = new THREE.MeshPhysicalMaterial({
    color: outfit.kameez,
    bumpMap: textures.cottonFabricBump,
    bumpScale: 0.008,
    roughness: 0.88,
    metalness: 0.0,
    sheen: 0.32,
    sheenRoughness: 0.76,
    sheenColor: new THREE.Color('#f4efe4'),
  });
  const shalwarMat = new THREE.MeshPhysicalMaterial({
    color: outfit.shalwar,
    bumpMap: textures.cottonFabricBump,
    bumpScale: 0.008,
    roughness: 0.9,
    metalness: 0.0,
    sheen: 0.28,
    sheenRoughness: 0.8,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: outfit.trim,
    roughness: 0.86,
  });
  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x3b2416,
    roughness: 0.56,
    metalness: 0.06,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xc29e52,
    roughness: 0.32,
    metalness: 0.85,
  });
  const buttonMat = new THREE.MeshStandardMaterial({
    color: 0x2a241f,
    roughness: 0.35,
    metalness: 0.12,
  });
  mats.push(skinMat, hairMat, beardMat, kameezMat, shalwarMat, trimMat, leatherMat, brassMat, buttonMat);

  // Pelvis root positioned at realistic hip height (0.94m)
  const HIP_Y = 0.94;
  const pelvis = new THREE.Group();
  pelvis.position.set(0, HIP_Y, 0);
  root.add(pelvis);

  // Spine / Upper Body
  const spine = new THREE.Group();
  spine.position.set(0, 0.06, 0);
  pelvis.add(spine);

  // Tailored upper torso / kameez chest
  const torsoGeo = createLoftedLimb(
    [
      { y: -0.06, rx: 0.165, rz: 0.105 }, // hips / waist transition
      { y: 0.06, rx: 0.158, rz: 0.102, oz: 0.004 }, // lower waist
      { y: 0.2, rx: 0.172, rz: 0.114, oz: 0.008 }, // ribs
      { y: 0.34, rx: 0.205, rz: 0.122, oz: 0.006 }, // chest
      { y: 0.44, rx: 0.222, rz: 0.112, oz: -0.002 }, // broad shoulders
      { y: 0.485, rx: 0.185, rz: 0.092, oz: -0.004 }, // trapezius slope
      { y: 0.505, rx: 0.072, rz: 0.068, oz: -0.002 }, // neck opening
    ],
    detailed ? 22 : 14,
  );
  geos.push(torsoGeo);
  const torsoMesh = new THREE.Mesh(torsoGeo, kameezMat);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  spine.add(torsoMesh);

  // Ban (Mandarin) collar + button placket + chest pocket for authentic Shalwar Kameez
  if (!casualTrousers) {
    const collarGeo = new THREE.CylinderGeometry(0.073, 0.079, 0.036, 18, 1, true, 0.14, Math.PI * 1.91);
    geos.push(collarGeo);
    const collar = new THREE.Mesh(collarGeo, trimMat);
    collar.position.set(0, 0.508, -0.002);
    collar.rotation.y = Math.PI;
    collar.material.side = THREE.DoubleSide;
    spine.add(collar);

    // Chest placket strip
    const placketGeo = new THREE.BoxGeometry(0.034, 0.24, 0.014);
    geos.push(placketGeo);
    const placket = new THREE.Mesh(placketGeo, trimMat);
    placket.position.set(0, 0.365, 0.121);
    placket.rotation.x = -0.04;
    spine.add(placket);

    // 4 small buttons
    const btnGeo = new THREE.CylinderGeometry(0.0052, 0.0052, 0.005, 8);
    btnGeo.rotateX(Math.PI * 0.5);
    geos.push(btnGeo);
    for (let i = 0; i < 4; i++) {
      const btn = new THREE.Mesh(btnGeo, buttonMat);
      btn.position.set(0, 0.45 - i * 0.052, 0.129);
      spine.add(btn);
    }

    // Left chest pocket
    const pocketGeo = new THREE.BoxGeometry(0.068, 0.078, 0.009);
    geos.push(pocketGeo);
    const pocket = new THREE.Mesh(pocketGeo, trimMat);
    pocket.position.set(0.088, 0.345, 0.118);
    pocket.rotation.y = 0.26;
    spine.add(pocket);
  }

  // Kameez lower skirt panels (front & back sway dynamically with legs!)
  let frontSkirtPivot: THREE.Group | null = null;
  let backSkirtPivot: THREE.Group | null = null;
  if (!casualTrousers) {
    const buildSkirtPanel = (signZ: 1 | -1) => {
      const pivot = new THREE.Group();
      pivot.position.set(0, 0.03, signZ * 0.004);
      const panelGeo = new THREE.CylinderGeometry(
        0.168,
        0.228,
        0.48,
        16,
        3,
        true,
        signZ === 1 ? -Math.PI * 0.44 : Math.PI * 0.56,
        Math.PI * 0.88,
      );
      panelGeo.scale(1.0, 1.0, 0.72);
      panelGeo.translate(0, -0.24, 0);
      geos.push(panelGeo);
      const matClone = kameezMat.clone();
      matClone.side = THREE.DoubleSide;
      mats.push(matClone);
      const mesh = new THREE.Mesh(panelGeo, matClone);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      pivot.add(mesh);
      pelvis.add(pivot);
      return pivot;
    };
    frontSkirtPivot = buildSkirtPanel(1);
    backSkirtPivot = buildSkirtPanel(-1);
  }

  // Neck + Sculpted Head
  const neckGroup = new THREE.Group();
  neckGroup.position.set(0, 0.495, -0.002);
  spine.add(neckGroup);

  const neckGeo = createLoftedLimb(
    [
      { y: -0.015, rx: 0.062, rz: 0.06 },
      { y: 0.04, rx: 0.056, rz: 0.055 },
      { y: 0.095, rx: 0.055, rz: 0.054 },
    ],
    14,
  );
  geos.push(neckGeo);
  const neckMesh = new THREE.Mesh(neckGeo, skinMat);
  neckMesh.castShadow = true;
  neckGroup.add(neckMesh);

  const headBuilt = buildSculptedHead(skinMat, hairMat, beardMat, hasBeard, detailed, geos, mats);
  headBuilt.group.position.set(0, 0.068, 0.002);
  neckGroup.add(headBuilt.group);

  // Arms + Hands with 5 articulated fingers + wristwatch on left wrist
  const buildArm = (side: 1 | -1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.218, 0.432, -0.005);
    spine.add(shoulder);

    const upperArmGeo = createLoftedLimb(
      [
        { y: 0.032, rx: 0.056, rz: 0.056 }, // deltoid cap
        { y: -0.04, rx: 0.06, rz: 0.06 },
        { y: -0.16, rx: 0.054, rz: 0.054 },
        { y: -0.285, rx: 0.048, rz: 0.048 },
      ],
      detailed ? 14 : 10,
    );
    geos.push(upperArmGeo);
    const upperArm = new THREE.Mesh(upperArmGeo, kameezMat);
    upperArm.castShadow = true;
    upperArm.receiveShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.275, 0);
    shoulder.add(elbow);

    const foreGeo = createLoftedLimb(
      [
        { y: 0.02, rx: 0.047, rz: 0.047 },
        { y: -0.1, rx: 0.042, rz: 0.041 },
        { y: -0.225, rx: 0.036, rz: 0.034 },
      ],
      detailed ? 14 : 10,
    );
    geos.push(foreGeo);
    const forearm = new THREE.Mesh(foreGeo, kameezMat);
    forearm.castShadow = true;
    elbow.add(forearm);

    // Sleeve cuff ring
    const cuffGeo = new THREE.CylinderGeometry(0.037, 0.035, 0.032, 12);
    geos.push(cuffGeo);
    const cuff = new THREE.Mesh(cuffGeo, trimMat);
    cuff.position.y = -0.22;
    elbow.add(cuff);

    // Subtle wristwatch on left arm (-X)
    if (side === -1 && detailed) {
      const watchStrapGeo = new THREE.TorusGeometry(0.027, 0.005, 6, 14);
      watchStrapGeo.rotateX(Math.PI * 0.5);
      geos.push(watchStrapGeo);
      const strap = new THREE.Mesh(watchStrapGeo, leatherMat);
      strap.position.set(0, -0.244, 0.002);
      elbow.add(strap);

      const caseGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.009, 14);
      geos.push(caseGeo);
      const watchCase = new THREE.Mesh(caseGeo, brassMat);
      watchCase.position.set(side * 0.024, -0.244, 0.012);
      watchCase.rotation.z = Math.PI * 0.5;
      elbow.add(watchCase);
    }

    const hand = buildHandGroup(side, skinMat, geos, detailed);
    hand.position.set(0, -0.238, 0.002);
    elbow.add(hand);

    return { shoulder, elbow, hand };
  };

  const rightArm = buildArm(1);
  const leftArm = buildArm(-1);

  // Legs (draped Shalwar trousers + articulated knees + ankles + Peshawari chappals)
  const buildLeg = (side: 1 | -1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.105, 0.0, 0);
    pelvis.add(hip);

    const thighGeo = createLoftedLimb(
      casualTrousers
        ? [
            { y: 0.04, rx: 0.095, rz: 0.098 },
            { y: -0.18, rx: 0.088, rz: 0.09 },
            { y: -0.44, rx: 0.072, rz: 0.074 },
          ]
        : [
            { y: 0.05, rx: 0.128, rz: 0.122 }, // loose Pakistani shalwar drape
            { y: -0.16, rx: 0.118, rz: 0.114 },
            { y: -0.36, rx: 0.1, rz: 0.098 },
            { y: -0.45, rx: 0.086, rz: 0.084 },
          ],
      detailed ? 16 : 10,
    );
    geos.push(thighGeo);
    const thigh = new THREE.Mesh(thighGeo, shalwarMat);
    thigh.castShadow = true;
    thigh.receiveShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.44, 0);
    hip.add(knee);

    const calfGeo = createLoftedLimb(
      casualTrousers
        ? [
            { y: 0.03, rx: 0.071, rz: 0.072 },
            { y: -0.22, rx: 0.064, rz: 0.066 },
            { y: -0.41, rx: 0.056, rz: 0.058 },
          ]
        : [
            { y: 0.04, rx: 0.088, rz: 0.088 },
            { y: -0.16, rx: 0.082, rz: 0.082 },
            { y: -0.34, rx: 0.066, rz: 0.066 },
            { y: -0.425, rx: 0.058, rz: 0.058 }, // gathered ankle cuff (paincha)
          ],
      detailed ? 16 : 10,
    );
    geos.push(calfGeo);
    const calf = new THREE.Mesh(calfGeo, shalwarMat);
    calf.castShadow = true;
    calf.receiveShadow = true;
    knee.add(calf);

    // Ankle pivot sitting exactly 0.088m above ground so Peshawari sole rests at y=0
    const ankle = new THREE.Group();
    ankle.position.set(0, -0.5, 0);
    knee.add(ankle);

    const foot = buildPeshawariFoot(side, skinMat, leatherMat, brassMat, geos);
    ankle.add(foot);

    return { hip, knee, ankle };
  };

  const rightLeg = buildLeg(1);
  const leftLeg = buildLeg(-1);

  // Pelvis fill mesh so hips never show gaps between legs
  const hipFillGeo = new THREE.SphereGeometry(0.145, 14, 10);
  hipFillGeo.scale(1.18, 0.72, 0.85);
  geos.push(hipFillGeo);
  const hipFill = new THREE.Mesh(hipFillGeo, shalwarMat);
  hipFill.position.y = 0.0;
  pelvis.add(hipFill);

  // Disable shadow casting on NPC meshes to keep mobile FPS high & shadows soft
  if (isNpc) {
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = false;
      }
    });
  }

  // Optional GLB character slot (auto-rigged 14-bone humanoid skeleton!)
  // Hide old procedural dummy immediately so only the real GLB character appears on load!
  pelvis.visible = false;
  const glbPivot = new THREE.Group();
  glbPivot.visible = false;
  root.add(glbPivot);
  let glbRig: CharacterRigController | null = null;
  tryMountCharacterGlb(
    glbPivot,
    resolvedRole,
    scope,
    variantSeed,
    isNpc,
    (rig) => {
      glbRig = rig;
      pelvis.visible = false;
    },
    () => {
      pelvis.visible = true;
    },
  );

  // Animation state
  let gaitPhase = 0;
  let smoothSpeed = 0;
  let blinkTimer = 2.4 + Math.random() * 2.5;
  let blinkAmount = 0;

  return {
    root,
    setOutfit: (preset: OutfitPreset) => {
      kameezMat.color.set(preset.kameez);
      shalwarMat.color.set(preset.shalwar);
      trimMat.color.set(preset.trim);
      if (frontSkirtPivot) {
        frontSkirtPivot.traverse((c) => {
          if (c instanceof THREE.Mesh && c.material instanceof THREE.MeshPhysicalMaterial) {
            c.material.color.set(preset.kameez);
          }
        });
      }
      if (backSkirtPivot) {
        backSkirtPivot.traverse((c) => {
          if (c instanceof THREE.Mesh && c.material instanceof THREE.MeshPhysicalMaterial) {
            c.material.color.set(preset.kameez);
          }
        });
      }
    },
    setHairStyle: (style: HairStyleId) => {
      if (style === 'classic') {
        headBuilt.hairGroup.scale.set(1.0, 1.0, 1.0);
        headBuilt.beardGroup.visible = true;
        headBuilt.beardGroup.scale.set(1.0, 1.0, 1.0);
      } else if (style === 'short') {
        headBuilt.hairGroup.scale.set(0.95, 0.82, 0.94);
        headBuilt.beardGroup.visible = false;
      } else if (style === 'trimmed') {
        headBuilt.hairGroup.scale.set(0.97, 0.9, 0.96);
        headBuilt.beardGroup.visible = true;
        headBuilt.beardGroup.scale.set(0.98, 0.88, 0.98);
      } else {
        headBuilt.hairGroup.scale.set(0.92, 0.78, 0.92);
        headBuilt.beardGroup.visible = true;
        headBuilt.beardGroup.scale.set(1.02, 1.05, 1.02);
      }
    },
    updatePose: (pose: CharacterPose, delta: number, elapsed: number, steerInput = 0) => {
      const dt = Math.min(delta, 0.05);
      const breath = Math.sin(elapsed * 1.85);

      if (pose === 'stand') {
        contactShadow.visible = true;
        pelvis.rotation.set(0, 0, 0);
        if (glbRig) {
          glbPivot.position.set(0, 0, 0);
          glbPivot.rotation.set(0, 0, 0);
          glbRig.updatePose('stand', elapsed, 0);
        }
        return;
      }

      if (pose === 'work') {
        // Active realistic on-site working animation (packing, hammering, repairing, serving!)
        contactShadow.visible = true;
        const beat = Math.sin(elapsed * 5.2);
        const beat2 = Math.cos(elapsed * 5.2);
        const slow = Math.sin(elapsed * 1.9);
        pelvis.position.set(0, 0.0 + Math.abs(beat) * 0.015, 0);
        pelvis.rotation.set(0, slow * 0.14, 0);
        spine.rotation.set(0.18 + Math.abs(beat) * 0.08, beat * 0.16, slow * 0.04);
        neckGroup.rotation.set(0.22 + slow * 0.05, -beat * 0.08, 0);
        torsoMesh.scale.set(1 + breath * 0.02, 1, 1 + breath * 0.02);

        // Slight grounded stance with gentle weight shift
        rightLeg.hip.rotation.set(-0.14, -0.06, -0.1);
        leftLeg.hip.rotation.set(0.08, 0.06, 0.1);
        rightLeg.knee.rotation.set(0.24, 0, 0);
        leftLeg.knee.rotation.set(0.12, 0, 0);
        rightLeg.ankle.rotation.set(-0.1, 0, 0);
        leftLeg.ankle.rotation.set(-0.08, 0, 0);

        // Expressive alternating arms working forward at chest height
        rightArm.shoulder.rotation.set(-0.95 + beat * 0.42, -0.18, -0.22);
        leftArm.shoulder.rotation.set(-0.88 - beat2 * 0.36, 0.18, 0.22);
        rightArm.elbow.rotation.set(-1.12 + beat * 0.28, 0, 0.1);
        leftArm.elbow.rotation.set(-1.05 - beat2 * 0.24, 0, -0.1);
        rightArm.hand.rotation.set(beat * 0.25, 0, 0);
        leftArm.hand.rotation.set(-beat2 * 0.22, 0, 0);

        if (frontSkirtPivot && backSkirtPivot) {
          frontSkirtPivot.rotation.x = -0.08 + beat * 0.04;
          backSkirtPivot.rotation.x = 0.06;
        }
        if (glbRig) {
          glbPivot.position.set(0, 0, 0);
          glbPivot.rotation.set(0, 0, 0);
          glbRig.updatePose('work', elapsed, 0);
        }
        return;
      }

      // Seated or lying poses hide ground contact shadow so nothing floats awkwardly
      contactShadow.visible = false;

      if (pose === 'lie') {
        // Lying naturally flat & relaxed along the charpai woven bed (facing up!)
        pelvis.position.set(0, 0.14, 0.05);
        pelvis.rotation.set(-Math.PI * 0.5, 0, 0);
        spine.rotation.set(breath * 0.012, 0, 0);
        neckGroup.rotation.set(0.18, Math.sin(elapsed * 0.35) * 0.08, 0);
        torsoMesh.scale.set(1 + breath * 0.016, 1, 1 + breath * 0.016);

        // Relaxed legs resting flat on woven bed
        rightLeg.hip.rotation.set(0.06, 0, -0.05);
        leftLeg.hip.rotation.set(0.04, 0, 0.05);
        rightLeg.knee.rotation.set(0.14, 0, 0);
        leftLeg.knee.rotation.set(0.1, 0, 0);
        rightLeg.ankle.rotation.set(0.22, 0, 0);
        leftLeg.ankle.rotation.set(0.18, 0, 0);

        // Arms resting gently along sides / stomach
        rightArm.shoulder.rotation.set(-0.22, 0, -0.22);
        leftArm.shoulder.rotation.set(-0.28, 0, 0.22);
        rightArm.elbow.rotation.set(-0.85, 0, 0.16);
        leftArm.elbow.rotation.set(-0.92, 0, -0.16);
        rightArm.hand.rotation.set(0, 0, 0);
        leftArm.hand.rotation.set(0, 0, 0);

        if (frontSkirtPivot && backSkirtPivot) {
          frontSkirtPivot.rotation.x = 0.08;
          backSkirtPivot.rotation.x = -0.06;
        }
        // Softly closed resting eyelids
        for (const lid of headBuilt.eyelids) {
          lid.rotation.x = 0.62;
        }
        if (glbRig) {
          glbPivot.position.set(0, 0, 0);
          glbPivot.rotation.set(0, 0, 0);
          glbRig.updatePose('lie', elapsed, 0);
        }
        return;
      }

      // Seated poses (bike, tractor, rickshaw, car, charpai sit)
      const isBike = pose === 'bike';
      const isTractor = pose === 'tractor';
      const isCar = pose === 'car';
      const isSit = pose === 'sit';

      pelvis.position.set(0, 0.08, 0);
      pelvis.rotation.set(0, 0, 0);

      // Torso angle & slight steering lean
      spine.rotation.x = isBike ? 0.28 : isTractor ? 0.08 : isCar ? -0.06 : isSit ? 0.06 + breath * 0.01 : 0.14;
      spine.rotation.y = isSit ? Math.sin(elapsed * 0.45) * 0.04 : steerInput * 0.12;
      spine.rotation.z = isBike ? steerInput * 0.1 : 0;
      torsoMesh.scale.set(1 + breath * 0.01, 1, 1 + breath * 0.01);

      // Head looks straight ahead or subtly tracks steering / surroundings
      neckGroup.rotation.x = isBike ? -0.22 : isCar ? 0.05 : 0;
      neckGroup.rotation.y = isSit ? Math.sin(elapsed * 0.55) * 0.18 : steerInput * 0.24;

      // Seated legs (thighs forward, knees bent cleanly down!)
      const legSpread = isBike ? 0.24 : isTractor ? 0.2 : 0.11;
      const hipBend = isBike ? -1.18 : isCar ? -1.42 : -1.48;
      const kneeBend = isBike ? 1.48 : isCar ? 1.25 : 1.42;

      rightLeg.hip.rotation.set(hipBend, -0.08, -legSpread);
      leftLeg.hip.rotation.set(hipBend, 0.08, legSpread);
      rightLeg.knee.rotation.set(kneeBend, 0, 0);
      leftLeg.knee.rotation.set(kneeBend, 0, 0);
      rightLeg.ankle.rotation.set(-0.22, 0, 0);
      leftLeg.ankle.rotation.set(-0.22, 0, 0);

      // Arms reaching naturally to handlebars / steering wheel / resting on knees
      if (isSit) {
        rightArm.shoulder.rotation.set(-0.55, 0, -0.18);
        leftArm.shoulder.rotation.set(-0.55, 0, 0.18);
        rightArm.elbow.rotation.set(-0.78, 0, 0.22);
        leftArm.elbow.rotation.set(-0.78, 0, -0.22);
      } else {
        const reach = isBike ? -1.12 : isTractor ? -0.96 : isCar ? -0.88 : -1.04;
        const elbow = isBike ? -0.46 : isTractor ? -0.58 : -0.68;
        rightArm.shoulder.rotation.set(reach + steerInput * 0.1, -0.12, -0.14);
        leftArm.shoulder.rotation.set(reach - steerInput * 0.1, 0.12, 0.14);
        rightArm.elbow.rotation.set(elbow, 0, 0.08);
        leftArm.elbow.rotation.set(elbow, 0, -0.08);
      }
      rightArm.hand.rotation.x = -0.15;
      leftArm.hand.rotation.x = -0.15;

      // Drape kameez skirt nicely over seated thighs
      if (frontSkirtPivot && backSkirtPivot) {
        frontSkirtPivot.rotation.x = -1.2;
        backSkirtPivot.rotation.x = 0.25;
      }

      // Natural blinking while seated
      blinkTimer -= dt;
      if (blinkTimer <= 0) {
        blinkAmount = 1;
        blinkTimer = 2.8 + Math.random() * 3.2;
      }
      if (blinkAmount > 0) {
        blinkAmount = Math.max(0, blinkAmount - dt * 8.5);
        const lidAngle = THREE.MathUtils.lerp(-0.35, 0.72, Math.sin(blinkAmount * Math.PI));
        for (const lid of headBuilt.eyelids) {
          lid.rotation.x = lidAngle;
        }
      }
      if (glbRig) {
        glbPivot.position.set(0, 0, 0);
        glbPivot.rotation.set(0, 0, 0);
        glbRig.updatePose(pose, elapsed, steerInput);
      }
    },
    updateAnimation: (delta, elapsed, speedNorm, turnRate) => {
      contactShadow.visible = true;
      pelvis.rotation.x = 0;
      const dt = Math.min(delta, 0.05);
      smoothSpeed = THREE.MathUtils.damp(smoothSpeed, speedNorm, speedNorm < 0.02 ? 12 : 9, dt);
      if (smoothSpeed < 0.008 && speedNorm < 0.01) smoothSpeed = 0;

      const moveAmt = THREE.MathUtils.clamp(smoothSpeed, 0, 1);
      const runBlend = THREE.MathUtils.smoothstep(moveAmt, 0.52, 0.95);

      // Stride cadence accelerates from natural walk (6.4 rad/s) to run (11.2 rad/s), and settles smoothly when stopped
      const cadence = THREE.MathUtils.lerp(6.4, 11.4, runBlend);
      if (moveAmt > 0.025) {
        gaitPhase += dt * cadence * (0.45 + 0.55 * moveAmt);
      } else {
        const nearest = Math.round(gaitPhase / Math.PI) * Math.PI;
        gaitPhase = THREE.MathUtils.damp(gaitPhase, nearest, 10, dt);
      }

      const sinP = Math.sin(gaitPhase);
      const cosP = Math.cos(gaitPhase);
      const breath = Math.sin(elapsed * 1.9);

      // Leg stride angles
      const hipSwingAmp = THREE.MathUtils.lerp(0.46, 0.88, runBlend) * moveAmt;
      const rHipX = -sinP * hipSwingAmp;
      const lHipX = sinP * hipSwingAmp;

      // Knees bend naturally on swing phase and cushion on impact
      const rKneeSwing = Math.max(0, cosP) * THREE.MathUtils.lerp(0.68, 1.28, runBlend) * moveAmt;
      const lKneeSwing = Math.max(0, -cosP) * THREE.MathUtils.lerp(0.68, 1.28, runBlend) * moveAmt;
      const rKneeStance = Math.max(0, -sinP) * 0.08 * moveAmt;
      const lKneeStance = Math.max(0, sinP) * 0.08 * moveAmt;

      rightLeg.hip.rotation.x = rHipX;
      leftLeg.hip.rotation.x = lHipX;
      rightLeg.knee.rotation.x = rKneeSwing + rKneeStance + 0.03 * (1 - moveAmt);
      leftLeg.knee.rotation.x = lKneeSwing + lKneeStance + 0.03 * (1 - moveAmt);

      // Ankle heel-toe articulation
      rightLeg.ankle.rotation.x = -(rHipX * 0.42 + rKneeSwing * 0.35);
      leftLeg.ankle.rotation.x = -(lHipX * 0.42 + lKneeSwing * 0.35);

      // Dynamic pelvis bob keeping grounded stance foot flush on terrain
      const walkBob = Math.abs(Math.sin(gaitPhase)) * THREE.MathUtils.lerp(0.032, 0.068, runBlend) * moveAmt;
      const idleShift = breath * 0.004 * (1 - moveAmt);
      if (glbRig) {
        glbPivot.position.set(0, 0, 0);
        glbPivot.rotation.set(0, 0, 0);
        glbRig.updateAnimation(elapsed, moveAmt, runBlend, gaitPhase, turnRate);
      }
      pelvis.position.y = HIP_Y - walkBob * 0.45 + idleShift;
      pelvis.rotation.y = sinP * THREE.MathUtils.lerp(0.075, 0.14, runBlend) * moveAmt;
      pelvis.rotation.z = THREE.MathUtils.lerp(
        Math.sin(elapsed * 0.7) * 0.012,
        cosP * 0.032,
        moveAmt,
      );

      // Torso forward lean (run) & contrapposto counter-rotation
      spine.rotation.x =
        THREE.MathUtils.lerp(0.02, 0.16, runBlend) * moveAmt + breath * 0.012 * (1 - moveAmt);
      spine.rotation.y = -pelvis.rotation.y * 1.45;
      spine.rotation.z = -turnRate * 0.06;

      // Subtle breathing chest expansion
      const chestScale = 1 + breath * 0.01 * (1 - runBlend * 0.5);
      torsoMesh.scale.set(chestScale, 1, chestScale);

      // Arms swing opposite legs with bent elbows
      const armAmp = THREE.MathUtils.lerp(0.42, 0.92, runBlend) * moveAmt;
      rightArm.shoulder.rotation.x = sinP * armAmp;
      leftArm.shoulder.rotation.x = -sinP * armAmp;
      rightArm.shoulder.rotation.z = THREE.MathUtils.lerp(-0.1, -0.18, moveAmt);
      leftArm.shoulder.rotation.z = THREE.MathUtils.lerp(0.1, 0.18, moveAmt);

      const baseElbow = THREE.MathUtils.lerp(-0.16, -1.18, runBlend * moveAmt);
      rightArm.elbow.rotation.x = baseElbow + Math.min(0, sinP * 0.45) * moveAmt;
      leftArm.elbow.rotation.x = baseElbow + Math.min(0, -sinP * 0.45) * moveAmt;
      rightArm.hand.rotation.x = -0.12 - Math.abs(sinP) * 0.08 * moveAmt;
      leftArm.hand.rotation.x = -0.12 - Math.abs(sinP) * 0.08 * moveAmt;

      // Dynamic kameez skirt sway following leading thigh
      if (frontSkirtPivot && backSkirtPivot) {
        const forwardLeg = Math.min(rHipX, lHipX);
        const backLeg = Math.max(rHipX, lHipX);
        frontSkirtPivot.rotation.x = THREE.MathUtils.damp(
          frontSkirtPivot.rotation.x,
          forwardLeg * 0.55 - 0.02 * moveAmt,
          12,
          dt,
        );
        backSkirtPivot.rotation.x = THREE.MathUtils.damp(
          backSkirtPivot.rotation.x,
          backLeg * 0.58 + 0.08 * runBlend,
          12,
          dt,
        );
      }

      // Subtle natural head stabilization & idle look-around
      const headLookY =
        Math.sin(elapsed * 0.55) * 0.08 * (1 - moveAmt) + turnRate * 0.14;
      neckGroup.rotation.y = THREE.MathUtils.damp(neckGroup.rotation.y, headLookY, 6, dt);
      neckGroup.rotation.x = THREE.MathUtils.lerp(0.0, -0.09, runBlend) * moveAmt;

      // Natural blinking
      blinkTimer -= dt;
      if (blinkTimer <= 0) {
        blinkAmount = 1;
        blinkTimer = 2.8 + Math.random() * 3.2;
      }
      if (blinkAmount > 0) {
        blinkAmount = Math.max(0, blinkAmount - dt * 8.5);
        const lidAngle = THREE.MathUtils.lerp(-0.35, 0.72, Math.sin(blinkAmount * Math.PI));
        for (const lid of headBuilt.eyelids) {
          lid.rotation.x = lidAngle;
        }
      }
    },
    dispose: () => {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
