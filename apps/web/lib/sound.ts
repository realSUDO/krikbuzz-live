"use client";

/**
 * Restraint-first Web Audio API sound engine for Krikbuzz Live.
 * - Zero audio file downloads (0 KB added to Serwist precache, works 100% offline).
 * - Unlocks cleanly on the user's first pointer/keyboard gesture.
 * - Persists explicit mute state in localStorage (`krikbuzz_sound_muted`).
 */

export type SoundEffect =
  | "four"
  | "six"
  | "wicket"
  | "over_complete"
  | "prediction_lock"
  | "prediction_exact"
  | "prediction_adjacent"
  | "chat_send"
  | "chat_rate_limit"
  | "ask_reply"
  | "theme_switch"
  | "toggle_on";

const STORAGE_KEY = "krikbuzz_sound_muted";
const MIN_GAP_MS = 90;

let sharedCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
let lastPlayedAt = 0;
let listenersBound = false;
const subscribers = new Set<(muted: boolean) => void>();

function getAudioContextClass(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  const w = window as Window & {
    webkitAudioContext?: typeof AudioContext;
  };
  return window.AudioContext ?? w.webkitAudioContext ?? null;
}

export function isSoundMuted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setSoundMuted(muted: boolean): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, muted ? "1" : "0");
    } catch {
      // Ignore storage errors
    }
  }
  for (const cb of subscribers) {
    cb(muted);
  }
  if (!muted) {
    unlockSound();
    playSound("toggle_on", { ignoreMuteCheck: false });
  }
}

export function toggleSoundMuted(): boolean {
  const next = !isSoundMuted();
  setSoundMuted(next);
  return next;
}

export function subscribeSoundMuted(cb: (muted: boolean) => void): () => void {
  subscribers.add(cb);
  return () => {
    subscribers.delete(cb);
  };
}

function getContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!sharedCtx) {
    const Ctor = getAudioContextClass();
    if (!Ctor) return null;
    try {
      sharedCtx = new Ctor();
    } catch {
      return null;
    }
  }
  return sharedCtx;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.25);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

/**
 * Unlocks the Web Audio context on the user's first interaction.
 * Never throws or logs warnings if blocked by browser policy.
 */
export function unlockSound(): void {
  const ctx = getContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    void ctx.resume().catch(() => {});
  }
}

/**
 * Registers one-time global gesture listeners so the user's very first tap
 * enables audio playback seamlessly across the session.
 */
export function initSoundUnlockListeners(): () => void {
  if (typeof window === "undefined" || listenersBound) {
    return () => {};
  }
  listenersBound = true;

  const handleFirstGesture = () => {
    unlockSound();
    window.removeEventListener("pointerdown", handleFirstGesture, true);
    window.removeEventListener("keydown", handleFirstGesture, true);
    listenersBound = false;
  };

  window.addEventListener("pointerdown", handleFirstGesture, {
    capture: true,
    passive: true,
  });
  window.addEventListener("keydown", handleFirstGesture, {
    capture: true,
    passive: true,
  });

  return () => {
    window.removeEventListener("pointerdown", handleFirstGesture, true);
    window.removeEventListener("keydown", handleFirstGesture, true);
    listenersBound = false;
  };
}

function playTone(
  ctx: AudioContext,
  opts: {
    freq: number;
    endFreq?: number;
    type?: OscillatorType;
    startOffset?: number;
    duration: number;
    gain: number;
  }
): void {
  const t0 = ctx.currentTime + (opts.startOffset ?? 0);
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = opts.type ?? "sine";
  osc.frequency.setValueAtTime(opts.freq, t0);
  if (opts.endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(24, opts.endFreq),
      t0 + opts.duration
    );
  }
  amp.gain.setValueAtTime(0.0001, t0);
  amp.gain.linearRampToValueAtTime(opts.gain, t0 + 0.008);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.duration);
  osc.connect(amp);
  amp.connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + opts.duration + 0.02);
}

function playFilteredNoise(
  ctx: AudioContext,
  opts: {
    centerFreq: number;
    q?: number;
    startOffset?: number;
    duration: number;
    gain: number;
    filterType?: BiquadFilterType;
  }
): void {
  const t0 = ctx.currentTime + (opts.startOffset ?? 0);
  const source = ctx.createBufferSource();
  source.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = opts.filterType ?? "bandpass";
  filter.frequency.setValueAtTime(opts.centerFreq, t0);
  filter.Q.setValueAtTime(opts.q ?? 2.2, t0);

  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, t0);
  amp.gain.linearRampToValueAtTime(opts.gain, t0 + 0.004);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.duration);

  source.connect(filter);
  filter.connect(amp);
  amp.connect(ctx.destination);
  source.start(t0);
  source.stop(t0 + opts.duration + 0.02);
}

