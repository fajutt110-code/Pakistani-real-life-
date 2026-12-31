import * as THREE from 'three';
import { MaterialLibrary } from './materials';
import { tryReplaceWithGlbModel } from './modelLoader';

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Multi-part realistic Neem / Mango / Ficus tree with curved tapered trunk,
 * branching limbs, and layered alpha-cutout botanical foliage cards.
 */
export function buildBroadleafTree(
  mats: MaterialLibrary,
  seed: number,
  heightScale = 1.0,
  canopySpread = 1.0,
): THREE.Group {
  const rng = seeded(seed);
  const group = new THREE.Group();

  // Curved tapered main trunk via TubeGeometry
  const trunkH = 3.2 * heightScale;
  const leanX = (rng() - 0.5) * 0.65;
  const leanZ = (rng() - 0.5) * 0.65;
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.05, 0),
    new THREE.Vector3(leanX * 0.25, trunkH * 0.38, leanZ * 0.25),
    new THREE.Vector3(leanX * 0.65, trunkH * 0.72, leanZ * 0.65),
    new THREE.Vector3(leanX, trunkH, leanZ),
  ]);
  const trunkGeo = new THREE.TubeGeometry(trunkCurve, 10, 0.28 * heightScale, 9, false);
  // Taper tube slightly upward
  const pos = trunkGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = THREE.MathUtils.clamp(y / trunkH, 0, 1);
    const center = trunkCurve.getPoint(t);
    const taper = THREE.MathUtils.lerp(1.22, 0.52, t);
    pos.setXYZ(
      i,
      center.x + (pos.getX(i) - center.x) * taper,
      y,
      center.z + (pos.getZ(i) - center.z) * taper,
    );
  }
  trunkGeo.computeVertexNormals();
  const trunk = new THREE.Mesh(trunkGeo, mats.bark);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  group.add(trunk);

  // Flared root buttresses gripping ground
  for (let r = 0; r < 4; r++) {
    const ang = (r / 4) * Math.PI * 2 + rng() * 0.5;
    const rootGeo = new THREE.CylinderGeometry(0.08 * heightScale, 0.2 * heightScale, 0.85 * heightScale, 7);
    const root = new THREE.Mesh(rootGeo, mats.bark);
    root.position.set(Math.cos(ang) * 0.24 * heightScale, 0.28 * heightScale, Math.sin(ang) * 0.24 * heightScale);
    root.rotation.z = -Math.cos(ang) * 0.45;
    root.rotation.x = Math.sin(ang) * 0.45;
    root.castShadow = true;
    group.add(root);
  }

  // Secondary branching limbs + layered leaf clusters
  const branchCount = 5;
  const cardGeo = new THREE.PlaneGeometry(2.35 * canopySpread, 2.1 * canopySpread, 2, 2);
  // Slightly cup the foliage card for natural 3D volume
  const cPos = cardGeo.attributes.position;
  for (let i = 0; i < cPos.count; i++) {
    const cx = cPos.getX(i);
    const cy = cPos.getY(i);
    cPos.setZ(i, -(cx * cx + cy * cy) * 0.085);
  }
  cardGeo.computeVertexNormals();

  const crownTips: THREE.Vector3[] = [];
  for (let b = 0; b < branchCount; b++) {
    const ang = (b / branchCount) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    const len = (1.6 + rng() * 1.1) * canopySpread;
    const startY = trunkH * (0.68 + rng() * 0.25);
    const startPt = trunkCurve.getPoint(THREE.MathUtils.clamp(startY / trunkH, 0.6, 1.0));
    const endPt = new THREE.Vector3(
      startPt.x + Math.cos(ang) * len,
      startPt.y + (1.2 + rng() * 1.15) * heightScale,
      startPt.z + Math.sin(ang) * len,
    );
    const midPt = startPt
      .clone()
      .lerp(endPt, 0.5)
      .add(new THREE.Vector3(0, 0.35 * heightScale, 0));

    const bCurve = new THREE.CatmullRomCurve3([startPt, midPt, endPt]);
    const bGeo = new THREE.TubeGeometry(bCurve, 6, 0.1 * heightScale, 6, false);
    const branch = new THREE.Mesh(bGeo, mats.bark);
    branch.castShadow = true;
    group.add(branch);

    crownTips.push(endPt);
    crownTips.push(midPt.clone().add(new THREE.Vector3((rng() - 0.5) * 0.7, 0.65, (rng() - 0.5) * 0.7)));
  }
  // Top central crown cluster
  crownTips.push(new THREE.Vector3(leanX, trunkH + 2.15 * heightScale, leanZ));
  crownTips.push(new THREE.Vector3(leanX + 0.55, trunkH + 1.75 * heightScale, leanZ - 0.45));

  // Crossed angled botanical cards per branch tip (skip card castShadow for huge mobile FPS boost)
  for (let i = 0; i < crownTips.length; i++) {
    const tip = crownTips[i];
    const cardsHere = 2;
    for (let k = 0; k < cardsHere; k++) {
      const card = new THREE.Mesh(cardGeo, mats.leafCluster);
      card.position.copy(tip).add(
        new THREE.Vector3((rng() - 0.5) * 0.85, (rng() - 0.35) * 0.65, (rng() - 0.5) * 0.85),
      );
      card.rotation.set(
        (rng() - 0.5) * 0.85,
        (k / cardsHere) * Math.PI + rng() * 0.6,
        (rng() - 0.5) * 0.55,
      );
      const sc = 0.9 + rng() * 0.42;
      card.scale.setScalar(sc);
      card.castShadow = false;
      card.receiveShadow = true;
      group.add(card);
    }
  }

  // Soft ground shade pool beneath canopy (cheap, natural ambient shadow)
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(5.6 * canopySpread, 5.6 * canopySpread), mats.contactShadow);
  shade.rotation.x = -Math.PI * 0.5;
  shade.position.y = 0.03;
  group.add(shade);

  return group;
}

