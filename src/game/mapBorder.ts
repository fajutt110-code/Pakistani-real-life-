import * as THREE from 'three';

export interface ScenicBorderOptions {
  theme: 'village' | 'city';
  passDir: 'north' | 'south';
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

export interface ScenicBorderRig {
  group: THREE.Group;
  update: (elapsed: number) => void;
  dispose: () => void;
}

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Builds scenic Pakistani foothills/mountains (Margalla / Salt Range style) around map bounds
 * with a clean open valley pass for the GT Road highway, roadside concrete barriers, and soaring birds.
 */
export function buildScenicMapBorder(opts: ScenicBorderOptions): ScenicBorderRig {
  const { theme, passDir, bounds } = opts;
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const rng = seeded(theme === 'village' ? 4409 : 7723);

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  // Faceted low-poly materials matching Punjab & Margalla mountain palettes
  const foothillMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: theme === 'village' ? 0x5c7344 : 0x556c47,
      roughness: 0.96,
      flatShading: true,
    }),
  );
  const rockMidMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: theme === 'village' ? 0x7d725c : 0x6f7268,
      roughness: 0.94,
      flatShading: true,
    }),
  );
  const peakFarMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: theme === 'village' ? 0x878d8e : 0x768391,
      roughness: 0.98,
      flatShading: true,
    }),
  );
  const snowCapMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdce2e8,
      roughness: 0.9,
      flatShading: true,
    }),
  );

  // Check whether an angle/position sits inside the GT Road highway valley pass opening
  const inPassOpening = (x: number, z: number) => {
    if (passDir === 'north') return z < -60 && Math.abs(x) < 16.5;
    return z > 52 && Math.abs(x) < 16.5;
  };

  // Helper to build a natural multi-ridge mountain mound
  const addPeak = (
    x: number,
    z: number,
    radius: number,
    height: number,
    mat: THREE.Material,
    addCap = false,
  ) => {
    const geo = trackGeo(new THREE.ConeGeometry(radius, height, 6 + Math.floor(rng() * 3), 1));
    // Slight organic vertex jitter so no two hills look identical
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const py = pos.getY(i);
      if (py < height * 0.45) {
        pos.setX(i, pos.getX(i) * (0.85 + rng() * 0.32));
        pos.setZ(i, pos.getZ(i) * (0.85 + rng() * 0.32));
      }
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, height * 0.46 - 0.8, z);
    m.rotation.y = rng() * Math.PI * 2;
    m.castShadow = false;
    m.receiveShadow = false;
    group.add(m);

    if (addCap && height > 28) {
      const capH = height * 0.22;
      const capGeo = trackGeo(new THREE.ConeGeometry(radius * 0.24, capH, 6));
      const cap = new THREE.Mesh(capGeo, snowCapMat);
      cap.position.set(x, height * 0.46 - 0.8 + height * 0.39, z);
      cap.rotation.y = m.rotation.y;
      cap.castShadow = false;
      cap.receiveShadow = false;
      group.add(cap);
    }
  };

  // 1. Inner lush green foothills (close enough to feel grounded right behind the border!)
  const foothillCount = 34;
  for (let i = 0; i < foothillCount; i++) {
    const ang = (i / foothillCount) * Math.PI * 2;
    const rx = 104 + (rng() - 0.5) * 14;
    const rz = 98 + (rng() - 0.5) * 14;
    const px = Math.cos(ang) * rx;
    const pz = Math.sin(ang) * rz - 4;
    if (inPassOpening(px, pz)) continue;
    addPeak(px, pz, 18 + rng() * 11, 10 + rng() * 11, foothillMat, false);
  }

  // 2. Mid-ring rocky ridges (Salt Range / Margalla cliffs)
  const midCount = 30;
  for (let i = 0; i < midCount; i++) {
    const ang = (i / midCount) * Math.PI * 2 + 0.08;
    const rx = 128 + (rng() - 0.5) * 18;
    const rz = 122 + (rng() - 0.5) * 18;
    const px = Math.cos(ang) * rx;
    const pz = Math.sin(ang) * rz - 4;
    if (inPassOpening(px, pz)) continue;
    addPeak(px, pz, 26 + rng() * 14, 18 + rng() * 16, i % 3 === 0 ? foothillMat : rockMidMat, false);
  }

  // 3. Distant majestic peaks framing the horizon behind the foothills
  const farCount = 22;
  for (let i = 0; i < farCount; i++) {
    const ang = (i / farCount) * Math.PI * 2 + 0.14;
    const rx = 158 + (rng() - 0.5) * 20;
    const rz = 150 + (rng() - 0.5) * 20;
    const px = Math.cos(ang) * rx;
    const pz = Math.sin(ang) * rz - 4;
    if (passDir === 'north' && pz < -120 && Math.abs(px) < 22) continue;
    if (passDir === 'south' && pz > 110 && Math.abs(px) < 22) continue;
    const h = 28 + rng() * 24;
    addPeak(px, pz, 34 + rng() * 16, h, peakFarMat, h > 42);
  }

  // 4. Twin scenic valley gate cliffs flanking the GT Road pass opening!
  const passZ = passDir === 'north' ? -92 : 84;
  addPeak(-24, passZ, 16, 15, rockMidMat, false);
  addPeak(24, passZ, 16, 15, rockMidMat, false);

  // 5. Crisp painted red/white concrete jersey barriers along non-highway borders
  const barrierWhiteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe7e5e0, roughness: 0.85 }));
  const barrierRedMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.82 }));
  const bGeo = trackGeo(new THREE.BoxGeometry(3.4, 0.92, 0.62));
  const bGeoEW = trackGeo(new THREE.BoxGeometry(0.62, 0.92, 3.4));
  const capPostGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.34, 0.18));
  const amberMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.35, roughness: 0.4 }));

  const placeBarrierLineZ = (z: number, xStart: number, xEnd: number, skipPass: boolean) => {
    let idx = 0;
    for (let x = xStart; x <= xEnd; x += 4.4) {
      if (skipPass && Math.abs(x) < 10.5) continue;
      const m = new THREE.Mesh(bGeo, idx % 2 === 0 ? barrierWhiteMat : barrierRedMat);
      m.position.set(x, 0.46, z);
      group.add(m);
      if (idx % 4 === 0) {
        const ref = new THREE.Mesh(capPostGeo, amberMat);
        ref.position.set(x, 1.08, z);
        group.add(ref);
      }
      idx++;
    }
  };
  const placeBarrierLineX = (x: number, zStart: number, zEnd: number) => {
    let idx = 0;
    for (let z = zStart; z <= zEnd; z += 4.4) {
      const m = new THREE.Mesh(bGeoEW, idx % 2 === 0 ? barrierWhiteMat : barrierRedMat);
      m.position.set(x, 0.46, z);
      group.add(m);
      if (idx % 4 === 0) {
        const ref = new THREE.Mesh(capPostGeo, amberMat);
        ref.position.set(x, 1.08, z);
        group.add(ref);
      }
      idx++;
    }
  };

  placeBarrierLineZ(bounds.minZ - 1.2, bounds.minX + 2, bounds.maxX - 2, passDir === 'north');
  placeBarrierLineZ(bounds.maxZ + 1.2, bounds.minX + 2, bounds.maxX - 2, passDir === 'south');
  placeBarrierLineX(bounds.minX - 1.2, bounds.minZ + 2, bounds.maxZ - 2);
  placeBarrierLineX(bounds.maxX + 1.2, bounds.minZ + 2, bounds.maxZ - 2);

  // 6. Distant soaring birds gently circling above the mountains (tiny zero-cost living world detail!)
  const birdMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x1f2428, side: THREE.DoubleSide }));
  const wingGeo = trackGeo(new THREE.PlaneGeometry(0.95, 0.24));
  const birds: Array<{
    root: THREE.Group;
    leftW: THREE.Mesh;
    rightW: THREE.Mesh;
    radius: number;
    height: number;
    speed: number;
    phase: number;
    cx: number;
    cz: number;
  }> = [];
  for (let i = 0; i < 6; i++) {
    const bRoot = new THREE.Group();
    const lW = new THREE.Mesh(wingGeo, birdMat);
    lW.rotation.x = -Math.PI * 0.5;
    lW.position.x = -0.45;
    const rW = new THREE.Mesh(wingGeo, birdMat);
    rW.rotation.x = -Math.PI * 0.5;
    rW.position.x = 0.45;
    bRoot.add(lW, rW);
    group.add(bRoot);
    birds.push({
      root: bRoot,
      leftW: lW,
      rightW: rW,
      radius: 26 + rng() * 34,
      height: 22 + rng() * 16,
      speed: 0.14 + rng() * 0.08,
      phase: rng() * Math.PI * 2,
      cx: (rng() - 0.5) * 40,
      cz: (rng() - 0.5) * 40,
    });
  }

  return {
    group,
    update: (elapsed) => {
      for (const b of birds) {
        const a = elapsed * b.speed + b.phase;
        const bx = b.cx + Math.cos(a) * b.radius;
        const bz = b.cz + Math.sin(a) * b.radius;
        b.root.position.set(bx, b.height + Math.sin(elapsed * 0.7 + b.phase) * 1.4, bz);
        b.root.rotation.y = -a;
        const flap = Math.sin(elapsed * 5.2 + b.phase * 2) * 0.42;
        b.leftW.rotation.z = flap;
        b.rightW.rotation.z = -flap;
      }
    },
    dispose: () => {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
