import { useSyncExternalStore } from 'react';

/**
 * Game sounds, synthesized with the Web Audio API. There are no audio files to download or license:
 * every sound is built from oscillators and filtered noise when it plays, then sent through a light
 * room echo and a compressor so the whole set sits together like one instrument kit.
 */
export type SoundName =
  | 'dice'
  | 'card'
  | 'cardsDone'
  | 'road'
  | 'village'
  | 'town'
  | 'yourTurn'
  | 'tick'
  | 'tickUrgent'
  | 'offer'
  | 'offerAnswer'
  | 'tradeDone'
  | 'bank'
  | 'raider'
  | 'steal'
  | 'robbed'
  | 'fortuneBuy'
  | 'fortunePlay'
  | 'award'
  | 'win'
  | 'lose'
  | 'wardenPlace'
  | 'wardenActivate'
  | 'wardenPromote'
  | 'rampart'
  | 'guildUp'
  | 'raidLands'
  | 'townLost'
  | 'capital';

export interface PlayOptions {
  /** 0..1 loudness; other players' actions play quieter so your own feel bigger. */
  vol?: number;
  /** For a run of cards: which card this is, so each one rings a step higher. */
  step?: number;
  /** -1 (left) .. 1 (right). */
  pan?: number;
  /** Only the main version of a sound plays a flourish (for example the chime after you build). */
  mine?: boolean;
}

const KEY = 'terran.muted';
let muted = localStorage.getItem(KEY) === '1';
const listeners = new Set<() => void>();

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  localStorage.setItem(KEY, m ? '1' : '0');
  listeners.forEach((l) => l());
  if (!m) play('offerAnswer'); // a little confirmation that sound is back on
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
let dry: GainNode | null = null; // everything goes here...
let wet: GainNode | null = null; // ...and a little of it goes here, into the echo
let noiseBuf: AudioBuffer | null = null;

function makeReverb(c: AudioContext, seconds: number) {
  // A short, warm room: decaying stereo noise, darker towards the tail.
  const len = Math.floor(c.sampleRate * seconds);
  const buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const k = i / len;
      lp += (Math.random() * 2 - 1 - lp) * (0.6 - 0.45 * k);
      d[i] = lp * Math.pow(1 - k, 2.6);
    }
  }
  const conv = c.createConvolver();
  conv.buffer = buf;
  return conv;
}

function audio() {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 10;
    comp.ratio.value = 4;
    comp.attack.value = 0.003;
    comp.release.value = 0.2;
    const master = ctx.createGain();
    master.gain.value = 0.8;
    comp.connect(master).connect(ctx.destination);
    dry = ctx.createGain();
    dry.connect(comp);
    wet = ctx.createGain();
    wet.gain.value = 0.22;
    const verb = makeReverb(ctx, 1.4);
    wet.connect(verb).connect(comp);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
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

interface Out {
  c: AudioContext;
  vol: number;
  pan: number;
}

/** Route a voice to the mix: panned, into the dry bus, and partly into the echo. */
function route(o: Out, node: AudioNode, send: number, pan = o.pan) {
  let n = node;
  if (pan && o.c.createStereoPanner) {
    const p = o.c.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    n.connect(p);
    n = p;
  }
  n.connect(dry!);
  if (send > 0) {
    const s = o.c.createGain();
    s.gain.value = send;
    n.connect(s).connect(wet!);
  }
}

interface ToneOpts {
  type?: OscillatorType;
  glide?: number; // frequency to slide to
  attack?: number;
  send?: number; // how much echo
  pan?: number;
  filter?: number; // low-pass cutoff
  detune?: number;
}

/** A pitched note with a quick attack and exponential decay. */
function tone(o: Out, at: number, freq: number, dur: number, vol: number, t: ToneOpts = {}) {
  const { c } = o;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = t.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, at);
  if (t.detune) osc.detune.value = t.detune;
  if (t.glide) osc.frequency.exponentialRampToValueAtTime(t.glide, at + dur * 0.9);
  const peak = Math.max(0.0002, vol * o.vol);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + (t.attack ?? 0.006));
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  let last: AudioNode = osc.connect(g);
  if (t.filter) {
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = t.filter;
    last = g.connect(f);
  }
  route(o, last, t.send ?? 0.3, t.pan ?? o.pan);
  osc.start(at);
  osc.stop(at + dur + 0.05);
}

interface NoiseOpts {
  q?: number;
  sweep?: number; // filter frequency to sweep to
  type?: BiquadFilterType;
  attack?: number;
  send?: number;
  pan?: number;
}

