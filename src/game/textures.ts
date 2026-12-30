import * as THREE from 'three';

function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}

function configureTexture(
  canvas: HTMLCanvasElement,
  {
    srgb = true,
    repeatX = 1,
    repeatY = 1,
    anisotropy = 8,
    clamp = false,
  }: {
    srgb?: boolean;
    repeatX?: number;
    repeatY?: number;
    anisotropy?: number;
    clamp?: boolean;
  } = {},
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export interface TextureBundle {
  brickMap: THREE.CanvasTexture;
  brickBump: THREE.CanvasTexture;
  brickLightMap: THREE.CanvasTexture;
  plasterWarmMap: THREE.CanvasTexture;
  plasterCoolMap: THREE.CanvasTexture;
  plasterBump: THREE.CanvasTexture;
  mudMap: THREE.CanvasTexture;
  mudBump: THREE.CanvasTexture;
  dirtRoadMap: THREE.CanvasTexture;
  dirtRoadBump: THREE.CanvasTexture;
  brickPavingMap: THREE.CanvasTexture;
  brickPavingBump: THREE.CanvasTexture;
  asphaltMap: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  sidewalkMap: THREE.CanvasTexture;
  sidewalkBump: THREE.CanvasTexture;
  grassFieldMap: THREE.CanvasTexture;
  wheatFieldMap: THREE.CanvasTexture;
  woodDoorMap: THREE.CanvasTexture;
  woodDoorBump: THREE.CanvasTexture;
  corrugatedMap: THREE.CanvasTexture;
  corrugatedBump: THREE.CanvasTexture;
  charpaiWeaveMap: THREE.CanvasTexture;
  cottonFabricBump: THREE.CanvasTexture;
  skinMap: THREE.CanvasTexture;
  hairMap: THREE.CanvasTexture;
  barkMap: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  leafClusterMap: THREE.CanvasTexture;
  palmFrondMap: THREE.CanvasTexture;
  curbStripeMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  smokePuffMap: THREE.CanvasTexture;
  grateAlphaMap: THREE.CanvasTexture;
  licensePlateMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createTextureBundle(maxAnisotropy: number): TextureBundle {
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));
  const created: THREE.Texture[] = [];
  const track = (t: THREE.CanvasTexture): THREE.CanvasTexture => {
    created.push(t);
    return t;
  };

  // --- 1. Weathered Punjabi Kiln Brick (Albedo + Bump) ---
  const buildBrickSet = (seed: number, tintR: number, tintG: number, tintB: number) => {
    const size = 512;
    const { canvas: cMap, ctx } = makeCanvas(size, size);
    const { canvas: cBump, ctx: bCtx } = makeCanvas(size, size);
    const rng = createRng(seed);

    // Mortar base
    ctx.fillStyle = '#9e9585';
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#383838';
    bCtx.fillRect(0, 0, size, size);

    const rows = 16;
    const cols = 6;
    const rowH = size / rows;
    const colW = size / cols;
    const mortar = 3;

    for (let r = 0; r < rows; r++) {
      const offset = r % 2 === 1 ? colW * 0.5 : 0;
      for (let c = -1; c <= cols; c++) {
        const x = c * colW + offset + mortar * 0.5;
        const y = r * rowH + mortar * 0.5;
        const w = colW - mortar;
        const h = rowH - mortar;

        const v = (rng() - 0.5) * 34;
        const warmShift = (rng() - 0.4) * 18;
        const cr = Math.max(55, Math.min(220, tintR + v + warmShift));
        const cg = Math.max(40, Math.min(185, tintG + v * 0.72));
        const cb = Math.max(32, Math.min(165, tintB + v * 0.55));
        ctx.fillStyle = `rgb(${cr | 0},${cg | 0},${cb | 0})`;
        ctx.fillRect(x, y, w, h);

        // Kiln scorch & dust speckles
        for (let k = 0; k < 6; k++) {
          const sx = x + rng() * w;
          const sy = y + rng() * h;
          const sr = 2 + rng() * 6;
          ctx.fillStyle =
            rng() > 0.42
              ? `rgba(48, 30, 22, ${(0.08 + rng() * 0.16).toFixed(2)})`
              : `rgba(214, 198, 174, ${(0.05 + rng() * 0.12).toFixed(2)})`;
          ctx.fillRect(sx, sy, sr * 1.6, sr * 0.7);
        }

        const bv = 165 + ((rng() - 0.5) * 55) | 0;
        bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
        bCtx.fillRect(x + 1, y + 1, w - 2, h - 2);
      }
    }

    // Efflorescence & vertical weathering streaks
    for (let i = 0; i < 18; i++) {
      const gx = rng() * size;
      const gw = 16 + rng() * 44;
      const grad = ctx.createLinearGradient(0, 0, 0, size);
      grad.addColorStop(0, `rgba(62,50,40,${(0.05 + rng() * 0.08).toFixed(2)})`);
      grad.addColorStop(0.5, 'rgba(215,205,190,0.04)');
      grad.addColorStop(1, `rgba(50,38,30,${(0.08 + rng() * 0.12).toFixed(2)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(gx, 0, gw, size);
    }

    return { cMap, cBump };
  };

  const brickRed = buildBrickSet(101, 148, 86, 62);
  const brickLight = buildBrickSet(202, 168, 114, 84);
  const brickMap = track(configureTexture(brickRed.cMap, { anisotropy: aniso }));
  const brickBump = track(configureTexture(brickRed.cBump, { srgb: false, anisotropy: aniso }));
  const brickLightMap = track(configureTexture(brickLight.cMap, { anisotropy: aniso }));

  // --- 2. Cement Plaster (Warm & Cool) ---
  const buildPlaster = (seed: number, rBase: number, gBase: number, bBase: number) => {
    const size = 512;
    const { canvas, ctx } = makeCanvas(size, size);
    const rng = createRng(seed);
    ctx.fillStyle = `rgb(${rBase},${gBase},${bBase})`;
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 420; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rad = 10 + rng() * 38;
      const d = (rng() - 0.5) * 20;
      ctx.fillStyle = `rgba(${Math.round(rBase + d)},${Math.round(gBase + d)},${Math.round(
        bBase + d,
      )},0.12)`;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    // Rain/damp streaks from top parapet
    for (let i = 0; i < 24; i++) {
      const x = rng() * size;
      const w = 6 + rng() * 24;
      const h = 80 + rng() * 280;
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, `rgba(60,55,48,${(0.08 + rng() * 0.1).toFixed(2)})`);
      grad.addColorStop(1, 'rgba(60,55,48,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, 0, w, h);
    }
    // Hairline plaster cracks
    ctx.strokeStyle = 'rgba(72,66,58,0.22)';
    ctx.lineWidth = 1;
    for (let c = 0; c < 6; c++) {
      let px = rng() * size;
      let py = rng() * size;
      ctx.beginPath();
      ctx.moveTo(px, py);
      for (let s = 0; s < 5; s++) {
        px += (rng() - 0.5) * 32;
        py += rng() * 24;
        ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    // Rising damp at bottom
    const bot = ctx.createLinearGradient(0, size * 0.78, 0, size);
    bot.addColorStop(0, 'rgba(70,62,50,0)');
    bot.addColorStop(1, 'rgba(64,56,44,0.24)');
    ctx.fillStyle = bot;
    ctx.fillRect(0, size * 0.78, size, size * 0.22);

    return canvas;
  };

  const plasterWarmMap = track(configureTexture(buildPlaster(303, 198, 184, 158), { anisotropy: aniso }));
  const plasterCoolMap = track(configureTexture(buildPlaster(304, 186, 188, 184), { anisotropy: aniso }));
  const plasterBump = track(configureTexture(buildPlaster(305, 130, 130, 130), { srgb: false, anisotropy: aniso }));

  // --- 3. Mud / Adobe Wall (Kacha Ghar) ---
  const buildMud = (seed: number, baseR: number, baseG: number, baseB: number) => {
    const size = 512;
    const { canvas, ctx } = makeCanvas(size, size);
    const rng = createRng(seed);
    ctx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
    ctx.fillRect(0, 0, size, size);

    // Hand-smeared horizontal undulations
    for (let i = 0; i < 240; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const w = 40 + rng() * 90;
      const h = 10 + rng() * 22;
      const d = (rng() - 0.5) * 26;
      ctx.fillStyle = `rgba(${Math.round(baseR + d)},${Math.round(baseG + d * 0.85)},${Math.round(
        baseB + d * 0.65,
      )},0.18)`;
      ctx.beginPath();
      ctx.ellipse(x, y, w * 0.5, h * 0.5, (rng() - 0.5) * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Straw flecks (turi)
    for (let i = 0; i < 900; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const len = 4 + rng() * 10;
      const ang = rng() * Math.PI;
      ctx.strokeStyle =
        rng() > 0.4 ? 'rgba(202,178,128,0.45)' : 'rgba(110,86,58,0.38)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }
    return canvas;
  };
  const mudMap = track(configureTexture(buildMud(404, 174, 144, 108), { anisotropy: aniso }));
  const mudBump = track(configureTexture(buildMud(405, 130, 130, 130), { srgb: false, anisotropy: aniso }));

  // --- 4. Village Dirt / Kacha Road ---
  const buildDirtRoad = (isBump: boolean) => {
    const size = 512;
    const { canvas, ctx } = makeCanvas(size, size);
    const rng = createRng(isBump ? 506 : 505);
    ctx.fillStyle = isBump ? '#808080' : '#a88c68';
    ctx.fillRect(0, 0, size, size);

    // Subtle wheel track ruts running vertically (along V)
    const rutCenters = [0.28, 0.72];
    for (const rc of rutCenters) {
      const cx = rc * size;
      const grad = ctx.createLinearGradient(cx - 56, 0, cx + 56, 0);
      if (isBump) {
        grad.addColorStop(0, 'rgba(128,128,128,0)');
        grad.addColorStop(0.5, 'rgba(84,84,84,0.65)');
        grad.addColorStop(1, 'rgba(128,128,128,0)');
      } else {
        grad.addColorStop(0, 'rgba(122,98,70,0)');
        grad.addColorStop(0.5, 'rgba(126,102,72,0.52)');
        grad.addColorStop(1, 'rgba(122,98,70,0)');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(cx - 56, 0, 112, size);
    }

    // Gravel, soil grain & dust patches
    for (let i = 0; i < 3200; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rad = 0.8 + rng() * 3.2;
      if (isBump) {
        const b = 90 + rng() * 90;
        ctx.fillStyle = `rgb(${b | 0},${b | 0},${b | 0})`;
      } else {
        const shade = (rng() - 0.5) * 44;
        ctx.fillStyle = `rgba(${Math.round(162 + shade)},${Math.round(136 + shade * 0.85)},${Math.round(
          102 + shade * 0.7,
        )},0.5)`;
      }
      ctx.fillRect(x, y, rad, rad);
    }

    // Slightly grassier/dusty shoulders
    if (!isBump) {
      const lGrad = ctx.createLinearGradient(0, 0, 68, 0);
      lGrad.addColorStop(0, 'rgba(116,112,72,0.65)');
      lGrad.addColorStop(1, 'rgba(116,112,72,0)');
      ctx.fillStyle = lGrad;
      ctx.fillRect(0, 0, 68, size);

      const rGrad = ctx.createLinearGradient(size, 0, size - 68, 0);
      rGrad.addColorStop(0, 'rgba(116,112,72,0.65)');
      rGrad.addColorStop(1, 'rgba(116,112,72,0)');
      ctx.fillStyle = rGrad;
      ctx.fillRect(size - 68, 0, 68, size);
    }
    return canvas;
  };
  const dirtRoadMap = track(configureTexture(buildDirtRoad(false), { repeatX: 1, repeatY: 14, anisotropy: aniso }));
  const dirtRoadBump = track(configureTexture(buildDirtRoad(true), { srgb: false, repeatX: 1, repeatY: 14, anisotropy: aniso }));

  // --- 5. Rural Brick Soling Paving (Kharanj) ---
  const buildBrickPaving = (isBump: boolean) => {
    const size = 512;
    const { canvas, ctx } = makeCanvas(size, size);
    const rng = createRng(612);
    ctx.fillStyle = isBump ? '#454545' : '#9f8b70';
    ctx.fillRect(0, 0, size, size);

    const bw = 64;
    const bh = 32;
    for (let y = 0; y < size; y += bh) {
      const off = (y / bh) % 2 === 0 ? 0 : bw / 2;
      for (let x = -bw; x < size + bw; x += bw) {
        if (isBump) {
          const b = 160 + (rng() - 0.5) * 45;
          ctx.fillStyle = `rgb(${b | 0},${b | 0},${b | 0})`;
        } else {
          const d = (rng() - 0.5) * 28;
          ctx.fillStyle = `rgb(${Math.round(142 + d)},${Math.round(104 + d * 0.8)},${Math.round(78 + d * 0.7)})`;
        }
        ctx.fillRect(x + off + 2, y + 2, bw - 4, bh - 4);
      }
    }
    // Dust drift
    if (!isBump) {
      for (let i = 0; i < 65; i++) {
        ctx.fillStyle = `rgba(176,154,122,${(0.08 + rng() * 0.14).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(rng() * size, rng() * size, 16 + rng() * 44, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return canvas;
  };
  const brickPavingMap = track(configureTexture(buildBrickPaving(false), { repeatX: 2, repeatY: 16, anisotropy: aniso }));
  const brickPavingBump = track(configureTexture(buildBrickPaving(true), { srgb: false, repeatX: 2, repeatY: 16, anisotropy: aniso }));

  // --- 6. Urban Weathered Asphalt ---
  const buildAsphalt = (isBump: boolean) => {
    const size = 512;
    const { canvas, ctx } = makeCanvas(size, size);
    const rng = createRng(isBump ? 702 : 701);
    ctx.fillStyle = isBump ? '#787878' : '#3a3d42';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 8500; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const s = 1 + rng() * 2;
      const v = isBump ? 90 + rng() * 90 : 44 + rng() * 34;
      ctx.fillStyle = `rgb(${v | 0},${(v + (isBump ? 0 : 2)) | 0},${(v + (isBump ? 0 : 5)) | 0})`;
      ctx.fillRect(x, y, s, s);
    }

    if (!isBump) {
      // Subtle tire wear sheen lanes
      for (const lx of [0.22, 0.78]) {
        const g = ctx.createLinearGradient(lx * size - 48, 0, lx * size + 48, 0);
        g.addColorStop(0, 'rgba(30,32,36,0)');
        g.addColorStop(0.5, 'rgba(26,28,32,0.28)');
        g.addColorStop(1, 'rgba(30,32,36,0)');
        ctx.fillStyle = g;
        ctx.fillRect(lx * size - 48, 0, 96, size);
      }
      // Subtle tar patches
      ctx.strokeStyle = 'rgba(20,22,25,0.45)';
      ctx.lineWidth = 2;
      for (let c = 0; c < 4; c++) {
        let px = rng() * size;
        let py = rng() * size;
        ctx.beginPath();
        ctx.moveTo(px, py);
        for (let k = 0; k < 4; k++) {
          px += (rng() - 0.5) * 60;
          py += 20 + rng() * 40;
          ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
    }
    return canvas;
  };
  const asphaltMap = track(configureTexture(buildAsphalt(false), { repeatX: 2, repeatY: 14, anisotropy: aniso }));
  const asphaltBump = track(configureTexture(buildAsphalt(true), { srgb: false, repeatX: 2, repeatY: 14, anisotropy: aniso }));

  // --- 7. Interlocking Sidewalk Tuff Tiles ---
  const buildSidewalk = (isBump: boolean) => {
    const size = 512;
    const { canvas, ctx } = makeCanvas(size, size);
    const rng = createRng(808);
    ctx.fillStyle = isBump ? '#444444' : '#7b7870';
    ctx.fillRect(0, 0, size, size);
    const step = 64;
    for (let y = 0; y < size; y += step) {
      const off = (y / step) % 2 === 0 ? 0 : step * 0.5;
      for (let x = -step; x < size + step; x += step) {
        if (isBump) {
          const b = 175 + (rng() - 0.5) * 32;
          ctx.fillStyle = `rgb(${b | 0},${b | 0},${b | 0})`;
        } else {
          const d = (rng() - 0.5) * 18;
          ctx.fillStyle = `rgb(${Math.round(166 + d)},${Math.round(162 + d)},${Math.round(154 + d)})`;
        }
        ctx.fillRect(x + off + 2, y + 2, step - 4, step - 4);
      }
    }
    return canvas;
  };
  const sidewalkMap = track(configureTexture(buildSidewalk(false), { repeatX: 2, repeatY: 22, anisotropy: aniso }));
  const sidewalkBump = track(configureTexture(buildSidewalk(true), { srgb: false, repeatX: 2, repeatY: 22, anisotropy: aniso }));

  // --- 8. Grass / Fodder Field & Golden Wheat Field ---
  const buildField = (seed: number, r: number, g: number, b: number, straw: string) => {
    const size = 512;
    const { canvas, ctx } = makeCanvas(size, size);
    const rng = createRng(seed);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 420; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rad = 8 + rng() * 34;
      const d = (rng() - 0.5) * 28;
      ctx.fillStyle = `rgba(${Math.round(r + d)},${Math.round(g + d)},${Math.round(b + d * 0.7)},0.25)`;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    // Crop furrow lines
    for (let x = 0; x < size; x += 22) {
      ctx.fillStyle = 'rgba(42,36,22,0.14)';
      ctx.fillRect(x, 0, 5, size);
    }
    for (let i = 0; i < 1600; i++) {
      ctx.fillStyle = straw;
      ctx.fillRect(rng() * size, rng() * size, 2, 5 + rng() * 6);
    }
    return canvas;
  };
  const grassFieldMap = track(
    configureTexture(buildField(901, 108, 118, 72, 'rgba(136,144,88,0.42)'), { repeatX: 28, repeatY: 28, anisotropy: aniso }),
  );
  const wheatFieldMap = track(
    configureTexture(buildField(902, 160, 140, 82, 'rgba(198,176,104,0.45)'), { repeatX: 6, repeatY: 6, anisotropy: aniso }),
  );

  // --- 9. Carved Sheesham Wood Door ---
  const buildWoodDoor = (isBump: boolean) => {
    const { canvas, ctx } = makeCanvas(256, 512);
    const rng = createRng(1001);
    ctx.fillStyle = isBump ? '#909090' : '#4a2e1c';
    ctx.fillRect(0, 0, 256, 512);

    // Wood grain
    for (let i = 0; i < 140; i++) {
      const x = rng() * 256;
      ctx.fillStyle = isBump ? 'rgba(110,110,110,0.28)' : 'rgba(32,18,10,0.25)';
      ctx.fillRect(x, 0, 1 + rng() * 3, 512);
    }
    // Double door center seam
    ctx.fillStyle = isBump ? '#181818' : '#1b1008';
    ctx.fillRect(126, 0, 4, 512);

    // Recessed carved panels
    const panelRects = [
      [18, 28, 92, 128],
      [146, 28, 92, 128],
      [18, 182, 92, 144],
      [146, 182, 92, 144],
      [18, 352, 92, 128],
      [146, 352, 92, 128],
    ];
    for (const [x, y, w, h] of panelRects) {
      ctx.strokeStyle = isBump ? '#303030' : '#26150b';
      ctx.lineWidth = 6;
      ctx.strokeRect(x, y, w, h);
      ctx.strokeStyle = isBump ? '#c8c8c8' : '#6c452b';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 8, y + 8, w - 16, h - 16);
    }
    // Brass handles / knockers
    if (!isBump) {
      ctx.fillStyle = '#c49b4a';
      ctx.beginPath();
      ctx.arc(106, 260, 7, 0, Math.PI * 2);
      ctx.arc(150, 260, 7, 0, Math.PI * 2);
      ctx.fill();
    }
    return canvas;
  };
  const woodDoorMap = track(configureTexture(buildWoodDoor(false), { clamp: true, anisotropy: aniso }));
  const woodDoorBump = track(configureTexture(buildWoodDoor(true), { srgb: false, clamp: true, anisotropy: aniso }));

  // --- 10. Corrugated Tin Sheet Roof ---
  const buildCorrugated = (isBump: boolean) => {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size, size);
    const rng = createRng(1101);
    for (let x = 0; x < size; x++) {
      const wave = Math.sin((x / size) * Math.PI * 2 * 14) * 0.5 + 0.5;
      if (isBump) {
        const b = 80 + wave * 150;
        ctx.fillStyle = `rgb(${b | 0},${b | 0},${b | 0})`;
      } else {
        const base = 112 + wave * 42;
        ctx.fillStyle = `rgb(${base | 0},${(base + 4) | 0},${(base + 8) | 0})`;
      }
      ctx.fillRect(x, 0, 1, size);
    }
    if (!isBump) {
      for (let i = 0; i < 42; i++) {
        ctx.fillStyle = `rgba(116,66,38,${(0.1 + rng() * 0.2).toFixed(2)})`;
        ctx.beginPath();
        ctx.ellipse(rng() * size, rng() * size, 8 + rng() * 26, 6 + rng() * 22, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return canvas;
  };
  const corrugatedMap = track(configureTexture(buildCorrugated(false), { repeatX: 2, repeatY: 2, anisotropy: aniso }));
  const corrugatedBump = track(configureTexture(buildCorrugated(true), { srgb: false, repeatX: 2, repeatY: 2, anisotropy: aniso }));

  // --- 11. Charpai Woven Rope (Baan / Nawar) ---
  const buildCharpai = () => {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size, size);
    ctx.fillStyle = '#c2a67a';
    ctx.fillRect(0, 0, size, size);
    const step = 16;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const diag = ((x + y) / step) % 2 === 0;
        ctx.fillStyle = diag ? '#d8be92' : '#9c7f54';
        ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
        ctx.fillStyle = diag ? '#7b5f39' : '#c9ae82';
        ctx.fillRect(x + 3, y + 3, step - 6, step - 6);
      }
    }
    // Traditional diamond motif accent band
    ctx.strokeStyle = 'rgba(130,52,42,0.45)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 128);
    ctx.lineTo(128, 0);
    ctx.lineTo(256, 128);
    ctx.lineTo(128, 256);
    ctx.closePath();
    ctx.stroke();
    return canvas;
  };
  const charpaiWeaveMap = track(configureTexture(buildCharpai(), { repeatX: 2, repeatY: 3, anisotropy: aniso }));

  // --- 12. Cotton Fabric Weave Bump (Shalwar Kameez) ---
  const buildFabricBump = () => {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size, size);
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 4) {
      for (let x = 0; x < size; x += 4) {
        const checker = ((x + y) / 4) % 2 === 0;
        ctx.fillStyle = checker ? '#929292' : '#6e6e6e';
        ctx.fillRect(x, y, 3, 3);
      }
    }
    // Subtle vertical cloth fold shading
    for (let x = 0; x < size; x += 32) {
      const g = ctx.createLinearGradient(x, 0, x + 32, 0);
      g.addColorStop(0, 'rgba(0,0,0,0.08)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.08)');
      g.addColorStop(1, 'rgba(0,0,0,0.08)');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 32, size);
    }
    return canvas;
  };
  const cottonFabricBump = track(configureTexture(buildFabricBump(), { srgb: false, repeatX: 3, repeatY: 3, anisotropy: aniso }));

  // --- 13. Realistic South Asian Skin Texture ---
  const buildSkin = () => {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size, size);
    const rng = createRng(1303);
    ctx.fillStyle = '#c4926c';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 180; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = 6 + rng() * 18;
      const d = (rng() - 0.5) * 14;
      ctx.fillStyle = `rgba(${Math.round(196 + d)},${Math.round(146 + d * 0.85)},${Math.round(
        108 + d * 0.7,
      )},0.16)`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 1800; i++) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(130,86,58,0.08)' : 'rgba(235,198,168,0.08)';
      ctx.fillRect(rng() * size, rng() * size, 1.5, 1.5);
    }
    return canvas;
  };
  const skinMap = track(configureTexture(buildSkin(), { anisotropy: aniso }));

  // --- 14. Natural Dark Hair Strands Texture ---
  const buildHair = () => {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size, size);
    const rng = createRng(1404);
    ctx.fillStyle = '#1b1614';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 420; i++) {
      const x = rng() * size;
      ctx.strokeStyle =
        rng() > 0.25 ? 'rgba(42,33,28,0.55)' : 'rgba(74,58,48,0.28)';
      ctx.lineWidth = 1 + rng() * 1.6;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(
        x + (rng() - 0.5) * 18,
        85,
        x + (rng() - 0.5) * 18,
        170,
        x + (rng() - 0.5) * 10,
        256,
      );
      ctx.stroke();
    }
    return canvas;
  };
  const hairMap = track(configureTexture(buildHair(), { anisotropy: aniso }));

  // --- 15. Tree Bark Texture ---
  const buildBark = (isBump: boolean) => {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size, size);
    const rng = createRng(1505);
    ctx.fillStyle = isBump ? '#6e6e6e' : '#584839';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 120; i++) {
      const x = rng() * size;
      const w = 3 + rng() * 11;
      const h = 40 + rng() * 180;
      const y = rng() * size;
      if (isBump) {
        const v = 50 + rng() * 150;
        ctx.fillStyle = `rgb(${v | 0},${v | 0},${v | 0})`;
      } else {
        const d = (rng() - 0.5) * 32;
        ctx.fillStyle = `rgba(${Math.round(84 + d)},${Math.round(68 + d * 0.85)},${Math.round(
          52 + d * 0.7,
        )},0.65)`;
      }
      ctx.fillRect(x, y, w, h);
    }
    return canvas;
  };
  const barkMap = track(configureTexture(buildBark(false), { repeatX: 2, repeatY: 3, anisotropy: aniso }));
  const barkBump = track(configureTexture(buildBark(true), { srgb: false, repeatX: 2, repeatY: 3, anisotropy: aniso }));

  // --- 16. Botanical Leaf Cluster Texture (Alpha Cutout for Neem/Mango/Ficus) ---
  const buildLeafCluster = () => {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size, size);
    const rng = createRng(1606);
    ctx.clearRect(0, 0, size, size);

    // Thin center twig
    ctx.strokeStyle = '#3f3425';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(128, 240);
    ctx.quadraticCurveTo(122, 130, 128, 36);
    ctx.stroke();

    // Cluster of organic pointed leaves
    for (let i = 0; i < 58; i++) {
      const angle = rng() * Math.PI * 2;
      const radius = Math.pow(rng(), 0.7) * 92;
      const cx = 128 + Math.cos(angle) * radius;
      const cy = 126 + Math.sin(angle) * radius;
      const rot = angle + (rng() - 0.5) * 1.1;
      const lw = 14 + rng() * 14;
      const lh = 28 + rng() * 24;

      const r = 54 + rng() * 34;
      const g = 88 + rng() * 44;
      const b = 36 + rng() * 24;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
      ctx.beginPath();
      ctx.moveTo(0, -lh * 0.55);
      ctx.quadraticCurveTo(lw * 0.75, 0, 0, lh * 0.55);
      ctx.quadraticCurveTo(-lw * 0.75, 0, 0, -lh * 0.55);
      ctx.closePath();
      ctx.fill();

      // Central vein
      ctx.strokeStyle = `rgba(${Math.min(255, (r + 28) | 0)},${Math.min(255, (g + 32) | 0)},${Math.min(
        255,
        (b + 16) | 0,
      )},0.55)`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -lh * 0.45);
      ctx.lineTo(0, lh * 0.45);
      ctx.stroke();
      ctx.restore();
    }
    return canvas;
  };
  const leafClusterMap = track(configureTexture(buildLeafCluster(), { clamp: true, anisotropy: aniso }));

  // --- 17. Date Palm Frond Texture ---
  const buildPalmFrond = () => {
    const { canvas, ctx } = makeCanvas(256, 512);
    ctx.clearRect(0, 0, 256, 512);
    // Midrib
    ctx.strokeStyle = '#5a6338';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(128, 512);
    ctx.lineTo(128, 18);
    ctx.stroke();

    for (let y = 30; y < 485; y += 16) {
      const t = 1 - Math.abs((y - 230) / 260);
      const len = 34 + t * 88;
      for (const side of [-1, 1]) {
        ctx.fillStyle = y % 32 === 0 ? '#4d6a36' : '#3f5a2d';
        ctx.beginPath();
        ctx.moveTo(128, y);
        ctx.lineTo(128 + side * len, y - 24);
        ctx.lineTo(128 + side * len * 0.88, y - 14);
        ctx.lineTo(128, y + 6);
        ctx.closePath();
        ctx.fill();
      }
    }
    return canvas;
  };
  const palmFrondMap = track(configureTexture(buildPalmFrond(), { clamp: true, anisotropy: aniso }));

  // --- 18. Black & Yellow Pakistani Curb Stripe ---
  const buildCurb = () => {
    const { canvas, ctx } = makeCanvas(256, 64);
    ctx.fillStyle = '#d3b247';
    ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = '#252629';
    ctx.fillRect(128, 0, 128, 64);
    // subtle street grime
    const rng = createRng(1808);
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = `rgba(40,36,30,${(rng() * 0.16).toFixed(2)})`;
      ctx.fillRect(rng() * 256, rng() * 64, 3, 4);
    }
    return canvas;
  };
  const curbStripeMap = track(configureTexture(buildCurb(), { repeatX: 20, repeatY: 1, anisotropy: aniso }));

  // --- 19. Soft Contact Shadow Decal ---
  const buildContactShadow = () => {
    const size = 128;
    const { canvas, ctx } = makeCanvas(size, size);
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
    g.addColorStop(0, 'rgba(10,8,6,0.68)');
    g.addColorStop(0.5, 'rgba(10,8,6,0.28)');
    g.addColorStop(1, 'rgba(10,8,6,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    return canvas;
  };
  const contactShadowMap = track(configureTexture(buildContactShadow(), { clamp: true }));

  // --- 20. Soft Chai Steam Puff ---
  const buildSmokePuff = () => {
    const size = 128;
    const { canvas, ctx } = makeCanvas(size, size);
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 58);
    g.addColorStop(0, 'rgba(240,236,228,0.52)');
    g.addColorStop(0.5, 'rgba(240,236,228,0.18)');
    g.addColorStop(1, 'rgba(240,236,228,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    return canvas;
  };
  const smokePuffMap = track(configureTexture(buildSmokePuff(), { clamp: true }));

  // --- 21. Wrought-Iron Window Grille Alpha Texture ---
  const buildGrate = () => {
    const size = 128;
    const { canvas, ctx } = makeCanvas(size, size);
    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = '#2b2d30';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, size - 6, size - 6);
    for (let x = 26; x < size; x += 26) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, size);
      ctx.stroke();
    }
    ctx.lineWidth = 4;
    for (let y = 32; y < size; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
    return canvas;
  };
  const grateAlphaMap = track(configureTexture(buildGrate(), { clamp: true }));

  // --- 22. Pakistani License Plate ---
  const buildPlate = () => {
    const { canvas, ctx } = makeCanvas(256, 72);
    ctx.fillStyle = '#e8e6de';
    ctx.fillRect(0, 0, 256, 72);
    ctx.fillStyle = '#1b5e36';
    ctx.fillRect(0, 0, 256, 22);
    ctx.strokeStyle = '#222222';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 252, 68);
    ctx.fillStyle = '#f2f2ee';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PUNJAB', 128, 16);
    ctx.fillStyle = '#1a1c1f';
    ctx.font = 'bold 34px monospace';
    ctx.fillText('LEA · 4821', 128, 56);
    return canvas;
  };
  const licensePlateMap = track(configureTexture(buildPlate(), { clamp: true }));

  return {
    brickMap,
    brickBump,
    brickLightMap,
    plasterWarmMap,
    plasterCoolMap,
    plasterBump,
    mudMap,
    mudBump,
    dirtRoadMap,
    dirtRoadBump,
    brickPavingMap,
    brickPavingBump,
    asphaltMap,
    asphaltBump,
    sidewalkMap,
    sidewalkBump,
    grassFieldMap,
    wheatFieldMap,
    woodDoorMap,
    woodDoorBump,
    corrugatedMap,
    corrugatedBump,
    charpaiWeaveMap,
    cottonFabricBump,
    skinMap,
    hairMap,
    barkMap,
    barkBump,
    leafClusterMap,
    palmFrondMap,
    curbStripeMap,
    contactShadowMap,
    smokePuffMap,
    grateAlphaMap,
    licensePlateMap,
    dispose: () => {
      for (const tex of created) {
        tex.dispose();
      }
    },
  };
}