/**
 * Multi-part Pakistani Date Palm (Khajoor) tree with curved trunk & arched fronds.
 */
export function buildDatePalm(mats: MaterialLibrary, seed: number, height = 7.5): THREE.Group {
  const rng = seeded(seed);
  const group = new THREE.Group();

  const bendX = (rng() - 0.5) * 1.3;
  const bendZ = (rng() - 0.5) * 1.1;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.05, 0),
    new THREE.Vector3(bendX * 0.3, height * 0.38, bendZ * 0.25),
    new THREE.Vector3(bendX * 0.8, height * 0.75, bendZ * 0.7),
    new THREE.Vector3(bendX, height, bendZ),
  ]);
  const trunkGeo = new THREE.TubeGeometry(curve, 14, 0.24, 9, false);
  const pos = trunkGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = THREE.MathUtils.clamp(y / height, 0, 1);
    const c = curve.getPoint(t);
    // Ringed date palm bark silhouette
    const ring = 1 + Math.sin(t * 42) * 0.08;
    const taper = THREE.MathUtils.lerp(1.15, 0.72, t) * ring;
    pos.setXYZ(i, c.x + (pos.getX(i) - c.x) * taper, y, c.z + (pos.getZ(i) - c.z) * taper);
  }
  trunkGeo.computeVertexNormals();
  const trunk = new THREE.Mesh(trunkGeo, mats.bark);
  trunk.castShadow = true;
  group.add(trunk);

  const top = curve.getPoint(1);
  const frondGeo = new THREE.PlaneGeometry(1.15, 3.6, 2, 7);
  frondGeo.translate(0, 1.8, 0);
  // Arch the palm frond gracefully outward
  const fPos = frondGeo.attributes.position;
  for (let i = 0; i < fPos.count; i++) {
    const y = fPos.getY(i);
    const t = y / 3.6;
    fPos.setZ(i, -t * t * 1.45);
    fPos.setY(i, y - t * t * 0.65);
  }
  frondGeo.computeVertexNormals();

  const frondCount = 10;
  for (let i = 0; i < frondCount; i++) {
    const yaw = (i / frondCount) * Math.PI * 2 + (rng() - 0.5) * 0.22;
    const pitch = i < 4 ? -0.35 : -0.78 - rng() * 0.25;
    const frond = new THREE.Mesh(frondGeo, mats.palmFrond);
    frond.position.copy(top).add(new THREE.Vector3(0, -0.08, 0));
    frond.rotation.order = 'YXZ';
    frond.rotation.y = yaw;
    frond.rotation.x = -pitch;
    frond.scale.setScalar(0.95 + rng() * 0.25);
    frond.castShadow = false;
    group.add(frond);
  }

  return group;
}

/**
 * Traditional Pakistani wooden Charpai (woven rope bed).
 */
export function buildCharpai(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const legGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.032, 0.0),
      new THREE.Vector2(0.028, 0.08),
      new THREE.Vector2(0.044, 0.16),
      new THREE.Vector2(0.034, 0.26),
      new THREE.Vector2(0.046, 0.36),
      new THREE.Vector2(0.042, 0.44),
      new THREE.Vector2(0.032, 0.48),
      new THREE.Vector2(0.0, 0.48),
    ],
    10,
  );
  const legPositions = [
    [-0.45, -0.88],
    [0.45, -0.88],
    [-0.45, 0.88],
    [0.45, 0.88],
  ];
  for (const [x, z] of legPositions) {
    const leg = new THREE.Mesh(legGeo, mats.woodDark);
    leg.position.set(x, 0, z);
    leg.castShadow = true;
    g.add(leg);
  }

  // Frame rails
  const sideRailGeo = new THREE.CylinderGeometry(0.032, 0.032, 1.82, 8);
  sideRailGeo.rotateX(Math.PI * 0.5);
  for (const sx of [-0.45, 0.45]) {
    const rail = new THREE.Mesh(sideRailGeo, mats.woodWeathered);
    rail.position.set(sx, 0.39, 0);
    rail.castShadow = true;
    g.add(rail);
  }
  const endRailGeo = new THREE.CylinderGeometry(0.034, 0.034, 0.94, 8);
  endRailGeo.rotateZ(Math.PI * 0.5);
  for (const sz of [-0.88, 0.88]) {
    const rail = new THREE.Mesh(endRailGeo, mats.woodWeathered);
    rail.position.set(0, 0.39, sz);
    rail.castShadow = true;
    g.add(rail);
  }

  // Woven rope surface
  const bed = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.042, 1.72), mats.charpaiWeave);
  bed.position.y = 0.39;
  bed.castShadow = true;
  bed.receiveShadow = true;
  g.add(bed);

  return g;
}