/** A burst of filtered noise: clicks, clacks, shakes and swooshes. */
function noise(o: Out, at: number, dur: number, vol: number, freq: number, n: NoiseOpts = {}) {
  const { c } = o;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = n.type ?? 'bandpass';
  f.frequency.setValueAtTime(freq, at);
  if (n.sweep) f.frequency.exponentialRampToValueAtTime(n.sweep, at + dur);
  f.Q.value = n.q ?? 1;
  const g = c.createGain();
  const peak = Math.max(0.0002, vol * o.vol);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + (n.attack ?? 0.004));
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  route(o, src.connect(f).connect(g), n.send ?? 0.15, n.pan ?? o.pan);
  src.start(at, Math.random() * 0.5);
  src.stop(at + dur + 0.05);
}

// Instruments built from the voices above.

/** Wooden mallet on a bar: the game's main voice, for pieces and turn cues. */
function marimba(o: Out, at: number, freq: number, vol = 0.3, dur = 0.5, pan?: number) {
  tone(o, at, freq, dur, vol, { pan, send: 0.25 });
  tone(o, at, freq * 4, dur * 0.18, vol * 0.35, { pan, send: 0.1 });
  tone(o, at, freq * 10, 0.03, vol * 0.15, { pan, send: 0 });
}

/** A small bright bell, for cards and rewards. */
function glock(o: Out, at: number, freq: number, vol = 0.18, dur = 0.7, pan?: number) {
  tone(o, at, freq, dur, vol, { pan, send: 0.45 });
  tone(o, at, freq * 2.76, dur * 0.45, vol * 0.4, { pan, send: 0.45 });
  tone(o, at, freq * 5.4, dur * 0.2, vol * 0.18, { pan, send: 0.3 });
}

/** A hollow wooden knock: a piece set down on the board. */
function knock(o: Out, at: number, freq: number, vol = 0.45, pan?: number) {
  tone(o, at, freq, 0.14, vol, { type: 'triangle', glide: freq * 0.55, pan, send: 0.2 });
  tone(o, at, freq * 2.3, 0.05, vol * 0.4, { pan, send: 0.1 });
  noise(o, at, 0.035, vol * 0.7, 1800, { q: 1.5, pan });
}

/** A soft brass-like stab, for awards and fanfares. */
function brass(o: Out, at: number, freq: number, dur: number, vol = 0.12, pan?: number) {
  tone(o, at, freq, dur, vol, { type: 'sawtooth', attack: 0.04, filter: 1800, pan, send: 0.35 });
  tone(o, at, freq, dur, vol * 0.7, { type: 'sawtooth', attack: 0.05, filter: 1500, detune: 9, pan, send: 0.35 });
}

/** A warm pad under a cue, so it doesn't sound thin. */
function pad(o: Out, at: number, freqs: number[], dur: number, vol = 0.05) {
  for (const f of freqs) tone(o, at, f, dur, vol, { type: 'triangle', attack: 0.08, send: 0.6, filter: 2400 });
}

// Notes, in Hz. The set is built on a major pentatonic so overlapping sounds never clash.
const N = {
  C4: 261.6, D4: 293.7, E4: 329.6, G4: 392, A4: 440,
  C5: 523.3, D5: 587.3, E5: 659.3, F5: 698.5, G5: 784, A5: 880,
  C6: 1046.5, D6: 1174.7, E6: 1318.5, G6: 1568, A6: 1760, C7: 2093,
  G3: 196, A3: 220, C3: 130.8, E3: 164.8, F3: 174.6, Bb3: 233.1, Eb4: 311.1, Ab3: 207.7,
};
const CARD_SCALE = [N.C6, N.D6, N.E6, N.G6, N.A6, N.C7];