/**
 * Generates an authentic painted Pakistani shop signboard CanvasTexture.
 */
export function createSignboardTexture({
  title,
  urdu,
  subtitle,
  bgColor,
  textColor = '#f4efe2',
  accentColor = '#d2a246',
  borderColor = '#1e2024',
}: {
  title: string;
  urdu?: string;
  subtitle?: string;
  bgColor: string;
  textColor?: string;
  accentColor?: string;
  borderColor?: string;
}): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(512, 160);
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 512, 160);

  // Subtle top stripe
  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, 512, 14);
  ctx.fillRect(0, 146, 512, 14);

  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 18, 492, 124);

  ctx.textAlign = 'center';
  if (urdu) {
    ctx.fillStyle = textColor;
    ctx.font = 'bold 34px system-ui, "Noto Nastaliq Urdu", sans-serif';
    ctx.fillText(urdu, 256, 62);
    ctx.font = 'bold 30px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(title, 256, 102);
  } else {
    ctx.fillStyle = textColor;
    ctx.font = 'bold 38px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(title, 256, 78);
  }

  if (subtitle) {
    ctx.fillStyle = accentColor;
    ctx.font = '600 18px "DM Sans", system-ui, sans-serif';
    ctx.fillText(subtitle, 256, 130);
  }

  // Subtle outdoor dust weathering
  const rng = createRng(title.length * 73 + 17);
  for (let i = 0; i < 65; i++) {
    ctx.fillStyle = `rgba(180,158,128,${(rng() * 0.08).toFixed(3)})`;
    ctx.fillRect(rng() * 512, rng() * 160, 8 + rng() * 24, 4 + rng() * 14);
  }

  const tex = configureTexture(canvas, { clamp: true, anisotropy: 4 });
  return tex;
}

