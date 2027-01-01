import * as THREE from 'three';
import { TimePreset } from './types';

export interface SkyDomeRig {
  mesh: THREE.Mesh;
  updateTime: (preset: TimePreset, sunDir: THREE.Vector3) => void;
  updateCamera: (camPos: THREE.Vector3, elapsed?: number) => void;
  dispose: () => void;
}

export function createSkyDome(): SkyDomeRig {
  const uniforms = {
    uTopColor: { value: new THREE.Color(0x2d6ec2) },
    uMidColor: { value: new THREE.Color(0x7eb4e6) },
    uHorizonColor: { value: new THREE.Color(0xece2d2) },
    uSunDir: { value: new THREE.Vector3(0.5, 0.4, 0.5).normalize() },
    uSunColor: { value: new THREE.Color(0xfff1d6) },
    uTime: { value: 0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
    toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uTime;
      varying vec3 vWorldDir;

      // Subtle layered procedural cirrus & cumulus clouds
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.04;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);

        vec3 sky = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.26, h));
        sky = mix(sky, uTopColor, smoothstep(0.20, 0.82, h));

        // Clean matching horizon haze below y=0 (no dark band!)
        if (dir.y < 0.0) {
          sky = uHorizonColor;
        }

        // Warm atmospheric Mie glow & clean sun disc
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float halo = pow(sunDot, 10.0) * 0.24;
        float disc = smoothstep(0.9987, 0.9995, sunDot) * 1.25;
        sky += uSunColor * (halo + disc);

        // Soft drifting clouds strictly above horizon
        if (dir.y > 0.05) {
          vec2 drift = vec2(uTime * 0.0085, uTime * 0.0032);
          vec2 cloudUv = dir.xz / (dir.y + 0.22) * 1.35 + drift;
          float c = fbm(cloudUv + vec2(1.7, 3.2));
          float mask = smoothstep(0.52, 0.78, c) * smoothstep(0.05, 0.28, dir.y) * 0.42;
          vec3 cloudBase = mix(uMidColor * 1.06, vec3(1.0), 0.72);
          vec3 cloudCol = mix(cloudBase, uSunColor * 1.05, 0.25 + 0.35 * sunDot);
          sky = mix(sky, cloudCol, mask);
        }

        gl_FragColor = vec4(sky, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  // Radius 205 stays well inside camera.far (480) at every angle -> ZERO sky clip shadow ring!
  const geometry = new THREE.SphereGeometry(205, 32, 20);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = -10;

  return {
    mesh,
    updateTime: (preset, sunDir) => {
      uniforms.uTopColor.value.setHex(preset.skyTop);
      uniforms.uMidColor.value.setHex(preset.skyMid);
      uniforms.uHorizonColor.value.setHex(preset.skyHorizon);
      uniforms.uSunColor.value.setHex(preset.sunColor);
      uniforms.uSunDir.value.copy(sunDir).normalize();
    },
    updateCamera: (camPos, elapsed = 0) => {
      mesh.position.copy(camPos);
      uniforms.uTime.value = elapsed;
    },
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}
