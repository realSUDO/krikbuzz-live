"use client";

/**
 * Restraint-first Web Audio API sound engine for Krikbuzz Live.
 * - Zero audio file downloads (0 KB added to Serwist precache, works 100% offline).
 * - Master DynamicsCompressorNode limiter + configurable GainNode for safe, crisp loudness.
 * - Unlocks reliably on user gestures and re-arms if the browser re-suspends the context.
 * - Schedules playback after async ctx.resume() when invoked from a cold/suspended state
 *   (bounded by RESUME_PLAY_WINDOW_MS so stale cues never burst out minutes later).
 * - Persists mute state (`krikbuzz_sound_muted`) and master volume (`krikbuzz_sound_volume`).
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

export type SoundCategory = "match" | "predictions" | "social" | "ui";

export type SoundMeta = {
  id: SoundEffect;
  label: string;
  category: SoundCategory;
  trigger: string;
  recommendation: "keep" | "subtle" | "optional";
  description: string;
  durationMs: number;
};

export const SOUND_CATALOG: readonly SoundMeta[] = [
  {
    id: "four",
    label: "Boundary (4)",
    category: "match",
    trigger: "Live delivery with 4 batter runs",
    recommendation: "keep",
    description: "Crisp willow crack followed by a warm rising fifth (D5 → A5).",
    durationMs: 420,
  },
  {
    id: "six",
    label: "Maximum (6)",
    category: "match",
    trigger: "Live delivery with 6 batter runs",
    recommendation: "keep",
    description: "Deep sweet-spot bat strike and soaring warm major triad (E5 → G#5 → B5).",
    durationMs: 600,
  },
  {
    id: "wicket",
    label: "Wicket",
    category: "match",
    trigger: "Live delivery with a dismissal",
    recommendation: "keep",
    description: "Ash stump thud followed by 5 dry hollow wooden bail clacks.",
    durationMs: 420,
  },
  {
    id: "over_complete",
    label: "Over Complete",
    category: "match",
    trigger: "6th legal ball (when not 4, 6, or W)",
    recommendation: "optional",
    description: "Dry muted keeper-glove catch thup + light toss pat (Web Audio).",
    durationMs: 280,
  },
  {
    id: "prediction_lock",
    label: "Prediction Locked",
    category: "predictions",
    trigger: "Successful POST /predictions submit",
    recommendation: "keep",
    description: "Tactile mechanical detent latch confirming the pick is locked in.",
    durationMs: 120,
  },
  {
    id: "prediction_exact",
    label: "Prediction Exact (+10)",
    category: "predictions",
    trigger: "Over settles with exact bucket match",
    recommendation: "keep",
    description: "Warm ascending felt-marimba triad (C5 → E5 → G5) with soft octave bloom.",
    durationMs: 520,
  },
  {
    id: "prediction_adjacent",
    label: "Prediction Adjacent (+3)",
    category: "predictions",
    trigger: "Over settles one bucket away",
    recommendation: "keep",
    description: "Calm two-note fourth chime (C5 → F5), softer than an exact hit.",
    durationMs: 360,
  },
  {
    id: "chat_send",
    label: "Chat Sent",
    category: "social",
    trigger: "Sending a live fan chat message",
    recommendation: "subtle",
    description: "Light airy bubble pop confirming your message left the composer.",
    durationMs: 110,
  },
  {
    id: "chat_rate_limit",
    label: "Rate Limit Hit",
    category: "social",
    trigger: "Exceeding 5 msgs / 10s or HTTP 429",
    recommendation: "subtle",
    description: "Muted wooden double-thud signaling a short cooldown.",
    durationMs: 220,
  },
  {
    id: "ask_reply",
    label: "Ask AI Reply",
    category: "social",
    trigger: "AI answer arrives in Ask the Match",
    recommendation: "keep",
    description: "Warm, velvety ascending triad bloom (D4 → A4 → E5) with soft felt attack.",
    durationMs: 460,
  },
  {
    id: "toggle_on",
    label: "Sound Enabled",
    category: "ui",
    trigger: "Unmuting the sound effects toggle",
    recommendation: "keep",
    description: "Single warm felt chime (C5) with soft fifth tail.",
    durationMs: 260,
  },
  {
    id: "theme_switch",
    label: "Theme Switch",
    category: "ui",
    trigger: "Toggling dark/light inside Profile menu",
    recommendation: "optional",
    description: "Soft tactile light-switch click. Consider silencing if you prefer quiet UI.",
    durationMs: 80,
  },
] as const;

export const SILENT_BY_DESIGN: ReadonlyArray<{ event: string; reason: string }> = [
  { event: "Dot balls, 1s, 2s, 3s", reason: "Avoids fatigue during a 240-ball T20." },
  { event: "Initial load & replay bursts", reason: "Prevents audio storms on refresh or reconnect." },
  { event: "Incoming fan chat messages", reason: "Keeps busy live chat from turning noisy." },
  { event: "Prediction miss (0 pts)", reason: "Never buzz or punish a missed call." },
  { event: "Tab & filter navigation", reason: "Visual StretchPill motion already gives feedback." },
  { event: "AI commentary arrival", reason: "Batched asynchronously after the ball event." },
];

export type SoundDiagnostics = {
  supported: boolean;
  state: AudioContextState | "uninitialized" | "unsupported";
  muted: boolean;
  volume: number;
  lastEffect: SoundEffect | null;
  lastPlayedAt: number | null;
  lastSkippedReason: string | null;
};

const MUTE_STORAGE_KEY = "krikbuzz_sound_muted";
const VOLUME_STORAGE_KEY = "krikbuzz_sound_volume";
const DEFAULT_MASTER_VOLUME = 0.85;
const PER_EFFECT_COOLDOWN_MS = 90;
const RESUME_PLAY_WINDOW_MS = 600;

let sharedCtx: AudioContext | null = null;
let masterGainNode: GainNode | null = null;
let limiterNode: DynamicsCompressorNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
const lastPlayedByEffect = new Map<SoundEffect, number>();
let listenersBound = false;
let cleanupUnlockListeners: (() => void) | null = null;
let stateListenerBound = false;
let diagnostics: Omit<SoundDiagnostics, "supported" | "state" | "muted" | "volume"> = {
  lastEffect: null,
  lastPlayedAt: null,
  lastSkippedReason: null,
};

const muteSubscribers = new Set<(muted: boolean) => void>();
const volumeSubscribers = new Set<(volume: number) => void>();
const diagnosticsSubscribers = new Set<() => void>();

function notifyDiagnostics() {
  for (const cb of diagnosticsSubscribers) {
    cb();
  }
}

function getAudioContextClass(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  const w = window as Window & {
    webkitAudioContext?: typeof AudioContext;
  };
  return window.AudioContext ?? w.webkitAudioContext ?? null;
}

function clampVolume(v: number): number {
  if (!Number.isFinite(v)) return DEFAULT_MASTER_VOLUME;
  return Math.max(0, Math.min(1, v));
}

export function isSoundMuted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function getSoundVolume(): number {
  if (typeof window === "undefined") return DEFAULT_MASTER_VOLUME;
  try {
    const raw = window.localStorage.getItem(VOLUME_STORAGE_KEY);
    if (raw === null) return DEFAULT_MASTER_VOLUME;
    return clampVolume(parseFloat(raw));
  } catch {
    return DEFAULT_MASTER_VOLUME;
  }
}

export function setSoundVolume(volume: number): void {
  const next = clampVolume(volume);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(VOLUME_STORAGE_KEY, next.toFixed(2));
    } catch {
      // Ignore storage errors
    }
  }
  if (sharedCtx && masterGainNode) {
    masterGainNode.gain.setTargetAtTime(next, sharedCtx.currentTime, 0.015);
  }
  for (const cb of volumeSubscribers) {
    cb(next);
  }
  notifyDiagnostics();
}

export function setSoundMuted(muted: boolean): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? "1" : "0");
    } catch {
      // Ignore storage errors
    }
  }
  for (const cb of muteSubscribers) {
    cb(muted);
  }
  if (!muted) {
    unlockSound();
    playSound("toggle_on", { ignoreMuteCheck: false, bypassCooldown: true });
  } else {
    notifyDiagnostics();
  }
}

export function toggleSoundMuted(): boolean {
  const next = !isSoundMuted();
  setSoundMuted(next);
  return next;
}

export function subscribeSoundMuted(cb: (muted: boolean) => void): () => void {
  muteSubscribers.add(cb);
  return () => {
    muteSubscribers.delete(cb);
  };
}

export function subscribeSoundVolume(cb: (volume: number) => void): () => void {
  volumeSubscribers.add(cb);
  return () => {
    volumeSubscribers.delete(cb);
  };
}

export function subscribeSoundDiagnostics(cb: () => void): () => void {
  diagnosticsSubscribers.add(cb);
  return () => {
    diagnosticsSubscribers.delete(cb);
  };
}

export function getSoundDiagnostics(): SoundDiagnostics {
  const supported = getAudioContextClass() !== null;
  const state = !supported
    ? "unsupported"
    : sharedCtx
      ? sharedCtx.state
      : "uninitialized";
  return {
    supported,
    state,
    muted: isSoundMuted(),
    volume: getSoundVolume(),
    ...diagnostics,
  };
}

function ensureMasterChain(ctx: AudioContext): AudioNode {
  if (!limiterNode || limiterNode.context !== ctx) {
    limiterNode = ctx.createDynamicsCompressor();
    limiterNode.threshold.setValueAtTime(-8, ctx.currentTime);
    limiterNode.knee.setValueAtTime(12, ctx.currentTime);
    limiterNode.ratio.setValueAtTime(6, ctx.currentTime);
    limiterNode.attack.setValueAtTime(0.003, ctx.currentTime);
    limiterNode.release.setValueAtTime(0.12, ctx.currentTime);
  }
  if (!masterGainNode || masterGainNode.context !== ctx) {
    masterGainNode = ctx.createGain();
    masterGainNode.gain.setValueAtTime(getSoundVolume(), ctx.currentTime);
    limiterNode.connect(masterGainNode);
    masterGainNode.connect(ctx.destination);
  }
  return limiterNode;
}

function getContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!sharedCtx) {
    const Ctor = getAudioContextClass();
    if (!Ctor) return null;
    try {
      sharedCtx = new Ctor();
      ensureMasterChain(sharedCtx);
    } catch {
      return null;
    }
  }
  if (sharedCtx && !stateListenerBound) {
    stateListenerBound = true;
    sharedCtx.addEventListener("statechange", () => {
      if (sharedCtx && sharedCtx.state !== "running") {
        // Re-arm gesture listeners if browser suspended/interrupted the context
        bindUnlockListeners();
      }
      notifyDiagnostics();
    });
  }
  return sharedCtx;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.35);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

/**
 * Plays a 1-sample silent buffer inside a user gesture to satisfy stricter
 * mobile Safari / WebView audio output unlock policies.
 */