/**
 * Generates green Pakistani overhead road directional sign gantry texture.
 */
export function createHighwaySignTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(1024, 256);
  ctx.fillStyle = '#185437';
  ctx.fillRect(0, 0, 1024, 256);

  ctx.strokeStyle = '#eceee8';
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, 996, 228);

  ctx.strokeStyle = '#eceee8';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(512, 24);
  ctx.lineTo(512, 232);
  ctx.stroke();

  ctx.fillStyle = '#f2f4ef';
  ctx.textAlign = 'center';
  ctx.font = 'bold 42px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('← LIBERTY MARKET', 260, 96);
  ctx.font = '500 30px "DM Sans", system-ui, sans-serif';
  ctx.fillText('MAIN BOULEVARD · 0.4 KM', 260, 152);
  ctx.fillText('لبرٹی مارکیٹ', 260, 204);

  ctx.font = 'bold 42px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('MALL ROAD →', 760, 96);
  ctx.font = '500 30px "DM Sans", system-ui, sans-serif';
  ctx.fillText('AIRPORT · 14 KM', 760, 152);
  ctx.fillText('مال روڈ · ایئرپورٹ', 760, 204);

  return configureTexture(canvas, { clamp: true, anisotropy: 8 });
}

/**
 * Generates a realistic storefront display texture for urban commercial shops.
 */