/**
 * Village Hand Pump (Nalaka) mounted on concrete splash pad.
 */
export function buildHandPump(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.82, 0.1, 14), mats.concrete);
  pad.position.y = 0.05;
  pad.receiveShadow = true;
  pad.castShadow = true;
  g.add(pad);

  const wet = new THREE.Mesh(new THREE.CircleGeometry(0.56, 12), mats.water);
  wet.rotation.x = -Math.PI * 0.5;
  wet.position.y = 0.105;
  g.add(wet);

  const greenIron = new THREE.MeshStandardMaterial({
    color: 0x2c5c3e,
    roughness: 0.52,
    metalness: 0.62,
  });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 0.22, 10), greenIron);
  base.position.y = 0.2;
  base.castShadow = true;
  g.add(base);

  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.075, 0.72, 12), greenIron);
  col.position.y = 0.62;
  col.castShadow = true;
  g.add(col);

  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.08, 0.2, 12), greenIron);
  head.position.y = 1.02;
  head.castShadow = true;
  g.add(head);

  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.26, 8), greenIron);
  spout.position.set(0, 0.78, 0.16);
  spout.rotation.x = Math.PI * 0.42;
  spout.castShadow = true;
  g.add(spout);

  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.68, 8), mats.metalDark);
  handle.position.set(0, 0.88, -0.22);
  handle.rotation.x = -0.92;
  handle.castShadow = true;
  g.add(handle);

  return g;
}

/**
 * Terracotta clay water pitcher (Matka).
 */
export function buildMatka(mats: MaterialLibrary, scale = 1.0): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: 0x9c5a3c,
    roughness: 0.88,
    metalness: 0.0,
  });
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.09, 0.01),
    new THREE.Vector2(0.19, 0.14),
    new THREE.Vector2(0.21, 0.26),
    new THREE.Vector2(0.14, 0.37),
    new THREE.Vector2(0.09, 0.43),
    new THREE.Vector2(0.115, 0.48),
    new THREE.Vector2(0.095, 0.48),
  ];
  const mesh = new THREE.Mesh(new THREE.LatheGeometry(profile, 14), mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  g.add(mesh);
  // Wooden lid
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.108, 0.095, 0.02, 12), mats.woodWeathered);
  lid.position.y = 0.49;
  g.add(lid);
  g.scale.setScalar(scale);
  return g;
}

/**
 * Iconic Pakistani 70cc commuter motorcycle (multi-part composite).
 */
export function buildMotorcycle(mats: MaterialLibrary, tankColor = 0x8f2222): THREE.Group {
  const g = new THREE.Group();
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x1e2022, roughness: 0.88 });
  const tankMat = new THREE.MeshPhysicalMaterial({
    color: tankColor,
    roughness: 0.22,
    metalness: 0.48,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x222326, roughness: 0.68 });

  // Spoked wheels
  for (const wz of [-0.62, 0.62]) {
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.055, 8, 20), rubberMat);
    tire.rotation.y = Math.PI * 0.5;
    tire.position.set(0, 0.3, wz);
    tire.castShadow = true;
    g.add(tire);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.018, 6, 16), mats.chrome);
    rim.rotation.y = Math.PI * 0.5;
    rim.position.set(0, 0.3, wz);
    g.add(rim);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.1, 10), mats.chrome);
    hub.rotation.z = Math.PI * 0.5;
    hub.position.set(0, 0.3, wz);
    g.add(hub);

    // Chrome fender
    const fender = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.045, 6, 12, Math.PI * 0.65),
      mats.chrome,
    );
    fender.rotation.y = Math.PI * 0.5;
    fender.rotation.x = Math.PI * 0.18;
    fender.position.set(0, 0.3, wz);
    g.add(fender);
  }

  // Main tubular frame + engine block
  const engine = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.38), mats.steelPole);
  engine.position.set(0, 0.4, 0.02);
  engine.castShadow = true;
  g.add(engine);

  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.024, 0.92, 10), mats.chrome);
  exhaust.rotation.x = Math.PI * 0.47;
  exhaust.position.set(0.16, 0.33, -0.32);
  exhaust.castShadow = true;
  g.add(exhaust);

  // Sculpted fuel tank
  const tankGeo = new THREE.BoxGeometry(0.28, 0.22, 0.52);
  const tank = new THREE.Mesh(tankGeo, tankMat);
  tank.position.set(0, 0.78, 0.18);
  tank.rotation.x = -0.1;
  tank.castShadow = true;
  g.add(tank);

  // Ribbed seat
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.68), seatMat);
  seat.position.set(0, 0.74, -0.34);
  seat.castShadow = true;
  g.add(seat);

  // Front fork & handlebars
  for (const sx of [-0.08, 0.08]) {
    const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.68, 8), mats.chrome);
    fork.position.set(sx, 0.62, 0.48);
    fork.rotation.x = -0.35;
    g.add(fork);
  }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.64, 8), mats.chrome);
  bar.rotation.z = Math.PI * 0.5;
  bar.position.set(0, 0.99, 0.34);
  g.add(bar);

  // Round headlight + bezel
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.068, 0.12, 12), mats.metalDark);
  lamp.rotation.x = Math.PI * 0.5;
  lamp.position.set(0, 0.88, 0.48);
  g.add(lamp);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.065, 12), mats.lampEmissive);
  lens.position.set(0, 0.88, 0.542);
  g.add(lens);

  // Slight natural lean on kickstand
  g.rotation.z = 0.08;

  // Automatically upgrade to the user's uploaded 3D .glb motorcycle (falls back cleanly if not uploaded yet).
  // Source model front (handlebars/headlight) faces -Z, so rotate 180deg (Math.PI) to face forward (+Z).
  tryReplaceWithGlbModel(g, {
    urls: [
      '/models/Motorcycle by Poly by Google - dse64pqMKAR.glb',
      '/models/honda_70.glb',
    ],
    targetLength: 1.9,
    yawOffset: Math.PI,
    yOffset: 0,
  });

  return g;
}

