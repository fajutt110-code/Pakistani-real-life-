import * as THREE from 'three';
import { TimePreset } from './types';

export interface SkyDomeRig {
  mesh: THREE.Mesh;
  updateTime: (preset: TimePreset, sunDir: THREE.Vector3) => void;
  updateCamera: (camPos: THREE.Vector3) => void;
  dispose: () => void;
}

export function createSkyDome(): SkyDomeRig {
  const uniforms = {
    uTopColor: { value: new THREE.Color(0x3b74b8) },
    uMidColor: { value: new THREE.Color(0x8db4d8) },
    uHorizonColor: { value: new THREE.Color(0xe6dac6) },
    uSunDir: { value: new THREE.Vector3(0.5, 0.4, 0.5).normalize() },
    uSunColor: { value: new THREE.Color(0xfff1d6) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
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
      varying vec3 vWorldDir;

      // Subtle layered procedural cirrus clouds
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
          p *= 2.06;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);

        vec3 sky = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
        sky = mix(sky, uTopColor, smoothstep(0.22, 0.85, h));

        // Atmospheric horizon haze below y=0
        if (dir.y < 0.0) {
          sky = mix(uHorizonColor, uHorizonColor * 0.72, clamp(-dir.y * 4.0, 0.0, 1.0));
        }

        // Subtle warm Mie glow around sun
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float halo = pow(sunDot, 12.0) * 0.28;
        float disc = smoothstep(0.9988, 0.9996, sunDot) * 1.45;
        sky += uSunColor * (halo + disc);

        // Soft wispy clouds above horizon
        if (dir.y > 0.04) {
          vec2 cloudUv = dir.xz / (dir.y + 0.18) * 1.45;
          float c = fbm(cloudUv + vec2(1.7, 3.2));
          float mask = smoothstep(0.49, 0.76, c) * smoothstep(0.04, 0.26, dir.y) * 0.34;
          vec3 cloudCol = mix(uHorizonColor * 1.08, uSunColor * 1.04, 0.35 + 0.35 * sunDot);
          sky = mix(sky, cloudCol, mask);
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });

  const geometry = new THREE.SphereGeometry(280, 32, 20);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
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
    updateCamera: (camPos) => {
      mesh.position.copy(camPos);
    },
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}