function primeAudioOutput(ctx: AudioContext): void {
  try {
    const buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
  } catch {
    // Ignore priming failures
  }
}

function isContextPlayable(ctx: AudioContext): boolean {
  return ctx.state === "running";
}

function unbindUnlockListeners(): void {
  if (cleanupUnlockListeners) {
    cleanupUnlockListeners();
    cleanupUnlockListeners = null;
  }
  listenersBound = false;
}

function bindUnlockListeners(): void {
  if (typeof window === "undefined" || listenersBound) return;
  listenersBound = true;

  const events: ReadonlyArray<keyof WindowEventMap> = [
    "pointerdown",
    "touchend",
    "click",
    "keydown",
  ];

  const handleGesture = () => {
    const ctx = getContext();
    if (!ctx) return;

    primeAudioOutput(ctx);
    if (isContextPlayable(ctx)) {
      unbindUnlockListeners();
      notifyDiagnostics();
      return;
    }

    void ctx
      .resume()
      .then(() => {
        if (isContextPlayable(ctx)) {
          unbindUnlockListeners();
        }
        notifyDiagnostics();
      })
      .catch(() => {
        notifyDiagnostics();
      });
  };

  for (const eventName of events) {
    window.addEventListener(eventName, handleGesture, {
      capture: true,
      passive: true,
    });
  }

  const handleVisibility = () => {
    if (document.visibilityState === "visible" && sharedCtx && !isContextPlayable(sharedCtx)) {
      void sharedCtx.resume().catch(() => {});
    }
  };
  document.addEventListener("visibilitychange", handleVisibility);

  cleanupUnlockListeners = () => {
    for (const eventName of events) {
      window.removeEventListener(eventName, handleGesture, true);
    }
    document.removeEventListener("visibilitychange", handleVisibility);
  };
}

