import { BASE_URL } from '../config';
import type { AudioEngine } from './audio';

export type Track = 'menu' | 'race' | 'lastlap' | 'record';
const FILES: Record<Track, { file: string; loop: boolean }> = {
  menu: { file: 'menu.mp3', loop: true },
  race: { file: 'race.mp3', loop: true },
  lastlap: { file: 'lastlap.mp3', loop: true },
  record: { file: 'record.mp3', loop: false },
};

/** Överlapp (sekunder) mellan slutet och början när en låt loopas. Döljer slut-/intro-delar i låtarna. */
const LOOP_XFADE = 4;

/** Konstant-effekt-kurvor (cos/sin) så ljudstyrkan inte dippar mitt i övergången. */
const CURVE_IN = Float32Array.from({ length: 64 }, (_, i) => Math.sin((i / 63) * Math.PI * 0.5));
const CURVE_OUT = Float32Array.from({ length: 64 }, (_, i) => Math.cos((i / 63) * Math.PI * 0.5));

interface Playing {
  name: Track;
  master: GainNode;
  voices: AudioBufferSourceNode[];
  timer: number;
  stopped: boolean;
}

/**
 * Musik från /public/audio/*.mp3 med crossfade mellan låtar OCH mellan slut och början av en loop.
 * Saknas en fil är det tyst – inget kraschar. Använder decodeAudioData + AudioBufferSource.
 */
export class Music {
  private buffers = new Map<Track, Promise<AudioBuffer | null>>();
  private current: Playing | null = null;
  private wanted: Track | null = null;
  onEnded: (t: Track) => void = () => {};

  constructor(private audio: AudioEngine) {}

  preload(): void {
    (Object.keys(FILES) as Track[]).forEach((t) => this.load(t));
  }

  private load(t: Track): Promise<AudioBuffer | null> {
    let p = this.buffers.get(t);
    if (!p) {
      p = (async () => {
        const ctx = this.audio.ctx;
        if (!ctx) return null;
        try {
          const res = await fetch(`${BASE_URL}audio/${FILES[t].file}`);
          if (!res.ok || !(res.headers.get('content-type') ?? '').match(/audio|octet/)) return null;
          return await ctx.decodeAudioData(await res.arrayBuffer());
        } catch {
          return null;
        }
      })();
      this.buffers.set(t, p);
    }
    return p;
  }

  async play(name: Track, fade = 1.2): Promise<void> {
    if (this.wanted === name && this.current?.name === name) return;
    this.wanted = name;
    const ctx = this.audio.ctx;
    if (!ctx) return;
    const buf = await this.load(name);
    if (this.wanted !== name) return; // under tiden bytte någon låt
    this.fadeOutCurrent(fade);
    if (!buf) return;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.linearRampToValueAtTime(1, ctx.currentTime + fade);
    master.connect(this.audio.musicBus);
    const cur: Playing = { name, master, voices: [], timer: 0, stopped: false };
    this.current = cur;

    const loop = FILES[name].loop;
    const x = Math.min(LOOP_XFADE, buf.duration / 3);
    const spawn = (at: number, first: boolean): void => {
      if (cur.stopped) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const g = ctx.createGain();
      src.connect(g);
      g.connect(master);
      if (loop) {
        // in: hela fade-in bara för efterföljande röster (första röstens in-fade sköts av master)
        if (!first) {
          g.gain.setValueAtTime(0.0001, at);
          g.gain.setValueCurveAtTime(CURVE_IN, at, x);
        }
        const outAt = at + buf.duration - x;
        g.gain.setValueAtTime(1, first ? 0 : at + x);
        g.gain.setValueCurveAtTime(CURVE_OUT, outAt, x);
        // schemalägg nästa röst strax innan den behövs
        const wait = Math.max(0, (outAt - ctx.currentTime - 2) * 1000);
        cur.timer = window.setTimeout(() => spawn(outAt, false), wait);
      } else {
        src.onended = () => {
          if (this.current === cur) {
            this.current = null;
            this.onEnded(name);
          }
        };
      }
      cur.voices.push(src);
      src.onended = src.onended ?? (() => cur.voices.splice(cur.voices.indexOf(src), 1));
      src.start(Math.max(at, ctx.currentTime));
    };
    spawn(ctx.currentTime, true);
  }

  stop(fade = 0.6): void {
    this.wanted = null;
    this.fadeOutCurrent(fade);
  }

  private fadeOutCurrent(fade: number): void {
    const ctx = this.audio.ctx;
    const c = this.current;
    if (!ctx || !c) return;
    this.current = null;
    c.stopped = true;
    clearTimeout(c.timer);
    c.master.gain.cancelScheduledValues(ctx.currentTime);
    c.master.gain.setValueAtTime(c.master.gain.value, ctx.currentTime);
    c.master.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + fade);
    for (const v of c.voices) {
      v.onended = null;
      try {
        v.stop(ctx.currentTime + fade + 0.05);
      } catch {
        /* redan stoppad */
      }
    }
  }
}