/**
 * Classic red Punjabi village tractor (Massey-style multi-part composite).
 */
export function buildTractor(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const redPaint = new THREE.MeshPhysicalMaterial({
    color: 0xa42822,
    roughness: 0.34,
    metalness: 0.35,
    clearcoat: 0.72,
    clearcoatRoughness: 0.18,
  });
  const silverMat = new THREE.MeshStandardMaterial({ color: 0xbac0c6, roughness: 0.38, metalness: 0.75 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1d1e20, roughness: 0.92 });

  // Big rear lugged tires
  for (const sx of [-0.88, 0.88]) {
    const rearTire = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 0.38, 22), tireMat);
    rearTire.rotation.z = Math.PI * 0.5;
    rearTire.position.set(sx, 0.76, -0.82);
    rearTire.castShadow = true;
    rearTire.receiveShadow = true;
    g.add(rearTire);

    const rearRim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.4, 16), silverMat);
    rearRim.rotation.z = Math.PI * 0.5;
    rearRim.position.set(sx, 0.76, -0.82);
    g.add(rearRim);

    // Rear mudguard fender
    const fender = new THREE.Mesh(
      new THREE.CylinderGeometry(0.86, 0.86, 0.44, 16, 1, true, 0, Math.PI * 0.8),
      redPaint,
    );
    fender.rotation.z = Math.PI * 0.5;
    fender.rotation.x = Math.PI * 0.1;
    fender.position.set(sx, 0.78, -0.82);
    fender.material.side = THREE.DoubleSide;
    fender.castShadow = true;
    g.add(fender);

    // Small front wheels
    const frontTire = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.2, 16), tireMat);
    frontTire.rotation.z = Math.PI * 0.5;
    frontTire.position.set(sx * 0.86, 0.38, 1.24);
    frontTire.castShadow = true;
    g.add(frontTire);

    const frontRim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.22, 12), silverMat);
    frontRim.rotation.z = Math.PI * 0.5;
    frontRim.position.set(sx * 0.86, 0.38, 1.24);
    g.add(frontRim);
  }

  // Chassis & axle
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.42, 2.3), mats.metalDark);
  chassis.position.set(0, 0.74, 0.16);
  chassis.castShadow = true;
  g.add(chassis);

  // Sculpted red hood / engine cowling
  const hood = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.66, 1.78), redPaint);
  hood.position.set(0, 1.24, 0.48);
  hood.castShadow = true;
  hood.receiveShadow = true;
  g.add(hood);

  // Radiator grille
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.54, 0.08), silverMat);
  grille.position.set(0, 1.22, 1.38);
  g.add(grille);

  // Twin headlights
  for (const sx of [-0.46, 0.46]) {
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.1, 10), mats.lampEmissive);
    lamp.rotation.x = Math.PI * 0.5;
    lamp.position.set(sx, 1.18, 1.26);
    g.add(lamp);
  }

  // Vertical exhaust stack
  const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.048, 0.92, 10), mats.metalDark);
  stack.position.set(0.24, 1.98, 0.82);
  stack.castShadow = true;
  g.add(stack);

  // Driver seat + steering column
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.12, 0.48), mats.metalDark);
  seat.position.set(0, 1.46, -0.78);
  g.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.36, 0.1), mats.metalDark);
  back.position.set(0, 1.62, -0.98);
  g.add(back);

  const steerCol = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.66, 8), mats.metalDark);
  steerCol.position.set(0, 1.56, -0.25);
  steerCol.rotation.x = 0.52;
  g.add(steerCol);

  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.022, 8, 18), mats.metalDark);
  wheel.position.set(0, 1.84, -0.4);
  wheel.rotation.x = -0.96;
  g.add(wheel);

  return g;
}