/**
 * Unlocks the Web Audio context on user interaction.
 * Resolves to true when the AudioContext reaches `running`.
 */
export function unlockSound(): Promise<boolean> {
  const ctx = getContext();
  if (!ctx) return Promise.resolve(false);
  primeAudioOutput(ctx);
  if (isContextPlayable(ctx)) {
    notifyDiagnostics();
    return Promise.resolve(true);
  }
  return ctx
    .resume()
    .then(() => {
      const running = isContextPlayable(ctx);
      if (running) unbindUnlockListeners();
      notifyDiagnostics();
      return running;
    })
    .catch(() => {
      notifyDiagnostics();
      return false;
    });
}

/**
 * Registers global gesture listeners so the user's first tap unlocks audio,
 * keeping them active until AudioContext is confirmed `running` and re-arming
 * automatically if the browser later suspends it.
 */
export function initSoundUnlockListeners(): () => void {
  if (typeof window === "undefined") return () => {};
  bindUnlockListeners();
  return () => {
    unbindUnlockListeners();
  };
}

/**
 * Warm melodic tone with soft harmonic overtone + gentle lowpass shaping.
 * Sounds like a felt marimba / soft broadcast chime instead of a harsh raw oscillator.
 */
function playWarmNote(
  ctx: AudioContext,
  dest: AudioNode,
  opts: {
    freq: number;
    endFreq?: number;
    startOffset?: number;
    duration: number;
    gain: number;
    attack?: number;
    harmonicRatio?: number;
    harmonicGain?: number;
    lowpass?: number;
    type?: OscillatorType;
  }
): void {
  const t0 = ctx.currentTime + (opts.startOffset ?? 0);
  const attack = opts.attack ?? 0.008;

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(opts.lowpass ?? 3600, t0);
  filter.Q.setValueAtTime(0.7, t0);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.linearRampToValueAtTime(opts.gain, t0 + attack);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.duration);

  const osc = ctx.createOscillator();
  osc.type = opts.type ?? "sine";
  osc.frequency.setValueAtTime(opts.freq, t0);
  if (opts.endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, opts.endFreq), t0 + opts.duration);
  }
  osc.connect(filter);

  let overtone: OscillatorNode | null = null;
  let overtoneGain: GainNode | null = null;
  if (opts.harmonicRatio && (opts.harmonicGain ?? 0) > 0) {
    overtone = ctx.createOscillator();
    overtone.type = "sine";
    overtone.frequency.setValueAtTime(opts.freq * opts.harmonicRatio, t0);
    if (opts.endFreq !== undefined) {
      overtone.frequency.exponentialRampToValueAtTime(
        Math.max(24, opts.endFreq * opts.harmonicRatio),
        t0 + opts.duration
      );
    }
    overtoneGain = ctx.createGain();
    const hDur = Math.max(0.04, opts.duration * 0.55);
    overtoneGain.gain.setValueAtTime(0.0001, t0);
    overtoneGain.gain.linearRampToValueAtTime(opts.harmonicGain!, t0 + attack);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0001, t0 + hDur);
    overtone.connect(overtoneGain);
    overtoneGain.connect(filter);
  }

  filter.connect(env);
  env.connect(dest);

  osc.start(t0);
  osc.stop(t0 + opts.duration + 0.03);
  if (overtone) {
    overtone.start(t0);
    overtone.stop(t0 + opts.duration + 0.03);
  }
}

