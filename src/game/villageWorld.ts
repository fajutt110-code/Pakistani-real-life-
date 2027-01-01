import * as THREE from 'three';
import { MaterialLibrary } from './materials';
import {
  TextureBundle,
  createSignboardTexture,
} from './textures';
import {
  buildBroadleafTree,
  buildCatenaryWire,
  buildCharpai,
  buildDatePalm,
  buildElectricPole,
  buildHandPump,
  buildLivestockAnimal,
  buildMatka,
  buildMotorcycle,
  buildPetrolPump,
  buildRehriCart,
  buildTractor,
  buildVehicleById,
} from './props';
import { createPakistaniCharacter, HumanCharacter } from './character';
import { CharacterRole } from './characterLoader';
import { ColliderBox, DrivableVehicle, InteractionZone, WorldContext } from './types';
import { createExactGlbProp, mountExactGlb, WORLD_GLB } from './worldAssetLoader';
import { buildScenicMapBorder } from './mapBorder';
import { getGlbVehicleSpec } from './vehicleCatalog';

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function groundHeightAt(x: number, z: number): number {
  // Keep entire expanded village open-world ring highway, roads & districts flat
  if (Math.abs(x) < 80 && z > -78 && z < 68) return 0;
  // Gentle rural Punjab bunds & distant swells beyond outer ring highway
  const far = Math.max(0, Math.min(1, (Math.hypot(x, z) - 86) / 48));
  return (Math.sin(x * 0.035) * Math.cos(z * 0.032) * 0.65 + Math.sin((x + z) * 0.02) * 0.45) * far;
}