/**
 * Wooden village produce handcart (Rehri).
 */
export function buildRehriCart(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const bed = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.12, 2.0), mats.woodWeathered);
  bed.position.y = 0.72;
  bed.castShadow = true;
  bed.receiveShadow = true;
  g.add(bed);

  // Side rails
  for (const sx of [-0.56, 0.56]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 2.0), mats.woodDark);
    rail.position.set(sx, 0.88, 0);
    rail.castShadow = true;
    g.add(rail);
  }
  // Push handles
  for (const sx of [-0.48, 0.48]) {
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.68, 8), mats.woodDark);
    handle.rotation.x = Math.PI * 0.5;
    handle.position.set(sx, 0.74, -1.28);
    g.add(handle);
  }
  // Wheels
  for (const sx of [-0.64, 0.64]) {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.035, 8, 16), mats.woodDark);
    wheel.rotation.y = Math.PI * 0.5;
    wheel.position.set(sx, 0.35, 0.1);
    wheel.castShadow = true;
    g.add(wheel);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 8), mats.metalDark);
    hub.rotation.z = Math.PI * 0.5;
    hub.position.set(sx, 0.35, 0.1);
    g.add(hub);
  }
  // Support legs
  for (const sx of [-0.46, 0.46]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.68, 0.06), mats.woodDark);
    leg.position.set(sx, 0.34, -0.78);
    leg.castShadow = true;
    g.add(leg);
  }
  // Wooden produce crates + colorful natural fruits/veg mounds
  const crateColors = [0x8c9e44, 0xc26c34, 0xa83830, 0x5c7f38];
  for (let i = 0; i < 4; i++) {
    const cx = i % 2 === 0 ? -0.26 : 0.26;
    const cz = i < 2 ? -0.38 : 0.38;
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.18, 0.56), mats.woodWeathered);
    crate.position.set(cx, 0.87, cz);
    crate.castShadow = true;
    g.add(crate);
    const mound = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 10, 8),
      new THREE.MeshStandardMaterial({ color: crateColors[i], roughness: 0.78 }),
    );
    mound.scale.set(0.95, 0.45, 1.15);
    mound.position.set(cx, 0.96, cz);
    g.add(mound);
  }
  return g;
}

/**
 * Multi-part sculpted modern car (Sedan / SUV / Hatchback) with metallic clearcoat,
 * tinted reflective glass cabin, alloy wheels, lights, mirrors & Pakistani plate.
 */
