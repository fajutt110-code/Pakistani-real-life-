import * as THREE from 'three';
import { MaterialLibrary } from './materials';
import {
  TextureBundle,
  createHighwaySignTexture,
  createSignboardTexture,
  createStorefrontTexture,
} from './textures';
import {
  buildBroadleafTree,
  buildDatePalm,
  buildStreetLamp,
  buildTrafficSignal,
  buildVehicleById,
} from './props';
import { createPakistaniCharacter, HumanCharacter } from './character';
import { CharacterRole } from './characterLoader';
import { ColliderBox, DrivableVehicle, InteractionZone, WorldContext } from './types';
import { createExactGlbProp, mountExactGlb, WORLD_GLB } from './worldAssetLoader';
import { buildScenicMapBorder } from './mapBorder';
import { getGlbVehicleSpec } from './vehicleCatalog';

function groundHeightAt(x: number, z: number): number {
  const ax = Math.abs(x);
  // Central Boulevard
  if (ax <= 0.88 && z > -68 && z < 24) return 0.22;
  if (ax < 7.8) return 0.0;
  // Cross-Avenues (E-W connecting all 3 avenues)
  if (Math.abs(z - 16) < 4.6 || Math.abs(z + 18) < 4.6 || Math.abs(z + 48) < 4.6) return 0.0;
  // West Auto Avenue (x = -36) & East Residential Avenue (x = +36)
  if (Math.abs(ax - 36) < 5.2) return 0.0;
  // Raised interlocking-tile sidewalk near Central Boulevard
  if (ax >= 7.8 && ax <= 15.2) return 0.18;
  return 0.02;
}

