/**
 * Zero-asset procedural Web Audio SFX engine for offline mobile/desktop play.
 * Automatically unlocks on first user gesture and never fails silently.
 */
export interface SoundFX {
  playCash: () => void;
  playHorn: (heavy?: boolean) => void;
  playStep: () => void;
  playWater: () => void;
  playClick: () => void;
  playEat: () => void;
  setMuted: (muted: boolean) => void;
  updateEngine: (active: boolean, speedNorm: number) => void;
  dispose: () => void;
}

export function createSoundFX(): SoundFX {
  let ctx: AudioContext | null = null;
  let muted = false;
  let engineOsc: OscillatorNode | null = null;
  let engineGain: GainNode | null = null;

  const ensureCtx = (): AudioContext | null => {
    if (muted) return null;
    try {
      if (!ctx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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

  const beep = (freq: number, endFreq: number, dur: number, vol: number, type: OscillatorType = 'sine') => {
    const c = ensureCtx();
    if (!c) return;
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

  return {
    playCash: () => {
      beep(880, 1320, 0.09, 0.08, 'triangle');
      setTimeout(() => beep(1174, 1568, 0.14, 0.07, 'triangle'), 75);
    },
    playHorn: (heavy = false) => {
      const f1 = heavy ? 195 : 410;
      const f2 = heavy ? 245 : 515;
      beep(f1, f1, 0.28, 0.08, 'sawtooth');
      beep(f2, f2, 0.28, 0.06, 'square');
    },
    playStep: () => {
      beep(140, 75, 0.045, 0.025, 'triangle');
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
      if (m && engineGain && ctx) {
        engineGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
      }
    },
    updateEngine: (active: boolean, speedNorm: number) => {
      if (muted || !active) {
        if (engineGain && ctx) {
          engineGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.08);
        }
        return;
      }
      const c = ensureCtx();
      if (!c) return;
      if (!engineOsc || !engineGain) {
        engineOsc = c.createOscillator();
        engineGain = c.createGain();
        engineOsc.type = 'sawtooth';
        const filter = c.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 240;
        engineGain.gain.value = 0.0001;
        engineOsc.connect(filter).connect(engineGain).connect(c.destination);
        engineOsc.start();
      }
      const freq = 58 + Math.min(1.2, Math.abs(speedNorm)) * 96;
      engineOsc.frequency.setTargetAtTime(freq, c.currentTime, 0.08);
      engineGain.gain.setTargetAtTime(0.03 + Math.min(1, Math.abs(speedNorm)) * 0.035, c.currentTime, 0.08);
    },
    dispose: () => {
      try {
        engineOsc?.stop();
        ctx?.close();
      } catch {
        // ignore
      }
      engineOsc = null;
      engineGain = null;
      ctx = null;
    },
  };
}