export function createStorefrontTexture(seed: number, hue: string, label: string): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(512, 256);
  const rng = createRng(seed);

  // Warm shadowed interior backdrop
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#2c2722');
  g.addColorStop(0.55, '#3b332b');
  g.addColorStop(1, '#1d1916');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);

  // Illuminated ceiling strip inside shop
  ctx.fillStyle = 'rgba(255,232,190,0.65)';
  ctx.fillRect(42, 18, 180, 10);
  ctx.fillRect(290, 18, 180, 10);

  // Shelves filled with goods
  for (let sy = 76; sy <= 186; sy += 36) {
    ctx.fillStyle = '#5c4b39';
    ctx.fillRect(28, sy, 456, 6);
    for (let sx = 34; sx < 470; sx += 22) {
      if (rng() > 0.2) {
        const colors = ['#c4a472', '#a85745', '#4c7568', '#d2be96', hue, '#7c6552'];
        ctx.fillStyle = colors[Math.floor(rng() * colors.length)];
        const bh = 14 + rng() * 14;
        ctx.fillRect(sx, sy - bh, 12 + rng() * 7, bh);
      }
    }
  }

  // Subtle exterior window glass reflection diagonal
  const ref = ctx.createLinearGradient(0, 0, 512, 256);
  ref.addColorStop(0, 'rgba(180,206,228,0.16)');
  ref.addColorStop(0.45, 'rgba(255,255,255,0.03)');
  ref.addColorStop(0.65, 'rgba(180,206,228,0.14)');
  ref.addColorStop(1, 'rgba(0,0,0,0.12)');
  ctx.fillStyle = ref;
  ctx.fillRect(0, 0, 512, 256);

  // Aluminum glass mullions
  ctx.fillStyle = '#23262a';
  ctx.fillRect(0, 0, 14, 256);
  ctx.fillRect(166, 0, 10, 256);
  ctx.fillRect(336, 0, 10, 256);
  ctx.fillRect(498, 0, 14, 256);
  ctx.fillRect(0, 0, 512, 12);
  ctx.fillRect(0, 244, 512, 12);

  // Subtle frosted door decal text
  ctx.fillStyle = 'rgba(242,238,228,0.65)';
  ctx.font = '600 18px "DM Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, 256, 224);

  return configureTexture(canvas, { clamp: true, anisotropy: 4 });
}