export function buildCar(
  mats: MaterialLibrary,
  bodyColor: number,
  variant: 'sedan' | 'suv' | 'hatch' = 'sedan',
): THREE.Group {
  const g = new THREE.Group();
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: bodyColor,
    roughness: 0.2,
    metalness: 0.55,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1b1c1f, roughness: 0.9 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xc8cdd2, roughness: 0.25, metalness: 0.88 });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xb82422,
    emissive: 0x991818,
    emissiveIntensity: 0.4,
    roughness: 0.2,
  });

  const length = variant === 'suv' ? 4.55 : variant === 'hatch' ? 3.8 : 4.45;
  const width = variant === 'suv' ? 1.88 : 1.78;
  const beltY = variant === 'suv' ? 0.98 : 0.84;
  const roofY = variant === 'suv' ? 1.72 : 1.44;
  const halfL = length * 0.5;

  // Sculpted side profile extruded horizontally with bevels
  const shape = new THREE.Shape();
  shape.moveTo(-halfL, 0.28);
  shape.lineTo(-halfL + 0.14, beltY - 0.04);
  if (variant === 'suv') {
    shape.lineTo(-halfL + 0.42, roofY);
    shape.lineTo(halfL - 1.38, roofY);
    shape.lineTo(halfL - 0.92, beltY + 0.06);
  } else if (variant === 'hatch') {
    shape.lineTo(-halfL + 0.36, roofY);
    shape.lineTo(halfL - 1.25, roofY);
    shape.lineTo(halfL - 0.8, beltY + 0.02);
  } else {
    shape.lineTo(-halfL + 0.65, beltY + 0.04);
    shape.lineTo(-halfL + 1.15, roofY);
    shape.lineTo(halfL - 1.38, roofY);
    shape.lineTo(halfL - 0.88, beltY + 0.02);
  }
  shape.lineTo(halfL - 0.08, beltY - 0.14);
  shape.lineTo(halfL, 0.42);
  shape.lineTo(halfL - 0.06, 0.28);
  shape.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(shape, {
    depth: width - 0.16,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 3,
  });
  // Rotate so length aligns with Z axis and center on X
  bodyGeo.translate(0, 0, -(width - 0.16) * 0.5);
  bodyGeo.rotateY(-Math.PI * 0.5);
  const body = new THREE.Mesh(bodyGeo, paintMat);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Dark tinted greenhouse glass wrap (windshield, side windows, rear glass)
  const glassW = width - 0.08;
  const glassL = variant === 'suv' ? 2.45 : variant === 'hatch' ? 1.98 : 2.05;
  const glassZ = variant === 'suv' ? -0.35 : variant === 'hatch' ? -0.26 : -0.18;
  const glassH = roofY - beltY - 0.08;
  const glassBox = new THREE.Mesh(new THREE.BoxGeometry(glassW, glassH, glassL), mats.glassTinted);
  glassBox.position.set(0, beltY + glassH * 0.5 + 0.02, glassZ);
  g.add(glassBox);

  // Roof cap slightly above glass to frame cleanly
  const roof = new THREE.Mesh(new THREE.BoxGeometry(width - 0.22, 0.07, glassL - 0.18), paintMat);
  roof.position.set(0, roofY + 0.02, glassZ);
  g.add(roof);

  // Front grille & bumpers
  const grille = new THREE.Mesh(new THREE.BoxGeometry(width * 0.56, 0.2, 0.08), mats.metalDark);
  grille.position.set(0, 0.54, halfL + 0.04);
  g.add(grille);

  // Headlights & taillights
  for (const sx of [-width * 0.34, width * 0.34]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.06), mats.lampEmissive);
    hl.position.set(sx, 0.62, halfL + 0.04);
    g.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.06), tailMat);
    tl.position.set(sx, beltY - 0.14, -halfL - 0.04);
    g.add(tl);
    // Side mirrors
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.12), paintMat);
    mirror.position.set(sx > 0 ? width * 0.56 : -width * 0.56, beltY + 0.09, halfL * 0.28);
    g.add(mirror);
  }

  // Pakistani green-top license plates
  const plateGeo = new THREE.PlaneGeometry(0.42, 0.12);
  const fPlate = new THREE.Mesh(plateGeo, mats.licensePlate);
  fPlate.position.set(0, 0.4, halfL + 0.08);
  g.add(fPlate);
  const rPlate = new THREE.Mesh(plateGeo, mats.licensePlate);
  rPlate.position.set(0, 0.58, -halfL - 0.08);
  rPlate.rotation.y = Math.PI;
  g.add(rPlate);

  // 4 Rubber tires + alloy rims
  const wheelR = variant === 'suv' ? 0.37 : 0.31;
  const wzFront = halfL - 0.82;
  const wzRear = -halfL + 0.82;
  for (const wz of [wzFront, wzRear]) {
    for (const sx of [-width * 0.46, width * 0.46]) {
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(wheelR, wheelR, 0.22, 18), tireMat);
      tire.rotation.z = Math.PI * 0.5;
      tire.position.set(sx, wheelR, wz);
      tire.castShadow = true;
      g.add(tire);

      const rim = new THREE.Mesh(
        new THREE.CylinderGeometry(wheelR * 0.64, wheelR * 0.64, 0.24, 12),
        rimMat,
      );
      rim.rotation.z = Math.PI * 0.5;
      rim.position.set(sx, wheelR, wz);
      g.add(rim);
    }
  }

  // Contact shadow underneath car
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(width + 0.7, length + 0.8), mats.contactShadow);
  shadow.rotation.x = -Math.PI * 0.5;
  shadow.position.y = 0.015;
  g.add(shadow);

  return g;
}

/**
 * Iconic green & yellow Pakistani CNG Auto-Rickshaw (three-wheeler).
 */
export function buildAutoRickshaw(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const greenMat = new THREE.MeshPhysicalMaterial({
    color: 0x1c6939,
    roughness: 0.32,
    metalness: 0.35,
    clearcoat: 0.78,
  });
  const yellowMat = new THREE.MeshStandardMaterial({
    color: 0xd4a428,
    roughness: 0.68,
    metalness: 0.05,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1c1e20, roughness: 0.9 });

  // Lower green body
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.58, 2.3), greenMat);
  chassis.position.set(0, 0.52, -0.08);
  chassis.castShadow = true;
  g.add(chassis);

  // Tapered front nose fairing
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.72, 0.62), greenMat);
  nose.position.set(0, 0.64, 1.05);
  nose.castShadow = true;
  g.add(nose);

  // Front windshield frame + glass
  const ws = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.62, 0.06), mats.glassTinted);
  ws.position.set(0, 1.24, 0.88);
  ws.rotation.x = -0.18;
  g.add(ws);

  // Curved yellow roof canopy
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.66, 2.02, 14, 1, false, 0, Math.PI), yellowMat);
  roof.rotation.z = Math.PI * 0.5;
  roof.rotation.y = Math.PI * 0.5;
  roof.scale.set(1.0, 0.56, 1.0);
  roof.position.set(0, 1.56, -0.08);
  roof.castShadow = true;
  g.add(roof);

  // Side support pillars
  for (const sx of [-0.56, 0.56]) {
    const fPost = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.82, 6), greenMat);
    fPost.position.set(sx, 1.22, 0.8);
    g.add(fPost);
    const rPost = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.84, 6), greenMat);
    rPost.position.set(sx, 1.22, -0.96);
    g.add(rPost);
  }
  const backPanel = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.78, 0.1), yellowMat);
  backPanel.position.set(0, 1.18, -1.04);
  g.add(backPanel);

  // Headlight + chrome bumper
  const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 12), mats.lampEmissive);
  hl.rotation.x = Math.PI * 0.5;
  hl.position.set(0, 0.68, 1.38);
  g.add(hl);

  // 3 wheels (1 front, 2 rear)
  const wheelCoords: Array<[number, number]> = [
    [0, 1.12],
    [-0.58, -0.78],
    [0.58, -0.78],
  ];
  for (const [wx, wz] of wheelCoords) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.14, 14), tireMat);
    t.rotation.z = Math.PI * 0.5;
    t.position.set(wx, 0.22, wz);
    t.castShadow = true;
    g.add(t);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.16, 10), mats.chrome);
    rim.rotation.z = Math.PI * 0.5;
    rim.position.set(wx, 0.22, wz);
    g.add(rim);
  }

  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 2.9), mats.contactShadow);
  shadow.rotation.x = -Math.PI * 0.5;
  shadow.position.y = 0.015;
  g.add(shadow);

  return g;
}