export function playSound(
  effect: SoundEffect,
  options?: { ignoreMuteCheck?: boolean }
): void {
  if (typeof window === "undefined") return;
  if (!options?.ignoreMuteCheck && isSoundMuted()) return;

  const now = performance.now();
  if (now - lastPlayedAt < MIN_GAP_MS && effect !== "toggle_on") {
    return;
  }

  const ctx = getContext();
  if (!ctx || ctx.state !== "running") return;
  lastPlayedAt = now;

  try {
    switch (effect) {
      case "four": {
        // Snappy willow knock + bright rising fifth
        playFilteredNoise(ctx, { centerFreq: 1650, q: 2.8, duration: 0.06, gain: 0.16 });
        playTone(ctx, { freq: 587.3, type: "triangle", duration: 0.16, gain: 0.075 });
        playTone(ctx, { freq: 880, type: "sine", startOffset: 0.065, duration: 0.2, gain: 0.06 });
        break;
      }
      case "six": {
        // Deeper bat crack + warm body thump + soaring uplifting fifth
        playFilteredNoise(ctx, { centerFreq: 1950, q: 2.4, duration: 0.075, gain: 0.2 });
        playTone(ctx, { freq: 145, endFreq: 62, type: "sine", duration: 0.12, gain: 0.12 });
        playTone(ctx, { freq: 659.25, type: "triangle", startOffset: 0.04, duration: 0.24, gain: 0.075 });
        playTone(ctx, { freq: 987.77, type: "sine", startOffset: 0.11, duration: 0.3, gain: 0.07 });
        break;
      }
      case "wicket": {
        // Subtle woody timber rattle (3 quick staggered knocks) + descending thud
        playFilteredNoise(ctx, { centerFreq: 1150, q: 1.8, duration: 0.08, gain: 0.16 });
        playTone(ctx, { freq: 290, endFreq: 140, type: "triangle", duration: 0.07, gain: 0.11 });
        playTone(ctx, { freq: 215, endFreq: 105, type: "triangle", startOffset: 0.055, duration: 0.085, gain: 0.1 });
        playTone(ctx, { freq: 330, endFreq: 155, type: "triangle", startOffset: 0.11, duration: 0.07, gain: 0.085 });
        playTone(ctx, { freq: 132, endFreq: 48, type: "sine", startOffset: 0.02, duration: 0.24, gain: 0.12 });
        break;
      }
      case "over_complete": {
        // Gentle woodblock double-tap
        playTone(ctx, { freq: 520, endFreq: 420, type: "triangle", duration: 0.06, gain: 0.04 });
        playTone(ctx, { freq: 440, endFreq: 360, type: "triangle", startOffset: 0.08, duration: 0.07, gain: 0.036 });
        break;
      }
      case "prediction_lock": {
        // Crisp mechanical latch click
        playTone(ctx, { freq: 420, endFreq: 640, type: "triangle", duration: 0.06, gain: 0.06 });
        break;
      }
      case "prediction_exact": {
        // Bright 3-note ascending marimba chord
        playTone(ctx, { freq: 523.25, type: "sine", duration: 0.18, gain: 0.065 });
        playTone(ctx, { freq: 659.25, type: "sine", startOffset: 0.075, duration: 0.2, gain: 0.065 });
        playTone(ctx, { freq: 783.99, type: "triangle", startOffset: 0.15, duration: 0.26, gain: 0.06 });
        break;
      }
      case "prediction_adjacent": {
        // Gentle 2-note soft chime
        playTone(ctx, { freq: 523.25, type: "sine", duration: 0.17, gain: 0.055 });
        playTone(ctx, { freq: 698.46, type: "sine", startOffset: 0.08, duration: 0.21, gain: 0.05 });
        break;
      }
      case "chat_send": {
        // Whisper-soft air-bubble pop
        playTone(ctx, { freq: 260, endFreq: 470, type: "sine", duration: 0.065, gain: 0.045 });
        break;
      }
      case "chat_rate_limit": {
        // Muted low wooden double-thud
        playTone(ctx, { freq: 168, endFreq: 120, type: "triangle", duration: 0.06, gain: 0.055 });
        playTone(ctx, { freq: 152, endFreq: 108, type: "triangle", startOffset: 0.08, duration: 0.07, gain: 0.05 });
        break;
      }
      case "ask_reply": {
        // Soft crystalline two-tone sparkle chime
        playTone(ctx, { freq: 660, type: "sine", duration: 0.15, gain: 0.045 });
        playTone(ctx, { freq: 880, type: "sine", startOffset: 0.07, duration: 0.19, gain: 0.04 });
        break;
      }
      case "theme_switch": {
        playTone(ctx, { freq: 480, endFreq: 250, type: "sine", duration: 0.04, gain: 0.032 });
        break;
      }
      case "toggle_on": {
        playTone(ctx, { freq: 523.25, type: "sine", duration: 0.14, gain: 0.055 });
        break;
      }
    }
  } catch {
    // Never disrupt live UI for audio glitches
  }
}
