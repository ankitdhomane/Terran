import { useSyncExternalStore } from 'react';

/**
 * Game sounds, synthesized with the Web Audio API. There are no audio files to download or license:
 * every sound is a few oscillators and filtered noise, built when it plays.
 */
export type SoundName = 'dice' | 'collect' | 'build' | 'road' | 'yourTurn' | 'offer' | 'tradeDone' | 'raider' | 'win';

const KEY = 'terran.muted';
let muted = localStorage.getItem(KEY) === '1';
const listeners = new Set<() => void>();

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  localStorage.setItem(KEY, m ? '1' : '0');
  listeners.forEach((l) => l());
}
export function useMuted(): [boolean, (m: boolean) => void] {
  const m = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    isMuted,
  );
  return [m, setMuted];
}

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;

function audio() {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

// Browsers only allow sound after the player has touched the page, so wake the audio on the first tap.
if (typeof window !== 'undefined') {
  const unlock = () => {
    audio();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
}

/** A pitched note with a quick attack and exponential decay. */
function tone(c: AudioContext, at: number, freq: number, dur: number, vol: number, type: OscillatorType = 'sine', glideTo?: number) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, at + dur);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(master!);
  o.start(at);
  o.stop(at + dur + 0.02);
}

/** A burst of band-passed noise: clicks, clacks and swooshes. */
function noise(c: AudioContext, at: number, dur: number, vol: number, freq: number, q = 1, sweepTo?: number) {
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.setValueAtTime(freq, at);
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, at + dur);
  f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(f).connect(g).connect(master!);
  src.start(at, Math.random() * 0.3);
  src.stop(at + dur + 0.02);
}

/** A soft bell: a sine with a quieter overtone. */
const bell = (c: AudioContext, at: number, freq: number, dur = 0.5, vol = 0.25) => {
  tone(c, at, freq, dur, vol);
  tone(c, at, freq * 2.01, dur * 0.6, vol * 0.25);
};

const SOUNDS: Record<SoundName, (c: AudioContext, t: number) => void> = {
  dice: (c, t) => {
    // Two dice rattling, then settling: a handful of wooden clacks that get further apart.
    const hits = [0, 0.05, 0.09, 0.16, 0.22, 0.31, 0.43];
    hits.forEach((h, i) => {
      noise(c, t + h, 0.05, 0.5 - i * 0.05, 1800 + Math.random() * 1600, 4);
      tone(c, t + h, 500 + Math.random() * 300, 0.04, 0.08, 'triangle');
    });
  },
  collect: (c, t) => {
    bell(c, t, 1046.5, 0.18, 0.16);
    bell(c, t + 0.07, 1568, 0.25, 0.14);
  },
  build: (c, t) => {
    // A wooden piece set down on the board.
    tone(c, t, 220, 0.16, 0.4, 'triangle', 90);
    noise(c, t, 0.05, 0.35, 900, 2);
    tone(c, t + 0.09, 160, 0.1, 0.15, 'triangle', 80);
  },
  road: (c, t) => {
    tone(c, t, 320, 0.1, 0.3, 'triangle', 150);
    noise(c, t, 0.04, 0.25, 1400, 2);
  },
  yourTurn: (c, t) => {
    bell(c, t, 659.3, 0.6, 0.22);
    bell(c, t + 0.14, 987.8, 0.8, 0.2);
  },
  offer: (c, t) => {
    tone(c, t, 520, 0.12, 0.2, 'sine', 780);
    bell(c, t + 0.1, 880, 0.35, 0.15);
  },
  tradeDone: (c, t) => {
    noise(c, t, 0.28, 0.25, 600, 0.8, 4000);
    bell(c, t + 0.18, 784, 0.3, 0.17);
    bell(c, t + 0.28, 1174.7, 0.45, 0.16);
  },
  raider: (c, t) => {
    tone(c, t, 196, 0.5, 0.22, 'sawtooth', 98);
    tone(c, t, 233, 0.5, 0.12, 'square', 117);
    noise(c, t, 0.35, 0.15, 300, 1.5, 120);
  },
  win: (c, t) => {
    [523.3, 659.3, 784, 1046.5].forEach((f, i) => bell(c, t + i * 0.13, f, 0.5, 0.2));
    [523.3, 659.3, 784, 1046.5].forEach((f) => tone(c, t + 0.6, f, 1.2, 0.08, 'triangle'));
  },
};

export function play(name: SoundName) {
  if (muted) return;
  const c = audio();
  if (!c || c.state !== 'running' || !master) return;
  SOUNDS[name](c, c.currentTime + 0.01);
}