function playFilteredNoise(
  ctx: AudioContext,
  dest: AudioNode,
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
  amp.gain.linearRampToValueAtTime(opts.gain, t0 + 0.003);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.duration);

  source.connect(filter);
  filter.connect(amp);
  amp.connect(dest);
  source.start(t0);
  source.stop(t0 + opts.duration + 0.025);
}

/**
 * Woody strike combining a damped resonant body with a tight noise crack
 * (used for willow bat knocks, stumps, bails, and rosewood blocks).
 */
function playWoodKnock(
  ctx: AudioContext,
  dest: AudioNode,
  opts: {
    freq: number;
    endFreq: number;
    startOffset?: number;
    duration: number;
    gain: number;
    noiseFreq?: number;
    noiseQ?: number;
    noiseGain?: number;
  }
): void {
  const offset = opts.startOffset ?? 0;
  playWarmNote(ctx, dest, {
    freq: opts.freq,
    endFreq: opts.endFreq,
    startOffset: offset,
    duration: opts.duration,
    gain: opts.gain,
    attack: 0.003,
    harmonicRatio: 2.38,
    harmonicGain: opts.gain * 0.28,
    lowpass: 2400,
    type: "sine",
  });
  if (opts.noiseFreq && opts.noiseGain) {
    playFilteredNoise(ctx, dest, {
      centerFreq: opts.noiseFreq,
      q: opts.noiseQ ?? 2.6,
      startOffset: offset,
      duration: Math.min(0.065, opts.duration * 0.75),
      gain: opts.noiseGain,
    });
  }
}