const SOUNDS: Record<SoundName, (o: Out, t: number, p: PlayOptions) => void> = {
  dice: (o, t) => {
    // Shaken in a cupped hand, thrown, then two dice bouncing apart and settling.
    for (let i = 0; i < 9; i++) noise(o, t + i * 0.022, 0.03, 0.18 + Math.random() * 0.1, 2500 + Math.random() * 2500, { q: 6, pan: -0.2 });
    const throwAt = t + 0.24;
    noise(o, throwAt, 0.12, 0.12, 1200, { q: 0.7, sweep: 400, pan: 0 });
    const bounces = [0, 0.11, 0.19, 0.25, 0.29];
    [-0.35, 0.35].forEach((pan, d) => {
      bounces.forEach((b, i) => {
        const at = throwAt + 0.06 + b * (1 + d * 0.15) + d * 0.025;
        const v = 0.55 * Math.pow(0.68, i);
        noise(o, at, 0.04, v, 2200 + d * 600 + Math.random() * 500, { q: 5, pan });
        tone(o, at, 900 + d * 180 + Math.random() * 60, 0.05, v * 0.25, { type: 'triangle', pan, send: 0.15 });
      });
    });
  },
  card: (o, t, p) => {
    // Each card that lands rings one step higher, so a big haul climbs up the scale.
    const f = CARD_SCALE[Math.min(p.step ?? 0, CARD_SCALE.length - 1)];
    noise(o, t, 0.05, 0.15, 3500, { q: 1, sweep: 6000 });
    glock(o, t + 0.01, f, 0.13, 0.5);
  },
  cardsDone: (o, t) => {
    glock(o, t, N.G6, 0.08, 0.8, -0.3);
    glock(o, t + 0.06, N.C7, 0.08, 0.9, 0.3);
  },
  road: (o, t, p) => {
    knock(o, t, 340);
    noise(o, t + 0.02, 0.18, 0.08, 900, { q: 0.8, sweep: 300 });
    if (p.mine) marimba(o, t + 0.12, N.G5, 0.16, 0.4);
  },
  village: (o, t, p) => {
    knock(o, t, 260);
    knock(o, t + 0.11, 300, 0.32);
    if (p.mine) {
      marimba(o, t + 0.24, N.C5, 0.2);
      marimba(o, t + 0.34, N.E5, 0.2);
      marimba(o, t + 0.44, N.G5, 0.24, 0.7);
    }
  },
  town: (o, t, p) => {
    // Hammer taps, then a fuller chord: a town is a bigger deal than a village.
    knock(o, t, 220);
    knock(o, t + 0.1, 250, 0.35);
    knock(o, t + 0.2, 280, 0.38);
    if (p.mine) {
      [N.C5, N.E5, N.G5, N.C6].forEach((f, i) => marimba(o, t + 0.32 + i * 0.07, f, 0.2, 0.9));
      pad(o, t + 0.32, [N.C4, N.G4, N.E5], 1.2, 0.04);
    }
  },
  yourTurn: (o, t) => {
    marimba(o, t, N.G4, 0.26, 0.6, -0.2);
    marimba(o, t + 0.12, N.C5, 0.26, 0.6, 0);
    marimba(o, t + 0.24, N.E5, 0.3, 0.9, 0.2);
    glock(o, t + 0.24, N.E6, 0.06, 1.0);
    pad(o, t, [N.C4, N.G4], 1.1, 0.035);
  },
  tick: (o, t) => {
    tone(o, t, 1400, 0.04, 0.12, { type: 'square', filter: 3000, send: 0.05 });
  },
  tickUrgent: (o, t) => {
    tone(o, t, 1900, 0.06, 0.18, { type: 'square', filter: 4000, send: 0.08 });
    tone(o, t + 0.09, 1900, 0.04, 0.1, { type: 'square', filter: 4000, send: 0.05 });
  },
  offer: (o, t) => {
    // A friendly "knock knock" at your door, then a little bell.
    knock(o, t, 420, 0.3, 0.3);
    knock(o, t + 0.13, 420, 0.3, 0.3);
    glock(o, t + 0.28, N.A5, 0.12, 0.6);
    glock(o, t + 0.36, N.E6, 0.1, 0.7);
  },
  offerAnswer: (o, t) => {
    marimba(o, t, N.E5, 0.2, 0.35);
    marimba(o, t + 0.08, N.A5, 0.22, 0.5);
  },
  tradeDone: (o, t) => {
    // Cards sliding across the table, and a handshake of two rising chimes.
    noise(o, t, 0.25, 0.12, 500, { q: 0.8, sweep: 4000, pan: -0.4 });
    noise(o, t + 0.1, 0.25, 0.12, 4000, { q: 0.8, sweep: 500, pan: 0.4 });
    [N.G5, N.C6, N.E6, N.G6].forEach((f, i) => glock(o, t + 0.2 + i * 0.065, f, 0.1, 0.6, i % 2 ? 0.3 : -0.3));
  },
  bank: (o, t) => {
    // Coins on a counter.
    [0, 0.05, 0.1].forEach((d, i) => {
      tone(o, t + d, 2600 + i * 300, 0.12, 0.07, { send: 0.3 });
      tone(o, t + d, 3900 + i * 200, 0.08, 0.04, { send: 0.3 });
    });
    marimba(o, t + 0.14, N.D5, 0.12, 0.4);
  },
  raider: (o, t) => {
    // A 7: a deep drum, then a low, uneasy horn.
    tone(o, t, 110, 0.5, 0.6, { glide: 45, send: 0.3 });
    noise(o, t, 0.25, 0.25, 160, { q: 0.7, type: 'lowpass', send: 0.3 });
    brass(o, t + 0.12, N.C3, 0.9, 0.12);
    brass(o, t + 0.12, N.Eb4 / 2, 0.9, 0.1);
    brass(o, t + 0.45, N.F3 * 0.944, 0.8, 0.09); // a slightly flat fourth: something is off
  },
  steal: (o, t) => {
    noise(o, t, 0.18, 0.35, 5000, { q: 1.2, sweep: 700, pan: 0.5 });
    tone(o, t + 0.04, N.E5, 0.15, 0.16, { type: 'triangle', glide: N.A4, pan: 0.5 });
    marimba(o, t + 0.16, N.A5, 0.16, 0.35, 0.3); // got one!
  },
  robbed: (o, t) => {
    noise(o, t, 0.2, 0.22, 5000, { q: 1.2, sweep: 600, pan: -0.5 });
    tone(o, t + 0.05, N.E4, 0.35, 0.18, { type: 'triangle', glide: N.A3 });
    tone(o, t + 0.2, N.D4, 0.4, 0.14, { type: 'triangle', glide: N.G3 });
  },
  fortuneBuy: (o, t) => {
    // A card flips over with a sparkle.
    noise(o, t, 0.08, 0.15, 2500, { q: 1, sweep: 5000 });
    [N.C6, N.E6, N.G6, N.C7, N.E6, N.G6].forEach((f, i) => glock(o, t + 0.06 + i * 0.045, f, 0.06, 0.5, Math.sin(i) * 0.5));
  },
  fortunePlay: (o, t) => {
    noise(o, t, 0.3, 0.12, 800, { q: 0.6, sweep: 6000 });
    [N.G5, N.D6, N.G6].forEach((f, i) => glock(o, t + 0.12 + i * 0.08, f, 0.1, 0.8));
    pad(o, t + 0.1, [N.G4, N.D5], 0.9, 0.035);
  },
  award: (o, t, p) => {
    // A short brass call: louder and longer when the award is yours.
    const v = p.mine ? 0.13 : 0.08;
    brass(o, t, N.G4, 0.16, v);
    brass(o, t + 0.16, N.C5, 0.16, v);
    brass(o, t + 0.32, N.E5, p.mine ? 0.7 : 0.4, v);
    if (p.mine) {
      brass(o, t + 0.32, N.C5, 0.7, v * 0.8);
      glock(o, t + 0.32, N.C7, 0.07, 1.2);
    }
  },
  win: (o, t) => {
    // A drum roll into a rising fanfare and a big held chord.
    for (let i = 0; i < 14; i++) noise(o, t + i * 0.035, 0.06, 0.05 + i * 0.012, 300, { q: 0.8, type: 'lowpass' });
    const s = t + 0.5;
    const line: [number, number, number][] = [
      [N.G4, 0, 0.15],
      [N.C5, 0.15, 0.15],
      [N.E5, 0.3, 0.15],
      [N.G5, 0.45, 0.35],
      [N.E5, 0.8, 0.15],
      [N.G5, 0.95, 0.9],
    ];
    for (const [f, d, len] of line) {
      brass(o, s + d, f, len + 0.1, 0.12);
      marimba(o, s + d, f * 2, 0.12, 0.4);
    }
    pad(o, s + 0.95, [N.C4, N.E4, N.G4, N.C5], 2.2, 0.05);
    tone(o, s + 0.95, 65.4, 1.2, 0.35, { send: 0.4 });
    [N.C6, N.E6, N.G6, N.C7].forEach((f, i) => glock(o, s + 1.0 + i * 0.09, f, 0.08, 1.4, i % 2 ? 0.4 : -0.4));
  },
  wardenPlace: (o, t, p) => {
    // A warden steps onto the road: a boot on wood, then a short metal clink of armour.
    knock(o, t, 300, 0.4);
    tone(o, t + 0.07, 1850, 0.18, 0.09, { type: 'triangle', send: 0.3 });
    tone(o, t + 0.09, 2470, 0.14, 0.06, { type: 'triangle', send: 0.3 });
    if (p.mine) [N.G4, N.C5].forEach((f, i) => brass(o, t + 0.16 + i * 0.1, f, 0.22, 0.08));
  },
  wardenActivate: (o, t, p) => {
    // A blade drawn: a bright rising swoosh and a ringing edge.
    noise(o, t, 0.22, 0.2, 1200, { q: 2, sweep: 7000 });
    tone(o, t + 0.12, 2350, 0.6, 0.07, { type: 'sine', send: 0.5 });
    tone(o, t + 0.12, 3530, 0.45, 0.04, { type: 'sine', send: 0.5 });
    if (p.mine) brass(o, t + 0.2, N.G4, 0.35, 0.07);
  },
  wardenPromote: (o, t, p) => {
    // Rank up: an anvil strike and a short rising call.
    tone(o, t, 1400, 0.4, 0.14, { type: 'triangle', send: 0.35 });
    tone(o, t, 3100, 0.25, 0.07, { type: 'sine', send: 0.35 });
    noise(o, t, 0.05, 0.3, 3000, { q: 2 });
    if (p.mine) [N.C5, N.E5, N.G5].forEach((f, i) => brass(o, t + 0.14 + i * 0.09, f, 0.25, 0.08));
  },
  rampart: (o, t, p) => {
    // Heavy stones set in place, with a little grit.
    knock(o, t, 140, 0.6);
    knock(o, t + 0.16, 120, 0.55);
    noise(o, t + 0.02, 0.35, 0.18, 500, { q: 0.6, type: 'lowpass', sweep: 150 });
    noise(o, t + 0.18, 0.3, 0.14, 700, { q: 0.6, type: 'lowpass', sweep: 180 });
    if (p.mine) marimba(o, t + 0.36, N.C4, 0.24, 0.8);
  },
  guildUp: (o, t, p) => {
    [N.C5, N.G5, N.C6].forEach((f, i) => glock(o, t + i * 0.07, f, p.mine ? 0.11 : 0.06, 0.7));
    if (p.mine) pad(o, t + 0.1, [N.C4, N.G4, N.E5], 1, 0.035);
  },
  raidLands: (o, t) => {
    // The fleet reaches the shore: war drums and a low horn.
    [0, 0.18, 0.36].forEach((d, i) => {
      tone(o, t + d, 90 - i * 6, 0.35, 0.55, { glide: 45, send: 0.35 });
      noise(o, t + d, 0.18, 0.2, 180, { q: 0.7, type: 'lowpass', send: 0.3 });
    });
    brass(o, t + 0.5, N.C3, 1.3, 0.13);
    brass(o, t + 0.5, N.G3, 1.3, 0.09);
  },
  townLost: (o, t, p) => {
    // Walls give way: a crash, rubble sliding down, and a falling sigh.
    noise(o, t, 0.6, p.mine ? 0.45 : 0.25, 1800, { q: 0.5, type: 'lowpass', sweep: 120, send: 0.35 });
    tone(o, t, 120, 0.7, p.mine ? 0.5 : 0.3, { glide: 40, send: 0.3 });
    [0.15, 0.28, 0.4, 0.55].forEach((d, i) => knock(o, t + d, 180 - i * 20, 0.25));
    if (p.mine) [N.E4, N.D4, N.C4].forEach((f, i) => tone(o, t + 0.5 + i * 0.18, f, 0.45, 0.14, { type: 'triangle', glide: f * 0.94 }));
  },
  capital: (o, t, p) => {
    // A Capital rises: stone thuds, then a royal fanfare and bells.
    knock(o, t, 160, 0.5);
    knock(o, t + 0.12, 200, 0.45);
    const fan = p.mine ? 0.13 : 0.08;
    [N.C4, N.G4, N.C5].forEach((f, i) => brass(o, t + 0.25 + i * 0.13, f, 0.3, fan));
    brass(o, t + 0.64, N.E5, 0.9, fan);
    brass(o, t + 0.64, N.C5, 0.9, fan * 0.8);
    [N.C6, N.E6, N.G6, N.C7].forEach((f, i) => glock(o, t + 0.7 + i * 0.08, f, p.mine ? 0.09 : 0.05, 0.9));
    if (p.mine) pad(o, t + 0.64, [N.C4, N.G4, N.E5], 1.6, 0.05);
  },
  lose: (o, t) => {
    // Someone else won: a gentle, warm "good game", not a sad trombone.
    [N.E5, N.D5, N.C5, N.G4].forEach((f, i) => marimba(o, t + i * 0.16, f, 0.2, 0.7));
    pad(o, t + 0.48, [N.C4, N.E4, N.G4], 1.6, 0.045);
  },
};

export function play(name: SoundName, opts: PlayOptions = {}) {
  if (muted) return;
  const c = audio();
  if (!c || c.state !== 'running' || !dry) return;
  SOUNDS[name]({ c, vol: opts.vol ?? 1, pan: opts.pan ?? 0 }, c.currentTime + 0.01, opts);
}