export function buildCityWorld(
  mats: MaterialLibrary,
  textures: TextureBundle,
): WorldContext {
  const group = new THREE.Group();
  const colliders: ColliderBox[] = [];
  const extraGeos: THREE.BufferGeometry[] = [];
  const extraMats: THREE.Material[] = [];
  const extraTexs: THREE.Texture[] = [];
  const glowingWindows: THREE.MeshStandardMaterial[] = [];
  const pedestrians: Array<{
    char: HumanCharacter;
    x: number;
    baseZ: number;
    range: number;
    speed: number;
    curSpeed?: number;
    dir: number;
    phase: number;
    fixedYaw?: number;
  }> = [];
  const movingTraffic: Array<{
    id: string;
    modelId: string;
    name: string;
    mesh: THREE.Group;
    driver: ReturnType<typeof createPakistaniCharacter>;
    pose: 'car' | 'rickshaw' | 'bike' | 'bus';
    axis?: 'x' | 'z';
    dir: 1 | -1;
    speed: number;
    curSpeed?: number;
    baseLane: number;
    laneOffset: number;
    waitTime: number;
    hornCooldown: number;
    minZ: number;
    maxZ: number;
  }> = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    extraGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    extraMats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    extraTexs.push(t);
    return t;
  };

  // --- 1. Ground Apron Extending to Horizon Fog ---
  const apron = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(360, 360)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x6f6e68, roughness: 0.96 })),
  );
  apron.rotation.x = -Math.PI * 0.5;
  apron.position.y = -0.02;
  apron.receiveShadow = true;
  group.add(apron);

  // --- 2. Multi-Lane Urban Asphalt Boulevard (trimmed flush to Outer Ring & GT Road!) ---
  const roadW = 15.6;
  const roadLen = 132;
  const roadCenterZ = -12;
  const asphalt = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(roadW, roadLen)), mats.asphalt);
  asphalt.rotation.x = -Math.PI * 0.5;
  asphalt.position.set(0, 0.0, roadCenterZ);
  asphalt.receiveShadow = true;
  group.add(asphalt);

  // White dashed lane markings
  const lineMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd8d6ce,
      roughness: 0.85,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  const dashGeo = trackGeo(new THREE.PlaneGeometry(0.18, 2.8));
  for (let z = -68; z <= 46; z += 6.2) {
    for (const lx of [-4.2, 4.2]) {
      const dash = new THREE.Mesh(dashGeo, lineMat);
      dash.rotation.x = -Math.PI * 0.5;
      dash.position.set(lx, 0.012, z);
      group.add(dash);
    }
  }
  // Zebra crossing near intersection
  for (let zx = -roadW * 0.44; zx <= roadW * 0.44; zx += 1.25) {
    if (Math.abs(zx) < 1.2) continue;
    const stripe = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.65, 3.2)), lineMat);
    stripe.rotation.x = -Math.PI * 0.5;
    stripe.position.set(zx, 0.014, -4);
    group.add(stripe);
  }

  // Central Landscaped Median Strip (stops cleanly at z = 24 so GT Road exit is wide open!)
  const medianLen = 92;
  const medianCenterZ = -22;
  const medianBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.75, 0.22, medianLen)), mats.curbStripe);
  medianBase.position.set(0, 0.11, medianCenterZ);
  medianBase.receiveShadow = true;
  medianBase.castShadow = true;
  group.add(medianBase);

  const medianGrass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.38, medianLen - 0.8)), mats.grassField);
  medianGrass.rotation.x = -Math.PI * 0.5;
  medianGrass.position.set(0, 0.23, medianCenterZ);
  group.add(medianGrass);

  // Raised Sidewalks (West & East — aligned flush with outer ring roads!)
  for (const side of [-1, 1]) {
    const swW = 7.4;
    const swX = side * (roadW * 0.5 + swW * 0.5);
    const sw = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(swW, 0.18, roadLen)), mats.sidewalk);
    sw.position.set(swX, 0.09, roadCenterZ);
    sw.receiveShadow = true;
    group.add(sw);

    // Black & yellow painted curb edge
    const curb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.2, roadLen)), mats.curbStripe);
    curb.position.set(side * (roadW * 0.5 + 0.1), 0.1, roadCenterZ);
    curb.receiveShadow = true;
    group.add(curb);
  }

  // --- 2b. OUTER AVENUES & 3 WIDE CROSS-STREETS (True Multi-District GTA City Grid!) ---
  const sideAveGeo = trackGeo(new THREE.PlaneGeometry(10.4, 124));
  for (const ax of [-36, 36]) {
    const ave = new THREE.Mesh(sideAveGeo, mats.asphalt);
    ave.rotation.x = -Math.PI * 0.5;
    ave.position.set(ax, 0.008, -14);
    ave.receiveShadow = true;
    group.add(ave);
    for (let z = -64; z <= 36; z += 7.5) {
      const dash = new THREE.Mesh(dashGeo, lineMat);
      dash.rotation.x = -Math.PI * 0.5;
      dash.position.set(ax, 0.016, z);
      group.add(dash);
    }
  }
  const crossRoadGeo = trackGeo(new THREE.PlaneGeometry(162, 9.4));
  for (const cz of [16, -18, -48]) {
    const cross = new THREE.Mesh(crossRoadGeo, mats.asphalt);
    cross.rotation.x = -Math.PI * 0.5;
    cross.position.set(0, 0.009, cz);
    cross.receiveShadow = true;
    group.add(cross);
  }

  // --- 2c. MASSIVE GTA 5-AVENUE OUTER RING HIGHWAYS (x = ±72, z = -74 / +50) ---
  const outerNSGeo = trackGeo(new THREE.PlaneGeometry(11.0, 134));
  for (const ox of [-72, 72]) {
    const oAve = new THREE.Mesh(outerNSGeo, mats.asphalt);
    oAve.rotation.x = -Math.PI * 0.5;
    oAve.position.set(ox, 0.008, -12);
    oAve.receiveShadow = true;
    group.add(oAve);
    for (let z = -70; z <= 46; z += 9) {
      const dash = new THREE.Mesh(dashGeo, lineMat);
      dash.rotation.x = -Math.PI * 0.5;
      dash.position.set(ox, 0.016, z);
      group.add(dash);
    }
  }
  const outerEWGeo = trackGeo(new THREE.PlaneGeometry(156, 10.6));
  for (const oz of [-74, 50]) {
    const oCross = new THREE.Mesh(outerEWGeo, mats.asphalt);
    oCross.rotation.x = -Math.PI * 0.5;
    oCross.position.set(0, 0.009, oz);
    oCross.receiveShadow = true;
    group.add(oCross);
  }

  // --- DEDICATED CITY -> VILLAGE GT ROAD HIGHWAY (x = 0, z = 24..80, seamless drive-through!) ---
  const gtRoadC = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(11.8, 56)), mats.asphalt);
  gtRoadC.rotation.x = -Math.PI * 0.5;
  gtRoadC.position.set(0, 0.02, 52);
  gtRoadC.receiveShadow = true;
  group.add(gtRoadC);

  const gtAmberMatC = trackMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.72, polygonOffset: true, polygonOffsetFactor: -2 }));
  for (let z = 28; z <= 76; z += 5.8) {
    const dash = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.24, 3.0)), lineMat);
    dash.rotation.x = -Math.PI * 0.5;
    dash.position.set(0, 0.032, z);
    group.add(dash);
  }
  for (const side of [-1, 1]) {
    const curb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 0.16, 56)), mats.curbStripe);
    curb.position.set(side * 6.1, 0.08, 52);
    group.add(curb);
    const edge = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.16, 54)), gtAmberMatC);
    edge.rotation.x = -Math.PI * 0.5;
    edge.position.set(side * 5.3, 0.03, 52);
    group.add(edge);
  }

  // Grand City Highway Exit Arch at z = 42 with GT Road Signboard ("GT ROAD -> VILLAGE")
  const archMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1b4f39, roughness: 0.55 }));
  for (const px of [-9.5, 9.5]) {
    const pillar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 7.6, 1.4)), archMat);
    pillar.position.set(px, 3.8, 42);
    pillar.castShadow = true;
    group.add(pillar);
  }
  const archBeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(20.6, 1.8, 1.8)), archMat);
  archBeam.position.set(0, 7.4, 42);
  group.add(archBeam);
  const gtSignTexC = trackTex(createSignboardTexture({
    title: 'GT ROAD → VILLAGE (DIRECT)',
    urdu: 'جی ٹی روڈ · گاؤں کی طرف',
    subtitle: 'DRIVE STRAIGHT TO ENTER VILLAGE',
    bgColor: '#135733',
  }));
  const gtSignC = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(10.5, 1.65, 0.2)),
    trackMat(new THREE.MeshStandardMaterial({ map: gtSignTexC, roughness: 0.45 })),
  );
  gtSignC.position.set(0, 7.1, 41.0);
  gtSignC.rotation.y = Math.PI;
  group.add(gtSignC);

  // South Toll Booths (wide open center lane for seamless drive-through!)
  for (const tx of [-7.6, 7.6]) {
    const booth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.9, 2.7, 2.4)), mats.plasterCool);
    booth.position.set(tx, 1.35, 58);
    booth.castShadow = true;
    group.add(booth);
    const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.5, 0.25, 3.0)), archMat);
    roof.position.set(tx, 2.8, 58);
    group.add(roof);
  }
  const tollCanopyC = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(17.8, 0.45, 3.6)), archMat);
  tollCanopyC.position.set(0, 4.9, 58);
  group.add(tollCanopyC);
  for (const kz of [34, 48, 64, 74]) {
    const chev = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.6, 0.9)), gtAmberMatC);
    chev.rotation.x = -Math.PI * 0.5;
    chev.position.set(2.6, 0.036, kz);
    group.add(chev);
    const post = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 1.1, 0.25)), archMat);
    post.position.set(-6.9, 0.55, kz);
    group.add(post);
  }

  // East Outer Cricket Ground / Sports Stadium Pitch (55, 32)
  const cricketLawn = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(24, 24)),
    mats.grassField,
  );
  cricketLawn.rotation.x = -Math.PI * 0.5;
  cricketLawn.position.set(54, 0.025, 32);
  group.add(cricketLawn);
  const boundaryRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(10.2, 10.6, 36)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })),
  );
  boundaryRing.rotation.x = -Math.PI * 0.5;
  boundaryRing.position.set(54, 0.04, 32);
  group.add(boundaryRing);
  const pitchStrip = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(2.4, 10.5)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xc2ab82, roughness: 0.96 })),
  );
  pitchStrip.rotation.x = -Math.PI * 0.5;
  pitchStrip.position.set(54, 0.045, 32);
  group.add(pitchStrip);

  // West Outer Industrial Warehouse Backdrop (pushed clear of Auto District & Logistics Depot!)
  for (const wz of [-34, 32]) {
    const wh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11, 7.2, 13)), mats.concreteDark);
    wh.position.set(-84, 3.6, wz);
    wh.castShadow = true;
    group.add(wh);
  }
  const skylineSpecs = [
    { x: -56, z: -90, w: 14, d: 12, h: 26, m: mats.plasterCool },
    { x: -18, z: -92, w: 14, d: 12, h: 30, m: mats.plasterWarm },
    { x: 18, z: -92, w: 14, d: 12, h: 24, m: mats.brickRed },
    { x: 56, z: -90, w: 14, d: 12, h: 28, m: mats.plasterSlate },
    { x: 86, z: -30, w: 11, d: 14, h: 30, m: mats.plasterCool },
    { x: 86, z: 6, w: 11, d: 14, h: 20, m: mats.plasterWarm },
    { x: -86, z: -12, w: 11, d: 14, h: 22, m: mats.plasterSlate },
  ];
  for (const st of skylineSpecs) {
    const tower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(st.w, st.h, st.d)), st.m);
    tower.position.set(st.x, st.h * 0.5, st.z);
    group.add(tower);
  }

  // --- 3. Helper: Multi-Story Pakistani Commercial Plaza ---
  const buildCommercialPlaza = ({
    x,
    z,
    w,
    d,
    floors,
    rotY,
    facadeMat,
    accentMat,
    signTitle,
    signUrdu,
    signSub,
    signBg,
  }: {
    x: number;
    z: number;
    w: number;
    d: number;
    floors: number;
    rotY: number;
    facadeMat: THREE.Material;
    accentMat: THREE.Material;
    signTitle: string;
    signUrdu: string;
    signSub: string;
    signBg: string;
  }) => {
    const b = new THREE.Group();
    b.position.set(x, 0.18, z);
    b.rotation.y = rotY;

    const floorH = 3.55;
    const totalH = floors * floorH;

    // Upper stories start above open ground-floor walk-in shop!
    const upperH = Math.max(0, totalH - 3.2);
    if (upperH > 0.1) {
      const core = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, upperH, d)), facadeMat);
      core.position.y = 3.2 + upperH * 0.5;
      core.castShadow = true;
      core.receiveShadow = true;
      b.add(core);
    }

    // OPEN walk-in ground-floor shop interior (floor + back/side walls + counter + glowing display shelf!)
    const gFloor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, 0.16, d)), mats.sidewalk);
    gFloor.position.y = 0.08;
    gFloor.receiveShadow = true;
    b.add(gFloor);
    const gBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, 3.2, 0.32)), facadeMat);
    gBack.position.set(0, 1.6, -d * 0.5 + 0.16);
    b.add(gBack);
    for (const side of [-1, 1]) {
      const gSide = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 3.2, d)), facadeMat);
      gSide.position.set(side * (w * 0.5 - 0.16), 1.6, 0);
      b.add(gSide);
    }
    // Modern interior shop counter & glowing menu/product back wall
    const counterMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.4, metalness: 0.2 }));
    const counter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w - 2.6, 0.96, 0.85)), counterMat);
    counter.position.set(0, 0.56, 0.9);
    b.add(counter);
    const cTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w - 2.4, 0.08, 0.95)), accentMat);
    cTop.position.set(0, 1.06, 0.9);
    b.add(cTop);
    const backGlowTex = trackTex(createStorefrontTexture(signTitle.length * 29, signBg, signTitle));
    const backGlowMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: backGlowTex,
        emissiveMap: backGlowTex,
        emissive: new THREE.Color('#ffe0ad'),
        emissiveIntensity: 0.32,
        roughness: 0.3,
      }),
    );
    glowingWindows.push(backGlowMat);
    const backPanel = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(w - 1.4, 2.5)), backGlowMat);
    backPanel.position.set(0, 1.75, -d * 0.5 + 0.38);
    b.add(backPanel);

    // Rooftop parapet
    const parapet = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.3, 1.0, d + 0.3)), accentMat);
    parapet.position.y = totalH + 0.5;
    parapet.castShadow = true;
    b.add(parapet);

    // Prominent Urdu/English commercial signboard fascia
    const signTex = trackTex(
      createSignboardTexture({
        title: signTitle,
        urdu: signUrdu,
        subtitle: signSub,
        bgColor: signBg,
      }),
    );
    const signMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissiveMap: signTex,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0.12,
        roughness: 0.48,
      }),
    );
    glowingWindows.push(signMat);
    const sign = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w - 0.6, 1.35, 0.18)), signMat);
    sign.position.set(0, 3.8, d * 0.5 + 0.36);
    sign.castShadow = false;
    b.add(sign);

    // Concrete overhang canopy above ground shop
    const canopy = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.4, 0.22, 1.35)), accentMat);
    canopy.position.set(0, 2.95, d * 0.5 + 0.62);
    canopy.castShadow = true;
    b.add(canopy);

    // Upper floor windows, glass balconies, chajja louvers & split AC outdoor units
    const winMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x26323c,
        emissive: new THREE.Color('#ffcf90'),
        emissiveIntensity: 0.12,
        roughness: 0.14,
        metalness: 0.45,
      }),
    );
    glowingWindows.push(winMat);
    const acBoxMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc9c6be, roughness: 0.65 }));

    for (let f = 1; f < floors; f++) {
      const fy = f * floorH + 1.85;
      // Floor slab band
      const slab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.3, 0.22, 0.85)), accentMat);
      slab.position.set(0, f * floorH + 0.15, d * 0.5 + 0.35);
      slab.castShadow = false;
      b.add(slab);

      // Balcony glass railing
      const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w - 1.2, 0.92, 0.06)), mats.glassBalcony);
      rail.position.set(0, f * floorH + 0.68, d * 0.5 + 0.72);
      b.add(rail);

      // Upper floor recessed windows
      const cols = Math.max(2, Math.floor(w / 3.2));
      const spacing = (w - 2.0) / cols;
      for (let c = 0; c < cols; c++) {
        const wx = -((cols - 1) * spacing) * 0.5 + c * spacing;
        const win = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.75, 1.85)), winMat);
        win.position.set(wx, fy, d * 0.5 + 0.04);
        b.add(win);
      }

      // Wall-mounted split AC outdoor unit
      const ac = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.78, 0.56, 0.34)), acBoxMat);
      ac.position.set(w * 0.36, fy - 0.55, d * 0.5 + 0.22);
      ac.castShadow = false;
      b.add(ac);
    }

    // Rooftop water tank
    const tank = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.65, 0.65, 1.2, 12)), mats.waterTankBlue);
    tank.position.set(-w * 0.26, totalH + 1.6, -d * 0.2);
    b.add(tank);

    // Keep authentic open-front City commercial plazas so every glass door, signboard
    // and front interaction ring match cleanly with zero back-side interaction!
    group.add(b);
    const halfX = Math.abs(Math.cos(rotY)) * (w * 0.5) + Math.abs(Math.sin(rotY)) * (d * 0.5);
    const halfZ = Math.abs(Math.sin(rotY)) * (w * 0.5) + Math.abs(Math.cos(rotY)) * (d * 0.5);
    colliders.push({
      minX: x - halfX - 0.4,
      maxX: x + halfX + 0.4,
      minZ: z - halfZ - 0.4,
      maxZ: z + halfZ + 0.4,
    });
  };

  // --- West Side Commercial & Residential Strip (shops spread across ALL avenues!) ---
  const westPlazas = [
    { z: 12, w: 12, d: 11, floors: 4, mat: mats.plasterWarm, acc: mats.concreteDark, title: 'COMMERCIAL ARCADE', urdu: 'کمرشل آرکیڈ', sub: 'CORPORATE SUITES · OFFICES', bg: '#4a4e57' },
    { z: -2, w: 13, d: 11, floors: 4, mat: mats.plasterCool, acc: mats.plasterSlate, title: 'LAHORE ELECTRONICS', urdu: 'لاہور الیکٹرانکس', sub: 'LED TV · APPLIANCES · MOBILES', bg: '#1e4268' },
    { z: -17, w: 12, d: 11, floors: 4, mat: mats.brickLight, acc: mats.plasterWarm, title: 'CRESCENT SUITES', urdu: 'کریسنٹ سوئٹس', sub: 'RESIDENTIAL · PARKING', bg: '#3e4d5e' },
    { z: -32, w: 14, d: 12, floors: 5, mat: mats.plasterMint, acc: mats.concreteDark, title: 'GULBERG HEIGHTS', urdu: 'گلبرگ ہائٹس', sub: 'APARTMENTS · ROOFTOP', bg: '#26424a' },
    { z: -48, w: 13, d: 11, floors: 5, mat: mats.plasterCool, acc: mats.concrete, title: 'INDUS RESIDENCY', urdu: 'انڈس ریزیڈنسی', sub: 'MODERN APARTMENTS · PARKING', bg: '#2c3d52' },
  ];
  for (const p of westPlazas) {
    buildCommercialPlaza({
      x: -20.5,
      z: p.z,
      w: p.w,
      d: p.d,
      floors: p.floors,
      rotY: Math.PI * 0.5,
      facadeMat: p.mat,
      accentMat: p.acc,
      signTitle: p.title,
      signUrdu: p.urdu,
      signSub: p.sub,
      signBg: p.bg,
    });
  }

  // --- East Side Commercial & Landmark Strip (facing -X -> rotY = -Math.PI/2) ---
  const eastPlazas = [
    { z: 12, w: 13, d: 11, floors: 3, mat: mats.plasterOchre, acc: mats.plasterWarm, title: 'BISMILLAH BIRYANI', urdu: 'بسم اللہ بریانی اینڈ کڑاہی', sub: 'DESI FOOD · BBQ · DINE-IN', bg: '#7d4422' },
    { z: -3, w: 12, d: 11, floors: 4, mat: mats.plasterCool, acc: mats.concreteDark, title: 'INDUS BANK', urdu: 'انڈس بینک لمیٹڈ', sub: 'BRANCH · 24/7 ATM', bg: '#1c3b5e' },
    { z: -18, w: 13, d: 11, floors: 4, mat: mats.plasterWarm, acc: mats.concrete, title: 'METRO CORPORATE', urdu: 'میٹرو کارپوریٹ', sub: 'BUSINESS OFFICES · TECH', bg: '#3f454f' },
    { z: -34, w: 14, d: 12, floors: 5, mat: mats.plasterSlate, acc: mats.concreteDark, title: 'CITY TOWER PLAZA', urdu: 'سٹی ٹاور پلازہ', sub: 'OFFICES · JOBS · RETAIL', bg: '#2a3038' },
    { z: -50, w: 13, d: 11, floors: 4, mat: mats.brickRed, acc: mats.plasterWarm, title: 'GRAND CENTRAL HOTEL', urdu: 'گرینڈ سینٹرل ہوٹل', sub: 'LANDMARK · DOWNTOWN', bg: '#5a2d28' },
  ];
  for (const p of eastPlazas) {
    buildCommercialPlaza({
      x: 20.5,
      z: p.z,
      w: p.w,
      d: p.d,
      floors: p.floors,
      rotY: -Math.PI * 0.5,
      facadeMat: p.mat,
      accentMat: p.acc,
      signTitle: p.title,
      signUrdu: p.urdu,
      signSub: p.sub,
      signBg: p.bg,
    });
  }

  // Distant residential apartment skyline backdrop closing the horizon
  const skyTowers = [
    { x: -16, z: -84, w: 16, d: 12, h: 24, mat: mats.plasterCool },
    { x: 18, z: -88, w: 18, d: 12, h: 28, mat: mats.plasterWarm },
    { x: 0, z: -102, w: 22, d: 12, h: 22, mat: mats.plasterSlate },
  ];
  for (const t of skyTowers) {
    const tower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(t.w, t.h, t.d)), t.mat);
    tower.position.set(t.x, t.h * 0.5, t.z);
    group.add(tower);
  }

  // --- 4. Overhead Green Pakistani Highway Sign Gantry ---
  const gantry = new THREE.Group();
  gantry.position.set(0, 0, -24);
  for (const sx of [-9.4, 9.4]) {
    const leg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.22, 7.6, 10)), mats.steelPole);
    leg.position.set(sx, 3.8, 0);
    leg.castShadow = true;
    gantry.add(leg);
  }
  const truss = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(19.2, 0.36, 0.36)), mats.steelPole);
  truss.position.set(0, 7.25, 0);
  gantry.add(truss);

  const gTex = trackTex(createHighwaySignTexture());
  const gMat = trackMat(new THREE.MeshStandardMaterial({ map: gTex, roughness: 0.45 }));
  const board = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.6, 2.25, 0.16)), gMat);
  board.position.set(0, 6.75, 0.26);
  board.castShadow = true;
  gantry.add(board);
  group.add(gantry);

  // --- 5. Boulevard Street Lamps & Traffic Signal (clean sleek median — no overhanging tree trunks!) ---
  for (let z = 14; z >= -54; z -= 17) {
    const lamp = buildStreetLamp(mats, true);
    lamp.position.set(0, 0.2, z);
    group.add(lamp);
    colliders.push({ minX: -0.26, maxX: 0.26, minZ: z - 0.26, maxZ: z + 0.26 });
  }

  // Traffic signal at zebra crossing
  const signal = buildTrafficSignal(mats);
  signal.position.set(-8.6, 0.18, -2.5);
  group.add(signal);
  colliders.push({ minX: -8.88, maxX: -8.32, minZ: -2.78, maxZ: -2.22 });

  // --- 6. Parked GLB Vehicles (All loaded strictly from /models/) ---
  const parkedCars: Array<{
    x: number;
    z: number;
    rotY: number;
    vehicleId: string;
  }> = [
    { x: -5.6, z: 2.2, rotY: Math.PI, vehicleId: 'sedan_car' },
    { x: -5.6, z: -13.5, rotY: Math.PI, vehicleId: 'range_rover' },
    { x: -5.6, z: -28.0, rotY: Math.PI, vehicleId: 'hatchback' },
    { x: 5.6, z: 4.5, rotY: 0, vehicleId: 'nissan_gtr' },
    { x: 5.6, z: -14.8, rotY: 0, vehicleId: 'dodge_charger' },
    { x: 5.6, z: -32.0, rotY: 0, vehicleId: 'suv' },
  ];
  let drivableCar: THREE.Group | null = null;
  parkedCars.forEach((c, idx) => {
    const car = buildVehicleById(c.vehicleId);
    car.position.set(c.x, 0, c.z);
    car.rotation.y = c.rotY;
    group.add(car);
    if (idx === 0) {
      drivableCar = car;
    } else {
      colliders.push({ minX: c.x - 1.2, maxX: c.x + 1.2, minZ: c.z - 2.6, maxZ: c.z + 2.6 });
    }
  });

  // Parked Taxi & Extra Car (GLB)
  const r1 = buildVehicleById('taxi');
  r1.position.set(5.4, 0, -5.8);
  r1.rotation.y = 0.08;
  group.add(r1);
  const r2 = buildVehicleById('extra_car');
  r2.position.set(-5.4, 0, -21.2);
  r2.rotation.y = Math.PI - 0.1;
  group.add(r2);
  colliders.push({ minX: -5.4 - 1.15, maxX: -5.4 + 1.15, minZ: -21.2 - 2.35, maxZ: -21.2 + 2.35 });

  // Parked YBR 125 Bike near bakery (GLB)
  const bike = buildVehicleById('ybr_125');
  bike.position.set(-9.1, 0.18, 8.2);
  bike.rotation.y = -0.65;
  group.add(bike);

  // Parked Bicycle near park entrance (GLB)
  const bicycle = buildVehicleById('bicycle');
  bicycle.position.set(9.1, 0.18, 12.2);
  bicycle.rotation.y = 0.45;
  group.add(bicycle);

  // --- 7. Animated City Pedestrians Strolling Both Sidewalks (Mixed Man & Woman + Duplicated Crowd!) ---
  const pedPresets: Array<{
    x: number;
    baseZ: number;
    range: number;
    speed: number;
    dir: number;
    kameez: string;
    shalwar: string;
    casual: boolean;
    beard: boolean;
    role: CharacterRole;
    y?: number;
    fixedYaw?: number;
  }> = [
    // Central Boulevard West Sidewalk (long natural walking routes clear of planters & road!)
    { x: -10.6, baseZ: -12, range: 28, speed: 1.15, dir: -1, kameez: '#4c5f72', shalwar: '#405060', casual: false, beard: true, role: 'man' },
    { x: -11.4, baseZ: -18, range: 26, speed: 1.08, dir: 1, kameez: '#b8a994', shalwar: '#a69884', casual: false, beard: false, role: 'woman' },
    { x: -10.8, baseZ: -28, range: 24, speed: 1.2, dir: -1, kameez: '#3b4a42', shalwar: '#282c32', casual: true, beard: false, role: 'woman' },
    { x: -11.2, baseZ: 4, range: 22, speed: 1.04, dir: -1, kameez: '#46525c', shalwar: '#3b454d', casual: false, beard: true, role: 'man' },
    { x: -10.5, baseZ: 12, range: 20, speed: 1.06, dir: -1, kameez: '#8c3f52', shalwar: '#6b2f3f', casual: false, beard: false, role: 'woman' },
    { x: -11.5, baseZ: -22, range: 24, speed: 1.1, dir: 1, kameez: '#355c7d', shalwar: '#2b4a64', casual: true, beard: true, role: 'man' },
    { x: -10.9, baseZ: -38, range: 24, speed: 1.08, dir: 1, kameez: '#5d4a6e', shalwar: '#4b3b59', casual: false, beard: false, role: 'woman' },
    // Central Boulevard East Sidewalk (x = +10.4..+11.6)
    { x: 10.6, baseZ: -10, range: 28, speed: 1.12, dir: -1, kameez: '#d4cfc2', shalwar: '#c7c1b4', casual: false, beard: true, role: 'man' },
    { x: 11.4, baseZ: -16, range: 26, speed: 1.18, dir: 1, kameez: '#6e5c52', shalwar: '#36393f', casual: true, beard: false, role: 'woman' },
    { x: 10.8, baseZ: -28, range: 24, speed: 1.08, dir: -1, kameez: '#556558', shalwar: '#4b594d', casual: false, beard: true, role: 'man' },
    { x: 11.4, baseZ: -34, range: 22, speed: 1.14, dir: 1, kameez: '#7d4b44', shalwar: '#2c2f36', casual: true, beard: false, role: 'woman' },
    { x: 10.7, baseZ: 6, range: 22, speed: 1.06, dir: -1, kameez: '#2e6f65', shalwar: '#245850', casual: false, beard: false, role: 'woman' },
    { x: 11.5, baseZ: -20, range: 24, speed: 1.08, dir: 1, kameez: '#4a5568', shalwar: '#384152', casual: true, beard: true, role: 'man' },
    { x: 10.9, baseZ: -42, range: 22, speed: 1.04, dir: 1, kameez: '#b07b6e', shalwar: '#8f6257', casual: false, beard: false, role: 'woman' },
    // Daily-life City NPCs neatly positioned at their shops, park & sidewalks!
    { x: -17.5, baseZ: 23.2, range: 0, speed: 0, dir: -1, kameez: '#1d6a3e', shalwar: '#175230', casual: false, beard: true, role: 'man' }, // City Mandi merchant
    { x: 41.8, baseZ: -33.0, range: 0, speed: 0, dir: -1, kameez: '#1d5a8a', shalwar: '#17486e', casual: false, beard: false, role: 'man' }, // City Dairy seller
    { x: 25.4, baseZ: 28.0, range: 5.5, speed: 0.92, dir: 1, kameez: '#b8a48b', shalwar: '#998770', casual: false, beard: true, role: 'man', y: 0.04 }, // Park stroller (east of fountain)
    { x: 18.6, baseZ: 26.0, range: 5.0, speed: 0.95, dir: -1, kameez: '#9c4e6b', shalwar: '#7a3c53', casual: false, beard: false, role: 'woman', y: 0.04 }, // Park stroller (west of fountain)
    { x: 27.6, baseZ: 31.0, range: 3.5, speed: 0.9, dir: 1, kameez: '#3f6212', shalwar: '#365314', casual: false, beard: true, role: 'man', y: 0.04 }, // Park Mosque visitor
    { x: 39.8, baseZ: -12.0, range: 24, speed: 1.08, dir: -1, kameez: '#566b7d', shalwar: '#485968', casual: false, beard: false, role: 'woman', y: 0.04 }, // East Residential sidewalk walker
    { x: 39.8, baseZ: -26.0, range: 24, speed: 1.04, dir: 1, kameez: '#4f46e5', shalwar: '#3730a3', casual: true, beard: true, role: 'man', y: 0.04 }, // East Residential extra walker
    // Outer ring, Cricket Ground & Industrial District active NPCs!
    { x: 48.0, baseZ: 32.0, range: 10.0, speed: 1.25, dir: 1, kameez: '#dcd6c8', shalwar: '#28303b', casual: true, beard: false, role: 'man', y: 0.04 }, // Cricket player
    { x: 60.0, baseZ: 32.0, range: 10.0, speed: 1.18, dir: -1, kameez: '#2e6e48', shalwar: '#264d36', casual: true, beard: true, role: 'man', y: 0.04 }, // Cricket fielder
    { x: 65.5, baseZ: -14.0, range: 28, speed: 1.12, dir: -1, kameez: '#4b5c6e', shalwar: '#3d4c5c', casual: false, beard: true, role: 'man', y: 0.04 }, // East outer avenue walker
    { x: 65.5, baseZ: -26.0, range: 24, speed: 1.02, dir: 1, kameez: '#8b4c70', shalwar: '#6f3b58', casual: false, beard: false, role: 'woman', y: 0.04 }, // East outer fashion shopper
    { x: -65.5, baseZ: -16.0, range: 28, speed: 1.15, dir: 1, kameez: '#8f6b47', shalwar: '#3a3430', casual: true, beard: false, role: 'man', y: 0.04 }, // West industrial worker
    { x: -30.5, baseZ: 20.0, range: 24, speed: 1.06, dir: -1, kameez: '#2f6f6a', shalwar: '#255753', casual: false, beard: false, role: 'woman', y: 0.04 }, // West dealership shopper
    // North Ring Hospital & Pharmacy Walkers
    { x: 16.0, baseZ: -68.2, range: 0, speed: 0, dir: -1, kameez: '#9f4f64', shalwar: '#7d3d4e', casual: false, beard: false, role: 'woman', y: 0.04, fixedYaw: Math.PI }, // Hospital visitor
    { x: 48.0, baseZ: -68.2, range: 0, speed: 0, dir: -1, kameez: '#4a5568', shalwar: '#2d3748', casual: true, beard: true, role: 'man', y: 0.04, fixedYaw: Math.PI }, // Pharmacy visitor
    // South Outer Ring Highway Sidewalk
    { x: -16.0, baseZ: 53.8, range: 0, speed: 0, dir: 1, kameez: '#7f3f58', shalwar: '#5e2e41', casual: false, beard: false, role: 'woman', y: 0.04, fixedYaw: Math.PI }, // Bakery shopper
    { x: 48.0, baseZ: 53.8, range: 0, speed: 0, dir: 1, kameez: '#3b5b73', shalwar: '#2c4457', casual: false, beard: true, role: 'man', y: 0.04, fixedYaw: Math.PI }, // Super Mart shopper
    // Dedicated Role NPCs: Doctors at Hospital & Pharmacy, Molvi at City Park Mosque!
    { x: 22.0, baseZ: -67.8, range: 0, speed: 0, dir: -1, kameez: '#f1f5f9', shalwar: '#e2e8f0', casual: true, beard: false, role: 'doctor', y: 0.04, fixedYaw: Math.PI }, // City General Hospital Doctor
    { x: 56.0, baseZ: -67.8, range: 0, speed: 0, dir: -1, kameez: '#f8fafc', shalwar: '#cbd5e1', casual: true, beard: true, role: 'doctor', y: 0.04, fixedYaw: Math.PI }, // Shifa Pharmacy Doctor
    { x: 22.0, baseZ: 33.4, range: 0, speed: 0, dir: -1, kameez: '#f8fafc', shalwar: '#f1f5f9', casual: false, beard: true, role: 'molvi', y: 0.04, fixedYaw: Math.PI }, // City Park Mosque Molvi
  ];
  pedPresets.forEach((p, idx) => {
    const npc = createPakistaniCharacter({
      textures,
      outfit: { id: `p${idx}`, label: '', kameez: p.kameez, shalwar: p.shalwar, trim: p.kameez },
      hasBeard: p.beard,
      casualTrousers: p.casual,
      isNpc: true,
      role: p.role,
      scope: 'city',
      variantSeed: idx,
      scale: p.role === 'woman' ? 0.98 : 1.0,
    });
    npc.root.position.set(p.x, p.y ?? 0.18, p.baseZ);
    if (p.fixedYaw !== undefined) {
      npc.root.rotation.y = p.fixedYaw;
    }
    group.add(npc.root);
    pedestrians.push({
      char: npc,
      x: p.x,
      baseZ: p.baseZ,
      range: p.range,
      speed: p.speed,
      dir: p.dir,
      phase: idx * 0.85,
      fixedYaw: p.fixedYaw,
    });
  });

  // Sidewalk concrete planters
  const planterGeo = trackGeo(new THREE.BoxGeometry(1.1, 0.62, 1.1));
  for (const sx of [-13.2, 13.2]) {
    for (let z = 14; z >= -36; z -= 16) {
      const box = new THREE.Mesh(planterGeo, mats.concrete);
      box.position.set(sx, 0.49, z);
      box.castShadow = true;
      box.receiveShadow = true;
      group.add(box);
      const bush = createExactGlbProp(WORLD_GLB.bush, {
        maxFootprint: { w: 1.05, d: 1.05 },
        targetHeight: 0.85,
        yawOffset: (sx + z) * 0.35,
      });
      bush.position.set(sx, 0.8, z);
      group.add(bush);
    }
  }

  const vehicles: DrivableVehicle[] = [
    ...(drivableCar
      ? [
          {
            id: 'sedan_car',
            name: 'Sedan Car',
            type: 'car' as const,
            mesh: drivableCar,
            x: (drivableCar as THREE.Group).position.x,
            z: (drivableCar as THREE.Group).position.z,
            yaw: (drivableCar as THREE.Group).rotation.y,
            speed: 0,
            maxSpeed: 18.2,
            accel: 12.6,
            turnRate: 2.02,
            fuel: 88,
            heavyHorn: false,
            cameraDist: 6.8,
            cameraHeight: 2.05,
            seatOffset: { x: -0.34, y: 0.42, z: -0.08 },
          },
        ]
      : []),
    {
      id: 'taxi',
      name: 'Taxi',
      type: 'rickshaw',
      mesh: r1,
      x: r1.position.x,
      z: r1.position.z,
      yaw: r1.rotation.y,
      speed: 0,
      maxSpeed: 17.8,
      accel: 12.6,
      turnRate: 2.08,
      fuel: 74,
      heavyHorn: false,
      cameraDist: 6.7,
      cameraHeight: 2.05,
      seatOffset: { x: -0.34, y: 0.44, z: -0.08 },
    },
    {
      id: 'ybr_125',
      name: 'YBR 125 Bike',
      type: 'bike',
      mesh: bike,
      x: bike.position.x,
      z: bike.position.z,
      yaw: bike.rotation.y,
      speed: 0,
      maxSpeed: 16.5,
      accel: 13.0,
      turnRate: 2.4,
      fuel: 90,
      heavyHorn: false,
      cameraDist: 5.0,
      cameraHeight: 1.65,
      seatOffset: { x: 0, y: 0.72, z: -0.22 },
    },
  ];

  // --- EAST & NORTH RESIDENTIAL DISTRICTS: 6 Buyable & Upgradeable City Homes (1.5×+ High Rent!) ---
  const addCityProperty = (
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    facadeMat: THREE.Material,
    title: string,
    urdu: string,
    bgColor: string,
    facing: '-x' | '+x' | '-z' = '-x',
    glbFilename?: string,
  ) => {
    const pGroup = new THREE.Group();
    pGroup.position.set(x, 0.02, z);
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), facadeMat);
    body.position.y = h * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    pGroup.add(body);
    const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.4, 0.5, d + 0.4)), mats.concreteDark);
    roof.position.y = h + 0.25;
    pGroup.add(roof);
    const parapet = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.2, 0.45, d + 0.2)), mats.concrete);
    parapet.position.y = h + 0.62;
    pGroup.add(parapet);
    const waterTank = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.55, 0.55, 1.0, 10)), mats.waterTankBlue);
    waterTank.position.set(w * 0.24, h + 1.15, d * 0.18);
    pGroup.add(waterTank);
    const sTex = trackTex(createSignboardTexture({ title, urdu, subtitle: 'BUY / 1.5×+ CITY RENT', bgColor }));
    const sign = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(4.8, 1.05, 0.16)),
      trackMat(new THREE.MeshStandardMaterial({ map: sTex, roughness: 0.48 })),
    );
    const door = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.5, 2.5, 0.18)), mats.woodDark);
    if (facing === '-x') {
      sign.position.set(-w * 0.5 - 0.72, 3.3, 0);
      sign.rotation.y = -Math.PI * 0.5;
      door.position.set(-w * 0.5 - 0.58, 1.25, 0);
      door.rotation.y = -Math.PI * 0.5;
    } else if (facing === '+x') {
      sign.position.set(w * 0.5 + 0.72, 3.3, 0);
      sign.rotation.y = Math.PI * 0.5;
      door.position.set(w * 0.5 + 0.58, 1.25, 0);
      door.rotation.y = Math.PI * 0.5;
    } else {
      sign.position.set(0, 3.3, -d * 0.5 - 0.72);
      sign.rotation.y = Math.PI;
      door.position.set(0, 1.25, -d * 0.5 - 0.58);
    }
    sign.userData.keepOnGlbSwap = true;
    door.userData.keepOnGlbSwap = true;
    pGroup.add(sign);
    pGroup.add(door);
    if (glbFilename) {
      mountExactGlb(pGroup, glbFilename, {
        maxFootprint: { w: w + 0.4, d: d + 0.4 },
        targetHeight: Math.min(Math.max(h, 6.2), 8.2),
        yawOffset: facing === '+x' ? Math.PI * 0.5 : facing === '-x' ? -Math.PI * 0.5 : Math.PI,
      });
    }
    group.add(pGroup);
    colliders.push({ minX: x - w * 0.5 - 0.3, maxX: x + w * 0.5 + 0.3, minZ: z - d * 0.5 - 0.3, maxZ: z + d * 0.5 + 0.3 });
  };
  addCityProperty(48, -3, 10, 9, 6.8, mats.plasterOchre, 'CITY FAMILY HOME', 'سٹی فیملی ہوم (اپنا گھر)', '#166534', '-x', WORLD_GLB.britsHouse);
  addCityProperty(60.5, -32, 9.5, 9.5, 7.6, mats.plasterMint, 'JOHAR TOWN PORTION', 'جوہر ٹاؤن پورشن', '#0f766e', '+x', WORLD_GLB.largeTownHouse);
  addCityProperty(48, 12, 11, 10, 10.5, mats.plasterCool, 'GULBERG APARTMENT', 'گلبرگ اپارٹمنٹ', '#1f4968', '-x', WORLD_GLB.bigBuilding);
  addCityProperty(48, -18, 12, 11, 7.2, mats.plasterWarm, 'MODEL TOWN HOUSE', 'ماڈل ٹاؤن ہاؤس', '#5f432c', '-x', WORLD_GLB.townHouse);
  addCityProperty(48, -48, 14, 12, 8.6, mats.plasterSlate, 'DHA LUXURY VILLA', 'ڈی ایچ اے ولا', '#1e4238', '-x', WORLD_GLB.houseWithDriveway);
  addCityProperty(39.5, -62, 14, 10, 9.4, mats.brickLight, 'BAHRIA PENTHOUSE VILLA', 'بحریہ پینٹ ہاؤس ولا', '#4c1d95', '-z', WORLD_GLB.largeTownHouse);

  // --- Dedicated Paved Parking Bays ('P') at ALL 6 City Houses ---
  const pLineMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
  const pCurbMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.72 }));
  const pAsphaltMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x262b32, roughness: 0.88 }));
  const addCityParkingBay = (px: number, pz: number, rotY: number, parkedVehicleId?: string, padWidth = 3.2) => {
    const bay = new THREE.Group();
    bay.position.set(px, 0.035, pz);
    bay.rotation.y = rotY;
    const pad = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(padWidth, 5.6)), pAsphaltMat);
    pad.rotation.x = -Math.PI * 0.5;
    pad.receiveShadow = true;
    bay.add(pad);
    // Crisp white stall lines (left, right, back)
    const halfLine = padWidth * 0.5 - 0.12;
    for (const sx of [-halfLine, halfLine]) {
      const side = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.12, 5.2)), pLineMat);
      side.rotation.x = -Math.PI * 0.5;
      side.position.set(sx, 0.01, 0);
      bay.add(side);
    }
    const back = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(padWidth - 0.12, 0.14)), pLineMat);
    back.rotation.x = -Math.PI * 0.5;
    back.position.set(0, 0.01, -2.55);
    bay.add(back);
    // Yellow wheel stopper curb
    const stop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.0, 0.12, 0.18)), pCurbMat);
    stop.position.set(0, 0.06, -2.0);
    bay.add(stop);
    if (parkedVehicleId) {
      const v = buildVehicleById(parkedVehicleId);
      v.position.set(0, 0.02, 0.1);
      bay.add(v);
      const isAlongX = Math.abs(Math.sin(rotY)) > 0.6;
      const rx = isAlongX ? 2.4 : 1.15;
      const rz = isAlongX ? 1.15 : 2.4;
      colliders.push({ minX: px - rx, maxX: px + rx, minZ: pz - rz, maxZ: pz + rz });
    }
    group.add(bay);
  };
  addCityParkingBay(48, 4.3, Math.PI * 0.5, 'sedan_car');       // City Family Home
  addCityParkingBay(56.6, 12.0, 0, 'suv');                      // Gulberg Apartment
  addCityParkingBay(57.2, -18.0, 0, 'extra_car');               // Model Town House
  addCityParkingBay(60.5, -24.2, Math.PI * 0.5, 'hatchback');   // Johar Town Portion
  addCityParkingBay(48.0, -38.8, Math.PI * 0.5, 'range_rover'); // DHA Luxury Villa
  addCityParkingBay(30.75, -62.0, 0, 'nissan_gtr', 2.8);        // Bahria Penthouse Villa (centered clear of Hospital!)

  // --- WEST AUTO & INDUSTRIAL DISTRICT: OPEN WALK-IN Khan Autos Showroom & Repair Garage ---
  // 1) OPEN WALK-IN KHAN AUTOS SHOWROOM (-48, -18, facing +X toward avenue x = -36!)
  {
    const sx = -48;
    const sz = -18;
    const show = new THREE.Group();
    show.position.set(sx, 0.04, sz);
    // Polished showroom tile floor + outer display forecourt apron
    const sFloor = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(10.5, 0.14, 13.5)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.22, metalness: 0.18 })),
    );
    sFloor.position.set(-1.2, 0.07, 0);
    sFloor.receiveShadow = true;
    show.add(sFloor);
    const apron = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(6.8, 0.08, 15.0)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.78 })),
    );
    apron.position.set(7.2, 0.04, 0);
    apron.receiveShadow = true;
    show.add(apron);
    // Back & Side walls ONLY — completely OPEN walk-in front facing +X!
    const sBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 4.6, 13.5)), mats.plasterCool);
    sBack.position.set(-6.3, 2.3, 0);
    sBack.castShadow = true;
    show.add(sBack);
    for (const side of [-1, 1]) {
      const sSide = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.5, 4.6, 0.42)), mats.plasterCool);
      sSide.position.set(-1.2, 2.3, side * 6.55);
      sSide.castShadow = true;
      show.add(sSide);
    }
    // Open Roof Canopy + Slim Chrome Front Pillars (wide open walkthrough!)
    const sRoof = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(11.4, 0.42, 14.0)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.25 })),
    );
    sRoof.position.set(-0.9, 4.75, 0);
    sRoof.castShadow = true;
    show.add(sRoof);
    for (const pz of [-6.3, 6.3]) {
      const col = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.2, 4.6, 12)), mats.chrome);
      col.position.set(4.1, 2.3, pz);
      show.add(col);
    }
    // Reception Manager Desk inside showroom
    const rDesk = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.1, 0.95, 3.0)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.3 })),
    );
    rDesk.position.set(-4.0, 0.62, -3.5);
    show.add(rDesk);
    const rTop = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.2, 0.08, 3.1)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.25 })),
    );
    rTop.position.set(-4.0, 1.12, -3.5);
    show.add(rTop);
    // Raised Turntable Spotlight Display Car INSIDE Showroom!
    const disc = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(2.8, 3.0, 0.16, 24)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.25, metalness: 0.4 })),
    );
    disc.position.set(-1.1, 0.22, 1.8);
    show.add(disc);
    const insideCar = buildVehicleById('nissan_gtr');
    insideCar.position.set(-1.1, 0.3, 1.8);
    insideCar.rotation.y = Math.PI * 0.38;
    show.add(insideCar);
    // GLEAMING GLB CARS & YBR 125 PARKED OUTSIDE in front of Showroom forecourt!
    const outsideShowCars: Array<{ x: number; z: number; modelId: string }> = [
      { x: 6.4, z: -4.8, modelId: 'range_rover' },
      { x: 6.4, z: 0.0, modelId: 'dodge_charger' },
      { x: 6.4, z: 4.8, modelId: 'suv' },
      { x: 1.5, z: -3.9, modelId: 'sedan_car' },
      { x: 2.2, z: 4.6, modelId: 'ybr_125' },
    ];
    outsideShowCars.forEach((oc) => {
      const car = buildVehicleById(oc.modelId);
      car.position.set(oc.x, oc.x < 4 ? 0.14 : 0.08, oc.z);
      car.rotation.y = Math.PI * 0.5;
      show.add(car);
    });
    // Prominent Glowing Overhead Fascia Signboard
    const shTex = trackTex(createSignboardTexture({
      title: 'KHAN AUTOS SHOWROOM',
      urdu: 'خان آٹوز اوپن شوروم',
      subtitle: 'BUY & SELL CARS · MANAGER RS. 1,000/HR',
      bgColor: '#1e3a8a',
    }));
    const shSign = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.22, 1.65, 11.4)),
      trackMat(new THREE.MeshStandardMaterial({ map: shTex, roughness: 0.4 })),
    );
    shSign.position.set(4.9, 5.4, 0);
    show.add(shSign);
    // Showroom back wall interior poster
    const backSign = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(8.5, 1.9)),
      trackMat(new THREE.MeshStandardMaterial({ map: shTex, roughness: 0.42 })),
    );
    backSign.position.set(-6.05, 3.0, 0);
    backSign.rotation.y = Math.PI * 0.5;
    show.add(backSign);
    group.add(show);
    // Colliders strictly on BACK & SIDE walls so player walks straight INSIDE showroom!
    colliders.push({ minX: sx - 6.6, maxX: sx - 5.9, minZ: sz - 6.8, maxZ: sz + 6.8 });
    colliders.push({ minX: sx - 6.6, maxX: sx + 4.1, minZ: sz - 6.8, maxZ: sz - 6.2 });
    colliders.push({ minX: sx - 6.6, maxX: sx + 4.1, minZ: sz + 6.2, maxZ: sz + 6.8 });
    // Standing Showroom MANAGER NPC inside behind desk (Rs. 1,000/hr PKR real-life time!)
    const mgrNpc = createPakistaniCharacter({
      textures,
      outfit: { id: 'sr_mgr', label: '', kameez: '#1e3a8a', shalwar: '#1e293b', trim: '#0f172a' },
      hasBeard: true,
      casualTrousers: true,
      isNpc: true,
      scale: 0.98,
    });
    mgrNpc.root.position.set(sx - 5.0, 0.18, sz - 3.5);
    mgrNpc.root.rotation.y = Math.PI * 0.5;
    group.add(mgrNpc.root);
    pedestrians.push({ char: mgrNpc, x: sx - 5.0, baseZ: sz - 3.5, range: 0, speed: 0, dir: 1, phase: 0.4 });
  }

  // 2) OPEN WALK-IN USTAD CAR REPAIR GARAGE (-48, -34, facing +X!)
  {
    const gx = -48;
    const gz = -34;
    const gar = new THREE.Group();
    gar.position.set(gx, 0.04, gz);
    // Concrete service floor + yellow/black hazard apron
    const gFloor = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(11.0, 0.14, 12.2)),
      mats.concrete,
    );
    gFloor.position.set(-1.0, 0.07, 0);
    gFloor.receiveShadow = true;
    gar.add(gFloor);
    const hazard = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.1, 0.16, 12.2)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.72 })),
    );
    hazard.position.set(4.6, 0.08, 0);
    gar.add(hazard);
    // Back & Side walls ONLY — wide open drive-in bay!
    const gBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 4.4, 12.2)), mats.plasterSlate);
    gBack.position.set(-6.3, 2.2, 0);
    gBack.castShadow = true;
    gar.add(gBack);
    for (const side of [-1, 1]) {
      const gSide = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11.0, 4.4, 0.42)), mats.plasterSlate);
      gSide.position.set(-1.0, 2.2, side * 5.9);
      gSide.castShadow = true;
      gar.add(gSide);
    }
    const gRoof = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(11.8, 0.42, 12.8)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.58 })),
    );
    gRoof.position.set(-0.7, 4.55, 0);
    gRoof.castShadow = true;
    gar.add(gRoof);
    for (const pz of [-5.6, 5.6]) {
      const col = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.22, 4.4, 10)), mats.steelPole);
      col.position.set(4.3, 2.2, pz);
      gar.add(col);
    }
    // Hydraulic Car Lift Rails + Car INSIDE bay being repaired!
    const liftMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.4, metalness: 0.55 }));
    for (const lz of [-3.1, -0.7]) {
      const post = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 3.2, 0.28)), liftMat);
      post.position.set(-1.2, 1.6, lz);
      gar.add(post);
      const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.4, 0.14, 0.45)), mats.metalDark);
      rail.position.set(-1.2, 0.24, lz);
      gar.add(rail);
    }
    const bayCar = buildVehicleById('hatchback');
    bayCar.position.set(-1.2, 0.3, -1.9);
    bayCar.rotation.y = Math.PI * 0.5;
    gar.add(bayCar);
    // Oil Drums + Red Tool Cabinet inside Garage!
    const toolCab = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.9, 1.25, 2.2)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45, metalness: 0.45 })),
    );
    toolCab.position.set(-5.4, 0.72, 3.2);
    gar.add(toolCab);
    for (let d = 0; d < 2; d++) {
      const drum = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.92, 12)),
        trackMat(new THREE.MeshStandardMaterial({ color: d === 0 ? 0x2563eb : 0x16a34a, roughness: 0.42, metalness: 0.35 })),
      );
      drum.position.set(-5.2, 0.56, -4.4 + d * 0.85);
      gar.add(drum);
    }
    // Signboard
    const garTex = trackTex(createSignboardTexture({
      title: 'USTAD AUTO GARAGE',
      urdu: 'استاد اوپن آٹو گیراج',
      subtitle: 'REPAIR USED CARS · MECHANIC $50/HR',
      bgColor: '#7c2d12',
    }));
    const garSign = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.22, 1.55, 10.6)),
      trackMat(new THREE.MeshStandardMaterial({ map: garTex, roughness: 0.45 })),
    );
    garSign.position.set(5.2, 5.2, 0);
    gar.add(garSign);
    group.add(gar);
    // Colliders strictly on BACK & SIDE walls so player walks straight INSIDE garage!
    colliders.push({ minX: gx - 6.6, maxX: gx - 5.9, minZ: gz - 6.2, maxZ: gz + 6.2 });
    colliders.push({ minX: gx - 6.6, maxX: gx + 4.3, minZ: gz - 6.2, maxZ: gz - 5.6 });
    colliders.push({ minX: gx - 6.6, maxX: gx + 4.3, minZ: gz + 5.6, maxZ: gz + 6.2 });
    // Active Mechanic NPC standing INSIDE working Rs. 1,000/hr PKR real-life time!
    const mechNpc = createPakistaniCharacter({
      textures,
      outfit: { id: 'gar_mech', label: '', kameez: '#c2410c', shalwar: '#1f2937', trim: '#111827' },
      hasBeard: true,
      casualTrousers: true,
      isNpc: true,
      scale: 0.96,
    });
    mechNpc.root.position.set(gx - 2.4, 0.18, gz + 2.4);
    mechNpc.root.rotation.y = Math.PI * 0.5;
    group.add(mechNpc.root);
    pedestrians.push({ char: mechNpc, x: gx - 2.4, baseZ: gz + 2.4, range: 0, speed: 0, dir: 1, phase: 1.2 });
  }

  // 3) SEPARATE NEW CAR DEALERSHIP LOT (-54, 27, facing +X!)
  {
    const nx = -54;
    const nz = 27;
    const nLot = new THREE.Group();
    nLot.position.set(nx, 0.04, nz);
    const pad = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(16.0, 0.12, 9.2)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.35 })),
    );
    pad.position.y = 0.06;
    pad.receiveShadow = true;
    nLot.add(pad);
    const canopy = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(14.5, 0.32, 7.6)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.4 })),
    );
    canopy.position.set(-0.5, 4.1, 0);
    nLot.add(canopy);
    for (const px of [-7.0, 6.2]) {
      for (const pz of [-3.3, 3.3]) {
        const col = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.16, 4.0, 8)), mats.chrome);
        col.position.set(px, 2.0, pz);
        nLot.add(col);
      }
    }
    const newColors: Array<{ x: number; modelId: string }> = [
      { x: -5.6, modelId: 'range_rover' },
      { x: -1.9, modelId: 'nissan_gtr' },
      { x: 1.8, modelId: 'dodge_charger' },
      { x: 5.5, modelId: 'suv' },
    ];
    newColors.forEach((nc) => {
      const car = buildVehicleById(nc.modelId);
      car.position.set(nc.x, 0.12, 0.0);
      car.rotation.y = 0; // Side-by-side clean row — zero overlap!
      nLot.add(car);
    });
    const nSignTex = trackTex(createSignboardTexture({
      title: 'NEW CAR DEALERSHIP',
      urdu: 'نئی گاڑیوں کا ڈیلرشپ',
      subtitle: 'BUY BRAND NEW CARS → SHOWROOM STOCK',
      bgColor: '#0c4a6e',
    }));
    const nSign = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.2, 1.45, 8.8)),
      trackMat(new THREE.MeshStandardMaterial({ map: nSignTex, roughness: 0.4 })),
    );
    nSign.position.set(6.9, 4.7, 0);
    nLot.add(nSign);
    group.add(nLot);
    const nNpc = createPakistaniCharacter({
      textures,
      outfit: { id: 'new_car_npc', label: '', kameez: '#0284c7', shalwar: '#0f172a', trim: '#0c4a6e' },
      hasBeard: false,
      casualTrousers: true,
      isNpc: true,
      scale: 0.96,
    });
    nNpc.root.position.set(nx + 7.2, 0.16, nz - 2.6);
    nNpc.root.rotation.y = Math.PI * 0.5;
    group.add(nNpc.root);
    pedestrians.push({ char: nNpc, x: nx + 7.2, baseZ: nz - 2.6, range: 0, speed: 0, dir: 1, phase: 0.2 });
  }

  // 4) SEPARATE USED CAR AUCTION YARD (-54, 40, facing +X — buy low, repair & sell 2×!)
  {
    const ux = -54;
    const uz = 40;
    const uLot = new THREE.Group();
    uLot.position.set(ux, 0.04, uz);
    const pad = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(16.0, 0.12, 9.2)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xb59c7b, roughness: 0.9 })),
    );
    pad.position.y = 0.06;
    pad.receiveShadow = true;
    uLot.add(pad);
    const fenceMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.65 }));
    const backRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 1.2, 9.2)), fenceMat);
    backRail.position.set(-7.9, 0.66, 0);
    uLot.add(backRail);
    for (const fz of [-4.45, 4.45]) {
      const sideRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(16.0, 0.9, 0.2)), fenceMat);
      sideRail.position.set(0, 0.52, fz);
      uLot.add(sideRail);
    }
    const usedColors: Array<{ x: number; modelId: string }> = [
      { x: -5.6, modelId: 'hatchback' },
      { x: -1.9, modelId: 'extra_car' },
      { x: 1.8, modelId: 'taxi' },
      { x: 5.5, modelId: 'sedan_car' },
    ];
    usedColors.forEach((uc) => {
      const car = buildVehicleById(uc.modelId);
      car.position.set(uc.x, 0.12, 0.0);
      car.rotation.y = 0; // Side-by-side clean row — zero overlap!
      uLot.add(car);
    });
    const uSignTex = trackTex(createSignboardTexture({
      title: 'USED CAR AUCTION YARD',
      urdu: 'استعمال شدہ گاڑیوں کی منڈی',
      subtitle: 'BUY LOW · REPAIR → 2× DOUBLE SALE',
      bgColor: '#92400e',
    }));
    const uSign = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.2, 1.45, 8.8)),
      trackMat(new THREE.MeshStandardMaterial({ map: uSignTex, roughness: 0.5 })),
    );
    uSign.position.set(6.9, 3.8, 0);
    uLot.add(uSign);
    for (const pz of [-4.0, 4.0]) {
      const post = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.12, 0.14, 3.8, 8)), mats.steelPole);
      post.position.set(6.9, 1.9, pz);
      uLot.add(post);
    }
    group.add(uLot);
    const uNpc = createPakistaniCharacter({
      textures,
      outfit: { id: 'used_car_npc', label: '', kameez: '#b45309', shalwar: '#292524', trim: '#78350f' },
      hasBeard: true,
      casualTrousers: false,
      isNpc: true,
      scale: 0.96,
    });
    uNpc.root.position.set(ux + 7.2, 0.16, uz + 2.4);
    uNpc.root.rotation.y = Math.PI * 0.5;
    group.add(uNpc.root);
    pedestrians.push({ char: uNpc, x: ux + 7.2, baseZ: uz + 2.4, range: 0, speed: 0, dir: 1, phase: 2.1 });
  }
  buildCommercialPlaza({
    x: -48,
    z: 4,
    w: 13,
    d: 10,
    floors: 3,
    rotY: Math.PI * 0.5,
    facadeMat: mats.plasterWarm,
    accentMat: mats.concrete,
    signTitle: 'HOME FURNITURE MALL',
    signUrdu: 'ہوم فرنیچر مال',
    signSub: 'SOFA · BED · DECOR',
    signBg: '#4e3b2e',
  });

  // --- City Green Park & Water Fountain (between Central & East Avenues!) ---
  const parkLawn = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(12, 16)),
    mats.grassField,
  );
  parkLawn.rotation.x = -Math.PI * 0.5;
  parkLawn.position.set(22, 0.04, 28);
  group.add(parkLawn);
  const ftnBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(2.2, 2.5, 0.65, 16)),
    mats.concrete,
  );
  ftnBase.position.set(22, 0.34, 28);
  group.add(ftnBase);
  const ftnWater = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1.9, 1.9, 0.52, 16)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x2c86b5, roughness: 0.12, metalness: 0.35 })),
  );
  ftnWater.position.set(22, 0.42, 28);
  group.add(ftnWater);
  colliders.push({ minX: 22 - 2.35, maxX: 22 + 2.35, minZ: 28 - 2.35, maxZ: 28 + 2.35 });

  // --- City Park Mosque (Bang Luang Mosque GLB) cleanly between fountain & z=50 highway ---
  const cityMosque = createExactGlbProp(WORLD_GLB.mosque, {
    maxFootprint: { w: 11.4, d: 9.2 },
    targetHeight: 10.2,
    yawOffset: Math.PI,
  });
  cityMosque.position.set(22.0, 0, 39.2);
  group.add(cityMosque);
  colliders.push({ minX: 16.3, maxX: 27.7, minZ: 34.6, maxZ: 43.8 });

  // --- City Park & Central Boulevard Benches (GLB, clear of pedestrian walking lanes) ---
  const cBenchSpots: Array<{ x: number; z: number; rotY: number; idx: number }> = [
    { x: 16.6, z: 28.0, rotY: Math.PI * 0.5, idx: 0 },
    { x: 27.4, z: 28.0, rotY: -Math.PI * 0.5, idx: 1 },
    { x: 22.0, z: 22.4, rotY: 0, idx: 0 },
    { x: -12.6, z: 6.0, rotY: Math.PI * 0.5, idx: 1 },
    { x: 12.6, z: 6.0, rotY: -Math.PI * 0.5, idx: 0 },
    { x: -12.6, z: -10.0, rotY: Math.PI * 0.5, idx: 1 },
    { x: 12.6, z: -10.0, rotY: -Math.PI * 0.5, idx: 0 },
    { x: -12.6, z: -26.0, rotY: Math.PI * 0.5, idx: 1 },
    { x: 12.6, z: -26.0, rotY: -Math.PI * 0.5, idx: 0 },
  ];
  cBenchSpots.forEach((b) => {
    const bench = createExactGlbProp(WORLD_GLB.benches[b.idx % WORLD_GLB.benches.length], {
      maxFootprint: { w: 1.9, d: 1.0 },
      targetHeight: 0.85,
      yawOffset: b.rotY,
    });
    bench.position.set(b.x, b.x > 15 ? 0.04 : 0.18, b.z);
    group.add(bench);
    const alongZ = Math.abs(Math.sin(b.rotY)) > 0.5;
    colliders.push({
      minX: b.x - (alongZ ? 0.42 : 0.85),
      maxX: b.x + (alongZ ? 0.42 : 0.85),
      minZ: b.z - (alongZ ? 0.85 : 0.42),
      maxZ: b.z + (alongZ ? 0.85 : 0.42),
    });
  });

  // --- City Park Flowering Bushes & Lush Grass Patches (clear of Mosque corners, no shadows on grass) ---
  const cParkBushes: Array<[number, number, number]> = [
    [17.2, 21.4, 1.0], [26.8, 21.4, 1.0], [14.8, 34.0, 0.95], [29.2, 34.0, 0.95],
    [14.8, 39.2, 1.0], [29.2, 39.2, 1.0],
  ];
  cParkBushes.forEach(([bx, bz, bh]) => {
    const b = createExactGlbProp(WORLD_GLB.bush, {
      maxFootprint: { w: 1.35, d: 1.35 },
      targetHeight: bh,
      yawOffset: (bx + bz) * 0.3,
    });
    b.position.set(bx, 0.04, bz);
    group.add(b);
    colliders.push({ minX: bx - 0.46, maxX: bx + 0.46, minZ: bz - 0.46, maxZ: bz + 0.46 });
  });
  const cParkGrass: Array<[number, number]> = [
    [18.2, 23.4], [25.8, 23.4], [18.2, 32.8], [25.8, 32.8],
    [16.2, 40.4], [27.8, 40.4],
  ];
  cParkGrass.forEach(([gx, gz]) => {
    const g = createExactGlbProp(WORLD_GLB.grass, {
      maxFootprint: { w: 1.6, d: 1.6 },
      targetHeight: 0.42,
      yawOffset: (gx * 0.5 + gz) * 0.3,
      castShadow: false,
    });
    g.position.set(gx, 0.04, gz);
    group.add(g);
  });

  // --- Standalone Bakery, Corner Shop & Small Building GLB Accents (clear of roads!) ---
  const cBakeryAccent = createExactGlbProp(WORLD_GLB.bakery, {
    maxFootprint: { w: 8.6, d: 7.8 },
    targetHeight: 6.0,
    yawOffset: Math.PI,
  });
  cBakeryAccent.position.set(-38.0, 0, 60.0);
  group.add(cBakeryAccent);
  colliders.push({ minX: -42.4, maxX: -33.6, minZ: 56.0, maxZ: 64.0 });

  const cShopAccent = createExactGlbProp(WORLD_GLB.shop, {
    maxFootprint: { w: 8.2, d: 7.6 },
    targetHeight: 5.8,
    yawOffset: Math.PI,
  });
  cShopAccent.position.set(38.0, 0, 60.0);
  group.add(cShopAccent);
  colliders.push({ minX: 33.8, maxX: 42.2, minZ: 56.2, maxZ: 63.8 });

  const cSmallBldg = createExactGlbProp(WORLD_GLB.smallBuilding, {
    maxFootprint: { w: 8.0, d: 7.2 },
    targetHeight: 6.4,
    yawOffset: Math.PI * 0.5,
  });
  cSmallBldg.position.set(-38.0, 0, -62.0);
  group.add(cSmallBldg);
  colliders.push({ minX: -42.2, maxX: -33.8, minZ: -65.8, maxZ: -58.2 });

  // --- OPEN Walk-In CITY WHOLESALE GHALLA & SABZI MANDI (1.5× High City Rate!) ---
  const cMandi = new THREE.Group();
  cMandi.position.set(-22, 0, 29);
  const cmPad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(14.0, 0.2, 8.8)), mats.concrete);
  cmPad.position.y = 0.1;
  cmPad.receiveShadow = true;
  cMandi.add(cmPad);
  const cmRoof = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(14.4, 0.28, 9.2)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x165e39, roughness: 0.6 })),
  );
  cmRoof.position.y = 4.35;
  cmRoof.castShadow = true;
  cMandi.add(cmRoof);
  for (const px of [-6.2, 0, 6.2]) {
    for (const pz of [-3.8, 3.8]) {
      const col = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 4.25, 0.32)), mats.concreteDark);
      col.position.set(px, 2.12, pz);
      cMandi.add(col);
    }
  }
  const cCrateColors = [0xc8a448, 0xb8382c, 0x6ea644, 0xdba938, 0x9d7a47, 0xc42d27, 0xa36459, 0x558c38];
  for (let i = 0; i < 8; i++) {
    const cr = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.3, 0.72, 1.05)), mats.woodWeathered);
    cr.position.set(-5.0 + i * 1.42, 0.56, 2.7);
    cMandi.add(cr);
    const top = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.15, 0.32, 0.92)),
      trackMat(new THREE.MeshStandardMaterial({ color: cCrateColors[i], roughness: 0.88 })),
    );
    top.position.set(-5.0 + i * 1.42, 0.98, 2.7);
    cMandi.add(top);
  }
  // Wholesale burlap sacks & digital scale inside open City Mandi
  const cSackMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xbda982, roughness: 0.95 }));
  for (let s = 0; s < 4; s++) {
    const sack = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.3, 0.35, 0.78, 10)), cSackMat);
    sack.position.set(-4.8 + s * 0.78, 0.58, -0.5);
    cMandi.add(sack);
  }
  const cScale = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.75, 0.14, 0.75)), mats.metalDark);
  cScale.position.set(4.5, 0.27, -0.4);
  cMandi.add(cScale);
  const cmSignTex = trackTex(createSignboardTexture({
    title: 'CITY WHOLESALE MANDI',
    urdu: 'سٹی سبزی و غلہ منڈی (اوپن)',
    subtitle: 'SELL VILLAGE CROPS · 1.5× HIGH RATE',
    bgColor: '#134e32',
  }));
  const cmSign = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(8.2, 1.32, 0.16)),
    trackMat(new THREE.MeshStandardMaterial({ map: cmSignTex, roughness: 0.45 })),
  );
  cmSign.position.set(0, 5.1, -4.3);
  cmSign.rotation.y = Math.PI;
  cMandi.add(cmSign);
  group.add(cMandi);
  // Collider ONLY behind crate row so player walks straight INSIDE the open City Mandi!
  colliders.push({ minX: -28.6, maxX: -15.4, minZ: 31.1, maxZ: 33.2 });

  // --- OPEN Walk-In CITY MILK, EGG & WOOL MARKET (1.5× High City Rate!) ---
  const cDairyShop = new THREE.Group();
  cDairyShop.position.set(48, 0, -33);
  cDairyShop.rotation.y = -Math.PI * 0.5;
  const cdFloor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.6, 0.18, 7.6)), mats.sidewalk);
  cdFloor.position.y = 0.09;
  cdFloor.receiveShadow = true;
  cDairyShop.add(cdFloor);
  // 3 Walls only — OPEN front facing local +Z (-X in world)!
  const cdBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.6, 4.4, 0.34)), mats.plasterCool);
  cdBack.position.set(0, 2.2, -3.62);
  cDairyShop.add(cdBack);
  for (const sx of [-1, 1]) {
    const cdSide = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.34, 4.4, 7.6)), mats.plasterCool);
    cdSide.position.set(sx * 5.12, 2.2, 0);
    cDairyShop.add(cdSide);
  }
  const cdRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11.0, 0.28, 8.0)), mats.concreteDark);
  cdRoof.position.set(0, 4.54, 0);
  cDairyShop.add(cdRoof);
  const cdAwning = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(10.8, 0.22, 2.4)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.5 })),
  );
  cdAwning.position.set(0, 3.25, 4.4);
  cdAwning.rotation.x = 0.18;
  cDairyShop.add(cdAwning);
  const cdCounter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.2, 0.96, 0.85)), mats.concreteDark);
  cdCounter.position.set(0, 0.62, -1.2);
  cDairyShop.add(cdCounter);
  const cDrumMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.84, roughness: 0.18 }));
  for (let i = 0; i < 5; i++) {
    const drum = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.3, 0.88, 12)), cDrumMat);
    drum.position.set(-3.0 + i * 0.9, 0.62, 2.2);
    cDairyShop.add(drum);
  }
  const cEggBox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.6, 0.5, 0.9)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xe6d8b8, roughness: 0.9 })),
  );
  cEggBox.position.set(2.3, 1.32, -1.2);
  cDairyShop.add(cEggBox);
  const cdSignTex = trackTex(createSignboardTexture({
    title: 'CITY DAIRY & EGG MARKET',
    urdu: 'سٹی ڈیری اینڈ ایگ مارکیٹ (اوپن)',
    subtitle: 'SELL MILK · EGGS · WOOL · 1.5× RATE',
    bgColor: '#164d7a',
  }));
  const cdSign = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(7.6, 1.22, 0.16)),
    trackMat(new THREE.MeshStandardMaterial({ map: cdSignTex, roughness: 0.45 })),
  );
  cdSign.position.set(0, 5.2, 3.85);
  cDairyShop.add(cdSign);
  group.add(cDairyShop);
  // Colliders strictly on BACK & SIDE walls so player walks straight INSIDE!
  colliders.push({ minX: 51.3, maxX: 52.0, minZ: -38.4, maxZ: -27.6 });
  colliders.push({ minX: 44.2, maxX: 52.0, minZ: -38.4, maxZ: -37.8 });
  colliders.push({ minX: 44.2, maxX: 52.0, minZ: -28.2, maxZ: -27.6 });

  // --- OUTER-DISTRICT ACTIVE PLAZAS (Spread shops across ALL 5 Avenues & Ring Highways!) ---
  // East Outer Avenue (x = 72): Gulberg Garments Fashion Plaza
  buildCommercialPlaza({
    x: 60, z: -2, w: 13, d: 10, floors: 3, rotY: Math.PI * 0.5,
    facadeMat: mats.plasterWarm, accentMat: mats.concrete,
    signTitle: 'GULBERG GARMENTS', signUrdu: 'گلبرگ گارمنٹس', signSub: 'KURTA · SHALWAR KAMEEZ · OUTFITS', signBg: '#5a3a4a',
  });
  // West Outer Industrial Avenue (x = -72): Active Logistics & Cargo Depot (Jobs)
  buildCommercialPlaza({
    x: -61, z: -2, w: 13, d: 10, floors: 2, rotY: -Math.PI * 0.5,
    facadeMat: mats.plasterSlate, accentMat: mats.concreteDark,
    signTitle: 'LOGISTICS & CARGO DEPOT', signUrdu: 'لاجسٹکس اینڈ کارگو ڈپو', signSub: 'WAREHOUSE · DELIVERY JOBS', signBg: '#364d5e',
  });
  // North Outer Highway (z = -74, plazas at z = -62 facing -Z): Cafe, Petrol, Hospital & Pharmacy!
  buildCommercialPlaza({
    x: -56, z: -62, w: 13, d: 10, floors: 2, rotY: Math.PI,
    facadeMat: mats.plasterOchre, accentMat: mats.plasterWarm,
    signTitle: 'LIBERTY CAFE & PLAZA', signUrdu: 'لبرٹی کیفے اینڈ پلازہ', signSub: 'COFFEE · FAST FOOD · DINE-IN', signBg: '#7a3420',
  });
  buildCommercialPlaza({
    x: -22, z: -62, w: 13, d: 9, floors: 2, rotY: Math.PI,
    facadeMat: mats.plasterCool, accentMat: mats.concreteDark,
    signTitle: 'RING PETROL & SERVICE', signUrdu: 'رنگ پیٹرول اینڈ سروس', signSub: 'FUEL · AIR · OIL CHANGE', signBg: '#912924',
  });
  buildCommercialPlaza({
    x: 22, z: -62, w: 14, d: 10, floors: 4, rotY: Math.PI,
    facadeMat: mats.plasterCool, accentMat: mats.plasterMint,
    signTitle: 'CITY GENERAL HOSPITAL', signUrdu: 'سٹی جنرل ہسپتال', signSub: '24/7 EMERGENCY · CHECKUP', signBg: '#16634f',
  });
  buildCommercialPlaza({
    x: 56, z: -62, w: 12, d: 9, floors: 3, rotY: Math.PI,
    facadeMat: mats.brickLight, accentMat: mats.plasterWarm,
    signTitle: 'SHIFA PHARMACY', signUrdu: 'شفا فارمیسی', signSub: 'MEDICINES · FIRST AID', signBg: '#1d5e42',
  });
  // South Outer Highway (z = +50, plazas at z = +60 facing -Z): Bus Terminal, Bakery, Civic Hall & Super Mart!
  buildCommercialPlaza({
    x: -54, z: 60, w: 14, d: 10, floors: 2, rotY: Math.PI,
    facadeMat: mats.plasterCool, accentMat: mats.concreteDark,
    signTitle: 'DAEWOO BUS TERMINAL', signUrdu: 'ڈائیوو بس ٹرمینل', signSub: 'VILLAGE EXPRESS · TRAVEL', signBg: '#1b4770',
  });
  buildCommercialPlaza({
    x: -22, z: 60, w: 13, d: 10, floors: 3, rotY: Math.PI,
    facadeMat: mats.plasterWarm, accentMat: mats.concreteDark,
    signTitle: 'AL-MADINA BAKERY', signUrdu: 'المدینہ بیکری اینڈ سویٹس', signSub: 'FRESH BREAD · CAKES · MITHAI', signBg: '#7b2c25',
  });
  buildCommercialPlaza({
    x: 22, z: 60, w: 14, d: 10, floors: 3, rotY: Math.PI,
    facadeMat: mats.plasterMint, accentMat: mats.concrete,
    signTitle: 'CITY CIVIC & SPORTS HALL', signUrdu: 'سٹی سوک اینڈ سپورٹس ہال', signSub: 'CITY JOBS · EVENTS · CLUB', signBg: '#23594a',
  });
  buildCommercialPlaza({
    x: 54, z: 60, w: 14, d: 10, floors: 3, rotY: Math.PI,
    facadeMat: mats.plasterMint, accentMat: mats.concreteDark,
    signTitle: 'PUNJAB SUPER MART', signUrdu: 'پنجاب سپر مارٹ', signSub: 'GROCERIES · FRESH PRODUCE', signBg: '#264f45',
  });

  // --- Modern City Fast Food & Pizza Hub (West Downtown Boulevard, x = -18, z = 12) ---
  buildCommercialPlaza({
    x: -18, z: 12, w: 9.5, d: 8.5, floors: 2, rotY: Math.PI * 0.5,
    facadeMat: mats.plasterWarm, accentMat: trackMat(new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45 })),
    signTitle: 'URBAN BURGER & PIZZA', signUrdu: 'برگر · پیزا · فرائز ہب', signSub: 'ZINGER · TIKKA PIZZA · COLD DRINK', signBg: '#991b1b',
  });
  // Active Fast Food outdoor table & red umbrella + Logistics delivery crate stack!
  const ffTable = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.65, 0.65, 0.08, 12)), mats.concrete);
  ffTable.position.set(-12.2, 0.78, 13.8);
  group.add(ffTable);
  const ffLeg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 0.75, 8)), mats.steelPole);
  ffLeg.position.set(-12.2, 0.4, 13.8);
  group.add(ffLeg);
  for (let cb = 0; cb < 4; cb++) {
    const crate = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.75, 0.55, 0.65)),
      trackMat(new THREE.MeshStandardMaterial({ color: cb % 2 === 0 ? 0xd97706 : 0xb45309, roughness: 0.8 })),
    );
    crate.position.set(-66.0 + (cb % 2) * 0.9, 0.3 + Math.floor(cb / 2) * 0.55, -0.5);
    group.add(crate);
  }
  // City Tower desk prop & Civic display boxes
  const desk = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.6, 0.78, 0.8)), mats.woodDark);
  desk.position.set(14.5, 0.48, -32.2);
  group.add(desk);

  // Standing Fast Food Chef, Showroom Sales Boss, Workshop Ustad, Logistics Dispatcher, Terminal Foreman & Mall Clerk!
  const extraCityJobNpcs: Array<{ x: number; z: number; yaw: number; color: string; casual?: boolean }> = [
    { x: -15.4, z: 12, yaw: Math.PI * 0.5, color: '#dc2626', casual: true }, // Burger & Pizza Chef
    { x: -32.8, z: -15, yaw: Math.PI * 0.5, color: '#1e3a8a', casual: true }, // Showroom Sales Agent Boss
    { x: -33.2, z: -32, yaw: Math.PI * 0.5, color: '#ea580c', casual: true }, // Auto Workshop Helper Boss
    { x: -67.5, z: -1.4, yaw: Math.PI * 0.5, color: '#d97706', casual: true }, // Delivery Rider Dispatcher
    { x: -54, z: 54.4, yaw: Math.PI, color: '#1d4ed8', casual: false }, // Terminal Rickshaw Boss
    { x: 22, z: 54.4, yaw: Math.PI, color: '#0f766e', casual: true }, // Mall Shop Assistant Manager
    { x: 13.6, z: -50, yaw: -Math.PI * 0.5, color: '#111827', casual: true }, // VIP Taxi / Careem Dispatcher
    { x: -13.6, z: -32, yaw: Math.PI * 0.5, color: '#1e293b', casual: true }, // Night Security Patrol Supervisor
  ];
  extraCityJobNpcs.forEach((cfg, i) => {
    const ch = createPakistaniCharacter({
      textures,
      outfit: { id: `cj_${i}`, label: '', kameez: cfg.color, shalwar: '#1f2937', trim: '#111827' },
      hasBeard: i % 2 === 0,
      casualTrousers: cfg.casual ?? true,
      isNpc: true,
      role: i === 5 ? 'woman' : 'man',
      scope: 'city',
      variantSeed: i + 30,
      scale: 0.96,
    });
    ch.root.position.set(cfg.x, 0.16, cfg.z);
    ch.root.rotation.y = cfg.yaw;
    group.add(ch.root);
    pedestrians.push({ char: ch, x: cfg.x, baseZ: cfg.z, range: 0, speed: 0, dir: 1, phase: i * 0.8, fixedYaw: cfg.yaw });
  });

  const interactions: InteractionZone[] = [
    // Central Boulevard (Modern Open Shops + Fast Food + Bank + Tower Job!)
    { id: 'c_electronics', kind: 'shop', label: 'Lahore Electronics', x: -13.6, z: -2, radius: 4.4, shopType: 'electronics' },
    { id: 'c_fastfood', kind: 'shop', label: 'Urban Burger & Pizza Hub', x: -13.6, z: 12, radius: 4.6, shopType: 'fast_food' },
    { id: 'c_biryani', kind: 'shop', label: 'Bismillah Biryani & Karahi', x: 13.6, z: 12, radius: 4.4, shopType: 'restaurant' },
    { id: 'c_bank', kind: 'bank', label: 'Indus Bank', x: 13.6, z: -3, radius: 4.4 },
    { id: 'c_security_job', kind: 'jobs', jobId: 'security_patrol', label: 'Job: Night Security Patrol', x: -13.6, z: -32, radius: 4.4 },
    { id: 'c_jobs', kind: 'jobs', jobId: 'office_clerk', label: 'Job: Tower Accounts Clerk', x: 13.6, z: -34, radius: 4.4 },
    { id: 'c_vip_taxi', kind: 'jobs', jobId: 'vip_taxi', label: 'Job: VIP Taxi / Careem Driver', x: 13.6, z: -50, radius: 4.8 },
    // West Auto, Furniture & Industrial Logistics Districts
    { id: 'c_furniture', kind: 'shop', label: 'Home Furniture Mall', x: -30, z: 4, radius: 4.6, shopType: 'furniture' },
    { id: 'c_showroom', kind: 'showroom', label: 'Khan Autos Showroom (Walk-In)', x: -41, z: -18, radius: 7.2 },
    { id: 'c_showroom_inside', kind: 'showroom', label: 'Showroom Manager (Rs. 1,000/hr)', x: -51, z: -21, radius: 5.2 },
    { id: 'c_showroom_job', kind: 'jobs', jobId: 'showroom_agent', label: 'Job: Showroom Sales Agent', x: -32, z: -15, radius: 3.6 },
    { id: 'c_garage', kind: 'garage', label: 'Ustad Car Repair Garage (Open)', x: -41, z: -34, radius: 7.2 },
    { id: 'c_garage_inside', kind: 'garage', label: 'Garage Mechanic (Rs. 1,000/hr)', x: -50, z: -31.5, radius: 5.2 },
    { id: 'c_workshop_job', kind: 'jobs', jobId: 'workshop_helper', label: 'Job: Auto Workshop Helper', x: -33, z: -32, radius: 3.8 },
    { id: 'c_new_cars', kind: 'new_car_market', label: 'New Car Dealership Lot', x: -44, z: 27, radius: 7.2 },
    { id: 'c_used_cars', kind: 'used_car_market', label: 'Used Car Auction Yard (2× Flip)', x: -44, z: 40, radius: 7.2 },
    { id: 'c_logistics', kind: 'jobs', jobId: 'delivery_rider', label: 'Job: Food Delivery Rider Hub', x: -67.5, z: -2, radius: 5.0 },
    // East & North Residential, Dairy Market & Outer Fashion District (1.5×+ High Rent Homes!)
    { id: 'c_city_home', kind: 'property', propertyId: 'c_city_home', label: 'City Family Home (Apna Ghar)', x: 40.5, z: -3, radius: 5.0 },
    { id: 'c_johar_portion', kind: 'property', propertyId: 'c_johar_portion', label: 'Johar Town Portion (1.5× Rent)', x: 66.2, z: -32, radius: 5.0 },
    { id: 'c_apt', kind: 'property', propertyId: 'c_apt', label: 'Gulberg Apartment', x: 36, z: 12, radius: 5.0 },
    { id: 'c_house', kind: 'property', propertyId: 'c_house', label: 'Model Town House (1.5× Rent)', x: 36, z: -18, radius: 5.0 },
    { id: 'c_dairy_shop', kind: 'dairy_shop', label: 'City Milk & Egg Market', x: 39.5, z: -33, radius: 5.0 },
    { id: 'c_villa', kind: 'property', propertyId: 'c_villa', label: 'DHA Luxury Villa', x: 36, z: -48, radius: 5.2 },
    { id: 'c_bahria_villa', kind: 'property', propertyId: 'c_bahria_villa', label: 'Bahria Penthouse Villa', x: 39.5, z: -68.5, radius: 5.2 },
    { id: 'c_outfit', kind: 'shop', label: 'Gulberg Garments (Outfits)', x: 67.2, z: -2, radius: 4.8, shopType: 'outfit' },
    // North Outer Ring Highway (Pizza/Coffee, Petrol, Hospital & Pharmacy!)
    { id: 'c_cafe', kind: 'shop', label: 'Pizza & Coffee Lounge', x: -56, z: -68.5, radius: 5.0, shopType: 'fast_food' },
    { id: 'c_pump', kind: 'shop', label: 'Ring Petrol & Service', x: -22, z: -68.5, radius: 5.0, shopType: 'pump' },
    { id: 'c_hospital', kind: 'shop', label: 'City General Hospital', x: 22, z: -68.5, radius: 5.2, shopType: 'pharmacy' },
    { id: 'c_pharmacy', kind: 'shop', label: 'Shifa Pharmacy', x: 56, z: -68.5, radius: 4.8, shopType: 'pharmacy' },
    // South Outer Ring Highway (Terminal Job, Bakery, Mall Job & Modern Super Mart!)
    { id: 'c_terminal', kind: 'jobs', jobId: 'rickshaw_run', label: 'Job: City Taxi Driver', x: -54, z: 53.5, radius: 5.2 },
    { id: 'c_bakery', kind: 'shop', label: 'Al-Madina Bakery', x: -22, z: 53.5, radius: 4.8, shopType: 'mart' },
    { id: 'c_civic', kind: 'jobs', jobId: 'shop_clerk', label: 'Job: Mall Shop Assistant', x: 22, z: 53.5, radius: 5.0 },
    { id: 'c_mart', kind: 'shop', label: 'Punjab Super Mart (City)', x: 54, z: 53.5, radius: 5.0, shopType: 'mart' },
    // Mandi & Main Highway Travel
    { id: 'c_mandi', kind: 'mandi', label: 'City Wholesale Mandi', x: -17, z: 21.5, radius: 5.4 },
    { id: 'c_travel', kind: 'travel', label: 'GT Road → Village', x: 0, z: 28, radius: 5.5, targetEnv: 'village' },
  ];

  // --- Calm, Normal City Traffic (no road rush!) ---
  const trafficSpecs: Array<{
    x: number;
    z: number;
    axis: 'x' | 'z';
    dir: 1 | -1;
    speed: number;
    min: number;
    max: number;
    modelId: string;
    pose: 'car' | 'rickshaw' | 'bike' | 'bus';
  }> = [
    // Central Boulevard (calm & spacious)
    { x: -2.85, z: -36, axis: 'z', dir: 1, speed: 5.8, min: -74, max: 44, modelId: 'sedan_car', pose: 'car' },
    { x: 2.85, z: 18, axis: 'z', dir: -1, speed: 5.6, min: -74, max: 44, modelId: 'taxi', pose: 'rickshaw' },
    // Side Avenue & Cross Street
    { x: 34.2, z: 10, axis: 'z', dir: -1, speed: 6.0, min: -66, max: 36, modelId: 'suv', pose: 'car' },
    { x: -30, z: 14.0, axis: 'x', dir: 1, speed: 5.8, min: -74, max: 74, modelId: 'hatchback', pose: 'car' },
    // Outer Highway (1 Bus + 1 Bike + 1 Sports Car spaced far apart)
    { x: -72, z: -55, axis: 'z', dir: 1, speed: 5.2, min: -74, max: 52, modelId: 'bus', pose: 'bus' },
    { x: 72, z: 32, axis: 'z', dir: -1, speed: 6.8, min: -74, max: 52, modelId: 'ybr_125', pose: 'bike' },
    { x: -20, z: 50, axis: 'x', dir: 1, speed: 6.2, min: -74, max: 74, modelId: 'nissan_gtr', pose: 'car' },
  ];
  const driverColors = ['#3c4046', '#566b7d', '#dcd6c8', '#6c2e32', '#5f6b56', '#26384d', '#b8a48b'];
  trafficSpecs.forEach((ts, idx) => {
    const mesh = buildVehicleById(ts.modelId);
    mesh.position.set(ts.x, 0, ts.z);
    if (ts.axis === 'z') mesh.rotation.y = ts.dir > 0 ? 0 : Math.PI;
    else mesh.rotation.y = ts.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    const driver = createPakistaniCharacter({
      textures,
      outfit: { id: `cd_${idx}`, label: '', kameez: driverColors[idx % driverColors.length], shalwar: '#30343b', trim: '#25282e' },
      hasBeard: idx % 2 === 0,
      casualTrousers: idx % 3 === 1,
      isNpc: true,
      scale: 0.94,
    });
    if (ts.pose === 'bike') {
      driver.root.position.set(0, 0.78, -0.18);
      driver.root.visible = true;
      driver.updatePose('bike', 0.016, 0, 0);
    } else {
      // Hide NPC driver inside enclosed GLB cars/taxi/bus so heads never poke through roofs!
      driver.root.visible = false;
    }
    driver.root.userData.keepOnGlbSwap = true;
    mesh.add(driver.root);
    group.add(mesh);
    const vSpec = getGlbVehicleSpec(ts.modelId);
    movingTraffic.push({
      id: `c_traf_${idx}`,
      modelId: ts.modelId,
      name: vSpec?.name ?? ts.modelId,
      mesh,
      driver,
      pose: ts.pose,
      axis: ts.axis,
      dir: ts.dir,
      speed: ts.speed,
      baseLane: ts.axis === 'x' ? ts.z : ts.x,
      laneOffset: 0,
      waitTime: 0,
      hornCooldown: 0.9 + idx * 0.3,
      minZ: ts.min,
      maxZ: ts.max,
    });
  });

  // Scenic Margalla-style mountain range, highway valley pass, barriers & soaring birds
  const scenicBorder = buildScenicMapBorder({
    theme: 'city',
    passDir: 'south',
    bounds: { minX: -84, maxX: 84, minZ: -86, maxZ: 76 },
  });
  group.add(scenicBorder.group);

  // --- Crisp Ground Interaction Rings Outside Every City Business & Home ---
  const addCitySpotRing = (x: number, z: number, colorHex: number, radius = 1.45, y = 0.21) => {
    const ring = new THREE.Mesh(
      trackGeo(new THREE.RingGeometry(radius - 0.14, radius, 24)),
      trackMat(new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.72 })),
    );
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.set(x, y, z);
    group.add(ring);
  };
  // Central Boulevard
  addCitySpotRing(-13.6, -2, 0x38bdf8); // Lahore Electronics
  addCitySpotRing(-13.6, 12, 0xef4444, 1.65); // Urban Burger & Pizza Hub
  addCitySpotRing(13.6, 12, 0xfbbf24); // Biryani
  addCitySpotRing(13.6, -3, 0x60a5fa); // Indus Bank
  addCitySpotRing(-13.6, -32, 0x818cf8); // Night Security Patrol Job
  addCitySpotRing(13.6, -34, 0xf59e0b); // City Tower Jobs
  addCitySpotRing(13.6, -50, 0x38bdf8, 1.75); // VIP Taxi / Careem Driver Job
  // West Auto, Furniture & Industrial Logistics
  addCitySpotRing(-30, 4, 0xf97316, 1.65, 0.05); // Furniture Mall
  addCitySpotRing(-41, -18, 0x38bdf8, 2.0, 0.06); // Khan Autos Showroom (Outside cars + walk-in)
  addCitySpotRing(-51, -21, 0x22c55e, 1.5, 0.14); // Showroom Manager Desk (Rs. 1,000/hr PKR)
  addCitySpotRing(-41, -34, 0xfb923c, 2.0, 0.06); // Ustad Open Repair Garage
  addCitySpotRing(-50, -31.5, 0xf59e0b, 1.5, 0.14); // Garage Mechanic (Rs. 1,000/hr PKR)
  addCitySpotRing(-44, 27, 0x0ea5e9, 2.1, 0.06); // New Car Dealership Lot
  addCitySpotRing(-44, 40, 0xd97706, 2.1, 0.06); // Used Car Auction Yard
  addCitySpotRing(-67.5, -2, 0xf59e0b, 1.85, 0.05); // Logistics & Cargo Depot
  // East & North Residential, Dairy Market & Outer Fashion District
  addCitySpotRing(40.5, -3, 0x22c55e, 1.75, 0.05); // City Family Home (Apna City Ghar)
  addCitySpotRing(66.2, -32, 0x14b8a6, 1.75, 0.05); // Johar Town Portion (1.5× Rent)
  addCitySpotRing(36, 12, 0x34d399, 1.75, 0.05); // Gulberg Apartment
  addCitySpotRing(36, -18, 0x34d399, 1.75, 0.05); // Model Town House
  addCitySpotRing(39.5, -33, 0x38bdf8, 1.75, 0.05); // City Milk & Egg Market
  addCitySpotRing(36, -48, 0x34d399, 1.85, 0.05); // DHA Luxury Villa
  addCitySpotRing(39.5, -68.5, 0xa855f7, 1.9, 0.05); // Bahria Penthouse Villa
  addCitySpotRing(67.2, -2, 0xa78bfa, 1.85, 0.05); // Gulberg Garments (Outfits)
  // North Outer Ring Highway (Cafe, Petrol, Hospital & Pharmacy)
  addCitySpotRing(-56, -68.5, 0xfbbf24, 1.85, 0.05); // Liberty Cafe & Plaza
  addCitySpotRing(-22, -68.5, 0xf43f5e, 1.85, 0.05); // Ring Petrol & Service
  addCitySpotRing(22, -68.5, 0x2dd4bf, 1.9, 0.05); // City General Hospital
  addCitySpotRing(56, -68.5, 0x2dd4bf, 1.85, 0.05); // Shifa Pharmacy
  // South Outer Ring Highway (Bus Terminal, Bakery, Civic Hall & Super Mart)
  addCitySpotRing(-54, 53.5, 0xf43f5e, 1.9, 0.05); // Daewoo Bus Terminal
  addCitySpotRing(-22, 53.5, 0xfbbf24, 1.85, 0.05); // Al-Madina Bakery
  addCitySpotRing(22, 53.5, 0xf59e0b, 1.85, 0.05); // City Civic & Sports Hall
  addCitySpotRing(54, 53.5, 0xfbbf24, 1.85, 0.05); // Punjab Super Mart
  // Mandi & Main Highway Travel
  addCitySpotRing(-17, 21.5, 0x22c55e, 1.95, 0.05); // City Wholesale Mandi
  addCitySpotRing(0, 28, 0x34d399, 2.25, 0.05); // GT Road to Village

  // Tool Bench & Tyre Stack neatly tucked inside Ustad Open Garage!
  const bench = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.0, 0.92, 2.0)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xb9382c, roughness: 0.65, metalness: 0.35 })),
  );
  bench.position.set(-53.2, 0.56, -29.6);
  group.add(bench);
  colliders.push({ minX: -53.75, maxX: -52.65, minZ: -30.65, maxZ: -28.55 });
  const tyreStackMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.92 }));
  for (let i = 0; i < 3; i++) {
    const tyre = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.28, 0.11, 8, 16)), tyreStackMat);
    tyre.rotation.x = Math.PI * 0.5;
    tyre.position.set(-51.8, 0.24 + i * 0.22, -29.0);
    group.add(tyre);
  }
  colliders.push({ minX: -52.2, maxX: -51.4, minZ: -29.4, maxZ: -28.6 });

  return {
    group,
    groundHeightAt,
    colliders,
    vehicles,
    interactions,
    bounds: { minX: -84, maxX: 84, minZ: -86, maxZ: 76 },
    spawn: { x: -9.6, z: 12.2, yaw: Math.PI },
    cameraYaw: -0.22,
    getDynamicObstacles: () => {
      const list: Array<{ x: number; z: number; rx: number; rz: number; kind?: 'vehicle' | 'npc'; id?: string }> = [];
      for (const tc of movingTraffic) {
        const alongX = tc.axis === 'x';
        const halfLen = tc.pose === 'bus' ? 4.2 : tc.pose === 'bike' ? 1.05 : tc.pose === 'rickshaw' ? 2.1 : 2.25;
        const halfWid = tc.pose === 'bus' ? 1.28 : tc.pose === 'bike' ? 0.52 : 1.02;
        list.push({
          x: tc.mesh.position.x,
          z: tc.mesh.position.z,
          rx: alongX ? halfLen : halfWid,
          rz: alongX ? halfWid : halfLen,
          kind: 'vehicle',
        });
      }
      for (const p of pedestrians) {
        list.push({
          x: p.char.root.position.x,
          z: p.char.root.position.z,
          rx: 0.34,
          rz: 0.34,
          kind: 'npc',
        });
      }
      return list;
    },
    getNearestTrafficVehicle: (x, z, maxDist) => {
      let best: { id: string; name: string; type: 'bike' | 'tractor' | 'rickshaw' | 'car'; x: number; z: number; dist: number } | null = null;
      for (const tc of movingTraffic) {
        const d = Math.hypot(tc.mesh.position.x - x, tc.mesh.position.z - z);
        if (d <= maxDist && (!best || d < best.dist)) {
          const spec = getGlbVehicleSpec(tc.modelId);
          best = {
            id: tc.id,
            name: tc.name,
            type: spec?.physicsType ?? (tc.pose === 'bike' ? 'bike' : tc.pose === 'rickshaw' ? 'rickshaw' : 'car'),
            x: tc.mesh.position.x,
            z: tc.mesh.position.z,
            dist: d,
          };
        }
      }
      return best;
    },
    hijackTrafficVehicle: (id) => {
      const idx = movingTraffic.findIndex((t) => t.id === id);
      if (idx < 0) return null;
      const [tc] = movingTraffic.splice(idx, 1);
      const spec = getGlbVehicleSpec(tc.modelId);
      const yaw = tc.mesh.rotation.y;
      const sideDist = tc.pose === 'bike' ? 1.15 : tc.pose === 'bus' ? 1.85 : 1.55;
      let dropX = THREE.MathUtils.clamp(tc.mesh.position.x + Math.cos(yaw) * sideDist, -82, 82);
      let dropZ = THREE.MathUtils.clamp(tc.mesh.position.z - Math.sin(yaw) * sideDist, -84, 74);
      for (const b of colliders) {
        if (dropX > b.minX - 0.5 && dropX < b.maxX + 0.5 && dropZ > b.minZ - 0.5 && dropZ < b.maxZ + 0.5) {
          dropX = THREE.MathUtils.clamp(tc.mesh.position.x - Math.cos(yaw) * sideDist, -82, 82);
          dropZ = THREE.MathUtils.clamp(tc.mesh.position.z + Math.sin(yaw) * sideDist, -84, 74);
          break;
        }
      }
      tc.mesh.remove(tc.driver.root);
      tc.driver.root.position.set(dropX, groundHeightAt(dropX, dropZ), dropZ);
      tc.driver.root.rotation.set(0, Math.atan2(tc.mesh.position.x - dropX, tc.mesh.position.z - dropZ), 0);
      tc.driver.root.visible = true;
      tc.driver.updatePose('stand', 0.016, 0, 0);
      group.add(tc.driver.root);
      pedestrians.push({
        char: tc.driver,
        x: dropX,
        baseZ: dropZ,
        range: 0,
        speed: 0,
        dir: 1,
        phase: 0,
        fixedYaw: tc.driver.root.rotation.y,
      });
      const drv: DrivableVehicle = {
        id: tc.id,
        name: spec?.name ?? tc.name,
        type: spec?.physicsType ?? (tc.pose === 'bike' ? 'bike' : tc.pose === 'rickshaw' ? 'rickshaw' : 'car'),
        mesh: tc.mesh,
        x: tc.mesh.position.x,
        z: tc.mesh.position.z,
        yaw,
        speed: 0,
        maxSpeed: spec?.maxSpeed ?? 16.5,
        accel: spec?.accel ?? 12.0,
        turnRate: spec?.turnRate ?? 2.0,
        fuel: 82,
        heavyHorn: spec?.heavyHorn,
        cameraDist: spec?.cameraDist ?? 6.8,
        cameraHeight: spec?.cameraHeight ?? 2.1,
        seatOffset: spec?.seatOffset ?? { x: 0, y: 0.44, z: -0.08 },
      };
      vehicles.push(drv);
      return drv;
    },
    update: (elapsed, delta, lampGlow, actorState) => {
      mats.lampEmissive.emissiveIntensity = 0.25 + lampGlow * 1.4;
      for (const wm of glowingWindows) {
        wm.emissiveIntensity = 0.14 + lampGlow * 0.72;
      }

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
        for (let oj = 0; oj < movingTraffic.length; oj++) {
          if (oj === selfIdx) continue;
          const ot = movingTraffic[oj];
          const oAlongX = ot.axis === 'x';
          const oLen = ot.pose === 'bus' ? 4.2 : ot.pose === 'bike' ? 1.05 : ot.pose === 'rickshaw' ? 2.1 : 2.25;
          const oWid = ot.pose === 'bus' ? 1.28 : ot.pose === 'bike' ? 0.52 : 1.02;
          if (overlapsAhead(ax, az, halfLen, halfWid, axis, dir, lookAhead, ot.mesh.position.x, ot.mesh.position.z, oAlongX ? oLen : oWid, oAlongX ? oWid : oLen)) {
            return false;
          }
        }
        for (const p of pedestrians) {
          if (overlapsAhead(ax, az, halfLen, halfWid, axis, dir, 1.6, p.char.root.position.x, p.char.root.position.z, 0.36, 0.36)) {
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

      for (let ti = 0; ti < movingTraffic.length; ti++) {
        const tc = movingTraffic[ti];
        const axis: 'x' | 'z' = tc.axis === 'x' ? 'x' : 'z';
        const tx = tc.mesh.position.x;
        const tz = tc.mesh.position.z;
        const halfLen = tc.pose === 'bus' ? 4.2 : tc.pose === 'bike' ? 1.05 : tc.pose === 'rickshaw' ? 2.1 : 2.25;
        const halfWid = tc.pose === 'bus' ? 1.28 : tc.pose === 'bike' ? 0.52 : 1.02;

        const aheadClear = laneClearAt(tx, tz, halfLen, halfWid, axis, tc.dir, 2.8, ti);
        let desiredOffset = tc.laneOffset;
        let mustStop = !aheadClear;

        if (!aheadClear) {
          tc.waitTime += delta;
          tc.hornCooldown -= delta;

          // Smart side-lane overtake check after brief pause so traffic never deadlocks!
          const shift = tc.pose === 'bike' ? 1.85 : 2.75;
          if (tc.waitTime > 0.32) {
            const tryOffsets = axis === 'z' && tc.baseLane < 0 && Math.abs(tc.baseLane) < 6 ? [-shift, shift] : axis === 'z' && tc.baseLane > 0 && Math.abs(tc.baseLane) < 6 ? [shift, -shift] : [shift, -shift];
            let foundPass = false;
            for (const cand of tryOffsets) {
              const targetLane = tc.baseLane + cand;
              const cx = axis === 'x' ? tx : targetLane;
              const cz = axis === 'x' ? targetLane : tz;
              // Never climb over the City central median curb
              if (axis === 'z' && Math.abs(tc.baseLane) < 6 && cz > -68 && cz < 24 && Math.abs(cx) < 2.0) continue;
              const sideClear = sideFreeOfColliders(cx, cz, axis === 'x' ? halfLen : halfWid + 0.15, axis === 'x' ? halfWid + 0.15 : halfLen);
              if (sideClear && laneClearAt(cx, cz, halfLen, halfWid, axis, tc.dir, 3.4, ti)) {
                desiredOffset = cand;
                mustStop = false;
                foundPass = true;
                break;
              }
            }
            // Polite realistic horn when stuck behind player or jammed vehicle
            if (!foundPass && tc.hornCooldown <= 0) {
              tc.hornCooldown = 3.2;
              actorState?.onTrafficHorn?.(tx, tz, tc.pose === 'bus');
            }
          }
        } else {
          tc.waitTime = 0;
          tc.hornCooldown = Math.max(0.8, tc.hornCooldown - delta);
          // Smoothly return to home lane once pass is clear
          if (Math.abs(tc.laneOffset) > 0.05) {
            const hx = axis === 'x' ? tx : tc.baseLane;
            const hz = axis === 'x' ? tc.baseLane : tz;
            if (laneClearAt(hx, hz, halfLen, halfWid, axis, tc.dir, 3.2, ti)) {
              desiredOffset = 0;
            }
          }
        }

        const prevOffset = tc.laneOffset;
        tc.laneOffset = THREE.MathUtils.damp(tc.laneOffset, desiredOffset, 3.4, delta);
        const offsetVel = (tc.laneOffset - prevOffset) / Math.max(0.001, delta);

        const targetSpd = mustStop ? 0 : tc.laneOffset !== 0 ? tc.speed * 0.85 : tc.speed;
        const curSpd = THREE.MathUtils.damp(tc.curSpeed ?? tc.speed, targetSpd, mustStop ? 9.5 : 3.2, delta);
        tc.curSpeed = curSpd < 0.05 && mustStop ? 0 : curSpd;

        const baseYaw = axis === 'z' ? (tc.dir > 0 ? 0 : Math.PI) : (tc.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
        const steerAngle = THREE.MathUtils.clamp(offsetVel * (axis === 'z' ? tc.dir * 0.08 : -tc.dir * 0.08), -0.26, 0.26);
        tc.mesh.rotation.y = THREE.MathUtils.damp(tc.mesh.rotation.y, baseYaw + steerAngle, 8, delta);

        if (axis === 'x') {
          tc.mesh.position.z = tc.baseLane + tc.laneOffset;
          tc.mesh.position.x += tc.dir * tc.curSpeed * delta;
          if (tc.dir > 0 && tc.mesh.position.x > tc.maxZ) { tc.mesh.position.x = tc.minZ; tc.laneOffset = 0; tc.mesh.position.z = tc.baseLane; }
          if (tc.dir < 0 && tc.mesh.position.x < tc.minZ) { tc.mesh.position.x = tc.maxZ; tc.laneOffset = 0; tc.mesh.position.z = tc.baseLane; }
        } else {
          tc.mesh.position.x = tc.baseLane + tc.laneOffset;
          tc.mesh.position.z += tc.dir * tc.curSpeed * delta;
          if (tc.dir > 0 && tc.mesh.position.z > tc.maxZ) { tc.mesh.position.z = tc.minZ; tc.laneOffset = 0; tc.mesh.position.x = tc.baseLane; }
          if (tc.dir < 0 && tc.mesh.position.z < tc.minZ) { tc.mesh.position.z = tc.maxZ; tc.laneOffset = 0; tc.mesh.position.x = tc.baseLane; }
        }
        if (tc.driver.root.visible) {
          tc.driver.updatePose(tc.pose === 'bus' ? 'car' : tc.pose, delta, elapsed, steerAngle * 2.5);
        }
      }

      const pPosX = actorState?.playerX ?? 0;
      const pPosZ = actorState?.playerZ ?? 0;
      for (let pi = 0; pi < pedestrians.length; pi++) {
        const p = pedestrians[pi];
        const px = p.char.root.position.x;
        const pz = p.char.root.position.z;
        const distSq = (px - pPosX) * (px - pPosX) + (pz - pPosZ) * (pz - pPosZ);
        if (distSq > 72 * 72) {
          p.char.root.visible = false;
          continue;
        }
        p.char.root.visible = true;
        const nearPlayer = distSq <= 34 * 34;

        if (p.speed > 0) {
          const nextZ = pz + p.dir * p.speed * delta;
          let wallBlocked = false;
          let actorBlocked = false;

          for (const b of colliders) {
            if (px > b.minX - 0.36 && px < b.maxX + 0.36 && nextZ > b.minZ - 0.36 && nextZ < b.maxZ + 0.36) {
              wallBlocked = true;
              break;
            }
          }
          if (!wallBlocked && actorState) {
            const dP = Math.hypot(px - actorState.playerX, nextZ - actorState.playerZ);
            if (dP < actorState.playerR + 0.44) actorBlocked = true;
            if (!actorBlocked) {
              for (const pv of actorState.parkedVehicles) {
                if (Math.abs(px - pv.x) < pv.rx + 0.38 && Math.abs(nextZ - pv.z) < pv.rz + 0.38) {
                  wallBlocked = true;
                  break;
                }
              }
            }
          }
          if (!wallBlocked && !actorBlocked) {
            for (const tc of movingTraffic) {
              const alongX = tc.axis === 'x';
              const vLen = tc.pose === 'bus' ? 4.4 : tc.pose === 'bike' ? 1.2 : 2.35;
              const vWid = tc.pose === 'bus' ? 1.45 : tc.pose === 'bike' ? 0.65 : 1.2;
              if (Math.abs(px - tc.mesh.position.x) < (alongX ? vLen : vWid) + 0.5 && Math.abs(nextZ - tc.mesh.position.z) < (alongX ? vWid : vLen) + 0.5) {
                actorBlocked = true;
                break;
              }
            }
          }
          if (!wallBlocked && !actorBlocked) {
            for (let oj = 0; oj < pedestrians.length; oj++) {
              if (oj === pi) continue;
              const op = pedestrians[oj];
              const dN = Math.hypot(px - op.char.root.position.x, nextZ - op.char.root.position.z);
              const curD = Math.hypot(px - op.char.root.position.x, pz - op.char.root.position.z);
              if (dN < 0.72 && dN < curD) {
                actorBlocked = true;
                break;
              }
            }
          }

          let movedAmt = 0;
          if (wallBlocked || nextZ > p.baseZ + p.range || nextZ < p.baseZ - p.range) {
            p.dir = p.dir > 0 ? -1 : 1;
          } else if (actorBlocked) {
            movedAmt = 0;
          } else {
            p.char.root.position.z = nextZ;
            movedAmt = 0.45;
          }
          p.char.root.rotation.y = p.dir > 0 ? 0 : Math.PI;
          if (nearPlayer) {
            p.curSpeed = THREE.MathUtils.damp(p.curSpeed ?? 0, movedAmt, 10, delta);
            p.char.updateAnimation(delta, elapsed + p.phase, p.curSpeed, 0);
          }
        } else {
          p.char.root.rotation.y = p.fixedYaw !== undefined ? p.fixedYaw : p.x < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
          if (nearPlayer) {
            p.char.updateAnimation(delta, elapsed + p.phase, 0, 0);
          }
        }
      }
    },
    dispose: () => {
      scenicBorder.dispose();
      for (const p of pedestrians) p.char.dispose();
      for (const tc of movingTraffic) tc.driver.dispose();
      for (const g of extraGeos) g.dispose();
      for (const m of extraMats) m.dispose();
      for (const t of extraTexs) t.dispose();
    },
  };
}