/**
 * English willow bat-on-leather-ball strike:
 * 1. Crisp leather impulse crack (2.4–3.1 kHz)
 * 2. Hollow willow sweet-spot ping (680–860 Hz)
 * 3. Warm low-mid wood body thump (175–240 Hz)
 */
function playBatCrack(
  ctx: AudioContext,
  dest: AudioNode,
  opts: { power: "four" | "six" }
): void {
  const isSix = opts.power === "six";
  const t0 = ctx.currentTime;
  const jitter = 0.96 + Math.random() * 0.08;

  // 1. Sharp leather crack transient
  playFilteredNoise(ctx, dest, {
    centerFreq: (isSix ? 2900 : 2550) * jitter,
    q: isSix ? 2.4 : 3.0,
    duration: isSix ? 0.032 : 0.026,
    gain: isSix ? 0.56 : 0.44,
  });

  // 2. Secondary crisp willow slap
  playFilteredNoise(ctx, dest, {
    centerFreq: (isSix ? 1380 : 1580) * jitter,
    q: 1.9,
    startOffset: 0.002,
    duration: isSix ? 0.055 : 0.044,
    gain: isSix ? 0.42 : 0.34,
  });

  // 3. Sweet-spot hollow ping (the iconic "TOC" of a middled shot)
  const pingOsc = ctx.createOscillator();
  pingOsc.type = "triangle";
  pingOsc.frequency.setValueAtTime((isSix ? 720 : 840) * jitter, t0);
  pingOsc.frequency.exponentialRampToValueAtTime(
    (isSix ? 310 : 410) * jitter,
    t0 + (isSix ? 0.055 : 0.042)
  );
  const pingFilter = ctx.createBiquadFilter();
  pingFilter.type = "bandpass";
  pingFilter.frequency.setValueAtTime(isSix ? 820 : 960, t0);
  pingFilter.Q.setValueAtTime(2.6, t0);
  const pingEnv = ctx.createGain();
  pingEnv.gain.setValueAtTime(0.0001, t0);
  pingEnv.gain.linearRampToValueAtTime(isSix ? 0.46 : 0.36, t0 + 0.002);
  pingEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + (isSix ? 0.075 : 0.055));
  pingOsc.connect(pingFilter);
  pingFilter.connect(pingEnv);
  pingEnv.connect(dest);
  pingOsc.start(t0);
  pingOsc.stop(t0 + 0.09);

  // 4. Low-mid willow body punch
  const bodyOsc = ctx.createOscillator();
  bodyOsc.type = "sine";
  bodyOsc.frequency.setValueAtTime(isSix ? 195 : 235, t0);
  bodyOsc.frequency.exponentialRampToValueAtTime(
    isSix ? 64 : 108,
    t0 + (isSix ? 0.13 : 0.085)
  );
  const bodyEnv = ctx.createGain();
  bodyEnv.gain.setValueAtTime(0.0001, t0);
  bodyEnv.gain.linearRampToValueAtTime(isSix ? 0.44 : 0.28, t0 + 0.003);
  bodyEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + (isSix ? 0.15 : 0.1));
  bodyOsc.connect(bodyEnv);
  bodyEnv.connect(dest);
  bodyOsc.start(t0);
  bodyOsc.stop(t0 + 0.17);
}

/**
 * Hollow cylindrical ash bail clack (inharmonic wooden rod partials + tight crack).
 */
