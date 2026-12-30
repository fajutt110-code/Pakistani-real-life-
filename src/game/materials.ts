import * as THREE from 'three';
import { TextureBundle } from './textures';

export interface MaterialLibrary {
  brickRed: THREE.MeshStandardMaterial;
  brickLight: THREE.MeshStandardMaterial;
  plasterWarm: THREE.MeshStandardMaterial;
  plasterCool: THREE.MeshStandardMaterial;
  plasterOchre: THREE.MeshStandardMaterial;
  plasterMint: THREE.MeshStandardMaterial;
  plasterSlate: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  concreteDark: THREE.MeshStandardMaterial;
  mudWall: THREE.MeshStandardMaterial;
  dirtRoad: THREE.MeshStandardMaterial;
  brickPaving: THREE.MeshStandardMaterial;
  asphalt: THREE.MeshStandardMaterial;
  sidewalk: THREE.MeshStandardMaterial;
  grassField: THREE.MeshStandardMaterial;
  wheatField: THREE.MeshStandardMaterial;
  woodDoor: THREE.MeshStandardMaterial;
  woodWeathered: THREE.MeshStandardMaterial;
  woodDark: THREE.MeshStandardMaterial;
  corrugatedTin: THREE.MeshStandardMaterial;
  charpaiWeave: THREE.MeshStandardMaterial;
  metalDark: THREE.MeshStandardMaterial;
  chrome: THREE.MeshStandardMaterial;
  steelPole: THREE.MeshStandardMaterial;
  waterTankBlue: THREE.MeshStandardMaterial;
  waterTankBlack: THREE.MeshStandardMaterial;
  curbStripe: THREE.MeshStandardMaterial;
  bark: THREE.MeshStandardMaterial;
  leafCluster: THREE.MeshStandardMaterial;
  palmFrond: THREE.MeshStandardMaterial;
  glassTinted: THREE.MeshPhysicalMaterial;
  glassBalcony: THREE.MeshPhysicalMaterial;
  water: THREE.MeshPhysicalMaterial;
  windowGrate: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  licensePlate: THREE.MeshStandardMaterial;
  lampEmissive: THREE.MeshStandardMaterial;
  windowGlow: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createMaterialLibrary(
  textures: TextureBundle,
  isSoftwareGl: boolean,
): MaterialLibrary {
  const list: THREE.Material[] = [];
  const track = <T extends THREE.Material>(m: T): T => {
    list.push(m);
    return m;
  };

  return {
    brickRed: track(
      new THREE.MeshStandardMaterial({
        map: textures.brickMap,
        bumpMap: textures.brickBump,
        bumpScale: 0.048,
        roughness: 0.84,
        metalness: 0.03,
      }),
    ),
    brickLight: track(
      new THREE.MeshStandardMaterial({
        map: textures.brickLightMap,
        bumpMap: textures.brickBump,
        bumpScale: 0.03,
        roughness: 0.86,
        metalness: 0.02,
      }),
    ),
    plasterWarm: track(
      new THREE.MeshStandardMaterial({
        map: textures.plasterWarmMap,
        bumpMap: textures.plasterBump,
        bumpScale: 0.015,
        roughness: 0.9,
        metalness: 0.0,
      }),
    ),
    plasterCool: track(
      new THREE.MeshStandardMaterial({
        map: textures.plasterCoolMap,
        bumpMap: textures.plasterBump,
        bumpScale: 0.014,
        roughness: 0.88,
        metalness: 0.0,
      }),
    ),
    plasterOchre: track(
      new THREE.MeshStandardMaterial({
        map: textures.plasterWarmMap,
        color: new THREE.Color('#c8a77e'),
        bumpMap: textures.plasterBump,
        bumpScale: 0.018,
        roughness: 0.92,
      }),
    ),
    plasterMint: track(
      new THREE.MeshStandardMaterial({
        map: textures.plasterCoolMap,
        color: new THREE.Color('#b6c2b4'),
        bumpMap: textures.plasterBump,
        bumpScale: 0.014,
        roughness: 0.88,
      }),
    ),
    plasterSlate: track(
      new THREE.MeshStandardMaterial({
        map: textures.plasterCoolMap,
        color: new THREE.Color('#9fa5ac'),
        bumpMap: textures.plasterBump,
        bumpScale: 0.014,
        roughness: 0.84,
      }),
    ),
    concrete: track(
      new THREE.MeshStandardMaterial({
        color: 0x9b9891,
        bumpMap: textures.plasterBump,
        bumpScale: 0.02,
        roughness: 0.92,
        metalness: 0.02,
      }),
    ),
    concreteDark: track(
      new THREE.MeshStandardMaterial({
        color: 0x62605b,
        bumpMap: textures.plasterBump,
        bumpScale: 0.02,
        roughness: 0.9,
        metalness: 0.04,
      }),
    ),
    mudWall: track(
      new THREE.MeshStandardMaterial({
        map: textures.mudMap,
        bumpMap: textures.mudBump,
        bumpScale: 0.045,
        roughness: 0.96,
        metalness: 0.0,
      }),
    ),
    dirtRoad: track(
      new THREE.MeshStandardMaterial({
        map: textures.dirtRoadMap,
        bumpMap: textures.dirtRoadBump,
        bumpScale: 0.04,
        roughness: 0.95,
        metalness: 0.0,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    ),
    brickPaving: track(
      new THREE.MeshStandardMaterial({
        map: textures.brickPavingMap,
        bumpMap: textures.brickPavingBump,
        bumpScale: 0.032,
        roughness: 0.89,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    ),
    asphalt: track(
      new THREE.MeshStandardMaterial({
        map: textures.asphaltMap,
        bumpMap: textures.asphaltBump,
        bumpScale: 0.03,
        roughness: 0.74,
        metalness: 0.09,
      }),
    ),
    sidewalk: track(
      new THREE.MeshStandardMaterial({
        map: textures.sidewalkMap,
        bumpMap: textures.sidewalkBump,
        bumpScale: 0.028,
        roughness: 0.82,
        metalness: 0.04,
      }),
    ),
    grassField: track(
      new THREE.MeshStandardMaterial({
        map: textures.grassFieldMap,
        roughness: 0.96,
        metalness: 0.0,
      }),
    ),
    wheatField: track(
      new THREE.MeshStandardMaterial({
        map: textures.wheatFieldMap,
        roughness: 0.94,
        metalness: 0.0,
      }),
    ),
    woodDoor: track(
      new THREE.MeshStandardMaterial({
        map: textures.woodDoorMap,
        bumpMap: textures.woodDoorBump,
        bumpScale: 0.03,
        roughness: 0.68,
        metalness: 0.06,
      }),
    ),
    woodWeathered: track(
      new THREE.MeshStandardMaterial({
        color: 0x7b5d40,
        bumpMap: textures.barkBump,
        bumpScale: 0.025,
        roughness: 0.88,
        metalness: 0.0,
      }),
    ),
    woodDark: track(
      new THREE.MeshStandardMaterial({
        color: 0x453020,
        roughness: 0.72,
        metalness: 0.04,
      }),
    ),
    corrugatedTin: track(
      new THREE.MeshStandardMaterial({
        map: textures.corrugatedMap,
        bumpMap: textures.corrugatedBump,
        bumpScale: 0.055,
        roughness: 0.56,
        metalness: 0.55,
        side: THREE.DoubleSide,
      }),
    ),
    charpaiWeave: track(
      new THREE.MeshStandardMaterial({
        map: textures.charpaiWeaveMap,
        bumpMap: textures.charpaiWeaveMap,
        bumpScale: 0.03,
        roughness: 0.94,
        metalness: 0.0,
      }),
    ),
    metalDark: track(
      new THREE.MeshStandardMaterial({
        color: 0x2a2d32,
        roughness: 0.45,
        metalness: 0.78,
      }),
    ),
    chrome: track(
      new THREE.MeshStandardMaterial({
        color: 0xe6ebf0,
        roughness: 0.12,
        metalness: 0.96,
      }),
    ),
    steelPole: track(
      new THREE.MeshStandardMaterial({
        color: 0x5c6066,
        roughness: 0.58,
        metalness: 0.62,
      }),
    ),
    waterTankBlue: track(
      new THREE.MeshStandardMaterial({
        color: 0x2f5d8a,
        roughness: 0.42,
        metalness: 0.05,
      }),
    ),
    waterTankBlack: track(
      new THREE.MeshStandardMaterial({
        color: 0x25282c,
        roughness: 0.48,
        metalness: 0.05,
      }),
    ),
    curbStripe: track(
      new THREE.MeshStandardMaterial({
        map: textures.curbStripeMap,
        roughness: 0.86,
        metalness: 0.02,
      }),
    ),
    bark: track(
      new THREE.MeshStandardMaterial({
        map: textures.barkMap,
        bumpMap: textures.barkBump,
        bumpScale: 0.04,
        roughness: 0.95,
        metalness: 0.0,
      }),
    ),
    leafCluster: track(
      new THREE.MeshStandardMaterial({
        map: textures.leafClusterMap,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
        roughness: 0.82,
        metalness: 0.0,
      }),
    ),
    palmFrond: track(
      new THREE.MeshStandardMaterial({
        map: textures.palmFrondMap,
        alphaTest: 0.38,
        side: THREE.DoubleSide,
        roughness: 0.78,
        metalness: 0.0,
      }),
    ),
    glassTinted: track(
      new THREE.MeshPhysicalMaterial({
        color: 0x13202a,
        roughness: 0.05,
        metalness: 0.25,
        reflectivity: 0.92,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        transparent: true,
        opacity: isSoftwareGl ? 0.38 : 0.48,
        depthWrite: false,
      }),
    ),
    glassBalcony: track(
      new THREE.MeshPhysicalMaterial({
        color: 0x6f98ad,
        roughness: 0.08,
        metalness: 0.2,
        transparent: true,
        opacity: isSoftwareGl ? 0.42 : 0.52,
        clearcoat: 0.95,
      }),
    ),
    water: track(
      new THREE.MeshPhysicalMaterial({
        color: 0x2c6f73,
        roughness: 0.08,
        metalness: 0.32,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        transparent: true,
        opacity: 0.86,
      }),
    ),
    windowGrate: track(
      new THREE.MeshStandardMaterial({
        map: textures.grateAlphaMap,
        alphaTest: 0.35,
        roughness: 0.52,
        metalness: 0.72,
        side: THREE.DoubleSide,
      }),
    ),
    contactShadow: track(
      new THREE.MeshBasicMaterial({
        map: textures.contactShadowMap,
        transparent: true,
        depthWrite: false,
        opacity: 0.46,
      }),
    ),
    licensePlate: track(
      new THREE.MeshStandardMaterial({
        map: textures.licensePlateMap,
        roughness: 0.38,
        metalness: 0.2,
      }),
    ),
    lampEmissive: track(
      new THREE.MeshStandardMaterial({
        color: 0xf4ead2,
        emissive: 0xffd28c,
        emissiveIntensity: 0.15,
        roughness: 0.28,
        metalness: 0.1,
      }),
    ),
    windowGlow: track(
      new THREE.MeshStandardMaterial({
        color: 0x2f353d,
        emissive: 0xffcf8f,
        emissiveIntensity: 0.1,
        roughness: 0.18,
        metalness: 0.28,
      }),
    ),
    dispose: () => {
      for (const m of list) {
        m.dispose();
      }
    },
  };
}