export function buildVillageWorld(
  mats: MaterialLibrary,
  textures: TextureBundle,
): WorldContext {
  const group = new THREE.Group();
  const colliders: ColliderBox[] = [];
  const extraTextures: THREE.Texture[] = [];
  const extraGeos: THREE.BufferGeometry[] = [];
  const extraMats: THREE.Material[] = [];
  const npcs: Array<{
    char: HumanCharacter;
    baseZ: number;
    baseX?: number;
    x: number;
    range: number;
    speed: number;
    curSpeed?: number;
    dir: number;
    axis?: 'x' | 'z';
    phase: number;
    waitTimer?: number;
  }> = [];
  const movingVillageTraffic: Array<{
    id: string;
    modelId: string;
    name: string;
    mesh: THREE.Group;
    driver: ReturnType<typeof createPakistaniCharacter>;
    pose: 'bike' | 'tractor' | 'car' | 'bus';
    axis: 'x' | 'z';
    dir: 1 | -1;
    speed: number;
    curSpeed?: number;
    baseLane: number;
    laneOffset: number;
    waitTime: number;
    hornCooldown: number;
    min: number;
    max: number;
  }> = [];
  const steamSprites: Array<{ sprite: THREE.Sprite; basePos: THREE.Vector3; phase: number }> = [];
  const lampBulbs: THREE.MeshStandardMaterial[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    extraGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    extraMats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    extraTextures.push(t);
    return t;
  };

  // --- 1. Expansive Rural Terrain ---
  const terrainGeo = trackGeo(new THREE.PlaneGeometry(360, 360, 72, 72));
  terrainGeo.rotateX(-Math.PI * 0.5);
  const tPos = terrainGeo.attributes.position;
  for (let i = 0; i < tPos.count; i++) {
    const x = tPos.getX(i);
    const z = tPos.getZ(i);
    tPos.setY(i, groundHeightAt(x, z));
  }
  terrainGeo.computeVertexNormals();
  const terrain = new THREE.Mesh(terrainGeo, mats.grassField);
  terrain.receiveShadow = true;
  group.add(terrain);

  // --- 2. Main Village Roads (Clear Y separation to prevent shadow/Z-fighting flicker) ---
  const mainDirt = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(8.4, 150)), mats.dirtRoad);
  mainDirt.rotation.x = -Math.PI * 0.5;
  mainDirt.position.set(0, 0.035, -20);
  mainDirt.receiveShadow = true;
  group.add(mainDirt);

  // Central rural brick soling strip (kharanj)
  const kharanj = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(4.2, 72)), mats.brickPaving);
  kharanj.rotation.x = -Math.PI * 0.5;
  kharanj.position.set(0, 0.06, -10);
  kharanj.receiveShadow = true;
  group.add(kharanj);

  // Cross lane leading West (Farming District) <-> East (Dairy & Mosque)
  const crossLane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(118, 5.8)), mats.dirtRoad);
  crossLane.rotation.x = -Math.PI * 0.5;
  crossLane.position.set(0, 0.03, -4);
  crossLane.receiveShadow = true;
  group.add(crossLane);

  // South Residential Mohalla Lane (3 Buyable Village Houses!)
  const southLane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(102, 6.2)), mats.dirtRoad);
  southLane.rotation.x = -Math.PI * 0.5;
  southLane.position.set(0, 0.03, 22);
  southLane.receiveShadow = true;
  group.add(southLane);

  // North Bypass Road (School / Petrol Pump / Highway Adda)
  const northBypass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(156, 5.8)), mats.dirtRoad);
  northBypass.rotation.x = -Math.PI * 0.5;
  northBypass.position.set(0, 0.03, -34);
  northBypass.receiveShadow = true;
  group.add(northBypass);

  // --- DEDICATED VILLAGE -> CITY GT ROAD HIGHWAY (x = 0, z = -34..-94, seamless drive-through!) ---
  const gtRoadV = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(11.6, 62)), mats.asphalt);
  gtRoadV.rotation.x = -Math.PI * 0.5;
  gtRoadV.position.set(0, 0.042, -64);
  gtRoadV.receiveShadow = true;
  group.add(gtRoadV);

  const gtDashMatV = trackMat(new THREE.MeshStandardMaterial({ color: 0xf0ead8, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2 }));
  const gtAmberMatV = trackMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.72, polygonOffset: true, polygonOffsetFactor: -2 }));
  for (let z = -38; z >= -90; z -= 5.8) {
    const dash = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.24, 3.0)), gtDashMatV);
    dash.rotation.x = -Math.PI * 0.5;
    dash.position.set(0, 0.052, z);
    group.add(dash);
  }
  for (const side of [-1, 1]) {
    const curb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 0.16, 62)), mats.curbStripe);
    curb.position.set(side * 6.0, 0.08, -64);
    group.add(curb);
    // Roadside edge stripe
    const edge = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.16, 60)), gtAmberMatV);
    edge.rotation.x = -Math.PI * 0.5;
    edge.position.set(side * 5.2, 0.05, -64);
    group.add(edge);
  }
  // Overhead Motorway Gantry Arch: "GT ROAD -> CITY" (wide open drive-through center lane!)
  const gtArchMatV = trackMat(new THREE.MeshStandardMaterial({ color: 0x165e39, roughness: 0.52 }));
  for (const px of [-6.8, 6.8]) {
    const pillar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.8, 6.8, 0.8)), mats.concreteDark);
    pillar.position.set(px, 3.4, -46);
    pillar.castShadow = true;
    group.add(pillar);
    colliders.push({ minX: px - 0.5, maxX: px + 0.5, minZ: -46.5, maxZ: -45.5 });
  }
  const gtBeamV = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(14.8, 0.9, 0.9)), gtArchMatV);
  gtBeamV.position.set(0, 6.6, -46);
  group.add(gtBeamV);
  const gtSignTexV = trackTex(createSignboardTexture({
    title: 'GT ROAD → CITY (DIRECT)',
    urdu: 'جی ٹی روڈ · شہر کی طرف',
    subtitle: 'DRIVE STRAIGHT TO ENTER CITY',
    bgColor: '#135733',
  }));
  const gtSignV = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(9.2, 1.55, 0.18)),
    trackMat(new THREE.MeshStandardMaterial({ map: gtSignTexV, roughness: 0.45 })),
  );
  gtSignV.position.set(0, 6.2, -45.4);
  group.add(gtSignV);
  // Village Exit Toll Booths (flanking sides — center lane wide open!)
  for (const tx of [-7.6, 7.6]) {
    const booth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.9, 2.7, 2.4)), mats.plasterCool);
    booth.position.set(tx, 1.35, -58);
    booth.castShadow = true;
    group.add(booth);
    const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.5, 0.25, 3.0)), gtArchMatV);
    roof.position.set(tx, 2.8, -58);
    group.add(roof);
  }
  const tollCanopyV = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(17.8, 0.45, 3.6)), gtArchMatV);
  tollCanopyV.position.set(0, 4.9, -58);
  group.add(tollCanopyV);
  // Roadside KM milestone posts & glowing asphalt chevrons leading North
  for (const kz of [-40, -52, -66, -78]) {
    const chev = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.6, 0.9)), gtAmberMatV);
    chev.rotation.x = -Math.PI * 0.5;
    chev.position.set(-2.6, 0.055, kz);
    group.add(chev);
    const post = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 1.1, 0.25)), gtArchMatV);
    post.position.set(6.7, 0.55, kz);
    group.add(post);
  }

  // --- GTA-SCALE OUTER RURAL RING HIGHWAY (x = ±74, z = -72 / +62) ---
  const ringNSGeo = trackGeo(new THREE.PlaneGeometry(6.8, 142));
  for (const rx of [-74, 74]) {
    const road = new THREE.Mesh(ringNSGeo, mats.asphalt);
    road.rotation.x = -Math.PI * 0.5;
    road.position.set(rx, 0.022, -5);
    road.receiveShadow = true;
    group.add(road);
  }
  const ringEWGeo = trackGeo(new THREE.PlaneGeometry(156, 6.8));
  for (const rz of [-72, 62]) {
    const road = new THREE.Mesh(ringEWGeo, mats.asphalt);
    road.rotation.x = -Math.PI * 0.5;
    road.position.set(0, 0.022, rz);
    road.receiveShadow = true;
    group.add(road);
  }

  // East Irrigation Canal (Nehar) with concrete banks & wooden bridge!
  const canalWater = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(6.2, 128)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x26799c, roughness: 0.16, metalness: 0.25 })),
  );
  canalWater.rotation.x = -Math.PI * 0.5;
  canalWater.position.set(58, 0.04, -5);
  group.add(canalWater);
  for (const bz of [-4, 22, -34]) {
    const bridgeDeck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(8.6, 0.32, 6.6)), mats.concrete);
    bridgeDeck.position.set(58, 0.18, bz);
    group.add(bridgeDeck);
  }

  // Vast West Agricultural Fields Strip (multi-crop Punjab landscape!)
  const fieldPatchSpecs = [
    { x: -52, z: -52, w: 26, d: 24, c: 0x628034 },
    { x: -52, z: -18, w: 26, d: 22, c: 0x7c8f3a },
    { x: -52, z: 12, w: 26, d: 20, c: 0x4e7532 },
    { x: -52, z: 42, w: 26, d: 22, c: 0x8f8a3c },
    { x: 34, z: -54, w: 32, d: 20, c: 0x567a34 },
    { x: 34, z: 44, w: 28, d: 18, c: 0x6f8436 },
  ];
  for (const fp of fieldPatchSpecs) {
    const mesh = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(fp.w, fp.d)),
      trackMat(new THREE.MeshStandardMaterial({ color: fp.c, roughness: 0.96 })),
    );
    mesh.rotation.x = -Math.PI * 0.5;
    mesh.position.set(fp.x, 0.032, fp.z);
    group.add(mesh);
  }

  // --- 3. Helper: Traditional Pakistani Brick House (Pucca Ghar) ---
  const buildBrickHouse = ({
    x,
    z,
    w,
    d,
    h,
    rotY,
    wallMat,
    accentMat,
    stories = 1,
    hasTank = true,
  }: {
    x: number;
    z: number;
    w: number;
    d: number;
    h: number;
    rotY: number;
    wallMat: THREE.Material;
    accentMat: THREE.Material;
    stories?: number;
    hasTank?: boolean;
  }) => {
    const house = new THREE.Group();
    house.position.set(x, 0, z);
    house.rotation.y = rotY;

    // Raised concrete plinth
    const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.5, 0.36, d + 0.5)), mats.concrete);
    plinth.position.y = 0.18;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    house.add(plinth);

    const totalH = h * stories;
    // Main masonry mass
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, totalH, d)), wallMat);
    body.position.y = 0.36 + totalH * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    house.add(body);

    // Concrete horizontal slab cornice between stories & roofline
    for (let s = 1; s <= stories; s++) {
      const slab = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w + 0.55, 0.24, d + 0.55)),
        accentMat,
      );
      slab.position.y = 0.36 + s * h;
      slab.castShadow = true;
      slab.receiveShadow = true;
      house.add(slab);
    }

    // Rooftop parapet wall + decorative recessed coping
    const pY = 0.36 + totalH + 0.12;
    const pH = 0.92;
    const pThick = 0.24;
    const frontP = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.2, pH, pThick)), wallMat);
    frontP.position.set(0, pY + pH * 0.5, d * 0.5);
    frontP.castShadow = true;
    house.add(frontP);
    const backP = frontP.clone();
    backP.position.z = -d * 0.5;
    house.add(backP);
    const leftP = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(pThick, pH, d + 0.2)), wallMat);
    leftP.position.set(-w * 0.5, pY + pH * 0.5, 0);
    leftP.castShadow = true;
    house.add(leftP);
    const rightP = leftP.clone();
    rightP.position.x = w * 0.5;
    house.add(rightP);

    // Coping cap trim
    const capF = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.35, 0.1, 0.34)), accentMat);
    capF.position.set(0, pY + pH + 0.05, d * 0.5);
    house.add(capF);

    // Carved dark Sheesham wooden main double door + frame + step
    const doorW = 1.55;
    const doorH = 2.25;
    const doorFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(doorW + 0.28, doorH + 0.2, 0.18)), mats.woodDark);
    doorFrame.position.set(-w * 0.18, 0.36 + doorH * 0.5, d * 0.5 + 0.04);
    house.add(doorFrame);
    const door = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(doorW, doorH)), mats.woodDoor);
    door.position.set(-w * 0.18, 0.36 + doorH * 0.5, d * 0.5 + 0.14);
    house.add(door);

    const step = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(doorW + 0.65, 0.22, 0.65)), mats.concrete);
    step.position.set(-w * 0.18, 0.11, d * 0.5 + 0.42);
    step.receiveShadow = true;
    house.add(step);

    // Front recessed windows with wrought-iron security grilles (jaali) + chajja sunshades
    for (let s = 0; s < stories; s++) {
      const winPositions = s === 0 ? [w * 0.25] : [-w * 0.24, w * 0.24];
      for (const wx of winPositions) {
        const wy = 0.36 + s * h + 1.65;
        const winBg = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.18, 1.28)), mats.windowGlow);
        winBg.position.set(wx, wy, d * 0.5 + 0.03);
        house.add(winBg);
        const grille = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.22, 1.32)), mats.windowGrate);
        grille.position.set(wx, wy, d * 0.5 + 0.08);
        house.add(grille);
        const chajja = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.58, 0.12, 0.55)), accentMat);
        chajja.position.set(wx, wy + 0.72, d * 0.5 + 0.26);
        chajja.castShadow = true;
        house.add(chajja);
      }
    }

    // Rainwater spout (parnala)
    const spout = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.1, 0.58)), mats.steelPole);
    spout.position.set(w * 0.36, pY + 0.08, d * 0.5 + 0.32);
    house.add(spout);

    // Rooftop water tank (blue/black plastic cylinder)
    if (hasTank) {
      const tankMat = Math.random() > 0.4 ? mats.waterTankBlue : mats.waterTankBlack;
      const tank = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.58, 0.58, 1.15, 14)), tankMat);
      tank.position.set(w * 0.22, pY + 0.58, -d * 0.18);
      tank.castShadow = true;
      house.add(tank);
      const lid = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.26, 0.14, 10)), tankMat);
      lid.position.set(w * 0.22, pY + 1.2, -d * 0.18);
      house.add(lid);
    }

    // Low courtyard boundary wall (char-dewari) facing road on selected houses
    if (w > 8) {
      const wallL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w * 0.34, 1.55, 0.26)), wallMat);
      wallL.position.set(-w * 0.33, 0.775, d * 0.5 + 2.2);
      wallL.castShadow = true;
      house.add(wallL);
      const wallR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w * 0.34, 1.55, 0.26)), wallMat);
      wallR.position.set(w * 0.33, 0.775, d * 0.5 + 2.2);
      wallR.castShadow = true;
      house.add(wallR);
      const gate = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w * 0.28, 1.65, 0.08)),
        mats.metalDark,
      );
      gate.position.set(0, 0.825, d * 0.5 + 2.2);
      house.add(gate);
    }

    // Keep ONLY the cozy small house GLB model (cottage) for NPC village houses
    // (Player's 3 village houses stay untouched & safe!)
    const smallW = Math.min(w, 7.2);
    const smallD = Math.min(d, 6.0);
    mountExactGlb(house, WORLD_GLB.cottage, {
      maxFootprint: { w: smallW, d: smallD },
      targetHeight: 4.8,
    });

    group.add(house);

    // Axis-aligned approximate collision box matching compact small house
    const halfX = Math.abs(Math.cos(rotY)) * (smallW * 0.5) + Math.abs(Math.sin(rotY)) * (smallD * 0.5);
    const halfZ = Math.abs(Math.sin(rotY)) * (smallW * 0.5) + Math.abs(Math.cos(rotY)) * (smallD * 0.5);
    colliders.push({
      minX: x - halfX - 0.25,
      maxX: x + halfX + 0.25,
      minZ: z - halfZ - 0.25,
      maxZ: z + halfZ + 0.25,
    });
  };

  // --- 4. Helper: Traditional Mud / Adobe House (Kacha Ghar) with Veranda ---
  const buildMudHouse = (x: number, z: number, w: number, d: number, rotY: number) => {
    const house = new THREE.Group();
    house.position.set(x, 0, z);
    house.rotation.y = rotY;

    const h = 3.1;
    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mats.mudWall);
    base.position.y = h * 0.5;
    base.castShadow = true;
    base.receiveShadow = true;
    house.add(base);

    // Protruding wooden ceiling beam ends (balle)
    const beamGeo = trackGeo(new THREE.CylinderGeometry(0.065, 0.075, d + 0.75, 7));
    beamGeo.rotateX(Math.PI * 0.5);
    for (let bx = -w * 0.42; bx <= w * 0.42; bx += 0.95) {
      const beam = new THREE.Mesh(beamGeo, mats.woodDark);
      beam.position.set(bx, h - 0.2, 0);
      house.add(beam);
    }

    // Sloped corrugated tin veranda roof supported by wooden posts
    const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.6, 0.08, 2.5)), mats.corrugatedTin);
    roof.position.set(0, 2.58, d * 0.5 + 1.15);
    roof.rotation.x = 0.16;
    roof.castShadow = true;
    roof.receiveShadow = true;
    house.add(roof);

    for (const px of [-w * 0.42, 0, w * 0.42]) {
      const post = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.07, 0.085, 2.48, 8)), mats.woodWeathered);
      post.position.set(px, 1.24, d * 0.5 + 2.2);
      post.castShadow = true;
      house.add(post);
    }

    // Low mud veranda platform
    const veranda = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.3, 0.22, 2.35)), mats.mudWall);
    veranda.position.set(0, 0.11, d * 0.5 + 1.12);
    veranda.receiveShadow = true;
    house.add(veranda);

    // Wooden door
    const door = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.32, 2.0)), mats.woodDoor);
    door.position.set(0, 1.22, d * 0.5 + 0.04);
    house.add(door);

    // Traditional charpai & matka sitting on the veranda
    const charpai = buildCharpai(mats);
    charpai.position.set(w * 0.24, 0.22, d * 0.5 + 1.18);
    charpai.rotation.y = Math.PI * 0.5;
    house.add(charpai);

    const matka = buildMatka(mats, 1.0);
    matka.position.set(-w * 0.32, 0.22, d * 0.5 + 1.5);
    house.add(matka);

    group.add(house);
    const halfX = Math.abs(Math.cos(rotY)) * (w * 0.5) + Math.abs(Math.sin(rotY)) * (d * 0.5);
    const halfZ = Math.abs(Math.sin(rotY)) * (w * 0.5) + Math.abs(Math.cos(rotY)) * (d * 0.5);
    colliders.push({
      minX: x - halfX - 0.3,
      maxX: x + halfX + 0.3,
      minZ: z - halfZ - 0.3,
      maxZ: z + halfZ + 0.3,
    });
  };

  // --- 5. Village Grocery Shop & Chai Dhaba ---
  const buildVillageShop = ({
    x,
    z,
    rotY,
    title,
    urdu,
    subtitle,
    bgColor,
    isChai = false,
  }: {
    x: number;
    z: number;
    rotY: number;
    title: string;
    urdu: string;
    subtitle: string;
    bgColor: string;
    isChai?: boolean;
  }) => {
    const shop = new THREE.Group();
    shop.position.set(x, 0, z);
    shop.rotation.y = rotY;

    const w = 6.2;
    const d = 4.6;
    const h = 3.6;

    // Open-front walk-in interior: floor + back/left/right walls + roof slab!
    const interiorFloor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w - 0.1, 0.14, d - 0.1)), mats.concrete);
    interiorFloor.position.y = 0.07;
    interiorFloor.receiveShadow = true;
    shop.add(interiorFloor);

    const backWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, 0.28)), mats.plasterWarm);
    backWall.position.set(0, h * 0.5, -d * 0.5 + 0.14);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    shop.add(backWall);

    for (const side of [-1, 1]) {
      const sideWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, h, d)), mats.plasterWarm);
      sideWall.position.set(side * (w * 0.5 - 0.14), h * 0.5, 0);
      sideWall.castShadow = true;
      sideWall.receiveShadow = true;
      shop.add(sideWall);
    }

    const roofSlab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, 0.26, d)), mats.concrete);
    roofSlab.position.set(0, h - 0.13, 0);
    roofSlab.castShadow = true;
    shop.add(roofSlab);

    const parapet = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.2, 0.55, d + 0.2)), mats.brickRed);
    parapet.position.y = h + 0.275;
    parapet.castShadow = true;
    shop.add(parapet);

    // Interior Stocked Shelves & 3D Merchandise (visible straight from the road!)
    const shelfMat = mats.woodWeathered;
    const itemColors = isChai
      ? [0xd97706, 0x92400e, 0xe5e7eb, 0xb45309]
      : [0x22c55e, 0xf59e0b, 0xef4444, 0x3b82f6, 0xeab308];
    for (let row = 0; row < 3; row++) {
      const sy = 0.85 + row * 0.68;
      const shelf = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w - 1.1, 0.08, 0.48)), shelfMat);
      shelf.position.set(0, sy, -d * 0.5 + 0.55);
      shop.add(shelf);
      for (let i = 0; i < 6; i++) {
        const jar = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.42, 0.36 + (i % 2) * 0.12, 0.3)),
          trackMat(new THREE.MeshStandardMaterial({ color: itemColors[(i + row) % itemColors.length], roughness: 0.6 })),
        );
        jar.position.set(-2.0 + i * 0.8, sy + 0.24, -d * 0.5 + 0.55);
        shop.add(jar);
      }
    }

    // Shop Counter inside (player walks up to the counter!)
    const counter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w - 1.6, 0.96, 0.72)), mats.woodDark);
    counter.position.set(0, 0.55, 0.45);
    counter.castShadow = true;
    counter.receiveShadow = true;
    shop.add(counter);
    const counterTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w - 1.5, 0.08, 0.86)), mats.concrete);
    counterTop.position.set(0, 1.06, 0.45);
    shop.add(counterTop);

    // Authentic Pakistani Urdu/English signboard
    const signTex = trackTex(createSignboardTexture({ title, urdu, subtitle, bgColor }));
    const signMat = trackMat(new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.62 }));
    const sign = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w - 0.3, 1.15, 0.14)), signMat);
    sign.position.set(0, 3.25, d * 0.5 + 0.16);
    sign.castShadow = false;
    shop.add(sign);

    // Keep authentic open-front Pakistani shop interior (stocked shelves, counter, shutter & awning)
    // so every shop matches its signboard & front interaction ring cleanly!

    // Rolled steel shutter hood above open doorway
    const shutter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w - 0.5, 0.3, 0.32)), mats.steelPole);
    shutter.position.set(0, 2.52, d * 0.5 + 0.1);
    shop.add(shutter);

    // Sloped corrugated tin awning supported by steel posts
    const awning = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.4, 0.07, 2.35)), mats.corrugatedTin);
    awning.position.set(0, 2.48, d * 0.5 + 1.15);
    awning.rotation.x = 0.22;
    awning.castShadow = true;
    shop.add(awning);

    for (const px of [-w * 0.44, w * 0.44]) {
      const post = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.045, 0.055, 2.2, 8)), mats.steelPole);
      post.position.set(px, 1.1, d * 0.5 + 2.15);
      post.castShadow = true;
      shop.add(post);
    }

    // Hanging warm interior bulb + awning bulb
    const bulbMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfff0cc,
        emissive: 0xffc670,
        emissiveIntensity: 0.45,
      }),
    );
    lampBulbs.push(bulbMat);
    const bulb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.08, 8, 8)), bulbMat);
    bulb.position.set(0, 2.18, d * 0.5 + 1.15);
    shop.add(bulb);
    const inBulb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.11, 8, 8)), bulbMat);
    inBulb.position.set(0, h - 0.55, 0.0);
    shop.add(inBulb);

    if (isChai) {
      // Outdoor chai dhaba seating: charpai + tea counter with rising steam
      const c1 = buildCharpai(mats);
      c1.position.set(-1.6, 0, d * 0.5 + 1.55);
      c1.rotation.y = Math.PI * 0.5;
      shop.add(c1);

      const table = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 0.08, 0.65)), mats.woodWeathered);
      table.position.set(1.55, 0.62, d * 0.5 + 1.5);
      table.castShadow = true;
      shop.add(table);
      const tLegGeo = trackGeo(new THREE.BoxGeometry(0.06, 0.6, 0.06));
      for (const [lx, lz] of [
        [-0.45, -0.25],
        [0.45, -0.25],
        [-0.45, 0.25],
        [0.45, 0.25],
      ]) {
        const leg = new THREE.Mesh(tLegGeo, mats.woodDark);
        leg.position.set(1.55 + lx, 0.3, d * 0.5 + 1.5 + lz);
        shop.add(leg);
      }

      // Steel chai kettle
      const kettle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.17, 0.34, 12)), mats.chrome);
      kettle.position.set(1.55, 0.82, d * 0.5 + 1.5);
      shop.add(kettle);

      // Gentle steam sprites above chai kettle
      const sMat = trackMat(
        new THREE.SpriteMaterial({
          map: textures.smokePuffMap,
          transparent: true,
          depthWrite: false,
          opacity: 0.36,
        }),
      );
      for (let i = 0; i < 4; i++) {
        const sprite = new THREE.Sprite(sMat);
        sprite.scale.set(0.45, 0.45, 1);
        const baseLocal = new THREE.Vector3(1.55, 1.02, d * 0.5 + 1.5);
        sprite.position.copy(baseLocal);
        shop.add(sprite);
        steamSprites.push({ sprite, basePos: baseLocal, phase: i * 1.1 });
      }
    } else {
      // Wooden bench & flour sacks outside grocery store
      const bench = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 0.08, 0.46)), mats.woodWeathered);
      bench.position.set(-1.3, 0.44, d * 0.5 + 1.45);
      bench.castShadow = true;
      shop.add(bench);
      const sackMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xbda982, roughness: 0.96 }));
      for (let s = 0; s < 3; s++) {
        const sack = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.28, 10, 8)), sackMat);
        sack.scale.set(0.9, 1.15, 0.72);
        sack.position.set(1.35 + s * 0.42, 0.3, d * 0.5 + 0.95);
        sack.castShadow = true;
        shop.add(sack);
      }
    }

    group.add(shop);
    // Keep front half OPEN so players can walk inside to the shopkeeper counter!
    const backDx = -Math.sin(rotY) * 1.45;
    const backDz = -Math.cos(rotY) * 1.45;
    colliders.push({
      minX: x + backDx - 1.9,
      maxX: x + backDx + 1.9,
      minZ: z + backDz - 1.4,
      maxZ: z + backDz + 1.4,
    });
  };

  // --- Place Village Architecture along Main Road ---
  // West side (negative X, facing +X -> rotY = +Math.PI/2)
  buildVillageShop({
    x: -7.8,
    z: -8.5,
    rotY: Math.PI * 0.5,
    title: 'CHOUDHRY KARYANA STORE',
    urdu: 'چوہدری کریانہ سٹور',
    subtitle: 'GROCERY · FLOUR · TEA · DAILY NEEDS',
    bgColor: '#1d4d38',
  });
  buildBrickHouse({
    x: -10.5,
    z: -19.5,
    w: 7.0,
    d: 5.8,
    h: 3.1,
    rotY: Math.PI * 0.5,
    wallMat: mats.brickRed,
    accentMat: mats.plasterWarm,
    stories: 1,
  });
  buildMudHouse(-10.8, -32.0, 8.2, 6.2, Math.PI * 0.5);
  buildBrickHouse({
    x: -18.5,
    z: 14.5,
    w: 6.8,
    d: 5.8,
    h: 3.1,
    rotY: Math.PI * 0.5,
    wallMat: mats.brickLight,
    accentMat: mats.concrete,
    stories: 1,
  });

  // East side: quiet small residential house
  buildBrickHouse({
    x: 9.8,
    z: -11.5,
    w: 6.8,
    d: 5.8,
    h: 3.1,
    rotY: -Math.PI * 0.5,
    wallMat: mats.brickLight,
    accentMat: mats.plasterWarm,
    stories: 1,
  });
  buildBrickHouse({
    x: 11.2,
    z: -24.5,
    w: 7.0,
    d: 5.8,
    h: 3.1,
    rotY: -Math.PI * 0.5,
    wallMat: mats.plasterOchre,
    accentMat: mats.plasterWarm,
    stories: 1,
  });
  buildMudHouse(18.5, 13.0, 7.6, 5.8, -Math.PI * 0.5);
  buildBrickHouse({
    x: 11.0,
    z: -38.0,
    w: 7.0,
    d: 5.8,
    h: 3.1,
    rotY: -Math.PI * 0.5,
    wallMat: mats.brickRed,
    accentMat: mats.concrete,
    stories: 1,
  });

  // --- Govt. Primary School Building with Green Trim ---
  const school = new THREE.Group();
  school.position.set(-18.5, 0, -42.0);
  const schBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.5, 4.0, 7.2)), mats.plasterCool);
  schBody.position.y = 2.0;
  schBody.castShadow = true;
  school.add(schBody);
  const schBand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.7, 0.55, 7.4)), trackMat(new THREE.MeshStandardMaterial({ color: 0x1e6040, roughness: 0.7 })));
  schBand.position.y = 3.85;
  school.add(schBand);
  const schSignTex = trackTex(createSignboardTexture({ title: 'GOVT. PRIMARY SCHOOL', urdu: 'گورنمنٹ پرائمری سکول', subtitle: 'EDUCATION · VILLAGE PRIDE', bgColor: '#1a5236' }));
  const schSign = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.2, 1.05, 0.14)), trackMat(new THREE.MeshStandardMaterial({ map: schSignTex, roughness: 0.58 })));
  schSign.position.set(0, 3.1, 4.45);
  schSign.userData.keepOnGlbSwap = true;
  school.add(schSign);
  const flagPole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.05, 0.06, 6.2, 8)), mats.steelPole);
  flagPole.position.set(5.4, 3.1, 3.8);
  flagPole.userData.keepOnGlbSwap = true;
  school.add(flagPole);
  const flag = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.3, 0.82)), trackMat(new THREE.MeshStandardMaterial({ color: 0x19613a, side: THREE.DoubleSide })));
  flag.position.set(6.05, 5.6, 3.8);
  flag.userData.keepOnGlbSwap = true;
  school.add(flag);
  mountExactGlb(school, WORLD_GLB.schoolVillage, { maxFootprint: { w: 11.2, d: 8.2 }, targetHeight: 6.2 });
  group.add(school);

  // --- 6. Village Mosque Silhouette (Background Landmark) ---
  const mosque = new THREE.Group();
  mosque.position.set(16.0, 0, -56.0);
  const mWhite = trackMat(new THREE.MeshStandardMaterial({ color: 0xddd8ce, roughness: 0.85 }));
  const mGreen = trackMat(new THREE.MeshStandardMaterial({ color: 0x1d6140, roughness: 0.62 }));
  const mBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11, 5.2, 9)), mWhite);
  mBody.position.y = 2.6;
  mBody.castShadow = true;
  mosque.add(mBody);
  const dome = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(2.6, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.55)), mWhite);
  dome.position.y = 5.1;
  dome.castShadow = true;
  mosque.add(dome);
  const domeBand = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.65, 2.65, 0.35, 18)), mGreen);
  domeBand.position.y = 5.05;
  mosque.add(domeBand);
  // Minaret tower
  const minShaft = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.68, 0.88, 13.5, 14)), mWhite);
  minShaft.position.set(-4.8, 6.75, 4.1);
  minShaft.castShadow = true;
  mosque.add(minShaft);
  const minBalc = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.12, 0.82, 0.45, 14)), mGreen);
  minBalc.position.set(-4.8, 10.6, 4.1);
  mosque.add(minBalc);
  const minCap = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.68, 12, 10)), mGreen);
  minCap.position.set(-4.8, 13.6, 4.1);
  mosque.add(minCap);
  mountExactGlb(mosque, WORLD_GLB.mosque, { maxFootprint: { w: 13.5, d: 11.5 }, targetHeight: 11.5 });
  group.add(mosque);

  // --- 7. Agricultural Fields (Wheat & Lush Green Fodder with InstancedMesh) ---
  const createCropField = (cx: number, cz: number, fw: number, fd: number, isWheat: boolean) => {
    const plot = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(fw, fd)),
      isWheat ? mats.wheatField : mats.grassField,
    );
    plot.rotation.x = -Math.PI * 0.5;
    plot.position.set(cx, 0.03, cz);
    plot.receiveShadow = true;
    group.add(plot);

    // Raised earthen bund border (dol)
    const bundMat = mats.mudWall;
    const b1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(fw + 0.6, 0.28, 0.65)), bundMat);
    b1.position.set(cx, 0.14, cz + fd * 0.5);
    group.add(b1);
    const b2 = b1.clone();
    b2.position.z = cz - fd * 0.5;
    group.add(b2);

    // Instanced compact wheat / fodder tufts (no giant cones, no shadows!)
    const rng = seeded(isWheat ? 777 : 888);
    const count = 96;
    const bladeGeo = trackGeo(new THREE.ConeGeometry(isWheat ? 0.16 : 0.18, isWheat ? 0.38 : 0.42, 4));
    bladeGeo.translate(0, isWheat ? 0.19 : 0.21, 0);
    const bladeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.92,
      }),
    );
    const inst = new THREE.InstancedMesh(bladeGeo, bladeMat, count);
    inst.castShadow = false;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const px = cx + (rng() - 0.5) * (fw - 1.4);
      const pz = cz + (rng() - 0.5) * (fd - 1.4);
      dummy.position.set(px, 0.02, pz);
      dummy.rotation.set((rng() - 0.5) * 0.18, rng() * Math.PI * 2, (rng() - 0.5) * 0.18);
      const sy = 0.78 + rng() * 0.36;
      dummy.scale.set(0.8 + rng() * 0.32, sy, 0.8 + rng() * 0.32);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);

      if (isWheat) {
        color.setHSL(0.11 + (rng() - 0.5) * 0.03, 0.44 + rng() * 0.12, 0.46 + rng() * 0.12);
      } else {
        color.setHSL(0.24 + (rng() - 0.5) * 0.04, 0.36 + rng() * 0.14, 0.32 + rng() * 0.12);
      }
      inst.setColorAt(i, color);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  };

  // Pure open farmland plots (100% clear of ALL houses, Apna Ghar, spawn, roads, shops & barns!)
  createCropField(-29, 9.5, 22, 11, true);
  createCropField(37, 5.5, 13, 10, false);
  createCropField(-29, -24.0, 16, 10, true);
  createCropField(-26, 46.5, 22, 11, false);

  // --- 8. Concrete Irrigation Channel (Khal) ---
  const khalWater = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.3, 62)), mats.water);
  khalWater.rotation.x = -Math.PI * 0.5;
  khalWater.position.set(16.2, 0.06, -16);
  group.add(khalWater);
  for (const dx of [-0.75, 0.75]) {
    const bank = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.28, 62)), mats.concrete);
    bank.position.set(16.2 + dx, 0.12, -16);
    bank.receiveShadow = true;
    group.add(bank);
  }

  // --- 9. Village Chowk Props (Hand pump, Tractor, Motorcycle, Rehri) ---
  const handPump = buildHandPump(mats);
  handPump.position.set(-4.2, 0, -2.6);
  handPump.rotation.y = Math.PI * 0.5;
  group.add(handPump);
  colliders.push({ minX: -4.65, maxX: -3.75, minZ: -3.05, maxZ: -2.15 });

  const tractor = buildTractor(mats);
  tractor.position.set(5.2, 0, -20.5);
  tractor.rotation.y = -0.35;
  group.add(tractor);

  const bike = buildMotorcycle(mats, 0x8f2222);
  bike.position.set(-4.6, 0, -7.2);
  bike.rotation.y = 0.82;
  group.add(bike);

  const rehri = buildRehriCart(mats);
  rehri.position.set(4.5, 0, -7.2);
  rehri.rotation.y = 0.14;
  group.add(rehri);
  colliders.push({ minX: 3.7, maxX: 5.3, minZ: -8.35, maxZ: -6.05 });

  // Wooden charpai near roadside shade tree
  const roadsideCharpai = buildCharpai(mats);
  roadsideCharpai.position.set(5.1, 0, -1.6);
  roadsideCharpai.rotation.y = 0.2;
  group.add(roadsideCharpai);
  colliders.push({ minX: 4.55, maxX: 5.65, minZ: -2.55, maxZ: -0.65 });

  // --- 10. Electric Poles & Sagging Catenary Overhead Wires ---
  const poleCoords: Array<[number, number, boolean]> = [
    [-4.6, 8, false],
    [-4.6, -12, true],
    [-4.6, -32, false],
    [-4.6, -52, false],
  ];
  const poleTops: THREE.Vector3[] = [];
  for (const [px, pz, xf] of poleCoords) {
    const pole = buildElectricPole(mats, xf);
    pole.position.set(px, 0, pz);
    group.add(pole);
    colliders.push({ minX: px - 0.24, maxX: px + 0.24, minZ: pz - 0.24, maxZ: pz + 0.24 });
    poleTops.push(new THREE.Vector3(px, 7.58, pz));
  }
  for (let i = 0; i < poleTops.length - 1; i++) {
    for (const ox of [-0.9, 0, 0.9]) {
      const a = poleTops[i].clone().add(new THREE.Vector3(ox, 0, 0));
      const b = poleTops[i + 1].clone().add(new THREE.Vector3(ox, 0, 0));
      group.add(buildCatenaryWire(a, b, 0.68));
    }
  }

  // --- 11. Trees & Natural Horizon Perimeter Grove (clean sightlines, clear of Little Shop!) ---
  const heroTrees: Array<[number, number, number, number]> = [
    [-6.6, 2.4, 1.15, 1.18],
    [6.8, -2.0, 1.05, 1.1],
    [-18.8, -16.8, 1.25, 1.25],
    [18.0, -34.0, 1.3, 1.25],
    [-17.4, 12.0, 1.1, 1.12],
    [17.5, 10.0, 1.2, 1.15],
  ];
  heroTrees.forEach(([tx, tz, hs, cs], i) => {
    const tree = buildBroadleafTree(mats, 100 + i * 37, hs, cs);
    tree.position.set(tx, groundHeightAt(tx, tz), tz);
    group.add(tree);
    colliders.push({ minX: tx - 0.36, maxX: tx + 0.36, minZ: tz - 0.36, maxZ: tz + 0.36 });
  });

  // Natural perimeter ring of Neem trees & date palms framing the horizon
  const pRng = seeded(5432);
  for (let i = 0; i < 14; i++) {
    const ang = (i / 14) * Math.PI * 2 + (pRng() - 0.5) * 0.2;
    const dist = 48 + pRng() * 20;
    const tx = Math.cos(ang) * dist;
    const tz = Math.sin(ang) * dist - 14;
    if (i % 4 === 0) {
      const palm = buildDatePalm(mats, 300 + i * 19, 6.8 + pRng() * 2.4);
      palm.position.set(tx, groundHeightAt(tx, tz), tz);
      group.add(palm);
    } else {
      const t = buildBroadleafTree(mats, 600 + i * 29, 0.98 + pRng() * 0.4, 1.05 + pRng() * 0.3);
      t.position.set(tx, groundHeightAt(tx, tz), tz);
      group.add(t);
    }
    colliders.push({ minX: tx - 0.38, maxX: tx + 0.38, minZ: tz - 0.38, maxZ: tz + 0.38 });
  }

  // Quiet houses along central street where shops were spread out into separate districts!
  buildMudHouse(-9.5, 13.0, 7.0, 5.6, Math.PI * 0.5);
  buildMudHouse(9.5, 11.5, 7.0, 5.6, -Math.PI * 0.5);
  buildBrickHouse({
    x: -9.8,
    z: -25.8,
    w: 7.4,
    d: 6.2,
    h: 3.1,
    rotY: Math.PI * 0.5,
    wallMat: mats.plasterWarm,
    accentMat: mats.concrete,
    stories: 1,
  });

  // --- RELOCATED SHOPS SPREAD ACROSS DIFFERENT OPEN-WORLD DISTRICTS ---
  // 1. East Cross-Lane Tea & Tandoor Hotel (open road, separate from chowk!)
  buildVillageShop({
    x: 29,
    z: -11.5,
    rotY: 0,
    title: 'KISAN CHAI & TANDOOR',
    urdu: 'کسان چائے ہوٹل اینڈ تندور',
    subtitle: 'FRESH DOODH PATTI · PARATHA · NAAN',
    bgColor: '#7a2e22',
    isChai: true,
  });

  // 2. South-West Mohalla Corner Tailor & Cloth House
  buildVillageShop({
    x: -44,
    z: 14.5,
    rotY: 0,
    title: 'DESI TAILOR & CLOTH HOUSE',
    urdu: 'دیسی درزی اینڈ کلاتھ ہاؤس',
    subtitle: 'SHALWAR KAMEEZ · KURTA · OUTFITS',
    bgColor: '#2d3f5e',
  });

  // 3. East Canal-Side Barber & Grooming Salon
  buildVillageShop({
    x: 48,
    z: 14.5,
    rotY: 0,
    title: 'HAFIZ BARBER & SALON',
    urdu: 'حافظ ہیئر کٹنگ سیلون',
    subtitle: 'HAIRCUT · BEARD · GROOMING',
    bgColor: '#4c3858',
  });

  // 4. North-East Health Block Medical Store (beside BHU Clinic, away from shops!)
  buildVillageShop({
    x: 41,
    z: -41.0,
    rotY: 0,
    title: 'AL-SHIFA MEDICAL STORE',
    urdu: 'الشفا میڈیکل سٹور',
    subtitle: 'MEDICINE · FIRST AID · CARE',
    bgColor: '#1b5e4a',
  });

  // 5. North Outer Ring Highway Petrol Pump (cleanly east of Jamia Masjid!)
  const petrolPump = buildPetrolPump(mats);
  petrolPump.position.set(42, 0, -64.0);
  petrolPump.rotation.y = Math.PI;
  group.add(petrolPump);
  colliders.push({ minX: 39.2, maxX: 44.8, minZ: -65.4, maxZ: -62.6 });

  // --- 1) SEPARATE DAIRY COW & BUFFALO PEN (with shed & separate Milk Bucket spot!) ---
  const dairyPen = new THREE.Group();
  dairyPen.position.set(10.4, 0, -2.0);
  const penDirt = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(8.6, 6.2)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x7f6548, roughness: 0.96 })),
  );
  penDirt.rotation.x = -Math.PI * 0.5;
  penDirt.position.y = 0.045;
  penDirt.receiveShadow = true;
  dairyPen.add(penDirt);

  // Wooden shed shelter roof over cows/buffaloes
  const shedRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.2, 0.14, 3.6)), mats.corrugatedTin);
  shedRoof.position.set(0.3, 2.75, -1.2);
  shedRoof.rotation.x = 0.12;
  shedRoof.castShadow = true;
  dairyPen.add(shedRoof);
  for (const spx of [-3.0, 3.6]) {
    for (const spz of [-2.6, 0.2]) {
      const sp = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.09, 2.7, 6)), mats.woodDark);
      sp.position.set(spx, 1.35, spz);
      dairyPen.add(sp);
    }
  }

  const postGeo = trackGeo(new THREE.BoxGeometry(0.14, 1.05, 0.14));
  for (let fx = -4.1; fx <= 4.1; fx += 2.05) {
    for (const fz of [-2.9, 2.9]) {
      const p = new THREE.Mesh(postGeo, mats.woodDark);
      p.position.set(fx, 0.52, fz);
      p.castShadow = true;
      dairyPen.add(p);
    }
  }
  const railGeoX = trackGeo(new THREE.BoxGeometry(8.3, 0.08, 0.08));
  for (const ry of [0.42, 0.84]) {
    for (const fz of [-2.9, 2.9]) {
      const r = new THREE.Mesh(railGeoX, mats.woodWeathered);
      r.position.set(0, ry, fz);
      dairyPen.add(r);
    }
  }

  const animalHeads: Array<{ pivot: THREE.Group; phase: number }> = [];
  const cow = buildLivestockAnimal('cow');
  cow.group.position.set(-1.5, 0.04, -0.7);
  cow.group.rotation.y = -1.2;
  dairyPen.add(cow.group);
  animalHeads.push({ pivot: cow.headPivot, phase: 0 });

  const buffalo = buildLivestockAnimal('buffalo');
  buffalo.group.position.set(1.5, 0.04, -0.6);
  buffalo.group.rotation.y = -1.6;
  dairyPen.add(buffalo.group);
  animalHeads.push({ pivot: buffalo.headPivot, phase: 1.7 });

  // Water trough inside dairy pen
  const trough = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 0.45, 0.72)), mats.concrete);
  trough.position.set(-1.6, 0.24, -2.0);
  dairyPen.add(trough);
  const troughWater = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.22, 0.54)), mats.water);
  troughWater.rotation.x = -Math.PI * 0.5;
  troughWater.position.set(-1.6, 0.48, -2.0);
  dairyPen.add(troughWater);

  // Separate MILK COLLECTION spot (shiny steel drums + wooden milking stool!)
  const milkStool = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.36, 10)), mats.woodWeathered);
  milkStool.position.set(3.1, 0.18, 0.8);
  dairyPen.add(milkStool);
  for (let m = 0; m < 3; m++) {
    const can = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.2, 0.62, 12)), mats.chrome);
    can.position.set(3.4 + (m - 1) * 0.45, 0.31, 0.2 + (m % 2) * 0.45);
    dairyPen.add(can);
  }
  const milkSignTex = trackTex(createSignboardTexture({ title: 'DOODH / MILK SPOT', urdu: 'دودھ دوہنے کی جگہ', subtitle: 'COLLECT FRESH MILK', bgColor: '#0c4a6e' }));
  const milkSign = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 0.6, 0.08)), trackMat(new THREE.MeshStandardMaterial({ map: milkSignTex, roughness: 0.55 })));
  milkSign.position.set(3.3, 1.85, 0.6);
  milkSign.rotation.y = -0.3;
  dairyPen.add(milkSign);
  group.add(dairyPen);
  // Solid colliders for cows, buffalo, trough & back fence (front milk spot stays accessible)
  colliders.push({ minX: 10.4 - 4.1, maxX: 10.4 + 4.1, minZ: -2.0 - 3.0, maxZ: -2.0 - 2.65 }); // back rail
  colliders.push({ minX: 10.4 - 2.5, maxX: 10.4 - 0.5, minZ: -2.0 - 1.5, maxZ: -2.0 + 0.1 }); // cow + trough
  colliders.push({ minX: 10.4 + 0.45, maxX: 10.4 + 2.55, minZ: -2.0 - 1.4, maxZ: -2.0 + 0.2 }); // buffalo

  // --- 2) SEPARATE GOAT & SHEEP PEN (Bakri / Bhera Bara at x=10.4, z=6.4) ---
  const goatPen = new THREE.Group();
  goatPen.position.set(10.4, 0, 6.4);
  const gDirt = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(7.2, 5.4)), trackMat(new THREE.MeshStandardMaterial({ color: 0x866c4e, roughness: 0.96 })));
  gDirt.rotation.x = -Math.PI * 0.5;
  gDirt.position.y = 0.045;
  goatPen.add(gDirt);
  for (const ry of [0.38, 0.78]) {
    for (const fz of [-2.5, 2.5]) {
      const gr = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.0, 0.07, 0.07)), mats.woodWeathered);
      gr.position.set(0, ry, fz);
      goatPen.add(gr);
    }
  }
  const goat1 = buildLivestockAnimal('goat');
  goat1.group.position.set(-1.3, 0.04, -0.4);
  goat1.group.rotation.y = 0.6;
  goatPen.add(goat1.group);
  animalHeads.push({ pivot: goat1.headPivot, phase: 3.1 });
  const goat2 = buildLivestockAnimal('goat');
  goat2.group.position.set(1.2, 0.04, 0.6);
  goat2.group.rotation.y = -2.1;
  goatPen.add(goat2.group);
  animalHeads.push({ pivot: goat2.headPivot, phase: 1.1 });
  const gSignTex = trackTex(createSignboardTexture({ title: 'GOAT & SHEEP BARA', urdu: 'بکری اور بھیڑ', subtitle: 'FEED · WATER · WOOL', bgColor: '#5c4028' }));
  const gSign = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.3, 0.62, 0.08)), trackMat(new THREE.MeshStandardMaterial({ map: gSignTex, roughness: 0.55 })));
  gSign.position.set(0, 1.85, -2.5);
  goatPen.add(gSign);
  group.add(goatPen);
  colliders.push({ minX: 10.4 - 3.5, maxX: 10.4 + 3.5, minZ: 6.4 - 2.6, maxZ: 6.4 - 2.35 }); // north rail
  colliders.push({ minX: 10.4 - 1.9, maxX: 10.4 - 0.7, minZ: 6.4 - 0.9, maxZ: 6.4 + 0.1 }); // goat 1
  colliders.push({ minX: 10.4 + 0.6, maxX: 10.4 + 1.8, minZ: 6.4 + 0.1, maxZ: 6.4 + 1.1 }); // goat 2

  // --- 3) SEPARATE POULTRY COOP & EGG NEST (Murghi Khana at x=19.2, z=5.6) ---
  const coopGroup = new THREE.Group();
  coopGroup.position.set(19.2, 0, 5.6);
  const cFloor = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(5.6, 5.0)), trackMat(new THREE.MeshStandardMaterial({ color: 0x9b8259, roughness: 0.98 })));
  cFloor.rotation.x = -Math.PI * 0.5;
  cFloor.position.y = 0.045;
  coopGroup.add(cFloor);
  const coopHut = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 1.65, 2.0)), mats.woodWeathered);
  coopHut.position.set(-1.1, 0.85, -1.1);
  coopHut.castShadow = true;
  coopGroup.add(coopHut);
  const coopRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.0, 0.14, 2.4)), mats.corrugatedTin);
  coopRoof.position.set(-1.1, 1.72, -1.1);
  coopRoof.rotation.x = 0.16;
  coopGroup.add(coopRoof);
  // Egg nest box with white eggs visible!
  const nestBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 0.35, 0.72)), mats.woodDark);
  nestBox.position.set(1.5, 0.18, -0.8);
  coopGroup.add(nestBox);
  const eggMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf8f5eb, roughness: 0.35 }));
  for (let ei = 0; ei < 4; ei++) {
    const egg = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.08, 8, 8)), eggMat);
    egg.scale.set(1, 1.25, 1);
    egg.position.set(1.22 + (ei % 2) * 0.28, 0.38, -0.95 + Math.floor(ei / 2) * 0.28);
    coopGroup.add(egg);
  }
  const coopHen1 = buildLivestockAnimal('hen');
  coopHen1.group.position.set(0.4, 0.04, 0.8);
  coopGroup.add(coopHen1.group);
  animalHeads.push({ pivot: coopHen1.headPivot, phase: 0.9 });
  const coopHen2 = buildLivestockAnimal('hen');
  coopHen2.group.position.set(1.6, 0.04, 0.9);
  coopHen2.group.rotation.y = -0.7;
  coopGroup.add(coopHen2.group);
  animalHeads.push({ pivot: coopHen2.headPivot, phase: 2.3 });
  const coopHen3 = buildLivestockAnimal('hen');
  coopHen3.group.position.set(-0.6, 0.04, 1.2);
  coopHen3.group.rotation.y = 1.4;
  coopGroup.add(coopHen3.group);
  animalHeads.push({ pivot: coopHen3.headPivot, phase: 3.7 });
  const pSignTex = trackTex(createSignboardTexture({ title: 'POULTRY & EGGS', urdu: 'مرغی خانہ اور انڈے', subtitle: 'FEED · COLLECT EGGS', bgColor: '#92400e' }));
  const pSign = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.3, 0.62, 0.08)), trackMat(new THREE.MeshStandardMaterial({ map: pSignTex, roughness: 0.55 })));
  pSign.position.set(0, 2.2, -2.0);
  coopGroup.add(pSign);
  group.add(coopGroup);
  colliders.push({ minX: 19.2 - 2.4, maxX: 19.2 + 0.2, minZ: 5.6 - 2.1, maxZ: 5.6 - 0.1 }); // coop hut
  colliders.push({ minX: 19.2 + 0.9, maxX: 19.2 + 2.1, minZ: 5.6 - 1.2, maxZ: 5.6 - 0.4 }); // egg nest box

  // --- 4 INDIVIDUAL PHYSICAL FARM PLOTS (Khet #1..#4 — Walk inside each plot!) ---
  const farmPlotCoords = [
    { x: -10.4, z: -1.8, label: 'KHET #1 (APNA)', urdu: 'کھیت نمبر ۱' },
    { x: -19.8, z: -1.8, label: 'KHET #2 (BUY)', urdu: 'کھیت نمبر ۲' },
    { x: -10.4, z: 6.2, label: 'KHET #3 (BUY)', urdu: 'کھیت نمبر ۳' },
    { x: -19.8, z: 6.2, label: 'KHET #4 (BUY)', urdu: 'کھیت نمبر ۴' },
  ];
  const farmPlotVisuals: Array<{
    soilMat: THREE.MeshStandardMaterial;
    borderMat: THREE.MeshBasicMaterial;
    cropGroup: THREE.Group;
    cropMat: THREE.MeshStandardMaterial;
  }> = [];
  const stakeGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.07, 0.92, 6));
  const rowGeo = trackGeo(new THREE.BoxGeometry(6.4, 0.9, 0.44));
  rowGeo.translate(0, 0.45, 0);

  farmPlotCoords.forEach((fp, idx) => {
    const pGroup = new THREE.Group();
    pGroup.position.set(fp.x, 0.045, fp.z);
    const sMat = trackMat(new THREE.MeshStandardMaterial({ color: idx === 0 ? 0x7b5d3f : 0x8f7e60, roughness: 0.96 }));
    const soil = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(7.6, 6.2)), sMat);
    soil.rotation.x = -Math.PI * 0.5;
    soil.receiveShadow = true;
    pGroup.add(soil);

    // Subtle colored border frame (green = owned, amber = for sale)
    const bMat = trackMat(new THREE.MeshBasicMaterial({ color: idx === 0 ? 0x22c55e : 0xf59e0b }));
    for (const bz of [-3.1, 3.1]) {
      const strip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.7, 0.08, 0.14)), bMat);
      strip.position.set(0, 0.04, bz);
      pGroup.add(strip);
    }
    for (const bx of [-3.8, 3.8]) {
      const strip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.08, 6.3)), bMat);
      strip.position.set(bx, 0.04, 0);
      pGroup.add(strip);
    }

    for (const [sx, sz] of [[-3.7, -3.0], [3.7, -3.0], [-3.7, 3.0], [3.7, 3.0]]) {
      const stake = new THREE.Mesh(stakeGeo, mats.woodDark);
      stake.position.set(sx, 0.46, sz);
      pGroup.add(stake);
    }

    // Small plot signboard at plot edge
    const plTex = trackTex(createSignboardTexture({ title: fp.label, urdu: fp.urdu, subtitle: idx === 0 ? 'WALK IN TO FARM' : 'WALK IN TO BUY', bgColor: idx === 0 ? '#166534' : '#92400e' }));
    const plBoard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.7, 0.5, 0.06)), trackMat(new THREE.MeshStandardMaterial({ map: plTex, roughness: 0.55 })));
    plBoard.position.set(0, 1.35, -3.05);
    pGroup.add(plBoard);
    const plPost = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.04, 0.05, 1.25, 6)), mats.woodDark);
    plPost.position.set(0, 0.62, -3.05);
    pGroup.add(plPost);

    const cGroup = new THREE.Group();
    const cMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c7f34, roughness: 0.92 }));
    for (let rz = -2.0; rz <= 2.0; rz += 1.0) {
      const row = new THREE.Mesh(rowGeo, cMat);
      row.position.set(0, 0.02, rz);
      cGroup.add(row);
    }
    cGroup.visible = false;
    pGroup.add(cGroup);
    group.add(pGroup);
    farmPlotVisuals.push({ soilMat: sMat, borderMat: bMat, cropGroup: cGroup, cropMat: cMat });
  });

  // --- Authentic Pakistani Wooden Signposts right at the Village Chowk ---
  const addChowkSign = (x: number, z: number, rotY: number, title: string, urdu: string, bgColor: string) => {
    const sGroup = new THREE.Group();
    sGroup.position.set(x, 0, z);
    sGroup.rotation.y = rotY;
    const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.05, 0.06, 2.2, 8)), mats.woodDark);
    pole.position.y = 1.1;
    sGroup.add(pole);
    const tex = trackTex(createSignboardTexture({ title, urdu, subtitle: 'INTERACTIVE', bgColor }));
    const board = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.9, 0.68, 0.08)), trackMat(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 })));
    board.position.y = 1.98;
    sGroup.add(board);
    group.add(sGroup);
  };
  addChowkSign(-5.6, 0.6, 0.55, 'APNA KHET / FARM', 'اپنا کھیت', '#355c28');
  addChowkSign(5.6, 0.6, -0.55, 'DAIRY FARM', 'ڈیری فارم اور جانور', '#6e4f23');
  addChowkSign(-5.6, 17.8, 0.25, 'MOHALLA & GHAR', 'رہائشی محلہ', '#5b3a2e');

  // --- SOUTH MOHALLA: 3 Distinct Buyable & Upgradeable Village Houses ---
  const addVillageProperty = (
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    wallMat: THREE.Material,
    title: string,
    urdu: string,
    bgColor: string,
    hasUpper = false,
    glbFilename?: string,
  ) => {
    const pGroup = new THREE.Group();
    pGroup.position.set(x, 0, z);
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), wallMat);
    body.position.y = h * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    pGroup.add(body);
    const parapet = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.35, 0.55, d + 0.35)), mats.concrete);
    parapet.position.y = h + 0.27;
    pGroup.add(parapet);
    if (hasUpper) {
      const upper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w * 0.62, 3.0, d * 0.62)), mats.plasterWarm);
      upper.position.set(0, h + 1.5, -d * 0.1);
      upper.castShadow = true;
      pGroup.add(upper);
    }
    const door = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.75, 2.35, 0.18)), mats.woodDark);
    door.position.set(0, 1.18, -d * 0.5 - 0.08);
    pGroup.add(door);
    // Warm porch windows flanking the front door
    const winMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffe4b3, emissive: 0xffc66e, emissiveIntensity: 0.18, roughness: 0.4 }));
    lampBulbs.push(winMat);
    for (const wx of [-w * 0.28, w * 0.28]) {
      const win = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.25, 1.05, 0.12)), winMat);
      win.position.set(wx, 1.85, -d * 0.5 - 0.06);
      pGroup.add(win);
    }
    // Veranda porch awning & posts
    const porchRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w * 0.72, 0.16, 2.1)), mats.woodWeathered);
    porchRoof.position.set(0, 2.65, -d * 0.5 - 1.05);
    pGroup.add(porchRoof);
    for (const px of [-w * 0.32, w * 0.32]) {
      const post = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.1, 2.65, 8)), mats.woodDark);
      post.position.set(px, 1.32, -d * 0.5 - 1.95);
      pGroup.add(post);
    }
    // Paved brick courtyard floor
    const yardFloor = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(w * 0.92, 3.6)), mats.brickPaving);
    yardFloor.rotation.x = -Math.PI * 0.5;
    yardFloor.position.set(0, 0.04, -d * 0.5 - 1.8);
    pGroup.add(yardFloor);
    // Low front boundary wall around courtyard
    const wallL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w * 0.35, 1.1, 0.22)), wallMat);
    wallL.position.set(-w * 0.35, 0.55, -d * 0.5 - 3.6);
    pGroup.add(wallL);
    const wallR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w * 0.35, 1.1, 0.22)), wallMat);
    wallR.position.set(w * 0.35, 0.55, -d * 0.5 - 3.6);
    pGroup.add(wallR);
    // Charpai inside courtyard
    const yardBed = buildCharpai(mats);
    yardBed.position.set(-w * 0.22, 0, -d * 0.5 - 1.9);
    pGroup.add(yardBed);
    // Signboard
    const sTex = trackTex(
      createSignboardTexture({
        title,
        urdu,
        subtitle: title.includes('APNA GHAR') ? 'YOUR HOME · REST / SHOWER / WARDROBE' : 'BUY / UPGRADE / LIVE / RENT',
        bgColor,
      }),
    );
    const board = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(4.4, 0.95, 0.12)),
      trackMat(new THREE.MeshStandardMaterial({ map: sTex, roughness: 0.55 })),
    );
    board.position.set(0, 3.22, -d * 0.5 - 0.68);
    board.rotation.y = Math.PI;
    board.userData.keepOnGlbSwap = true;
    pGroup.add(board);
    if (glbFilename) {
      mountExactGlb(pGroup, glbFilename, {
        maxFootprint: { w: w + 0.6, d: d + 0.6 },
        targetHeight: hasUpper ? 6.8 : 5.4,
      });
    }
    group.add(pGroup);
    colliders.push({ minX: x - w * 0.5 - 0.3, maxX: x + w * 0.5 + 0.3, minZ: z - d * 0.5 - 0.3, maxZ: z + d * 0.5 + 0.3 });
  };
  // --- OPEN WALK-IN APNA GHAR (-24, 31.5) with Kitchen/Nalka, Bed, Bath, Wardrobe & TV ---
  const apnaGhar = new THREE.Group();
  apnaGhar.position.set(-24, 0, 31.5);
  const agFloor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.8, 0.14, 8.6)), mats.concrete);
  agFloor.position.y = 0.07;
  agFloor.receiveShadow = true;
  apnaGhar.add(agFloor);
  // Open-front back & side walls (NO front wall blocking players!)
  const agBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.8, 3.6, 0.28)), mats.mudWall);
  agBack.position.set(0, 1.8, 4.16);
  agBack.castShadow = true;
  apnaGhar.add(agBack);
  for (const sx of [-5.26, 5.26]) {
    const agSide = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 3.6, 8.6)), mats.mudWall);
    agSide.position.set(sx, 1.8, 0);
    agSide.castShadow = true;
    apnaGhar.add(agSide);
  }
  // Open sky-cut pergola/half-roof so camera sees right inside rooms!
  const agBackRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11.0, 0.24, 4.4)), mats.woodWeathered);
  agBackRoof.position.set(0, 3.7, 2.1);
  apnaGhar.add(agBackRoof);
  // Interior low room divider wall separating Bedroom/Bath from Kitchen/Living
  const agDiv = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 1.85, 3.2)), mats.plasterWarm);
  agDiv.position.set(0, 0.92, 2.4);
  apnaGhar.add(agDiv);

  // Signboard over open front archway
  const agSignTex = trackTex(createSignboardTexture({ title: 'APNA GHAR (OPEN HOME)', urdu: 'اپنا گھر · کھلے کمرے', subtitle: 'KITCHEN · NALKA · BED · BATH · TV', bgColor: '#166534' }));
  const agSign = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.6, 0.98, 0.12)), trackMat(new THREE.MeshStandardMaterial({ map: agSignTex, roughness: 0.52 })));
  agSign.position.set(0, 3.5, -4.2);
  agSign.rotation.y = Math.PI;
  apnaGhar.add(agSign);

  // BEDROOM (West-back): Charpai Bed + Wardrobe
  const agBed = buildCharpai(mats);
  agBed.position.set(-2.9, 0.14, 1.9);
  apnaGhar.add(agBed);
  const agWardrobe = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.5, 2.1, 0.65)), mats.woodDark);
  agWardrobe.position.set(-4.1, 1.15, 3.4);
  apnaGhar.add(agWardrobe);

  // KITCHEN (East-back): Counter + Chulha Stove + UNLIMITED Chrome Water Tap (NALKA)
  const agCounter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 0.92, 0.72)), mats.concrete);
  agCounter.position.set(2.8, 0.52, 3.4);
  apnaGhar.add(agCounter);
  const agStove = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.85, 0.12, 0.5)), mats.concreteDark);
  agStove.position.set(2.0, 1.02, 3.4);
  apnaGhar.add(agStove);
  // Nalka (Unlimited Home Water Tap!)
  const nalkaBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.1, 1.05, 8)), mats.chrome);
  nalkaBase.position.set(3.85, 1.15, 3.4);
  apnaGhar.add(nalkaBase);
  const nalkaSpout = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.08, 0.42)), mats.chrome);
  nalkaSpout.position.set(3.85, 1.5, 3.18);
  apnaGhar.add(nalkaSpout);

  // BATHROOM (West-front corner): Shower head + blue bucket
  const showerPole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.04, 0.04, 2.0, 8)), mats.chrome);
  showerPole.position.set(-4.4, 1.1, -1.6);
  apnaGhar.add(showerPole);
  const bucket = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.18, 0.4, 10)), trackMat(new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.4 })));
  bucket.position.set(-4.1, 0.34, -1.6);
  apnaGhar.add(bucket);

  // LIVING / DERA (East-front corner): Carpet + Sofa + TV Table
  const rug = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(3.0, 2.2)), trackMat(new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.9 })));
  rug.rotation.x = -Math.PI * 0.5;
  rug.position.set(2.6, 0.16, -0.8);
  apnaGhar.add(rug);
  const sofa = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 0.72, 0.85)), trackMat(new THREE.MeshStandardMaterial({ color: 0x4b3621, roughness: 0.8 })));
  sofa.position.set(2.6, 0.5, 0.2);
  apnaGhar.add(sofa);
  const tvStand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 0.55, 0.45)), mats.woodDark);
  tvStand.position.set(2.6, 0.42, -2.0);
  apnaGhar.add(tvStand);
  const tvScreen = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.2, 0.72, 0.08)), trackMat(new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.2 })));
  tvScreen.position.set(2.6, 1.08, -2.0);
  apnaGhar.add(tvScreen);

  group.add(apnaGhar);
  // Colliders strictly along the back/side walls so you can freely walk INSIDE your house!
  colliders.push({ minX: -29.4, maxX: -18.6, minZ: 35.4, maxZ: 36.2 });
  colliders.push({ minX: -29.7, maxX: -28.9, minZ: 27.2, maxZ: 35.8 });
  colliders.push({ minX: -19.1, maxX: -18.3, minZ: 27.2, maxZ: 35.8 });

  // Active job-site construction bricks at Mandi Godown (-68.5, -46) & diesel pump tank at Tube-Well (-48, 25.5)
  const brickPileMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9b3a24, roughness: 0.92 }));
  for (let b = 0; b < 3; b++) {
    const stack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 0.55 + b * 0.2, 0.75)), brickPileMat);
    stack.position.set(-66.5 + b * 1.35, 0.3, -44.2);
    stack.castShadow = true;
    group.add(stack);
  }
  const twEngine = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.2, 1.0, 0.9)), trackMat(new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.5 })));
  twEngine.position.set(-46.5, 0.5, 25.5);
  group.add(twEngine);
  addVillageProperty(0, 32.5, 11.2, 8.4, 4.3, mats.brickRed, 'PAKKA BRICK HOUSE', 'پکا اینٹوں کا گھر', '#7a3326', false, WORLD_GLB.cottage);
  addVillageProperty(24, 33.5, 13.4, 9.4, 4.6, mats.plasterWarm, 'FARMHOUSE HAVELI', 'پنجابی حویلی', '#35573c', true, WORLD_GLB.farmhouse);

  // --- Dedicated Paved Parking Bays ('P') at ALL 3 Village Houses ---
  const vpLineMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
  const vpCurbMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.72 }));
  const vpAsphaltMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x34383d, roughness: 0.9 }));
  const addVillageParkingBay = (px: number, pz: number, rotY: number, parkedIds: string[]) => {
    const bay = new THREE.Group();
    bay.position.set(px, 0.035, pz);
    bay.rotation.y = rotY;
    const width = parkedIds.length > 1 ? 4.4 : 3.2;
    const pad = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(width, 5.6)), vpAsphaltMat);
    pad.rotation.x = -Math.PI * 0.5;
    pad.receiveShadow = true;
    bay.add(pad);
    for (const sx of [-width * 0.5 + 0.14, width * 0.5 - 0.14]) {
      const side = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.12, 5.2)), vpLineMat);
      side.rotation.x = -Math.PI * 0.5;
      side.position.set(sx, 0.01, 0);
      bay.add(side);
    }
    const back = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(width - 0.16, 0.14)), vpLineMat);
    back.rotation.x = -Math.PI * 0.5;
    back.position.set(0, 0.01, -2.55);
    bay.add(back);
    const stop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(width - 1.0, 0.12, 0.18)), vpCurbMat);
    stop.position.set(0, 0.06, -2.0);
    bay.add(stop);
    parkedIds.forEach((vid, i) => {
      const v = buildVehicleById(vid);
      const offsetX = parkedIds.length === 1 ? 0 : (i === 0 ? -0.95 : 0.95);
      v.position.set(offsetX, 0.02, 0.15);
      bay.add(v);
    });
    const isAlongX = Math.abs(Math.sin(rotY)) > 0.6;
    const rx = isAlongX ? 2.4 : width * 0.42;
    const rz = isAlongX ? width * 0.42 : 2.4;
    colliders.push({ minX: px - rx, maxX: px + rx, minZ: pz - rz, maxZ: pz + rz });
    group.add(bay);
  };
  addVillageParkingBay(-15.2, 31.2, 0, ['ybr_125', 'bicycle']); // Apna Ghar (Open Home)
  addVillageParkingBay(8.8, 31.4, 0, ['hatchback']);            // Pakka Brick House
  addVillageParkingBay(33.8, 31.8, 0, ['suv']);                 // Farmhouse Haveli

  // --- Step 2–5 Standalone GLB Buildings, Benches, Bushes & Grass Patches ---
  // Dairy Barn cleanly east of khalWater canal & clear of Chai shop & crossLane
  const dairyBarn = createExactGlbProp(WORLD_GLB.barn, {
    maxFootprint: { w: 6.8, d: 6.2 },
    targetHeight: 5.2,
    yawOffset: 0,
  });
  dairyBarn.position.set(22.2, 0, -19.0);
  group.add(dairyBarn);
  colliders.push({ minX: 18.8, maxX: 25.6, minZ: -22.2, maxZ: -15.8 });

  // Farm Cabin Shed beside poultry coop & goat bara (clear of crossLane & southLane)
  const farmShed = createExactGlbProp(WORLD_GLB.cabinShed, {
    maxFootprint: { w: 4.8, d: 4.2 },
    targetHeight: 3.4,
    yawOffset: Math.PI,
  });
  farmShed.position.set(23.6, 0, 10.6);
  group.add(farmShed);
  colliders.push({ minX: 21.4, maxX: 25.8, minZ: 8.6, maxZ: 12.6 });

  // Little Village Shop east of wheat field & facing main road (clear of Mandi!)
  const littleShop = createExactGlbProp(WORLD_GLB.littleShop, {
    maxFootprint: { w: 5.2, d: 5.2 },
    targetHeight: 4.2,
    yawOffset: Math.PI * 0.5,
  });
  littleShop.position.set(-11.4, 0, -16.6);
  group.add(littleShop);
  colliders.push({ minX: -14.0, maxX: -8.8, minZ: -19.2, maxZ: -14.0 });

  // Village Benches (completely clear of all village roads, school wall & carts)
  const vBenchCoords: Array<{ x: number; z: number; rotY: number; idx: number }> = [
    { x: 6.8, z: -10.2, rotY: 0, idx: 0 },
    { x: -11.8, z: -37.2, rotY: 0, idx: 1 },
    { x: 11.8, z: -48.5, rotY: 0, idx: 0 },
    { x: -6.4, z: 26.8, rotY: 0, idx: 1 },
  ];
  vBenchCoords.forEach((b) => {
    const bench = createExactGlbProp(WORLD_GLB.benches[b.idx % WORLD_GLB.benches.length], {
      maxFootprint: { w: 1.9, d: 1.0 },
      targetHeight: 0.85,
      yawOffset: b.rotY,
    });
    bench.position.set(b.x, 0, b.z);
    group.add(bench);
    colliders.push({ minX: b.x - 0.85, maxX: b.x + 0.85, minZ: b.z - 0.42, maxZ: b.z + 0.42 });
  });

  // Flowering Bushes around mosque, school, chowk & houses (clear of roads & buildings)
  const vBushSpots: Array<[number, number, number]> = [
    [9.2, -50.2, 1.05], [22.8, -50.2, 1.1], [-24.8, -38.2, 1.0], [-12.2, -38.2, 0.95],
    [-6.6, -8.4, 0.9], [6.6, 13.8, 1.0], [-8.6, 26.8, 0.95], [16.5, 27.6, 1.05],
    [30.2, 27.8, 0.95], [-7.6, -13.2, 0.9],
  ];
  vBushSpots.forEach(([bx, bz, bh]) => {
    const bush = createExactGlbProp(WORLD_GLB.bush, {
      maxFootprint: { w: 1.35, d: 1.35 },
      targetHeight: bh,
      yawOffset: (bx * 0.37 + bz) % Math.PI,
    });
    bush.position.set(bx, 0, bz);
    group.add(bush);
    colliders.push({ minX: bx - 0.46, maxX: bx + 0.46, minZ: bz - 0.46, maxZ: bz + 0.46 });
  });

  // Grass Patches for lush Punjab edges (clear of roads, no shadows for smooth phone FPS)
  const vGrassSpots: Array<[number, number]> = [
    [10.2, -46.8], [21.6, -46.8], [-22.4, -38.4], [-14.2, -38.4],
    [14.2, -8.6], [22.4, -8.6], [26.8, 7.6], [-8.8, 28.2],
    [15.4, 28.5], [29.4, 28.5], [-13.2, 17.6], [7.2, 17.6],
  ];
  vGrassSpots.forEach(([gx, gz]) => {
    const gPatch = createExactGlbProp(WORLD_GLB.grass, {
      maxFootprint: { w: 1.6, d: 1.6 },
      targetHeight: 0.42,
      yawOffset: (gx + gz) * 0.4,
      castShadow: false,
    });
    gPatch.position.set(gx, 0, gz);
    group.add(gPatch);
  });

  // --- Secondary Green Agricultural Field Patch (Visual Open-World Depth!) ---
  const westField = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(18, 18)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x557530, roughness: 0.95 })),
  );
  westField.rotation.x = -Math.PI * 0.5;
  westField.position.set(-28, 0.04, -18);
  group.add(westField);

  // --- OPEN Walk-In Village Ghalla & Sabzi Mandi (1× Normal Rate · City pays 1.5×!) ---
  const vMandi = new THREE.Group();
  vMandi.position.set(-24, 0, -14.0);
  const vmPad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.6, 0.18, 6.2)), mats.concrete);
  vmPad.position.y = 0.09;
  vmPad.receiveShadow = true;
  vMandi.add(vmPad);
  const vmRoof = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(10.0, 0.2, 6.6)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.65 })),
  );
  vmRoof.position.y = 3.55;
  vmRoof.castShadow = true;
  vMandi.add(vmRoof);
  for (const px of [-4.4, 4.4]) {
    for (const pz of [-2.7, 2.7]) {
      const post = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.1, 0.12, 3.5, 8)), mats.woodDark);
      post.position.set(px, 1.75, pz);
      vMandi.add(post);
    }
  }
  const crateColors = [0xc8a448, 0xb8382c, 0x6ea644, 0x9d7a47, 0xdba938, 0xa36459];
  for (let i = 0; i < 6; i++) {
    const crate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.12, 0.66, 0.96)), mats.woodWeathered);
    crate.position.set(-3.3 + i * 1.32, 0.51, -1.65);
    vMandi.add(crate);
    const produce = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.98, 0.3, 0.84)),
      trackMat(new THREE.MeshStandardMaterial({ color: crateColors[i], roughness: 0.9 })),
    );
    produce.position.set(-3.3 + i * 1.32, 0.88, -1.65);
    vMandi.add(produce);
  }
  // Burlap grain sacks & iron weighing scale inside open Mandi!
  const vSackMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xbda982, roughness: 0.96 }));
  for (let s = 0; s < 3; s++) {
    const sack = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.34, 0.72, 10)), vSackMat);
    sack.position.set(-3.5 + s * 0.68, 0.54, 0.9);
    vMandi.add(sack);
  }
  const vScaleBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.65, 0.12, 0.65)), mats.metalDark);
  vScaleBase.position.set(2.9, 0.24, 0.7);
  vMandi.add(vScaleBase);
  const vScalePole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.03, 0.03, 0.95, 8)), mats.steelPole);
  vScalePole.position.set(2.9, 0.72, 0.45);
  vMandi.add(vScalePole);
  const vmSignTex = trackTex(createSignboardTexture({
    title: 'GHALLA & SABZI MANDI',
    urdu: 'غلہ اور سبزی منڈی (اوپن)',
    subtitle: 'SELL ALL CROPS · VILLAGE 1× RATE',
    bgColor: '#1a5236',
  }));
  const vmSign = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(6.2, 1.05, 0.16)),
    trackMat(new THREE.MeshStandardMaterial({ map: vmSignTex, roughness: 0.48 })),
  );
  vmSign.position.set(0, 4.15, 3.15);
  vMandi.add(vmSign);
  group.add(vMandi);
  // Collider ONLY along rear produce crates so player walks straight INSIDE the open Mandi!
  colliders.push({ minX: -28.2, maxX: -19.8, minZ: -16.4, maxZ: -14.9 });
  const mandiNpc = createPakistaniCharacter({
    textures,
    outfit: { id: 'v_mandi_arhti', label: '', kameez: '#166534', shalwar: '#14532d', trim: '#052e16' },
    hasBeard: true,
    casualTrousers: false,
    isNpc: true,
    scale: 0.96,
  });
  mandiNpc.root.position.set(-24, 0.18, -14.4);
  mandiNpc.root.rotation.y = 0;
  group.add(mandiNpc.root);
  npcs.push({ char: mandiNpc, x: -24, baseZ: -14.4, range: 0, speed: 0, dir: 1, phase: 0.7 });

  // --- OPEN Walk-In Village Milk, Egg & Wool Dairy Shop (East Cross-Lane) ---
  const vDairyShop = new THREE.Group();
  vDairyShop.position.set(41, 0, -13.5);
  const vdFloor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.6, 0.16, 5.4)), mats.sidewalk);
  vdFloor.position.y = 0.08;
  vdFloor.receiveShadow = true;
  vDairyShop.add(vdFloor);
  // 3 Walls only — OPEN front facing +Z!
  const vdBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.6, 3.3, 0.28)), mats.plasterWarm);
  vdBack.position.set(0, 1.65, -2.56);
  vDairyShop.add(vdBack);
  for (const sx of [-1, 1]) {
    const vdSide = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 3.3, 5.4)), mats.plasterWarm);
    vdSide.position.set(sx * 3.66, 1.65, 0);
    vDairyShop.add(vdSide);
  }
  const vdRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(8.0, 0.24, 5.8)), mats.concreteDark);
  vdRoof.position.set(0, 3.42, 0);
  vdRoof.castShadow = true;
  vDairyShop.add(vdRoof);
  const vdAwning = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(8.0, 0.16, 2.2)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.58 })),
  );
  vdAwning.position.set(0, 2.75, 3.25);
  vdAwning.rotation.x = 0.18;
  vDairyShop.add(vdAwning);
  // Wooden counter + chrome milk cans + egg crate display inside!
  const vdCounter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.6, 0.92, 0.78)), mats.woodWeathered);
  vdCounter.position.set(0, 0.58, -0.8);
  vDairyShop.add(vdCounter);
  const drumMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd8dee4, metalness: 0.8, roughness: 0.2 }));
  for (let i = 0; i < 4; i++) {
    const drum = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.26, 0.78, 12)), drumMat);
    drum.position.set(-2.1 + i * 0.72, 0.55, 1.65);
    vDairyShop.add(drum);
  }
  const eggTray = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.4, 0.45, 0.85)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xe6d8b8, roughness: 0.9 })),
  );
  eggTray.position.set(1.9, 1.24, -0.8);
  vDairyShop.add(eggTray);
  const vdSignTex = trackTex(createSignboardTexture({
    title: 'MILK & EGG DAIRY SHOP',
    urdu: 'دودھ اور انڈے کی دکان (اوپن)',
    subtitle: 'SELL MILK · EGGS · WOOL · 1× RATE',
    bgColor: '#1a4c78',
  }));
  const vdSign = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(5.6, 0.96, 0.14)),
    trackMat(new THREE.MeshStandardMaterial({ map: vdSignTex, roughness: 0.48 })),
  );
  vdSign.position.set(0, 4.05, 2.75);
  vDairyShop.add(vdSign);
  group.add(vDairyShop);
  // Colliders strictly on BACK & SIDE walls so player walks straight INSIDE!
  colliders.push({ minX: 37.2, maxX: 44.8, minZ: -16.2, maxZ: -15.6 });
  colliders.push({ minX: 37.2, maxX: 37.6, minZ: -16.2, maxZ: -11.0 });
  colliders.push({ minX: 44.4, maxX: 44.8, minZ: -16.2, maxZ: -11.0 });
  const vDairyNpc = createPakistaniCharacter({
    textures,
    outfit: { id: 'v_dairy_npc', label: '', kameez: '#0369a1', shalwar: '#0c4a6e', trim: '#082f49' },
    hasBeard: false,
    casualTrousers: false,
    isNpc: true,
    scale: 0.95,
  });
  vDairyNpc.root.position.set(41, 0.16, -15.0);
  vDairyNpc.root.rotation.y = 0;
  group.add(vDairyNpc.root);
  npcs.push({ char: vDairyNpc, x: 41, baseZ: -15.0, range: 0, speed: 0, dir: 1, phase: 1.4 });

  // --- Village Vehicle & Tractor Agency (KISAN MOTORS — FAR from School, on South Outer Highway!) ---
  const vAgency = new THREE.Group();
  vAgency.position.set(-46, 0, 52);
  const vaPad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(12.5, 0.2, 8.2)), mats.concrete);
  vaPad.position.y = 0.1;
  vAgency.add(vaPad);
  const vaRoof = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(12.8, 0.28, 8.6)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x1e4f7a, roughness: 0.62 })),
  );
  vaRoof.position.y = 3.9;
  vaRoof.castShadow = true;
  vAgency.add(vaRoof);
  const vaBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(12.2, 3.8, 1.2)), mats.plasterWarm);
  vaBack.position.set(0, 1.9, -3.4);
  vAgency.add(vaBack);
  const showBike = buildVehicleById('honda_70');
  showBike.position.set(-4.6, 0.2, 1.4);
  vAgency.add(showBike);
  const showYbr = buildVehicleById('ybr_125');
  showYbr.position.set(-2.4, 0.2, 1.4);
  vAgency.add(showYbr);
  const showTractor = buildVehicleById('tractor');
  showTractor.position.set(1.2, 0.2, 0.6);
  showTractor.scale.setScalar(0.82);
  vAgency.add(showTractor);
  const showSedan = buildVehicleById('sedan_car');
  showSedan.position.set(4.6, 0.2, 1.2);
  showSedan.scale.setScalar(0.88);
  vAgency.add(showSedan);
  const showCycle = buildVehicleById('bicycle');
  showCycle.position.set(-6.0, 0.2, 1.6);
  vAgency.add(showCycle);
  const vaSignTex = trackTex(createSignboardTexture({
    title: 'KISAN MOTORS AGENCY',
    urdu: 'کسان موٹرز · بائیک، کار اور ٹریکٹر',
    subtitle: 'HONDA 70 · YBR 125 · CYCLE · TRACTOR · SEDAN',
    bgColor: '#1b4770',
  }));
  const vaSign = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(6.8, 1.15, 0.16)),
    trackMat(new THREE.MeshStandardMaterial({ map: vaSignTex, roughness: 0.5 })),
  );
  vaSign.position.set(0, 4.65, 4.1);
  vAgency.add(vaSign);
  group.add(vAgency);
  colliders.push({ minX: -52.2, maxX: -39.8, minZ: 47.8, maxZ: 56.2 });

  // --- NEW ACTIVE MULTI-PART VILLAGE BUILDINGS (Fill out the GTA-scale open world!) ---
  const buildActiveVillageBuilding = (opts: {
    x: number;
    z: number;
    w: number;
    d: number;
    h: number;
    rotY?: number;
    wallMat: THREE.Material;
    trimHex: number;
    title: string;
    urdu: string;
    subtitle: string;
    bgColor: string;
    hasTank?: boolean;
    hasChimney?: boolean;
  }) => {
    const b = new THREE.Group();
    b.position.set(opts.x, 0, opts.z);
    if (opts.rotY) b.rotation.y = opts.rotY;

    const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(opts.w + 0.6, 0.24, opts.d + 0.6)), mats.concrete);
    plinth.position.y = 0.12;
    b.add(plinth);
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(opts.w, opts.h, opts.d)), opts.wallMat);
    body.position.y = opts.h * 0.5 + 0.12;
    body.castShadow = true;
    body.receiveShadow = true;
    b.add(body);
    const band = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(opts.w + 0.22, 0.48, opts.d + 0.22)),
      trackMat(new THREE.MeshStandardMaterial({ color: opts.trimHex, roughness: 0.62 })),
    );
    band.position.y = opts.h + 0.18;
    b.add(band);
    const awning = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(opts.w * 0.72, 0.14, 1.85)),
      trackMat(new THREE.MeshStandardMaterial({ color: opts.trimHex, roughness: 0.68 })),
    );
    awning.position.set(0, 2.55, opts.d * 0.5 + 0.85);
    awning.rotation.x = 0.18;
    b.add(awning);
    const door = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.7, 2.3, 0.16)), mats.woodDark);
    door.position.set(0, 1.25, opts.d * 0.5 + 0.08);
    b.add(door);
    const winMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffe4b3, emissive: 0xffc66e, emissiveIntensity: 0.22, roughness: 0.35 }));
    lampBulbs.push(winMat);
    for (const wx of [-opts.w * 0.32, opts.w * 0.32]) {
      const win = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.3, 1.05, 0.12)), winMat);
      win.position.set(wx, 1.85, opts.d * 0.5 + 0.07);
      b.add(win);
    }
    if (opts.hasTank) {
      const tank = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.65, 0.65, 1.2, 12)),
        trackMat(new THREE.MeshStandardMaterial({ color: 0x2c688f, roughness: 0.48 })),
      );
      tank.position.set(-opts.w * 0.26, opts.h + 0.95, -opts.d * 0.2);
      b.add(tank);
    }
    if (opts.hasChimney) {
      const chim = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.42, 3.6, 10)), mats.brickRed);
      chim.position.set(opts.w * 0.3, opts.h + 1.8, -opts.d * 0.25);
      chim.castShadow = true;
      b.add(chim);
    }
    const sTex = trackTex(createSignboardTexture({ title: opts.title, urdu: opts.urdu, subtitle: opts.subtitle, bgColor: opts.bgColor }));
    const sign = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(Math.min(6.4, opts.w * 0.9), 1.02, 0.14)),
      trackMat(new THREE.MeshStandardMaterial({ map: sTex, roughness: 0.52 })),
    );
    sign.position.set(0, opts.h - 0.55, opts.d * 0.5 + 0.68);
    sign.userData.keepOnGlbSwap = true;
    b.add(sign);

    // Upgrade active village district building with matching uploaded GLB model
    let vbGlb: string = WORLD_GLB.smallBuilding;
    if (/mill|godown|dairy|farm|barn|grain|storage/i.test(opts.title)) {
      vbGlb = WORLD_GLB.barn;
    } else if (/bakery|sweet|dhaba|chai|tandoor|hotel/i.test(opts.title)) {
      vbGlb = WORLD_GLB.bakery;
    } else if (/clinic|mart|store|shop|tailor|medical/i.test(opts.title)) {
      vbGlb = WORLD_GLB.shop;
    } else if (/salon|barber|mechanic|workshop|repair/i.test(opts.title)) {
      vbGlb = WORLD_GLB.littleShop;
    } else if (/shed|well|pump/i.test(opts.title)) {
      vbGlb = WORLD_GLB.cabinShed;
    }
    mountExactGlb(b, vbGlb, {
      maxFootprint: { w: opts.w + 0.4, d: opts.d + 0.4 },
      targetHeight: Math.min(opts.h + 1.6, 8.2),
    });

    group.add(b);
    const halfX = opts.rotY && Math.abs(Math.sin(opts.rotY)) > 0.5 ? opts.d * 0.5 : opts.w * 0.5;
    const halfZ = opts.rotY && Math.abs(Math.sin(opts.rotY)) > 0.5 ? opts.w * 0.5 : opts.d * 0.5;
    colliders.push({ minX: opts.x - halfX - 0.2, maxX: opts.x + halfX + 0.2, minZ: opts.z - halfZ - 0.2, maxZ: opts.z + halfZ + 0.2 });
  };

  // Active 1: Govt. BHU Hospital / Clinic (North-East Bypass, paired with Al-Shifa Medical)
  buildActiveVillageBuilding({
    x: 28, z: -42, w: 9.6, d: 6.4, h: 3.9,
    wallMat: mats.plasterCool, trimHex: 0x1e6e58,
    title: 'GOVT. BHU CLINIC', urdu: 'سرکاری ہسپتال و کلینک', subtitle: 'CHECKUP · MEDICINE · FIRST AID', bgColor: '#175e48', hasTank: true,
  });
  // Active 2: Chakki & Flour Mill (West Farm District — Active Village Jobs!)
  buildActiveVillageBuilding({
    x: -46, z: -14, w: 8.8, d: 6.4, h: 3.8,
    wallMat: mats.brickRed, trimHex: 0x7c4e24,
    title: 'CHAKKI & FLOUR MILL', urdu: 'آٹا چکی اینڈ فلور مل', subtitle: 'WORK · MILLING · LOCAL JOBS', bgColor: '#693b1a', hasChimney: true,
  });
  // Active 3: Village Bus Adda / Transport Stand (East Outer Highway — Travel to City!)
  buildActiveVillageBuilding({
    x: 66, z: -20, w: 9.4, d: 5.8, h: 3.7, rotY: Math.PI * 0.5,
    wallMat: mats.plasterOchre, trimHex: 0x1d4f7a,
    title: 'VILLAGE BUS ADDA', urdu: 'گاؤں بس اڈا', subtitle: 'CITY VANS & PUBLIC TRANSPORT', bgColor: '#1a4269',
  });
  // Active 4: Kisan Auto Workshop (West Outer Highway — Repair Bike & Tractor!)
  buildActiveVillageBuilding({
    x: -64, z: 16, w: 9.4, d: 6.4, h: 3.8, rotY: -Math.PI * 0.5,
    wallMat: mats.plasterSlate, trimHex: 0x8a421a,
    title: 'KISAN AUTO WORKSHOP', urdu: 'کسان آٹو ورکشاپ', subtitle: 'BIKE & TRACTOR REPAIR · WASH', bgColor: '#6e3415', hasTank: true,
  });
  // Active 5: Highway Dhaba & Chai Dera (South-East Outer Highway!)
  buildActiveVillageBuilding({
    x: 46, z: 52, w: 9.6, d: 6.2, h: 3.6,
    wallMat: mats.plasterWarm, trimHex: 0x7a2b22,
    title: 'HIGHWAY DHABA & DERA', urdu: 'ہائی وے ڈھابہ اینڈ چائے', subtitle: 'KARAHI · PARATHA · REST STOP', bgColor: '#6e231c', hasChimney: true,
  });
  // Active 6: Tube-Well Water Pump House (South-West Outer Fields — Water Refill!)
  buildActiveVillageBuilding({
    x: -48, z: 30, w: 5.6, d: 4.8, h: 3.2, rotY: Math.PI,
    wallMat: mats.brickLight, trimHex: 0x1e608a,
    title: 'TUBE-WELL STATION', urdu: 'ٹیوب ویل واٹر پمپ', subtitle: 'FRESH WATER · FARM IRRIGATION', bgColor: '#194f73', hasTank: true,
  });
  // Active 7: Mandi Godown & Jobs Office (North-West Outer Highway — Active Jobs!)
  buildActiveVillageBuilding({
    x: -64, z: -46, w: 9.6, d: 6.6, h: 4.0, rotY: -Math.PI * 0.5,
    wallMat: mats.brickRed, trimHex: 0x26593a,
    title: 'MANDI GODOWN & OFFICE', urdu: 'منڈی گودام اینڈ آفس', subtitle: 'CARGO LOADING · DAILY JOBS', bgColor: '#1f4d31',
  });

  // --- Live Moving Village Road Traffic (strictly on OUTER highways/bypass — clear of animals & khet!) ---
  const villageRider = buildMotorcycle(mats, 0x8f2424);
  villageRider.position.set(-34, 0, -34.0);
  villageRider.rotation.y = Math.PI * 0.5;
  const bikeDriver = createPakistaniCharacter({
    textures,
    outfit: { id: 'vbd', label: '', kameez: '#3b4e63', shalwar: '#304052', trim: '#253240' },
    skinTint: 0xedd3b8,
    hasBeard: true,
    isNpc: true,
    scope: 'village',
    variantSeed: 41,
    scale: 0.98,
  });
  bikeDriver.root.position.set(0, 0.76, -0.22);
  bikeDriver.root.userData.keepOnGlbSwap = true;
  bikeDriver.updatePose('bike', 0.016, 0, 0);
  villageRider.add(bikeDriver.root);
  group.add(villageRider);
  movingVillageTraffic.push({ id: 'v_traf_bike_1', modelId: 'honda_70', name: getGlbVehicleSpec('honda_70')?.name ?? 'Honda 70 Bike', mesh: villageRider, driver: bikeDriver, pose: 'bike', axis: 'x', dir: 1, speed: 5.2, baseLane: villageRider.position.z, laneOffset: 0, waitTime: 0, hornCooldown: 1.0, min: -74, max: 74 });

  const villageTractorTraffic = buildTractor(mats);
  villageTractorTraffic.position.set(28, 0, -70.0);
  villageTractorTraffic.rotation.y = -Math.PI * 0.5;
  const tractorDriver = createPakistaniCharacter({
    textures,
    outfit: { id: 'vtd', label: '', kameez: '#5f6b56', shalwar: '#4c5745', trim: '#3d4537' },
    skinTint: 0xe6ccb0,
    hasBeard: true,
    isNpc: true,
    scope: 'village',
    variantSeed: 42,
    scale: 0.98,
  });
  tractorDriver.root.position.set(0, 1.28, -0.52);
  tractorDriver.root.userData.keepOnGlbSwap = true;
  tractorDriver.updatePose('tractor', 0.016, 0, 0);
  villageTractorTraffic.add(tractorDriver.root);
  group.add(villageTractorTraffic);
  movingVillageTraffic.push({ id: 'v_traf_trac_1', modelId: 'tractor', name: getGlbVehicleSpec('tractor')?.name ?? 'Tractor', mesh: villageTractorTraffic, driver: tractorDriver, pose: 'tractor', axis: 'x', dir: -1, speed: 3.6, baseLane: villageTractorTraffic.position.z, laneOffset: 0, waitTime: 0, hornCooldown: 1.4, min: -72, max: 72 });

  const outerBikeW = buildMotorcycle(mats, 0x1e5c3e);
  outerBikeW.position.set(-74, 0, -58);
  outerBikeW.rotation.y = 0;
  const outerBikeDriverW = createPakistaniCharacter({
    textures,
    outfit: { id: 'vobw', label: '', kameez: '#b8a48b', shalwar: '#9c8a74', trim: '#827360' },
    skinTint: 0xefd7be,
    hasBeard: false,
    isNpc: true,
    scale: 0.96,
  });
  outerBikeDriverW.root.position.set(0, 0.76, -0.22);
  outerBikeDriverW.root.userData.keepOnGlbSwap = true;
  outerBikeDriverW.updatePose('bike', 0.016, 0, 0);
  outerBikeW.add(outerBikeDriverW.root);
  group.add(outerBikeW);
  movingVillageTraffic.push({ id: 'v_traf_bike_2', modelId: 'honda_70', name: getGlbVehicleSpec('honda_70')?.name ?? 'Honda 70 Bike', mesh: outerBikeW, driver: outerBikeDriverW, pose: 'bike', axis: 'z', dir: 1, speed: 6.4, baseLane: outerBikeW.position.x, laneOffset: 0, waitTime: 0, hornCooldown: 1.1, min: -72, max: 62 });

  const outerTractorS = buildTractor(mats);
  outerTractorS.position.set(-50, 0, 62);
  outerTractorS.rotation.y = Math.PI * 0.5;
  const outerTrDriverS = createPakistaniCharacter({
    textures,
    outfit: { id: 'vots', label: '', kameez: '#7d4432', shalwar: '#40342f', trim: '#2e2521' },
    skinTint: 0xe6ccb0,
    hasBeard: true,
    isNpc: true,
    scale: 0.96,
  });
  outerTrDriverS.root.position.set(0, 1.28, -0.52);
  outerTrDriverS.root.userData.keepOnGlbSwap = true;
  outerTrDriverS.updatePose('tractor', 0.016, 0, 0);
  outerTractorS.add(outerTrDriverS.root);
  group.add(outerTractorS);
  movingVillageTraffic.push({ id: 'v_traf_trac_2', modelId: 'tractor', name: getGlbVehicleSpec('tractor')?.name ?? 'Tractor', mesh: outerTractorS, driver: outerTrDriverS, pose: 'tractor', axis: 'x', dir: 1, speed: 4.1, baseLane: outerTractorS.position.z, laneOffset: 0, waitTime: 0, hornCooldown: 1.5, min: -74, max: 74 });

  // Additional Village Road GLB Traffic: Highway Bus, Taxi, Sedan Car, Hatchback & YBR 125 Bike!
  const extraVillageTraffic: Array<{
    modelId: string;
    pose: 'bike' | 'car' | 'bus';
    x: number;
    z: number;
    axis: 'x' | 'z';
    dir: 1 | -1;
    speed: number;
    min: number;
    max: number;
  }> = [
    { modelId: 'bus', pose: 'bus', x: -18, z: -70, axis: 'x', dir: 1, speed: 5.0, min: -74, max: 74 },
    { modelId: 'taxi', pose: 'car', x: 12, z: 62, axis: 'x', dir: -1, speed: 5.8, min: -74, max: 74 },
    { modelId: 'sedan_car', pose: 'car', x: 72, z: -22, axis: 'z', dir: 1, speed: 6.4, min: -72, max: 62 },
    { modelId: 'hatchback', pose: 'car', x: 38, z: 62, axis: 'x', dir: -1, speed: 6.0, min: -74, max: 74 },
    { modelId: 'ybr_125', pose: 'bike', x: -72, z: 10, axis: 'z', dir: -1, speed: 6.6, min: -72, max: 62 },
  ];
  extraVillageTraffic.forEach((evt, idx) => {
    const mesh = buildVehicleById(evt.modelId);
    mesh.position.set(evt.x, 0, evt.z);
    if (evt.axis === 'z') mesh.rotation.y = evt.dir > 0 ? 0 : Math.PI;
    else mesh.rotation.y = evt.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    const drv = createPakistaniCharacter({
      textures,
      outfit: { id: `vext_${idx}`, label: '', kameez: '#3b4e63', shalwar: '#28303b', trim: '#1f2937' },
      skinTint: 0xe6ccb0,
      hasBeard: idx % 2 === 0,
      isNpc: true,
      scale: 0.94,
    });
    if (evt.pose === 'bike') {
      drv.root.position.set(0, 0.78, -0.18);
      drv.root.visible = true;
    } else {
      drv.root.visible = false;
    }
    drv.root.userData.keepOnGlbSwap = true;
    drv.updatePose(evt.pose === 'bus' ? 'car' : evt.pose, 0.016, 0, 0);
    mesh.add(drv.root);
    group.add(mesh);
    const vSpec = getGlbVehicleSpec(evt.modelId);
    movingVillageTraffic.push({
      id: `v_traf_ext_${idx}`,
      modelId: evt.modelId,
      name: vSpec?.name ?? evt.modelId,
      mesh,
      driver: drv,
      pose: evt.pose,
      axis: evt.axis,
      dir: evt.dir,
      speed: evt.speed,
      baseLane: evt.axis === 'x' ? evt.z : evt.x,
      laneOffset: 0,
      waitTime: 0,
      hornCooldown: 1.0 + idx * 0.35,
      min: evt.min,
      max: evt.max,
    });
  });

  // Scenic Punjab foothills / Salt Range mountains, north GT Road pass, barriers & soaring birds
  const scenicBorder = buildScenicMapBorder({
    theme: 'village',
    passDir: 'north',
    bounds: { minX: -84, maxX: 84, minZ: -84, maxZ: 74 },
  });
  group.add(scenicBorder.group);

  // --- Crisp Ground Interaction Rings (Zero Lag!) ---
  const addSpotRing = (x: number, z: number, colorHex: number, radius = 1.35) => {
    const ring = new THREE.Mesh(
      trackGeo(new THREE.RingGeometry(radius - 0.12, radius, 24)),
      trackMat(new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.68 })),
    );
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.set(x, 0.075, z);
    group.add(ring);
  };
  addSpotRing(-6.6, -1.8, 0xa3e635, 1.45); // Farm Plot
  addSpotRing(6.8, -2.0, 0x84cc16, 1.45); // Dairy Farm
  addSpotRing(5.1, -1.6, 0x818cf8, 1.25); // Charpai Rest
  addSpotRing(-4.0, -2.6, 0x38bdf8, 1.05); // Hand Pump
  addSpotRing(-5.2, -8.5, 0xfbbf24, 1.2); // Karyana (Chowk)
  addSpotRing(29, -7.2, 0xfbbf24, 1.4); // Chai & Tandoor (East Cross-Lane)
  addSpotRing(-44, 18.8, 0xa78bfa, 1.4); // Desi Tailor (South-West Mohalla)
  addSpotRing(48, 18.8, 0xe879f9, 1.4); // Barber (East Canal-Side)
  addSpotRing(28, -37.2, 0x2dd4bf, 1.55); // BHU Clinic / Hospital
  addSpotRing(41, -37.2, 0x2dd4bf, 1.4); // Al-Shifa Medical
  addSpotRing(42, -68.5, 0xf43f5e, 1.65); // Petrol Pump (North Highway, east of Masjid)
  addSpotRing(-24, 24.5, 0x34d399, 1.65); // Apna Ghar (Private!)
  addSpotRing(0, 24.5, 0x34d399, 1.65); // Pakka House
  addSpotRing(24, 24.5, 0x34d399, 1.65); // Farmhouse Haveli
  addSpotRing(-24, -8.2, 0x22c55e, 1.75); // Village Mandi (West Cross-Lane)
  addSpotRing(-46, -8.2, 0xf59e0b, 1.65); // Chakki & Flour Mill (Jobs)
  addSpotRing(41, -8.2, 0x38bdf8, 1.65); // Village Milk & Egg Shop
  addSpotRing(70.2, -20, 0xf43f5e, 1.75); // Village Bus Adda (Travel)
  addSpotRing(-68.5, 16, 0xf97316, 1.75); // Kisan Auto Workshop (Garage)
  addSpotRing(-46, 57.5, 0x38bdf8, 2.0); // Kisan Motors (South Highway — far from School!)
  addSpotRing(46, 57.5, 0xfbbf24, 1.85); // Highway Dhaba & Dera
  addSpotRing(-48, 25.5, 0x38bdf8, 1.45); // Tube-Well Water Station
  addSpotRing(-68.5, -46, 0xf59e0b, 1.75); // Mandi Godown & Jobs
  addSpotRing(16, -49.5, 0x34d399, 1.55); // Jamia Masjid Rest
  addSpotRing(0, -42.0, 0x34d399, 2.2); // City Highway

  const setFarmVisual = (
    stage: 'empty' | 'plowed' | 'planted' | 'watered' | 'ready',
    growth: number,
    cropHex = 0xc8a448,
  ) => {
    setFarmPlotVisual(0, true, stage, growth, cropHex);
  };

  const setFarmPlotVisual = (
    plotIndex: number,
    owned: boolean,
    stage: 'empty' | 'plowed' | 'planted' | 'watered' | 'ready',
    growth: number,
    cropHex = 0xc8a448,
  ) => {
    const pv = farmPlotVisuals[plotIndex];
    if (!pv) return;
    pv.borderMat.color.setHex(owned ? 0x22c55e : 0xf59e0b);
    if (!owned) {
      pv.soilMat.color.setHex(0x8f7e60);
      pv.cropGroup.visible = false;
      return;
    }
    if (stage === 'empty') {
      pv.soilMat.color.setHex(0x8a7052);
      pv.cropGroup.visible = false;
    } else if (stage === 'plowed') {
      pv.soilMat.color.setHex(0x5c422c);
      pv.cropGroup.visible = false;
    } else if (stage === 'planted') {
      pv.soilMat.color.setHex(0x5c422c);
      pv.cropGroup.visible = true;
      pv.cropGroup.scale.y = 0.22 + (growth / 100) * 0.45;
      pv.cropMat.color.setHex(0x5a7e32);
    } else if (stage === 'watered') {
      pv.soilMat.color.setHex(0x3f2d1e);
      pv.cropGroup.visible = true;
      pv.cropGroup.scale.y = 0.28 + (growth / 100) * 0.72;
      pv.cropMat.color.setHex(cropHex);
    } else {
      pv.soilMat.color.setHex(0x6a5036);
      pv.cropGroup.visible = true;
      pv.cropGroup.scale.y = 1.15;
      pv.cropMat.color.setHex(cropHex);
    }
  };

  // --- Drivable Village Vehicles (with EXACT seatOffset for visible rider/driver!) ---
  const vehicles: DrivableVehicle[] = [
    {
      id: 'honda_70',
      name: 'Honda 70 Bike',
      type: 'bike',
      mesh: bike,
      x: bike.position.x,
      z: bike.position.z,
      yaw: bike.rotation.y,
      speed: 0,
      maxSpeed: 14.2,
      accel: 11.4,
      turnRate: 2.38,
      fuel: 82,
      heavyHorn: false,
      cameraDist: 5.0,
      cameraHeight: 1.65,
      seatOffset: { x: 0, y: 0.72, z: -0.28 },
    },
    {
      id: 'tractor',
      name: 'Tractor',
      type: 'tractor',
      mesh: tractor,
      x: tractor.position.x,
      z: tractor.position.z,
      yaw: tractor.rotation.y,
      speed: 0,
      maxSpeed: 9.8,
      accel: 6.8,
      turnRate: 1.55,
      fuel: 76,
      heavyHorn: true,
      cameraDist: 7.4,
      cameraHeight: 2.5,
      seatOffset: { x: 0, y: 1.38, z: -0.6 },
    },
  ];

  // --- Interactive World Locations (Walk-in Shops, Open Home Rooms, 4 Khets, Separate Animals & Job NPCs!) ---
  const interactions: InteractionZone[] = [
    { id: 'v_grocery', kind: 'shop', label: 'Choudhry Karyana (Village)', x: -5.2, z: -8.5, radius: 4.0, shopType: 'grocery' },
    { id: 'v_chai', kind: 'shop', label: 'Kisan Chai & Paratha Dhaba', x: 29, z: -7.2, radius: 4.2, shopType: 'dhaba' },
    { id: 'v_tailor', kind: 'shop', label: 'Desi Tailor & Outfits', x: -44, z: 18.8, radius: 4.0, shopType: 'outfit' },
    { id: 'v_barber', kind: 'shop', label: 'Hafiz Barber & Salon', x: 48, z: 18.8, radius: 4.0, shopType: 'barber' },
    { id: 'v_bhu', kind: 'shop', label: 'Govt. BHU Clinic', x: 28, z: -37.2, radius: 4.4, shopType: 'pharmacy' },
    { id: 'v_pharmacy', kind: 'shop', label: 'Al-Shifa Medical', x: 41, z: -37.2, radius: 4.0, shopType: 'pharmacy' },
    { id: 'v_petrol', kind: 'shop', label: 'Pakistan Petrol Pump', x: 42, z: -68.5, radius: 4.8, shopType: 'pump' },
    { id: 'v_pump', kind: 'water', label: 'Hand Pump (Water)', x: -4.0, z: -2.6, radius: 2.8 },
    // Physical Village Job Sites (walk up to NPC supervisor!)
    { id: 'v_tubewell', kind: 'jobs', jobId: 'tubewell_op', label: 'Job: Tube-Well Operator', x: -48, z: 25.5, radius: 4.2 },
    { id: 'v_chakki', kind: 'jobs', jobId: 'farm_helper', label: 'Job: Chakki & Farm Helper', x: -46, z: -8.2, radius: 4.6 },
    { id: 'v_godown', kind: 'jobs', jobId: 'construction', label: 'Job: Brickwork Mazdoor', x: -68.5, z: -46, radius: 4.8 },
    { id: 'v_dairy_job', kind: 'jobs', jobId: 'dairy_helper', label: 'Job: Dairy Milk Delivery', x: 41, z: -10.8, radius: 3.6 },
    { id: 'v_post_job', kind: 'jobs', jobId: 'post_rider', label: 'Job: Postman / Courier Rider', x: 5.6, z: -26, radius: 4.2 },
    { id: 'v_home', kind: 'home', label: 'Charpai Rest / Sleep', x: 5.1, z: -1.6, radius: 3.0 },
    { id: 'v_masjid', kind: 'home', label: 'Jamia Masjid Courtyard (Rest)', x: 16, z: -49.5, radius: 4.2 },
    // 4 Separate Enterable Farm Plots (Khet #1..#4)
    { id: 'v_plot_0', kind: 'farm_plot', plotIndex: 0, label: 'Khet #1 (Apna Plot)', x: -10.4, z: -1.8, radius: 3.8 },
    { id: 'v_plot_1', kind: 'farm_plot', plotIndex: 1, label: 'Khet #2 (Buyable)', x: -19.8, z: -1.8, radius: 3.8 },
    { id: 'v_plot_2', kind: 'farm_plot', plotIndex: 2, label: 'Khet #3 (Buyable)', x: -10.4, z: 6.2, radius: 3.8 },
    { id: 'v_plot_3', kind: 'farm_plot', plotIndex: 3, label: 'Khet #4 (Buyable)', x: -19.8, z: 6.2, radius: 3.8 },
    // 3 Separate Animal Zones + Separate Milk & Egg Pickups
    { id: 'v_dairy', kind: 'dairy', label: 'Dairy Cows & Buffaloes', x: 9.2, z: -2.0, radius: 3.4 },
    { id: 'v_milk_point', kind: 'milk_point', label: 'Collect Fresh Milk (Doodh)', x: 13.8, z: -1.4, radius: 2.6 },
    { id: 'v_goat_pen', kind: 'goat_pen', label: 'Goat & Sheep Pen (Bakri)', x: 10.4, z: 6.4, radius: 3.6 },
    { id: 'v_egg_nest', kind: 'egg_nest', label: 'Poultry Coop & Eggs (Murghi)', x: 19.2, z: 5.6, radius: 3.5 },
    { id: 'v_mandi', kind: 'mandi', label: 'Village Ghalla & Sabzi Mandi', x: -24, z: -8.2, radius: 4.6 },
    { id: 'v_dairy_shop', kind: 'dairy_shop', label: 'Village Milk & Egg Shop', x: 41, z: -8.2, radius: 3.6 },
    { id: 'v_workshop', kind: 'garage', label: 'Kisan Auto Workshop', x: -68.5, z: 16, radius: 4.8 },
    { id: 'v_agency', kind: 'showroom', label: 'Kisan Motors (Buy Vehicles)', x: -46, z: 57.5, radius: 5.2 },
    { id: 'v_dhaba', kind: 'shop', label: 'Highway Dhaba & Dera', x: 46, z: 57.5, radius: 4.8, shopType: 'dhaba' },
    { id: 'v_bus_adda', kind: 'travel', label: 'Village Bus Adda (to City)', x: 70.2, z: -20, radius: 5.0, targetEnv: 'city' },
    // Open Walk-in Apna Ghar Active Rooms!
    { id: 'v_ghar_kitchen', kind: 'home_kitchen', label: 'Home Kitchen (Limited Pantry)', x: -21.6, z: 34.0, radius: 2.2 },
    { id: 'v_ghar_nalka', kind: 'home_nalka', label: 'Home Nalka (Unlimited Water)', x: -20.1, z: 33.6, radius: 1.9 },
    { id: 'v_ghar_bed', kind: 'home_bed', label: 'Bedroom Charpai (Sleep)', x: -26.8, z: 33.2, radius: 2.3 },
    { id: 'v_ghar_wardrobe', kind: 'home_wardrobe', label: 'Wardrobe (Outfits)', x: -28.0, z: 34.8, radius: 1.9 },
    { id: 'v_ghar_bath', kind: 'home_bath', label: 'Bathroom Shower (Free)', x: -28.0, z: 29.8, radius: 2.2 },
    { id: 'v_ghar_tv', kind: 'home_tv', label: 'Living Room Sofa & TV', x: -21.4, z: 30.2, radius: 2.2 },
    { id: 'v_house_small', kind: 'property', propertyId: 'v_house_small', label: 'Apna Ghar Details & Pantry', x: -24, z: 26.8, radius: 2.8 },
    { id: 'v_house_brick', kind: 'property', propertyId: 'v_house_brick', label: 'Pakka Brick House', x: 0, z: 24.5, radius: 4.8 },
    { id: 'v_house_haveli', kind: 'property', propertyId: 'v_house_haveli', label: 'Farmhouse Haveli', x: 24, z: 24.5, radius: 5.0 },
    { id: 'v_travel', kind: 'travel', label: 'GT Road → City', x: 0, z: -42, radius: 4.8, targetEnv: 'city' },
  ];

  // --- 12. Lively Multi-Road Village Crowd (Doctor at Clinic, Molvi at Masjid, Mixed & Duplicated Man/Woman NPCs!) ---
  const villagerConfigs: Array<{
    x: number;
    baseZ: number;
    range: number;
    speed: number;
    dir: number;
    axis?: 'x' | 'z';
    role?: CharacterRole;
    fixedYaw?: number;
    outfit: { id: string; label: string; kameez: string; shalwar: string; trim: string };
    skin: number;
  }> = [
    // Main village road shoulders (long realistic strolling routes clear of shops, fields & traffic!)
    { x: 2.75, baseZ: -12, range: 22, speed: 1.08, dir: 1, role: 'man', outfit: { id: 'v1', label: '', kameez: '#6a7a68', shalwar: '#5c695a', trim: '#4e594c' }, skin: 0xf2dfc8 },
    { x: -2.75, baseZ: -16, range: 24, speed: 1.02, dir: -1, role: 'woman', outfit: { id: 'v2', label: '', kameez: '#9c4e6b', shalwar: '#7d3d55', trim: '#633043' }, skin: 0xe6ccb0 },
    { x: 2.75, baseZ: -25, range: 18, speed: 1.1, dir: -1, role: 'man', outfit: { id: 'v3', label: '', kameez: '#4a5d6c', shalwar: '#3e4e5b', trim: '#313d47' }, skin: 0xefd7be },
    { x: -2.75, baseZ: 4, range: 18, speed: 0.98, dir: 1, role: 'woman', outfit: { id: 'v3b', label: '', kameez: '#7d4c8c', shalwar: '#623a6e', trim: '#4c2c56' }, skin: 0xf0d6ba },
    { x: 2.75, baseZ: 10, range: 18, speed: 1.04, dir: -1, role: 'man', outfit: { id: 'v3c', label: '', kameez: '#3f5a4a', shalwar: '#32483b', trim: '#26372d' }, skin: 0xedd3b8 },
    // Shopkeepers neatly positioned at their spread-out district counters
    { x: -5.6, baseZ: -8.2, range: 0, speed: 0, dir: 1, role: 'man', outfit: { id: 'v4', label: '', kameez: '#dcd6c8', shalwar: '#c7c1b4', trim: '#b5ad9c' }, skin: 0xedd3b8 }, // Karyana shopkeeper
    { x: 29, baseZ: -8.0, range: 0, speed: 0, dir: -1, role: 'man', outfit: { id: 'v5', label: '', kameez: '#7d4432', shalwar: '#3c3834', trim: '#5c3022' }, skin: 0xe8cab0 }, // Chai-wala (East lane)
    { x: -8.8, baseZ: -4.8, range: 0, speed: 0, dir: 1, role: 'man', outfit: { id: 'v6', label: '', kameez: '#5f6b56', shalwar: '#4c5745', trim: '#3d4537' }, skin: 0xf0d6ba }, // Farmer by road
    // Cross-road long walkers strictly ON the road shoulders (never in crop fields!)
    { x: -23, baseZ: -4.2, range: 20, speed: 1.04, dir: 1, axis: 'x', role: 'man', outfit: { id: 'v7', label: '', kameez: '#566b7d', shalwar: '#495a69', trim: '#3b4a56' }, skin: 0xedd3b8 },
    { x: 25, baseZ: -4.2, range: 20, speed: 1.0, dir: -1, axis: 'x', role: 'woman', outfit: { id: 'v8', label: '', kameez: '#b05b73', shalwar: '#8e485c', trim: '#703848' }, skin: 0xf2dfc8 },
    { x: -34, baseZ: -4.2, range: 18, speed: 0.98, dir: 1, axis: 'x', role: 'woman', outfit: { id: 'v8b', label: '', kameez: '#3b7d72', shalwar: '#2e635a', trim: '#224a43' }, skin: 0xe8cab0 },
    { x: 38, baseZ: -4.2, range: 18, speed: 1.06, dir: -1, axis: 'x', role: 'man', outfit: { id: 'v8c', label: '', kameez: '#6b5e4c', shalwar: '#554a3c', trim: '#40382d' }, skin: 0xedd3b8 },
    // South Mohalla long walkers strictly ON the road (never in fields or Apna Ghar!)
    { x: 10, baseZ: 22.0, range: 24, speed: 1.06, dir: 1, axis: 'x', role: 'man', outfit: { id: 'v9', label: '', kameez: '#3c4046', shalwar: '#32353b', trim: '#282b2f' }, skin: 0xe6ccb0 },
    { x: 28, baseZ: 22.0, range: 22, speed: 1.02, dir: -1, axis: 'x', role: 'woman', outfit: { id: 'v10', label: '', kameez: '#8f3f4a', shalwar: '#70313a', trim: '#54242b' }, skin: 0xefd7be },
    { x: -12, baseZ: 22.0, range: 22, speed: 1.0, dir: 1, axis: 'x', role: 'woman', outfit: { id: 'v10b', label: '', kameez: '#4c7091', shalwar: '#3b5873', trim: '#2d4459' }, skin: 0xf2dfc8 },
    // North Bypass long walkers strictly ON the road (never in fodder field!)
    { x: 18, baseZ: -34.0, range: 24, speed: 1.04, dir: 1, axis: 'x', role: 'man', outfit: { id: 'v11', label: '', kameez: '#26384d', shalwar: '#1f2d3f', trim: '#182433' }, skin: 0xf0d6ba },
    { x: 36, baseZ: -34.0, range: 20, speed: 1.02, dir: -1, axis: 'x', role: 'woman', outfit: { id: 'v12', label: '', kameez: '#a86478', shalwar: '#885060', trim: '#6b3e4b' }, skin: 0xedd3b8 },
    { x: -18, baseZ: -34.0, range: 22, speed: 1.0, dir: 1, axis: 'x', role: 'man', outfit: { id: 'v12b', label: '', kameez: '#5c6e58', shalwar: '#495746', trim: '#384236' }, skin: 0xe6ccb0 },
    // Active daily-life NPCs at Mandi, Chakki, Dairy Shop, Workshop, Dhaba & Kisan Motors (NONE near Apna Ghar!)
    { x: -24, baseZ: -9.8, range: 0, speed: 0, dir: 1, role: 'man', outfit: { id: 'v13', label: '', kameez: '#2c6644', shalwar: '#245236', trim: '#1c402a' }, skin: 0xefd7be }, // Mandi trader
    { x: 41, baseZ: -9.8, range: 0, speed: 0, dir: 1, role: 'man', outfit: { id: 'v14', label: '', kameez: '#255880', shalwar: '#1f496b', trim: '#193b57' }, skin: 0xf2dfc8 }, // Milk & Egg shopkeeper
    { x: 9.2, baseZ: -5.6, range: 0, speed: 0, dir: -1, role: 'man', outfit: { id: 'v15', label: '', kameez: '#8f6b47', shalwar: '#755638', trim: '#5c432b' }, skin: 0xe6ccb0 }, // Shepherd at dairy pen
    { x: 46, baseZ: 56.2, range: 0, speed: 0, dir: 1, role: 'man', outfit: { id: 'v16', label: '', kameez: '#a89a84', shalwar: '#8f826f', trim: '#786d5c' }, skin: 0xedd3b8 }, // Highway Dhaba host
    { x: 2.2, baseZ: 25.8, range: 0, speed: 0, dir: -1, role: 'woman', outfit: { id: 'v17', label: '', kameez: '#8f4758', shalwar: '#6e3643', trim: '#522832' }, skin: 0xf0d6ba }, // Owner near Pakka Brick House
    // Outer open-world activity NPCs (South Highway Kisan Motors, Canal Bridge, West Chakki & Workshop!)
    { x: -46, baseZ: 56.2, range: 0, speed: 0, dir: 1, role: 'man', outfit: { id: 'v18', label: '', kameez: '#1d4d82', shalwar: '#163b63', trim: '#102b47' }, skin: 0xefd7be }, // Kisan Motors dealer (South Highway)
    { x: 54.5, baseZ: -6.2, range: 0, speed: 0, dir: 1, role: 'man', outfit: { id: 'v19', label: '', kameez: '#4f6d4a', shalwar: '#3e573a', trim: '#2f422c' }, skin: 0xf2dfc8 }, // Villager on canal bridge
    { x: -46, baseZ: -9.8, range: 0, speed: 0, dir: 1, role: 'man', outfit: { id: 'v20', label: '', kameez: '#9c7e58', shalwar: '#7f6647', trim: '#665239' }, skin: 0xe6ccb0 }, // Chakki miller
    { x: -67.8, baseZ: 16, range: 0, speed: 0, dir: 1, role: 'man', outfit: { id: 'v21', label: '', kameez: '#7d3f22', shalwar: '#383433', trim: '#522024' }, skin: 0xedd3b8 }, // Workshop mechanic
    { x: 18, baseZ: 58.2, range: 18, speed: 1.05, dir: -1, axis: 'x', role: 'man', outfit: { id: 'v22', label: '', kameez: '#566b7d', shalwar: '#485968', trim: '#3b4956' }, skin: 0xedd3b8 }, // South highway walker
    { x: -10, baseZ: 58.2, range: 14, speed: 0.98, dir: 1, axis: 'x', role: 'woman', outfit: { id: 'v22b', label: '', kameez: '#6b4e8f', shalwar: '#533c70', trim: '#3e2d54' }, skin: 0xefd7be }, // South highway woman walker
    { x: 69.5, baseZ: -20, range: 0, speed: 0, dir: -1, role: 'man', outfit: { id: 'v23', label: '', kameez: '#1e4f7a', shalwar: '#163b5c', trim: '#102b42' }, skin: 0xf0d6ba }, // Bus Adda conductor
    { x: -48, baseZ: 25.5, range: 0, speed: 0, dir: 1, role: 'man', outfit: { id: 'v24', label: '', kameez: '#166534', shalwar: '#14532d', trim: '#052e16' }, skin: 0xefd7be }, // Tube-Well Job Operator
    { x: -68.5, baseZ: -44.8, range: 0, speed: 0, dir: 1, role: 'man', outfit: { id: 'v25', label: '', kameez: '#9a3412', shalwar: '#431407', trim: '#7c2d12' }, skin: 0xe6ccb0 }, // Brickwork Mazdoor Ustad
    { x: 41, baseZ: -11.6, range: 0, speed: 0, dir: -1, role: 'woman', outfit: { id: 'v26', label: '', kameez: '#0369a1', shalwar: '#0c4a6e', trim: '#075985' }, skin: 0xf2dfc8 }, // Dairy Delivery Supervisor
    { x: 5.6, baseZ: -26.0, range: 0, speed: 0, dir: -1, role: 'man', outfit: { id: 'v27', label: '', kameez: '#991b1b', shalwar: '#450a0a', trim: '#7f1d1d' }, skin: 0xefd7be }, // Village Postman / Courier (beside road!)
    // Mosque & Clinic Visitors on road/courtyard
    { x: 13.6, baseZ: -49.2, range: 0, speed: 0, dir: 1, role: 'man', fixedYaw: 0, outfit: { id: 'v28', label: '', kameez: '#4a6b52', shalwar: '#3a5440', trim: '#2c4031' }, skin: 0xedd3b8 },
    { x: 25.2, baseZ: -37.2, range: 0, speed: 0, dir: 1, role: 'woman', fixedYaw: 0, outfit: { id: 'v29', label: '', kameez: '#9c5268', shalwar: '#7d4153', trim: '#5e313e' }, skin: 0xf2dfc8 },
    // Dedicated Role NPCs: Doctors at BHU Clinic & Al-Shifa Medical, Molvi at Jamia Masjid!
    { x: 28.0, baseZ: -37.6, range: 0, speed: 0, dir: 1, role: 'doctor', fixedYaw: 0, outfit: { id: 'v_doc1', label: '', kameez: '#f1f5f9', shalwar: '#e2e8f0', trim: '#cbd5e1' }, skin: 0xf0d6ba }, // Govt. BHU Clinic Doctor
    { x: 41.0, baseZ: -37.6, range: 0, speed: 0, dir: 1, role: 'doctor', fixedYaw: 0, outfit: { id: 'v_doc2', label: '', kameez: '#f8fafc', shalwar: '#cbd5e1', trim: '#94a3b8' }, skin: 0xedd3b8 }, // Al-Shifa Medical Doctor
    { x: 16.0, baseZ: -49.4, range: 0, speed: 0, dir: 1, role: 'molvi', fixedYaw: 0, outfit: { id: 'v_molvi', label: '', kameez: '#f8fafc', shalwar: '#f1f5f9', trim: '#e2e8f0' }, skin: 0xe6ccb0 }, // Jamia Masjid Molvi
  ];
  // Classic red Pakistan Post letterbox beside Postman NPC (clear of fields!)
  const dakBox = new THREE.Group();
  dakBox.position.set(6.4, 0, -26.2);
  const dakPost = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.1, 1.0, 8)), mats.metalDark);
  dakPost.position.y = 0.5;
  dakBox.add(dakPost);
  const dakBody = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.46, 0.62, 0.38)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45, metalness: 0.25 })),
  );
  dakBody.position.y = 1.2;
  dakBody.castShadow = false;
  dakBox.add(dakBody);
  group.add(dakBox);
  // Crisp interior room rings inside Open Walk-in Apna Ghar & separate Animal pickup spots
  addSpotRing(-21.6, 34.0, 0xf59e0b, 1.0); // Home Kitchen (Limited Pantry)
  addSpotRing(-20.1, 33.6, 0x38bdf8, 0.85); // Home Nalka (Unlimited Water)
  addSpotRing(-26.8, 33.2, 0x818cf8, 1.1); // Home Bedroom Bed
  addSpotRing(-28.0, 34.8, 0xa78bfa, 0.85); // Home Wardrobe
  addSpotRing(-28.0, 29.8, 0x0ea5e9, 0.95); // Home Bathroom Shower
  addSpotRing(-21.4, 30.2, 0xfbbf24, 0.95); // Home Living TV/Sofa
  addSpotRing(13.8, -1.4, 0x38bdf8, 1.15); // Separate Milk Bucket Spot
  addSpotRing(10.4, 6.4, 0x84cc16, 1.5); // Separate Goat & Sheep Pen
  addSpotRing(19.2, 5.6, 0xfbbf24, 1.4); // Separate Poultry Coop & Eggs
  addSpotRing(-8.8, -4.8, 0x22c55e, 1.05); // Khet Helper NPC (Rs. 500/hr)
  addSpotRing(5.6, -26, 0xef4444, 1.45); // Village Postman / Courier Job (beside road!)
  villagerConfigs.forEach((vc, idx) => {
    const role: CharacterRole = vc.role ?? 'man';
    const npc = createPakistaniCharacter({
      textures,
      outfit: vc.outfit,
      skinTint: vc.skin,
      hasBeard: role === 'molvi' ? true : role === 'woman' ? false : idx % 2 === 0,
      casualTrousers: role === 'doctor',
      isNpc: true,
      role,
      scope: 'village',
      variantSeed: idx,
      scale: role === 'woman' ? 0.98 : 1.0,
    });
    npc.root.position.set(vc.x, 0, vc.baseZ);
    if (vc.fixedYaw !== undefined) {
      npc.root.rotation.y = vc.fixedYaw;
    } else if (vc.speed === 0) {
      npc.root.rotation.y = vc.x < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    }
    group.add(npc.root);
    npcs.push({ char: npc, ...vc, baseX: vc.x, phase: idx * 1.15 });
  });

  return {
    group,
    groundHeightAt,
    colliders,
    vehicles,
    interactions,
    restAnchor: {
      x: 5.1,
      y: 0.41,
      z: -1.6,
      yaw: 0.2,
      exitX: 3.8,
      exitZ: -1.6,
    },
    setFarmVisual,
    setFarmPlotVisual,
    bounds: { minX: -84, maxX: 84, minZ: -84, maxZ: 74 },
    spawn: { x: -24.0, z: 24.4, yaw: 0 }, // Directly in front of your own Apna Ghar!
    cameraYaw: 0,
    getDynamicObstacles: () => {
      const list: Array<{ x: number; z: number; rx: number; rz: number; kind?: 'vehicle' | 'npc'; id?: string }> = [];
      for (const vt of movingVillageTraffic) {
        const alongX = vt.axis === 'x';
        const halfLen = vt.pose === 'bus' ? 4.2 : vt.pose === 'bike' ? 1.05 : vt.pose === 'tractor' ? 2.0 : 2.18;
        const halfWid = vt.pose === 'bus' ? 1.28 : vt.pose === 'bike' ? 0.5 : vt.pose === 'tractor' ? 1.15 : 1.05;
        list.push({
          x: vt.mesh.position.x,
          z: vt.mesh.position.z,
          rx: alongX ? halfLen : halfWid,
          rz: alongX ? halfWid : halfLen,
          kind: 'vehicle',
        });
      }
      for (const n of npcs) {
        list.push({
          x: n.char.root.position.x,
          z: n.char.root.position.z,
          rx: 0.34,
          rz: 0.34,
          kind: 'npc',
        });
      }
      return list;
    },
    getNearestTrafficVehicle: (x, z, maxDist) => {
      let best: { id: string; name: string; type: 'bike' | 'tractor' | 'rickshaw' | 'car'; x: number; z: number; dist: number } | null = null;
      for (const vt of movingVillageTraffic) {
        const d = Math.hypot(vt.mesh.position.x - x, vt.mesh.position.z - z);
        if (d <= maxDist && (!best || d < best.dist)) {
          const spec = getGlbVehicleSpec(vt.modelId);
          best = {
            id: vt.id,
            name: vt.name,
            type: spec?.physicsType ?? (vt.pose === 'bike' ? 'bike' : vt.pose === 'tractor' ? 'tractor' : 'car'),
            x: vt.mesh.position.x,
            z: vt.mesh.position.z,
            dist: d,
          };
        }
      }
      return best;
    },
    hijackTrafficVehicle: (id) => {
      const idx = movingVillageTraffic.findIndex((t) => t.id === id);
      if (idx < 0) return null;
      const [vt] = movingVillageTraffic.splice(idx, 1);
      const spec = getGlbVehicleSpec(vt.modelId);
      const yaw = vt.mesh.rotation.y;
      const sideDist = vt.pose === 'bike' ? 1.15 : vt.pose === 'bus' ? 1.85 : 1.55;
      let dropX = THREE.MathUtils.clamp(vt.mesh.position.x + Math.cos(yaw) * sideDist, -82, 82);
      let dropZ = THREE.MathUtils.clamp(vt.mesh.position.z - Math.sin(yaw) * sideDist, -82, 72);
      for (const b of colliders) {
        if (dropX > b.minX - 0.5 && dropX < b.maxX + 0.5 && dropZ > b.minZ - 0.5 && dropZ < b.maxZ + 0.5) {
          dropX = THREE.MathUtils.clamp(vt.mesh.position.x - Math.cos(yaw) * sideDist, -82, 82);
          dropZ = THREE.MathUtils.clamp(vt.mesh.position.z + Math.sin(yaw) * sideDist, -82, 72);
          break;
        }
      }
      vt.mesh.remove(vt.driver.root);
      vt.driver.root.position.set(dropX, groundHeightAt(dropX, dropZ), dropZ);
      vt.driver.root.rotation.set(0, Math.atan2(vt.mesh.position.x - dropX, vt.mesh.position.z - dropZ), 0);
      vt.driver.root.visible = true;
      vt.driver.updatePose('stand', 0.016, 0, 0);
      group.add(vt.driver.root);
      npcs.push({
        char: vt.driver,
        baseZ: dropZ,
        baseX: dropX,
        x: dropX,
        range: 0,
        speed: 0,
        dir: 1,
        phase: 0,
      });
      const drv: DrivableVehicle = {
        id: vt.id,
        name: spec?.name ?? vt.name,
        type: spec?.physicsType ?? (vt.pose === 'bike' ? 'bike' : vt.pose === 'tractor' ? 'tractor' : 'car'),
        mesh: vt.mesh,
        x: vt.mesh.position.x,
        z: vt.mesh.position.z,
        yaw,
        speed: 0,
        maxSpeed: spec?.maxSpeed ?? 16.5,
        accel: spec?.accel ?? 12.0,
        turnRate: spec?.turnRate ?? 2.0,
        fuel: 84,
        heavyHorn: spec?.heavyHorn,
        cameraDist: spec?.cameraDist ?? 6.8,
        cameraHeight: spec?.cameraHeight ?? 2.1,
        seatOffset: spec?.seatOffset ?? { x: 0, y: 0.44, z: -0.08 },
      };
      vehicles.push(drv);
      return drv;
    },
    update: (elapsed, delta, lampGlow, actorState) => {
      for (const m of lampBulbs) {
        m.emissiveIntensity = 0.15 + lampGlow * 0.95;
      }

      for (const a of animalHeads) {
        a.pivot.rotation.x = Math.sin(elapsed * 1.15 + a.phase) * 0.14;
        a.pivot.rotation.y = Math.sin(elapsed * 0.65 + a.phase) * 0.12;
      }

      for (const s of steamSprites) {
        const t = ((elapsed * 0.45 + s.phase) % 1 + 1) % 1;
        s.sprite.position.set(
          s.basePos.x + Math.sin(elapsed * 1.6 + s.phase) * 0.08,
          s.basePos.y + t * 1.25,
          s.basePos.z + t * 0.14,
        );
        const sc = 0.35 + t * 0.72;
        s.sprite.scale.set(sc, sc, 1);
      }

      // Live moving village traffic with real-life braking & full stop before obstacles!
      const overlapsAhead = (
        ax: number,
        az: number,
        halfLen: number,
        halfWid: number,
        axis: 'x' | 'z',
        dir: 1 | -1,
        lookAhead: number,
        bx: number,
        bz: number,
        brx: number,
        brz: number,
      ) => {
        if (axis === 'x') {
          const forwardDist = (bx - ax) * dir;
          const lateralDist = Math.abs(bz - az);
          return forwardDist > -halfLen * 0.4 && forwardDist < halfLen + brx + lookAhead && lateralDist < halfWid + brz + 0.25;
        } else {
          const forwardDist = (bz - az) * dir;
          const lateralDist = Math.abs(bx - ax);
          return forwardDist > -halfLen * 0.4 && forwardDist < halfLen + brz + lookAhead && lateralDist < halfWid + brx + 0.25;
        }
      };

      scenicBorder.update(elapsed);

      const laneClearAt = (
        ax: number,
        az: number,
        halfLen: number,
        halfWid: number,
        axis: 'x' | 'z',
        dir: 1 | -1,
        lookAhead: number,
        selfIdx: number,
      ) => {
        if (actorState && overlapsAhead(ax, az, halfLen, halfWid, axis, dir, lookAhead, actorState.playerX, actorState.playerZ, actorState.playerR, actorState.playerR)) {
          return false;
        }
        if (actorState) {
          for (const pv of actorState.parkedVehicles) {
            if (overlapsAhead(ax, az, halfLen, halfWid, axis, dir, lookAhead * 0.85, pv.x, pv.z, pv.rx, pv.rz)) {
              return false;
            }
          }
        }
        for (let oj = 0; oj < movingVillageTraffic.length; oj++) {
          if (oj === selfIdx) continue;
          const ot = movingVillageTraffic[oj];
          const oAlongX = ot.axis === 'x';
          const oLen = ot.pose === 'bus' ? 4.2 : ot.pose === 'bike' ? 1.05 : ot.pose === 'tractor' ? 2.0 : 2.18;
          const oWid = ot.pose === 'bus' ? 1.28 : ot.pose === 'bike' ? 0.5 : ot.pose === 'tractor' ? 1.15 : 1.05;
          if (overlapsAhead(ax, az, halfLen, halfWid, axis, dir, lookAhead, ot.mesh.position.x, ot.mesh.position.z, oAlongX ? oLen : oWid, oAlongX ? oWid : oLen)) {
            return false;
          }
        }
        for (const n of npcs) {
          if (overlapsAhead(ax, az, halfLen, halfWid, axis, dir, 1.6, n.char.root.position.x, n.char.root.position.z, 0.36, 0.36)) {
            return false;
          }
        }
        return true;
      };

      const sideFreeOfColliders = (cx: number, cz: number, rx: number, rz: number) => {
        for (const b of colliders) {
          if (cx + rx > b.minX && cx - rx < b.maxX && cz + rz > b.minZ && cz - rz < b.maxZ) return false;
        }
        return true;
      };

      for (let vi = 0; vi < movingVillageTraffic.length; vi++) {
        const vt = movingVillageTraffic[vi];
        const vx = vt.mesh.position.x;
        const vz = vt.mesh.position.z;
        const halfLen = vt.pose === 'bus' ? 4.2 : vt.pose === 'bike' ? 1.05 : vt.pose === 'tractor' ? 2.0 : 2.18;
        const halfWid = vt.pose === 'bus' ? 1.28 : vt.pose === 'bike' ? 0.5 : vt.pose === 'tractor' ? 1.15 : 1.05;

        const aheadClear = laneClearAt(vx, vz, halfLen, halfWid, vt.axis, vt.dir, 2.7, vi);
        let desiredOffset = vt.laneOffset;
        let mustStop = !aheadClear;

        if (!aheadClear) {
          vt.waitTime += delta;
          vt.hornCooldown -= delta;

          // Smart side-lane overtake check so Village traffic passes safely around stopped vehicles
          const shift = vt.pose === 'bike' ? 1.8 : 2.65;
          if (vt.waitTime > 0.32) {
            const tryOffsets = [shift, -shift];
            let foundPass = false;
            for (const cand of tryOffsets) {
              const targetLane = vt.baseLane + cand;
              const cx = vt.axis === 'x' ? vx : targetLane;
              const cz = vt.axis === 'x' ? targetLane : vz;
              const sideClear = sideFreeOfColliders(cx, cz, vt.axis === 'x' ? halfLen : halfWid + 0.15, vt.axis === 'x' ? halfWid + 0.15 : halfLen);
              if (sideClear && laneClearAt(cx, cz, halfLen, halfWid, vt.axis, vt.dir, 3.2, vi)) {
                desiredOffset = cand;
                mustStop = false;
                foundPass = true;
                break;
              }
            }
            // Polite realistic horn when stuck behind player or jammed vehicle
            if (!foundPass && vt.hornCooldown <= 0) {
              vt.hornCooldown = 3.2;
              actorState?.onTrafficHorn?.(vx, vz, vt.pose === 'bus' || vt.pose === 'tractor');
            }
          }
        } else {
          vt.waitTime = 0;
          vt.hornCooldown = Math.max(0.8, vt.hornCooldown - delta);
          if (Math.abs(vt.laneOffset) > 0.05) {
            const hx = vt.axis === 'x' ? vx : vt.baseLane;
            const hz = vt.axis === 'x' ? vt.baseLane : vz;
            if (laneClearAt(hx, hz, halfLen, halfWid, vt.axis, vt.dir, 3.0, vi)) {
              desiredOffset = 0;
            }
          }
        }

        const prevOffset = vt.laneOffset;
        vt.laneOffset = THREE.MathUtils.damp(vt.laneOffset, desiredOffset, 3.4, delta);
        const offsetVel = (vt.laneOffset - prevOffset) / Math.max(0.001, delta);

        const targetSpd = mustStop ? 0 : vt.laneOffset !== 0 ? vt.speed * 0.85 : vt.speed;
        const curSpd = THREE.MathUtils.damp(vt.curSpeed ?? vt.speed, targetSpd, mustStop ? 9.5 : 3.2, delta);
        vt.curSpeed = curSpd < 0.05 && mustStop ? 0 : curSpd;

        const baseYaw = vt.axis === 'z' ? (vt.dir > 0 ? 0 : Math.PI) : (vt.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
        const steerAngle = THREE.MathUtils.clamp(offsetVel * (vt.axis === 'z' ? vt.dir * 0.08 : -vt.dir * 0.08), -0.26, 0.26);
        vt.mesh.rotation.y = THREE.MathUtils.damp(vt.mesh.rotation.y, baseYaw + steerAngle, 8, delta);

        if (vt.axis === 'x') {
          vt.mesh.position.z = vt.baseLane + vt.laneOffset;
          vt.mesh.position.x += vt.dir * vt.curSpeed * delta;
          if (vt.dir > 0 && vt.mesh.position.x > vt.max) { vt.mesh.position.x = vt.min; vt.laneOffset = 0; vt.mesh.position.z = vt.baseLane; }
          if (vt.dir < 0 && vt.mesh.position.x < vt.min) { vt.mesh.position.x = vt.max; vt.laneOffset = 0; vt.mesh.position.z = vt.baseLane; }
        } else {
          vt.mesh.position.x = vt.baseLane + vt.laneOffset;
          vt.mesh.position.z += vt.dir * vt.curSpeed * delta;
          if (vt.dir > 0 && vt.mesh.position.z > vt.max) { vt.mesh.position.z = vt.min; vt.laneOffset = 0; vt.mesh.position.x = vt.baseLane; }
          if (vt.dir < 0 && vt.mesh.position.z < vt.min) { vt.mesh.position.z = vt.max; vt.laneOffset = 0; vt.mesh.position.x = vt.baseLane; }
        }
        if (vt.driver.root.visible) {
          vt.driver.updatePose(vt.pose === 'bus' ? 'car' : vt.pose, delta, elapsed, steerAngle * 2.5);
        }
      }

      // Active villagers walking with real-life collision stopping & distance LOD for buttery mobile FPS
      const pPosX = actorState?.playerX ?? 0;
      const pPosZ = actorState?.playerZ ?? 0;
      for (let ni = 0; ni < npcs.length; ni++) {
        const n = npcs[ni];
        const px = n.char.root.position.x;
        const pz = n.char.root.position.z;
        const distSq = (px - pPosX) * (px - pPosX) + (pz - pPosZ) * (pz - pPosZ);
        if (distSq > 72 * 72) {
          n.char.root.visible = false;
          continue;
        }
        n.char.root.visible = true;
        const nearPlayer = distSq <= 34 * 34;

        if (n.speed > 0) {
          if (n.waitTimer && n.waitTimer > 0) {
            n.waitTimer = Math.max(0, n.waitTimer - delta);
          }
          const step = n.dir * n.speed * delta;
          const nextX = n.axis === 'x' ? px + step : px;
          const nextZ = n.axis === 'x' ? pz : pz + step;
          let wallBlocked = false;
          let actorBlocked = false;

          for (const b of colliders) {
            if (nextX > b.minX - 0.36 && nextX < b.maxX + 0.36 && nextZ > b.minZ - 0.36 && nextZ < b.maxZ + 0.36) {
              wallBlocked = true;
              break;
            }
          }
          if (!wallBlocked && actorState) {
            const dP = Math.hypot(nextX - actorState.playerX, nextZ - actorState.playerZ);
            if (dP < actorState.playerR + 0.44) actorBlocked = true;
            if (!actorBlocked) {
              for (const pv of actorState.parkedVehicles) {
                if (Math.abs(nextX - pv.x) < pv.rx + 0.38 && Math.abs(nextZ - pv.z) < pv.rz + 0.38) {
                  wallBlocked = true;
                  break;
                }
              }
            }
          }
          if (!wallBlocked && !actorBlocked) {
            for (const vt of movingVillageTraffic) {
              const alongX = vt.axis === 'x';
              const vLen = vt.pose === 'bus' ? 4.4 : vt.pose === 'bike' ? 1.2 : 2.3;
              const vWid = vt.pose === 'bus' ? 1.45 : vt.pose === 'bike' ? 0.65 : 1.2;
              if (Math.abs(nextX - vt.mesh.position.x) < (alongX ? vLen : vWid) + 0.55 && Math.abs(nextZ - vt.mesh.position.z) < (alongX ? vWid : vLen) + 0.55) {
                actorBlocked = true;
                break;
              }
            }
          }
          if (!wallBlocked && !actorBlocked) {
            for (let oj = 0; oj < npcs.length; oj++) {
              if (oj === ni) continue;
              const on = npcs[oj];
              const dN = Math.hypot(nextX - on.char.root.position.x, nextZ - on.char.root.position.z);
              const curD = Math.hypot(px - on.char.root.position.x, pz - on.char.root.position.z);
              if (dN < 0.72 && dN < curD) {
                actorBlocked = true;
                break;
              }
            }
          }

          const outOfRange =
            n.axis === 'x'
              ? nextX > (n.baseX ?? n.x) + n.range || nextX < (n.baseX ?? n.x) - n.range
              : nextZ > n.baseZ + n.range || nextZ < n.baseZ - n.range;

          let movedAmt = 0;
          if (wallBlocked || outOfRange) {
            n.dir = n.dir > 0 ? -1 : 1;
            n.waitTimer = 0.25;
          } else if (actorBlocked) {
            movedAmt = 0;
          } else {
            n.char.root.position.x = nextX;
            n.char.root.position.z = nextZ;
            movedAmt = 0.42;
          }

          if (n.axis === 'x') n.char.root.rotation.y = n.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
          else n.char.root.rotation.y = n.dir > 0 ? 0 : Math.PI;

          if (nearPlayer) {
            n.curSpeed = THREE.MathUtils.damp(n.curSpeed ?? 0, movedAmt, 10, delta);
            n.char.updateAnimation(delta, elapsed + n.phase, n.curSpeed, 0);
          }
        } else if (nearPlayer) {
          n.char.updateAnimation(delta, elapsed + n.phase, 0, 0);
        }
      }
    },
    dispose: () => {
      scenicBorder.dispose();
      for (const n of npcs) n.char.dispose();
      for (const vt of movingVillageTraffic) vt.driver.dispose();
      for (const g of extraGeos) g.dispose();
      for (const m of extraMats) m.dispose();
      for (const t of extraTextures) t.dispose();
    },
  };
}
