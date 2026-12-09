import { BASE_URL } from '../config';
import type { AudioEngine } from './audio';

export type Track = 'menu' | 'race' | 'lastlap' | 'record';
const FILES: Record<Track, { file: string; loop: boolean }> = {
  menu: { file: 'menu.mp3', loop: true },
  race: { file: 'race.mp3', loop: true },
  lastlap: { file: 'lastlap.mp3', loop: true },
  record: { file: 'record.mp3', loop: false },
};

/**
 * Musik från /public/audio/*.mp3 med crossfade. Saknas en fil är det tyst – inget kraschar.
 * Använder decodeAudioData + AudioBufferSource för sömlösa loopar (även på iOS).
 */
export class Music {
  private buffers = new Map<Track, Promise<AudioBuffer | null>>();
  private current: { name: Track; gain: GainNode; src: AudioBufferSourceNode } | null = null;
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
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = FILES[name].loop;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(1, ctx.currentTime + fade);
    src.connect(gain);
    gain.connect(this.audio.musicBus);
    src.start();
    const cur = { name, gain, src };
    this.current = cur;
    src.onended = () => {
      if (this.current === cur && !src.loop) {
        this.current = null;
        this.onEnded(name);
      }
    };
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
    c.src.onended = null;
    c.gain.gain.cancelScheduledValues(ctx.currentTime);
    c.gain.gain.setValueAtTime(c.gain.gain.value, ctx.currentTime);
    c.gain.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + fade);
    c.src.stop(ctx.currentTime + fade + 0.05);
  }
}
