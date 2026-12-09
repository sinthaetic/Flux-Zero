import { load, save } from '../storage';

export interface ScoreEntry {
  name: string; // 3 bokstäver
  ms: number; // bästa varvtid
  ts: number;
}

/** Gränssnitt som både lokal lagring och Supabase implementerar. Byt i createStore(). */
export interface LeaderboardStore {
  top(n: number): Promise<ScoreEntry[]>;
  qualifies(ms: number): Promise<boolean>;
  submit(entry: ScoreEntry): Promise<void>;
}

const MAX = 10;

let currentTrack = 'neon';
/** Topplistor är per bana. Första banan behåller de gamla nycklarna. */
export function setLeaderboardTrack(id: string): void {
  currentTrack = id;
}
const keyFor = (base: string) => (currentTrack === 'neon' ? base : `${base}.${currentTrack}`);
const trackQ = () => (currentTrack === 'neon' ? '' : `&track=eq.${currentTrack}`);

export class LocalStore implements LeaderboardStore {
  private read(): ScoreEntry[] {
    return load<ScoreEntry[]>(keyFor('scores'), []);
  }
  async top(n = MAX): Promise<ScoreEntry[]> {
    return this.read().sort((a, b) => a.ms - b.ms).slice(0, n);
  }
  async qualifies(ms: number): Promise<boolean> {
    const t = await this.top(MAX);
    return t.length < MAX || ms < t[t.length - 1].ms;
  }
  async submit(e: ScoreEntry): Promise<void> {
    const all = [...this.read(), e].sort((a, b) => a.ms - b.ms).slice(0, 50);
    save(keyFor('scores'), all);
  }
}

/**
 * Supabase via PostgREST (ingen SDK behövs). OTESTAD i prototypen – se README, avsnittet "Topplista online".
 * Tabell: scores(id bigint identity, name text, ms int, ts bigint) med RLS: select + insert för anon.
 */
export class SupabaseStore implements LeaderboardStore {
  constructor(private url: string, private key: string) {}
  private headers() {
    return { apikey: this.key, Authorization: `Bearer ${this.key}`, 'Content-Type': 'application/json' };
  }
  async top(n = MAX): Promise<ScoreEntry[]> {
    const r = await fetch(`${this.url}/rest/v1/scores?select=name,ms,ts&order=ms.asc&limit=${n}${trackQ()}`, { headers: this.headers() });
    if (!r.ok) throw new Error('leaderboard fetch failed');
    return (await r.json()) as ScoreEntry[];
  }
  async qualifies(ms: number): Promise<boolean> {
    const t = await this.top(MAX);
    return t.length < MAX || ms < t[t.length - 1].ms;
  }
  async submit(e: ScoreEntry): Promise<void> {
    const r = await fetch(`${this.url}/rest/v1/scores`, { method: 'POST', headers: this.headers(), body: JSON.stringify(currentTrack === 'neon' ? e : { ...e, track: currentTrack }) });
    if (!r.ok) throw new Error('leaderboard submit failed');
  }
}

/** Lokal lagring tills VITE_SUPABASE_URL och VITE_SUPABASE_ANON_KEY är satta. Faller tillbaka lokalt vid fel. */
export function createStore(): LeaderboardStore {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
  const local = new LocalStore();
  if (!url || !key) return local;
  const remote = new SupabaseStore(url, key);
  return {
    top: (n) => remote.top(n).catch(() => local.top(n)),
    qualifies: (ms) => remote.qualifies(ms).catch(() => local.qualifies(ms)),
    submit: async (e) => {
      await local.submit(e);
      await remote.submit(e).catch(() => undefined);
    },
  };
}