function playBailClack(
  ctx: AudioContext,
  dest: AudioNode,
  opts: { freq: number; startOffset: number; duration: number; gain: number }
): void {
  const t0 = ctx.currentTime + opts.startOffset;
  const f1 = opts.freq;
  const f2 = opts.freq * 1.47; // Characteristic hollow wood-cylinder ratio

  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  osc1.type = "triangle";
  osc2.type = "sine";
  osc1.frequency.setValueAtTime(f1, t0);
  osc1.frequency.exponentialRampToValueAtTime(f1 * 0.72, t0 + opts.duration);
  osc2.frequency.setValueAtTime(f2, t0);
  osc2.frequency.exponentialRampToValueAtTime(f2 * 0.78, t0 + opts.duration * 0.7);

  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(f1 * 1.15, t0);
  filter.Q.setValueAtTime(3.2, t0);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.linearRampToValueAtTime(opts.gain, t0 + 0.002);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.duration);

  const overGain = ctx.createGain();
  overGain.gain.setValueAtTime(0.45, t0);

  osc1.connect(filter);
  osc2.connect(overGain);
  overGain.connect(filter);
  filter.connect(env);
  env.connect(dest);

  osc1.start(t0);
  osc2.start(t0);
  osc1.stop(t0 + opts.duration + 0.02);
  osc2.stop(t0 + opts.duration + 0.02);

  playFilteredNoise(ctx, dest, {
    centerFreq: f1 * 1.45,
    q: 4.5,
    startOffset: opts.startOffset,
    duration: Math.min(0.028, opts.duration * 0.65),
    gain: opts.gain * 0.75,
  });
}

/**
 * Soft padded leather catch in wicketkeeper's gloves (used for subtle Over Complete).
 */
function playGloveThup(
  ctx: AudioContext,
  dest: AudioNode,
  opts: { startOffset?: number; freq: number; endFreq: number; gain: number; duration: number }
): void {
  const offset = opts.startOffset ?? 0;
  const t0 = ctx.currentTime + offset;
  const osc = ctx.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(opts.freq, t0);
  osc.frequency.exponentialRampToValueAtTime(opts.endFreq, t0 + opts.duration);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.linearRampToValueAtTime(opts.gain, t0 + 0.004);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.duration);

  osc.connect(env);
  env.connect(dest);
  osc.start(t0);
  osc.stop(t0 + opts.duration + 0.02);

  // Soft muffled leather slap
  playFilteredNoise(ctx, dest, {
    centerFreq: 680,
    q: 1.4,
    startOffset: offset,
    duration: opts.duration * 0.65,
    gain: opts.gain * 0.55,
    filterType: "lowpass",
  });
}

