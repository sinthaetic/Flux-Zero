import { BASE_URL } from '../config';
import type { AudioEngine } from './audio';

/** Sammanhang som styr musiken. Vilken låt som spelas slumpas fram när sammanhanget byts. */
export type Track = 'menu' | 'race' | 'lastlap' | 'record';
type Song = 'menu' | 'race' | 'lastlap' | 'track6' | 'record';
const FILES: Record<Song, { file: string; loop: boolean }> = {
  menu: { file: 'menu.mp3', loop: true },
  race: { file: 'race.mp3', loop: true },
  lastlap: { file: 'lastlap.mp3', loop: true },
  track6: { file: 'track6.mp3', loop: true },
  record: { file: 'record.mp3', loop: false },
};
/** Låtar som slumpas mellan (menyn, loppet och sista varvet delar samma pool). */
const POOL: Song[] = ['menu', 'race', 'lastlap', 'track6'];

/** Överlapp (sekunder) mellan slutet och början när en låt loopas. Döljer slut-/intro-delar i låtarna. */
const LOOP_XFADE = 4;

/** Konstant-effekt-kurvor (cos/sin) så ljudstyrkan inte dippar mitt i övergången. */
const CURVE_IN = Float32Array.from({ length: 64 }, (_, i) => Math.sin((i / 63) * Math.PI * 0.5));
const CURVE_OUT = Float32Array.from({ length: 64 }, (_, i) => Math.cos((i / 63) * Math.PI * 0.5));

interface Playing {
  name: Song;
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
  private buffers = new Map<Song, Promise<AudioBuffer | null>>();
  private current: Playing | null = null;
  private wanted: Track | null = null;
  /** Blandad kö: varje låt spelas en gång per runda, och samma låt aldrig två gånger i rad. */
  private bag: Song[] = [];
  private last: Song | null = null;
  onEnded: (t: Track) => void = () => {};

  constructor(private audio: AudioEngine) {}

  /** Laddar bara fanfaren i förväg – låtarna hämtas när de behövs (de avkodade ljudbuffertarna är stora). */
  preload(): void {
    void this.load('record');
    void this.load(this.peek());
  }

  private refill(): void {
    const b = [...POOL];
    for (let i = b.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [b[i], b[j]] = [b[j], b[i]];
    }
    // nästa låt (sist i listan) får inte vara den som just spelades
    if (b.length > 1 && b[b.length - 1] === this.last) [b[0], b[b.length - 1]] = [b[b.length - 1], b[0]];
    this.bag = b;
  }

  private peek(): Song {
    if (!this.bag.length) this.refill();
    return this.bag[this.bag.length - 1];
  }

  private draw(): Song {
    const s = this.peek();
    this.bag.pop();
    return s;
  }

  private load(t: Song): Promise<AudioBuffer | null> {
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
    const ctx = this.audio.ctx;
    if (!ctx) return;
    if (this.wanted === name) return; // samma sammanhang pågår redan
    this.wanted = name;
    const song: Song = name === 'record' ? 'record' : this.draw();
    if (song !== 'record') this.last = song;
    const buf = await this.load(song);
    if (this.wanted !== name) return; // under tiden bytte någon låt
    this.fadeOutCurrent(fade);
    // släpp avkodade buffertar för låtar som varken spelas nu eller kommer härnäst
    const keep = new Set<Song>([song, 'record', this.peek()]);
    for (const k of [...this.buffers.keys()]) if (!keep.has(k)) this.buffers.delete(k);
    // hämta nästa låt först när den förra tonats ut: annars ligger tre avkodade låtar (ca 60 MB var) i minnet
    // samtidigt, t.ex. vid målgång, och iOS kan stänga sidan
    window.setTimeout(() => {
      if (this.wanted === name) void this.load(this.peek());
    }, (fade + 0.5) * 1000);
    if (!buf) return;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.linearRampToValueAtTime(1, ctx.currentTime + fade);
    master.connect(this.audio.musicBus);
    const cur: Playing = { name: song, master, voices: [], timer: 0, stopped: false };
    this.current = cur;

    const loop = FILES[song].loop;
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
