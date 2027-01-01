/**
 * Zero-asset procedural Web Audio SFX & Vehicle Engine soundscape for offline mobile/desktop play.
 * Gives every vehicle its own distinct engine sound, plus subtle outdoor breeze, birdsong, and passing traffic hum.
 */
export type EngineVehicleKind = 'bike' | 'rickshaw' | 'tractor' | 'car' | 'bicycle';

export interface SoundFX {
  unlock: () => void;
  playCash: () => void;
  playHorn: (heavy?: boolean, volumeScale?: number) => void;
  playStep: () => void;
  playWater: () => void;
  playClick: () => void;
  playEat: () => void;
  setMuted: (muted: boolean) => void;
  updateEngine: (active: boolean, speedNorm: number, kind?: EngineVehicleKind) => void;
  updateAmbient: (env: 'village' | 'city', weather: 'clear' | 'breezy' | 'rain', elapsed: number) => void;
  updatePassingTraffic: (nearestDist: number) => void;
  dispose: () => void;
}

export function createSoundFX(): SoundFX {
  let ctx: AudioContext | null = null;
  let muted = false;

  // Player vehicle engine rig
  let engineOsc: OscillatorNode | null = null;
  let engineSubOsc: OscillatorNode | null = null;
  let engineFilter: BiquadFilterNode | null = null;
  let engineGain: GainNode | null = null;
  let engineLfo: OscillatorNode | null = null;
  let engineLfoGain: GainNode | null = null;
  let currentEngineKind: EngineVehicleKind = 'car';

  // Ambient outdoor breeze / city hum bed
  let ambientGain: GainNode | null = null;
  let ambientFilter: BiquadFilterNode | null = null;
  let ambientStarted = false;
  let nextBirdAt = 3.5;

  // Passing NPC traffic rumble
  let trafficOsc: OscillatorNode | null = null;
  let trafficGain: GainNode | null = null;

  const ensureCtx = (): AudioContext | null => {
    if (muted) return null;
    try {
      if (!ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        ctx = new AudioCtx();
      }
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      return ctx;
    } catch {
      return null;
    }
  };

  const ensureAmbient = (c: AudioContext) => {
    if (ambientStarted) return;
    ambientStarted = true;
    try {
      const len = c.sampleRate * 2;
      const buf = c.createBuffer(1, len, c.sampleRate);
      const data = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (last + 0.04 * white) / 1.04;
        last = data[i];
      }
      const src = c.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      ambientFilter = c.createBiquadFilter();
      ambientFilter.type = 'bandpass';
      ambientFilter.frequency.value = 320;
      ambientFilter.Q.value = 0.6;

      ambientGain = c.createGain();
      ambientGain.gain.value = 0.0001;

      src.connect(ambientFilter).connect(ambientGain).connect(c.destination);
      src.start();
    } catch {
      // ignore audio init error
    }
  };

  const ensureEngine = (c: AudioContext) => {
    if (engineOsc && engineGain && engineFilter && engineSubOsc && engineLfo && engineLfoGain) return;
    engineOsc = c.createOscillator();
    engineSubOsc = c.createOscillator();
    engineFilter = c.createBiquadFilter();
    engineGain = c.createGain();
    engineLfo = c.createOscillator();
    engineLfoGain = c.createGain();

    engineOsc.type = 'sawtooth';
    engineSubOsc.type = 'triangle';
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 260;
    engineFilter.Q.value = 1.6;
    engineGain.gain.value = 0.0001;

    engineLfo.type = 'sine';
    engineLfo.frequency.value = 12;
    engineLfoGain.gain.value = 0;

    engineLfo.connect(engineLfoGain);
    engineLfoGain.connect(engineGain.gain);

    engineOsc.connect(engineFilter);
    engineSubOsc.connect(engineFilter);
    engineFilter.connect(engineGain).connect(c.destination);

    engineOsc.start();
    engineSubOsc.start();
    engineLfo.start();
  };

  const ensureTraffic = (c: AudioContext) => {
    if (trafficOsc && trafficGain) return;
    trafficOsc = c.createOscillator();
    const filt = c.createBiquadFilter();
    trafficGain = c.createGain();
    trafficOsc.type = 'sawtooth';
    trafficOsc.frequency.value = 78;
    filt.type = 'lowpass';
    filt.frequency.value = 190;
    trafficGain.gain.value = 0.0001;
    trafficOsc.connect(filt).connect(trafficGain).connect(c.destination);
    trafficOsc.start();
  };

  const beep = (freq: number, endFreq: number, dur: number, vol: number, type: OscillatorType = 'sine') => {
    const c = ensureCtx();
    if (!c || c.state !== 'running') return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g).connect(c.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  };

  const silenceContinuous = () => {
    if (!ctx) return;
    const t = ctx.currentTime;
    engineGain?.gain.setTargetAtTime(0.0001, t, 0.06);
    ambientGain?.gain.setTargetAtTime(0.0001, t, 0.08);
    trafficGain?.gain.setTargetAtTime(0.0001, t, 0.08);
  };

  return {
    unlock: () => {
      const c = ensureCtx();
      if (c) ensureAmbient(c);
    },
    playCash: () => {
      beep(880, 1320, 0.09, 0.08, 'triangle');
      setTimeout(() => beep(1174, 1568, 0.14, 0.07, 'triangle'), 75);
    },
    playHorn: (heavy = false, volumeScale = 1) => {
      const f1 = heavy ? 190 : 410;
      const f2 = heavy ? 238 : 515;
      const vs = Math.max(0.05, Math.min(1, volumeScale));
      beep(f1, f1, 0.24, 0.085 * vs, 'sawtooth');
      beep(f2, f2, 0.24, 0.065 * vs, 'square');
    },
    playStep: () => {
      beep(145, 72, 0.045, 0.028, 'triangle');
    },
    playWater: () => {
      beep(520, 780, 0.12, 0.05, 'sine');
      setTimeout(() => beep(640, 920, 0.12, 0.04, 'sine'), 90);
    },
    playEat: () => {
      beep(340, 220, 0.08, 0.05, 'triangle');
      setTimeout(() => beep(460, 320, 0.1, 0.04, 'sine'), 95);
    },
    playClick: () => {
      beep(620, 480, 0.04, 0.035, 'triangle');
    },
    setMuted: (m: boolean) => {
      muted = m;
      if (m) silenceContinuous();
    },
    updateEngine: (active, speedNorm, kind = 'car') => {
      if (muted || !active || kind === 'bicycle') {
        if (engineGain && ctx) {
          engineGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.08);
          engineLfoGain?.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
        }
        return;
      }
      const c = ensureCtx();
      if (!c || c.state !== 'running') return;
      ensureEngine(c);
      if (!engineOsc || !engineSubOsc || !engineFilter || !engineGain || !engineLfo || !engineLfoGain) return;

      const s = Math.min(1.25, Math.abs(speedNorm));
      const t = c.currentTime;

      if (currentEngineKind !== kind) {
        currentEngineKind = kind;
        if (kind === 'bike') {
          engineOsc.type = 'sawtooth';
          engineSubOsc.type = 'square';
          engineFilter.type = 'bandpass';
          engineFilter.Q.value = 1.9;
        } else if (kind === 'rickshaw') {
          engineOsc.type = 'square';
          engineSubOsc.type = 'sawtooth';
          engineFilter.type = 'bandpass';
          engineFilter.Q.value = 2.4;
        } else if (kind === 'tractor') {
          engineOsc.type = 'sawtooth';
          engineSubOsc.type = 'triangle';
          engineFilter.type = 'lowpass';
          engineFilter.Q.value = 1.4;
        } else {
          engineOsc.type = 'sawtooth';
          engineSubOsc.type = 'triangle';
          engineFilter.type = 'lowpass';
          engineFilter.Q.value = 1.1;
        }
      }

      if (kind === 'bike') {
        // Crisp Pakistani 70cc/125cc exhaust note
        engineOsc.frequency.setTargetAtTime(84 + s * 138, t, 0.07);
        engineSubOsc.frequency.setTargetAtTime(42 + s * 69, t, 0.07);
        engineFilter.frequency.setTargetAtTime(420 + s * 560, t, 0.08);
        engineLfo.frequency.setTargetAtTime(17 + s * 22, t, 0.08);
        engineLfoGain.gain.setTargetAtTime(0.012 + s * 0.01, t, 0.08);
        engineGain.gain.setTargetAtTime(0.032 + s * 0.038, t, 0.08);
      } else if (kind === 'rickshaw') {
        // Classic buzzy 2-stroke putt-putt
        engineOsc.frequency.setTargetAtTime(68 + s * 105, t, 0.08);
        engineSubOsc.frequency.setTargetAtTime(136 + s * 210, t, 0.08);
        engineFilter.frequency.setTargetAtTime(280 + s * 320, t, 0.08);
        engineLfo.frequency.setTargetAtTime(13 + s * 19, t, 0.08);
        engineLfoGain.gain.setTargetAtTime(0.016, t, 0.08);
        engineGain.gain.setTargetAtTime(0.028 + s * 0.034, t, 0.08);
      } else if (kind === 'tractor') {
        // Deep heavy diesel chug-chug
        engineOsc.frequency.setTargetAtTime(36 + s * 38, t, 0.1);
        engineSubOsc.frequency.setTargetAtTime(72 + s * 76, t, 0.1);
        engineFilter.frequency.setTargetAtTime(160 + s * 180, t, 0.1);
        engineLfo.frequency.setTargetAtTime(5.5 + s * 7.5, t, 0.1);
        engineLfoGain.gain.setTargetAtTime(0.026, t, 0.1);
        engineGain.gain.setTargetAtTime(0.048 + s * 0.038, t, 0.1);
      } else {
        // Smooth warm 4-cylinder car/SUV purr
        engineOsc.frequency.setTargetAtTime(54 + s * 86, t, 0.08);
        engineSubOsc.frequency.setTargetAtTime(108 + s * 172, t, 0.08);
        engineFilter.frequency.setTargetAtTime(190 + s * 310, t, 0.08);
        engineLfo.frequency.setTargetAtTime(8 + s * 10, t, 0.08);
        engineLfoGain.gain.setTargetAtTime(0.005, t, 0.08);
        engineGain.gain.setTargetAtTime(0.03 + s * 0.036, t, 0.08);
      }
    },
    updateAmbient: (env, weather, elapsed) => {
      if (muted || !ctx || ctx.state !== 'running') return;
      ensureAmbient(ctx);
      if (ambientGain && ambientFilter) {
        const vol = weather === 'rain' ? 0.055 : weather === 'breezy' ? 0.026 : env === 'city' ? 0.018 : 0.014;
        const freq = weather === 'rain' ? 780 : env === 'city' ? 210 : 380;
        ambientGain.gain.setTargetAtTime(vol, ctx.currentTime, 0.4);
        ambientFilter.frequency.setTargetAtTime(freq, ctx.currentTime, 0.4);
      }
      // Subtle occasional birdsong chirp in Village so open countryside feels alive!
      if (env === 'village' && weather !== 'rain' && elapsed >= nextBirdAt) {
        nextBirdAt = elapsed + 5.5 + Math.random() * 6.5;
        const base = 2400 + Math.random() * 700;
        beep(base, base * 1.18, 0.07, 0.012, 'sine');
        setTimeout(() => beep(base * 1.12, base * 1.32, 0.08, 0.01, 'sine'), 110);
      }
    },
    updatePassingTraffic: (nearestDist) => {
      if (muted || !ctx || ctx.state !== 'running') return;
      ensureTraffic(ctx);
      if (!trafficOsc || !trafficGain) return;
      if (nearestDist > 22) {
        trafficGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.14);
        return;
      }
      const proximity = Math.max(0, 1 - nearestDist / 22);
      const t = ctx.currentTime;
      trafficOsc.frequency.setTargetAtTime(68 + proximity * 32, t, 0.12);
      trafficGain.gain.setTargetAtTime(proximity * proximity * 0.026, t, 0.1);
    },
    dispose: () => {
      try {
        engineOsc?.stop();
        engineSubOsc?.stop();
        engineLfo?.stop();
        trafficOsc?.stop();
        ctx?.close();
      } catch {
        // ignore
      }
      engineOsc = null;
      engineSubOsc = null;
      engineFilter = null;
      engineGain = null;
      engineLfo = null;
      engineLfoGain = null;
      ambientGain = null;
      ambientFilter = null;
      ambientStarted = false;
      trafficOsc = null;
      trafficGain = null;
      ctx = null;
    },
  };
}