function renderEffect(ctx: AudioContext, effect: SoundEffect): void {
  const dest = ensureMasterChain(ctx);

  switch (effect) {
    case "four": {
      // Crisp willow crack + warm rising fifth (D5 -> A5)
      playBatCrack(ctx, dest, { power: "four" });
      playWarmNote(ctx, dest, {
        freq: 587.33,
        startOffset: 0.045,
        duration: 0.22,
        gain: 0.22,
        harmonicRatio: 2,
        harmonicGain: 0.055,
        lowpass: 3400,
      });
      playWarmNote(ctx, dest, {
        freq: 880,
        startOffset: 0.125,
        duration: 0.28,
        gain: 0.19,
        harmonicRatio: 2,
        harmonicGain: 0.04,
        lowpass: 3800,
      });
      break;
    }
    case "six": {
      // Deep sweet-spot bat strike + soaring warm major triad (E5 -> G#5 -> B5)
      playBatCrack(ctx, dest, { power: "six" });
      playWarmNote(ctx, dest, {
        freq: 659.25,
        startOffset: 0.045,
        duration: 0.28,
        gain: 0.21,
        harmonicRatio: 2,
        harmonicGain: 0.055,
        lowpass: 3600,
      });
      playWarmNote(ctx, dest, {
        freq: 830.61,
        startOffset: 0.12,
        duration: 0.32,
        gain: 0.2,
        harmonicRatio: 2,
        harmonicGain: 0.045,
        lowpass: 3800,
      });
      playWarmNote(ctx, dest, {
        freq: 987.77,
        startOffset: 0.195,
        duration: 0.4,
        gain: 0.22,
        harmonicRatio: 2,
        harmonicGain: 0.05,
        lowpass: 4200,
      });
      break;
    }
    case "wicket": {
      // Ash stump thud + 5 dry hollow wooden bail clacks
      const j = 0.95 + Math.random() * 0.1;
      playWoodKnock(ctx, dest, {
        freq: 290 * j,
        endFreq: 95 * j,
        duration: 0.1,
        gain: 0.38,
        noiseFreq: 1520 * j,
        noiseQ: 2.2,
        noiseGain: 0.34,
      });
      playBailClack(ctx, dest, { freq: 1120 * j, startOffset: 0.042, duration: 0.065, gain: 0.34 });
      playBailClack(ctx, dest, { freq: 1490 * j, startOffset: 0.095, duration: 0.055, gain: 0.28 });
      playBailClack(ctx, dest, { freq: 890 * j, startOffset: 0.148, duration: 0.07, gain: 0.26 });
      playBailClack(ctx, dest, { freq: 1680 * j, startOffset: 0.212, duration: 0.048, gain: 0.2 });
      playBailClack(ctx, dest, { freq: 1030 * j, startOffset: 0.278, duration: 0.055, gain: 0.15 });
      break;
    }
    case "over_complete": {
      // Classic keeper padded-glove catch "thup" + light toss pat
      playGloveThup(ctx, dest, {
        freq: 195,
        endFreq: 88,
        gain: 0.24,
        duration: 0.095,
      });
      playGloveThup(ctx, dest, {
        startOffset: 0.155,
        freq: 235,
        endFreq: 130,
        gain: 0.14,
        duration: 0.075,
      });
      break;
    }
    case "prediction_lock": {
      // Crisp tactile latch detent
      playWoodKnock(ctx, dest, {
        freq: 410,
        endFreq: 590,
        duration: 0.075,
        gain: 0.18,
        noiseFreq: 2600,
        noiseQ: 3.8,
        noiseGain: 0.08,
      });
      break;
    }
    case "prediction_exact": {
      // Warm felt-marimba ascending triad (C5 -> E5 -> G5) + subtle C6 bloom
      playWarmNote(ctx, dest, {
        freq: 523.25,
        duration: 0.22,
        gain: 0.2,
        harmonicRatio: 2,
        harmonicGain: 0.05,
        lowpass: 3200,
      });
      playWarmNote(ctx, dest, {
        freq: 659.25,
        startOffset: 0.08,
        duration: 0.25,
        gain: 0.21,
        harmonicRatio: 2,
        harmonicGain: 0.05,
        lowpass: 3400,
      });
      playWarmNote(ctx, dest, {
        freq: 783.99,
        startOffset: 0.16,
        duration: 0.34,
        gain: 0.22,
        harmonicRatio: 2,
        harmonicGain: 0.045,
        lowpass: 3800,
      });
      playWarmNote(ctx, dest, {
        freq: 1046.5,
        startOffset: 0.22,
        duration: 0.3,
        gain: 0.09,
        lowpass: 4200,
      });
      break;
    }
    case "prediction_adjacent": {
      // Gentle encouraging fourth (C5 -> F5)
      playWarmNote(ctx, dest, {
        freq: 523.25,
        duration: 0.2,
        gain: 0.17,
        harmonicRatio: 2,
        harmonicGain: 0.035,
        lowpass: 2800,
      });
      playWarmNote(ctx, dest, {
        freq: 698.46,
        startOffset: 0.09,
        duration: 0.26,
        gain: 0.16,
        harmonicRatio: 2,
        harmonicGain: 0.03,
        lowpass: 3000,
      });
      break;
    }
    case "chat_send": {
      // Crisp, whisper-soft airy bubble pop
      playWarmNote(ctx, dest, {
        freq: 330,
        endFreq: 560,
        duration: 0.09,
        gain: 0.15,
        attack: 0.005,
        harmonicRatio: 2,
        harmonicGain: 0.03,
        lowpass: 2600,
      });
      break;
    }
    case "chat_rate_limit": {
      // Muted wooden double-thud (warm upper harmonic keeps it audible on small speakers)
      playWoodKnock(ctx, dest, {
        freq: 235,
        endFreq: 165,
        duration: 0.085,
        gain: 0.18,
        noiseFreq: 950,
        noiseQ: 2.5,
        noiseGain: 0.06,
      });
      playWoodKnock(ctx, dest, {
        freq: 205,
        endFreq: 145,
        startOffset: 0.095,
        duration: 0.1,
        gain: 0.16,
        noiseFreq: 850,
        noiseQ: 2.5,
        noiseGain: 0.05,
      });
      break;
    }
    case "ask_reply": {
      // Warm, velvety AI bloom (D4 -> A4 -> E5) — calm, modern, non-harsh
      playWarmNote(ctx, dest, {
        freq: 293.66,
        duration: 0.28,
        gain: 0.16,
        attack: 0.016,
        harmonicRatio: 2,
        harmonicGain: 0.028,
        lowpass: 1900,
      });
      playWarmNote(ctx, dest, {
        freq: 440,
        startOffset: 0.075,
        duration: 0.32,
        gain: 0.15,
        attack: 0.018,
        harmonicRatio: 2,
        harmonicGain: 0.024,
        lowpass: 2200,
      });
      playWarmNote(ctx, dest, {
        freq: 659.25,
        startOffset: 0.15,
        duration: 0.34,
        gain: 0.11,
        attack: 0.02,
        harmonicRatio: 2,
        harmonicGain: 0.018,
        lowpass: 2500,
      });
      break;
    }
    case "toggle_on": {
      // Warm single felt chime with gentle fifth shimmer
      playWarmNote(ctx, dest, {
        freq: 523.25,
        duration: 0.22,
        gain: 0.18,
        harmonicRatio: 2,
        harmonicGain: 0.04,
        lowpass: 3200,
      });
      playWarmNote(ctx, dest, {
        freq: 783.99,
        startOffset: 0.045,
        duration: 0.2,
        gain: 0.075,
        lowpass: 3400,
      });
      break;
    }
    case "theme_switch": {
      // Soft tactile micro-switch click
      playWarmNote(ctx, dest, {
        freq: 540,
        endFreq: 290,
        duration: 0.055,
        gain: 0.11,
        attack: 0.003,
        lowpass: 1800,
      });
      break;
    }
  }
}

