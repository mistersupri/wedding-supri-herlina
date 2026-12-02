/**
 * The sound of opening a letter. A short recording (`/media/envelope-open.mp3`: a paper crack, a rustle, a flap
 * swish and a settle, mixed from Kenney's CC0 "RPG Audio" pack) plays about a second after the tap, when the seal gives
 * way in the opening clip. It is fetched as a whole file ahead of time, so the service worker can keep it for offline.
 * If the file cannot be loaded, a synthesized version of the same sound plays instead.
 */

export const OPEN_SOUND_URL = '/media/envelope-open.mp3';
/** Seconds after the tap at which the recording starts: the seal gives way in the clip. */
const SOUND_DELAY = 1.0;


const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();

function noise(ctx: BaseAudioContext) {
  let buf = noiseCache.get(ctx);
  if (!buf) {
    buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 3), ctx.sampleRate);
    const data = buf.getChannelData(0);
    // A fixed seed keeps the rustle identical every time (and testable).
    let s = 1234567;
    for (let i = 0; i < data.length; i++) {
      s = (s * 1664525 + 1013904223) >>> 0;
      data[i] = (s / 4294967296) * 2 - 1;
    }
    noiseCache.set(ctx, buf);
  }
  return buf;
}

function source(ctx: BaseAudioContext, at: number, dur: number) {
  const src = ctx.createBufferSource();
  src.buffer = noise(ctx);
  src.loop = true;
  src.start(at, 0.2);
  src.stop(at + dur);
  return src;
}

/** Queue the whole sound on `ctx`, starting `t0` seconds into its timeline. */
export function scheduleEnvelopeSound(ctx: BaseAudioContext, out: AudioNode, t0 = 0) {
  // A limiter at the end keeps the sharp click from clipping while the soft rustle stays audible.
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -14;
  limiter.knee.value = 6;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.12;
  const master = ctx.createGain();
  master.gain.value = 0.8;
  master.connect(limiter).connect(out);

  // 1. The seal cracks: a sharp click and a small low thump.
  {
    const at = t0 + 1.02;
    const click = source(ctx, at, 0.12);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.5, at + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0008, at + 0.07);
    click.connect(hp).connect(g).connect(master);
    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(220, at);
    thump.frequency.exponentialRampToValueAtTime(70, at + 0.09);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.0001, at);
    tg.gain.exponentialRampToValueAtTime(0.35, at + 0.004);
    tg.gain.exponentialRampToValueAtTime(0.0008, at + 0.11);
    thump.connect(tg).connect(master);
    thump.start(at);
    thump.stop(at + 0.14);
  }

  // 2. Paper rustle: band-passed noise chopped into small random grains.
  {
    const at = t0 + 1.15;
    const dur = 1.25;
    const rustle = source(ctx, at, dur);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 4200;
    bp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    let s = 99;
    const rnd = () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296);
    for (let t = 0; t < dur; t += 0.028) {
      const envelope = Math.sin((Math.PI * t) / dur) ** 0.8;
      const level = (0.1 + rnd() * 0.3) * envelope;
      g.gain.setValueAtTime(level, at + t);
      g.gain.linearRampToValueAtTime(level * 0.2, at + t + 0.024);
    }
    g.gain.setValueAtTime(0, at + dur);
    rustle.connect(bp).connect(g).connect(master);
  }

  // 3. The flap slides open: a soft swoosh that brightens, then fades.
  {
    const at = t0 + 1.3;
    const dur = 1.1;
    const swoosh = source(ctx, at, dur);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(700, at);
    lp.frequency.exponentialRampToValueAtTime(3800, at + dur * 0.55);
    lp.frequency.exponentialRampToValueAtTime(1200, at + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.6, at + dur * 0.4);
    g.gain.exponentialRampToValueAtTime(0.0008, at + dur);
    swoosh.connect(lp).connect(g).connect(master);
  }

  // 4. The flap comes to rest: one last small paper tick.
  {
    const at = t0 + 2.55;
    const tick = source(ctx, at, 0.1);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800;
    bp.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.18, at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0008, at + 0.06);
    tick.connect(bp).connect(g).connect(master);
  }
}

let shared: AudioContext | null = null;
let decoded: AudioBuffer | null = null;
let loading: Promise<void> | null = null;

function context() {
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  shared ??= new Ctor();
  return shared;
}

/** Fetch and decode the recording now (before the tap), so it can start on time. */
export function prepareEnvelopeSound() {
  loading ??= (async () => {
    try {
      const ctx = context();
      if (!ctx) return;
      const res = await fetch(OPEN_SOUND_URL);
      if (!res.ok) return;
      decoded = await ctx.decodeAudioData(await res.arrayBuffer());
    } catch {
      // The synthesized sound covers for it.
    }
  })();
  return loading;
}

/** Play it now. Must run inside the tap that opens the invitation, so the browser lets the audio start. */
export function playEnvelopeSound() {
  try {
    const ctx = context();
    if (!ctx) return;
    if (ctx.state === 'suspended') void ctx.resume();
    if (decoded) {
      const src = ctx.createBufferSource();
      src.buffer = decoded;
      src.connect(ctx.destination);
      src.start(ctx.currentTime + SOUND_DELAY);
    } else {
      scheduleEnvelopeSound(ctx, ctx.destination, ctx.currentTime + 0.02);
    }
  } catch {
    // No sound is better than a broken open.
  }
}