/**
 * Weathered concrete/steel Pakistani electric pole with cross-arm & insulators.
 */
export function buildElectricPole(mats: MaterialLibrary, withTransformer = false): THREE.Group {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 8.2, 8), mats.concrete);
  pole.position.y = 4.1;
  pole.castShadow = true;
  g.add(pole);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.09, 0.09), mats.steelPole);
  arm.position.y = 7.45;
  arm.castShadow = true;
  g.add(arm);

  const lowerArm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.07, 0.07), mats.steelPole);
  lowerArm.position.y = 6.65;
  g.add(lowerArm);

  const insMat = new THREE.MeshStandardMaterial({ color: 0xe6e4de, roughness: 0.28 });
  for (const ix of [-0.9, 0, 0.9]) {
    const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.16, 8), insMat);
    ins.position.set(ix, 7.56, 0);
    g.add(ins);
  }

  if (withTransformer) {
    const xf = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.86, 0.52), mats.steelPole);
    xf.position.set(0, 5.2, 0.36);
    xf.castShadow = true;
    g.add(xf);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.72, 0.12), mats.metalDark);
    fin.position.set(0, 5.2, 0.58);
    g.add(fin);
  }

  return g;
}

/**
 * Sagging overhead catenary wire connecting two 3D points.
 */
export function buildCatenaryWire(
  a: THREE.Vector3,
  b: THREE.Vector3,
  sag = 0.72,
  radius = 0.016,
): THREE.Mesh {
  const mid = a.clone().lerp(b, 0.5);
  mid.y -= sag;
  const curve = new THREE.CatmullRomCurve3([a, mid, b]);
  const geo = new THREE.TubeGeometry(curve, 14, radius, 4, false);
  const mat = new THREE.MeshBasicMaterial({ color: 0x1c1e22 });
  return new THREE.Mesh(geo, mat);
}

/**
 * Double-arm modern urban boulevard street lamp.
 */
export function buildStreetLamp(mats: MaterialLibrary, doubleArm = true): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.45, 10), mats.concreteDark);
  base.position.y = 0.225;
  g.add(base);

  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.11, 7.4, 10), mats.steelPole);
  post.position.y = 4.05;
  post.castShadow = true;
  g.add(post);

  const sides = doubleArm ? [-1, 1] : [1];
  for (const s of sides) {
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 7.3, 0),
      new THREE.Vector3(s * 0.75, 7.75, 0),
      new THREE.Vector3(s * 1.45, 7.62, 0),
    ]);
    const arm = new THREE.Mesh(new THREE.TubeGeometry(armCurve, 8, 0.038, 6, false), mats.steelPole);
    arm.castShadow = true;
    g.add(arm);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.2), mats.metalDark);
    head.position.set(s * 1.52, 7.6, 0);
    g.add(head);

    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 0.15), mats.lampEmissive);
    bulb.position.set(s * 1.52, 7.54, 0);
    g.add(bulb);
  }

  return g;
}

/**
 * Pakistani urban traffic signal mast.
 */
export function buildTrafficSignal(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 5.2, 10), mats.metalDark);
  pole.position.y = 2.6;
  pole.castShadow = true;
  g.add(pole);

  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 3.2, 8), mats.metalDark);
  arm.rotation.z = Math.PI * 0.5;
  arm.position.set(1.5, 4.9, 0);
  g.add(arm);

  const box = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.92, 0.28), mats.metalDark);
  box.position.set(2.55, 4.65, 0);
  g.add(box);

  const colors = [
    { y: 4.92, c: 0xd93025 },
    { y: 4.65, c: 0xe6a722 },
    { y: 4.38, c: 0x20a452 },
  ];
  for (const l of colors) {
    const lens = new THREE.Mesh(
      new THREE.CircleGeometry(0.1, 12),
      new THREE.MeshBasicMaterial({ color: l.c }),
    );
    lens.position.set(2.55, l.y, 0.145);
    g.add(lens);
  }
  return g;
}