export function playSound(
  effect: SoundEffect,
  options?: { ignoreMuteCheck?: boolean; bypassCooldown?: boolean }
): void {
  if (typeof window === "undefined") return;
  if (!options?.ignoreMuteCheck && isSoundMuted()) {
    diagnostics = {
      lastEffect: effect,
      lastPlayedAt: diagnostics.lastPlayedAt,
      lastSkippedReason: "muted",
    };
    notifyDiagnostics();
    return;
  }

  const now = performance.now();
  const prevAt = lastPlayedByEffect.get(effect) ?? 0;
  if (!options?.bypassCooldown && now - prevAt < PER_EFFECT_COOLDOWN_MS) {
    diagnostics = {
      lastEffect: effect,
      lastPlayedAt: diagnostics.lastPlayedAt,
      lastSkippedReason: "cooldown",
    };
    notifyDiagnostics();
    return;
  }

  const ctx = getContext();
  if (!ctx) {
    diagnostics = {
      lastEffect: effect,
      lastPlayedAt: diagnostics.lastPlayedAt,
      lastSkippedReason: "no_audio_context",
    };
    notifyDiagnostics();
    return;
  }

  const trigger = () => {
    try {
      renderEffect(ctx, effect);
      lastPlayedByEffect.set(effect, performance.now());
      diagnostics = {
        lastEffect: effect,
        lastPlayedAt: Date.now(),
        lastSkippedReason: null,
      };
      notifyDiagnostics();
    } catch {
      diagnostics = {
        lastEffect: effect,
        lastPlayedAt: diagnostics.lastPlayedAt,
        lastSkippedReason: "render_error",
      };
      notifyDiagnostics();
    }
  };

  if (isContextPlayable(ctx)) {
    trigger();
    return;
  }

  // Context is suspended or interrupted — attempt resume and play immediately once ready
  // (bounded so a blocked autoplay never fires stale cues minutes later).
  const requestedAt = performance.now();
  diagnostics = {
    lastEffect: effect,
    lastPlayedAt: diagnostics.lastPlayedAt,
    lastSkippedReason: `resuming (${ctx.state})`,
  };
  notifyDiagnostics();

  primeAudioOutput(ctx);
  void ctx
    .resume()
    .then(() => {
      if (!isContextPlayable(ctx)) {
        diagnostics = {
          lastEffect: effect,
          lastPlayedAt: diagnostics.lastPlayedAt,
          lastSkippedReason: `blocked (${ctx.state})`,
        };
        notifyDiagnostics();
        return;
      }
      if (performance.now() - requestedAt <= RESUME_PLAY_WINDOW_MS) {
        unbindUnlockListeners();
        trigger();
      } else {
        diagnostics = {
          lastEffect: effect,
          lastPlayedAt: diagnostics.lastPlayedAt,
          lastSkippedReason: "resume_timeout",
        };
        notifyDiagnostics();
      }
    })
    .catch(() => {
      diagnostics = {
        lastEffect: effect,
        lastPlayedAt: diagnostics.lastPlayedAt,
        lastSkippedReason: "resume_rejected",
      };
      notifyDiagnostics();
    });
}