/**
 * Lightweight sculpted Pakistani dairy livestock (Cow, Buffalo, Goat, Hen)
 * with smooth organic proportions and gentle idle animation target pivots.
 */
export function buildLivestockAnimal(
  kind: 'cow' | 'buffalo' | 'goat' | 'hen',
): { group: THREE.Group; headPivot: THREE.Group } {
  const g = new THREE.Group();
  const headPivot = new THREE.Group();

  if (kind === 'hen') {
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xd4c2a2, roughness: 0.9 });
    const combMat = new THREE.MeshStandardMaterial({ color: 0xb83028, roughness: 0.7 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), bodyMat);
    body.scale.set(0.9, 0.85, 1.25);
    body.position.set(0, 0.2, 0);
    g.add(body);
    headPivot.position.set(0, 0.3, 0.16);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), bodyMat);
    headPivot.add(head);
    const comb = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.055, 0.07), combMat);
    comb.position.set(0, 0.08, 0.01);
    headPivot.add(comb);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.07, 6), new THREE.MeshStandardMaterial({ color: 0xd9a030 }));
    beak.rotation.x = Math.PI * 0.5;
    beak.position.set(0, -0.01, 0.09);
    headPivot.add(beak);
    g.add(headPivot);
    return { group: g, headPivot };
  }

  const isBuffalo = kind === 'buffalo';
  const isGoat = kind === 'goat';
  const sc = isGoat ? 0.56 : isBuffalo ? 1.12 : 1.0;
  const bodyColor = isBuffalo ? 0x262426 : isGoat ? 0xc2b8aa : 0xcfb99e;
  const patchColor = isBuffalo ? 0x1b191b : isGoat ? 0x6b5642 : 0x5c3e2a;

  const furMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.92 });
  const patchMat = new THREE.MeshStandardMaterial({ color: patchColor, roughness: 0.94 });
  const hornMat = new THREE.MeshStandardMaterial({ color: 0x3b3530, roughness: 0.65 });

  // Torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.62, 1.48), furMat);
  torso.position.set(0, 0.88, 0);
  torso.castShadow = true;
  g.add(torso);

  // Subtle shoulder/flank patch for authentic Sahiwal/Desi look
  const patch = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.34, 0.62), patchMat);
  patch.position.set(0, 0.96, 0.16);
  g.add(patch);

  // 4 legs
  const legGeo = new THREE.CylinderGeometry(0.075, 0.055, 0.64, 7);
  for (const [lx, lz] of [
    [-0.22, 0.52],
    [0.22, 0.52],
    [-0.22, -0.52],
    [0.22, -0.52],
  ]) {
    const leg = new THREE.Mesh(legGeo, patchMat);
    leg.position.set(lx, 0.32, lz);
    g.add(leg);
  }

  // Head + snout + horns
  headPivot.position.set(0, 1.06, 0.72);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.46), furMat);
  head.position.set(0, 0.04, 0.22);
  headPivot.add(head);
  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.18), patchMat);
  snout.position.set(0, -0.05, 0.46);
  headPivot.add(snout);
  for (const s of [-1, 1]) {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.04, isBuffalo ? 0.28 : 0.18, 6), hornMat);
    horn.position.set(s * 0.18, 0.26, 0.14);
    horn.rotation.z = s * -0.65;
    horn.rotation.x = isBuffalo ? -0.45 : -0.15;
    headPivot.add(horn);
  }
  g.add(headPivot);
  g.scale.setScalar(sc);
  return { group: g, headPivot };
}

/**
 * Compact Pakistani roadside Petrol Pump station with red/white canopy & fuel dispenser.
 */
export function buildPetrolPump(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const redMat = new THREE.MeshStandardMaterial({ color: 0x9e2522, roughness: 0.48 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xe6e3dc, roughness: 0.62 });

  const pad = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.12, 4.4), mats.concrete);
  pad.position.y = 0.06;
  pad.receiveShadow = true;
  g.add(pad);

  for (const px of [-2.2, 2.2]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.6, 0.28), whiteMat);
    col.position.set(px, 1.85, 0);
    col.castShadow = true;
    g.add(col);
  }

  const canopy = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.56, 4.6), redMat);
  canopy.position.set(0, 3.75, 0);
  canopy.castShadow = true;
  g.add(canopy);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(6.24, 0.16, 4.64), whiteMat);
  stripe.position.set(0, 3.62, 0);
  g.add(stripe);

  // Two fuel dispenser machines
  for (const dx of [-0.95, 0.95]) {
    const pump = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.48, 0.48), whiteMat);
    pump.position.set(dx, 0.86, 0);
    pump.castShadow = true;
    g.add(pump);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.28, 0.52), redMat);
    cap.position.set(dx, 1.56, 0);
    g.add(cap);
    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.04), mats.metalDark);
    screen.position.set(dx, 1.18, 0.25);
    g.add(screen);
  }

  return g;
}
