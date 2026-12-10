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
 * Global topplista via Supabase (PostgREST, ingen SDK). Schema och regler: supabase/schema.sql.
 * Läsning: tabellen scores (bara namn, tid, bana). Skrivning: funktionen submit_score (validerar bana, namn och rimlig tid).
 */
export class SupabaseStore implements LeaderboardStore {
  constructor(private url: string, private key: string) {}
  private headers() {
    return { apikey: this.key, Authorization: `Bearer ${this.key}`, 'Content-Type': 'application/json' };
  }
  private async call(path: string, init: RequestInit = {}): Promise<Response> {
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), 5000);
    try {
      return await fetch(`${this.url}${path}`, { ...init, headers: this.headers(), signal: ctl.signal });
    } finally {
      clearTimeout(to);
    }
  }
  async top(n = MAX): Promise<ScoreEntry[]> {
    const r = await this.call(`/rest/v1/scores?select=name,ms,ts&track=eq.${currentTrack}&order=ms.asc&limit=${n}`);
    if (!r.ok) throw new Error('leaderboard fetch failed');
    return (await r.json()) as ScoreEntry[];
  }
  async qualifies(ms: number): Promise<boolean> {
    const t = await this.top(MAX);
    return t.length < MAX || ms < t[t.length - 1].ms;
  }
  async submit(e: ScoreEntry): Promise<void> {
    const r = await this.call('/rest/v1/rpc/submit_score', {
      method: 'POST',
      body: JSON.stringify({ p_track: currentTrack, p_name: e.name.toUpperCase(), p_ms: Math.round(e.ms), p_device: deviceId() }),
    });
    if (!r.ok) throw new Error('leaderboard submit failed');
  }
}

/** Anonymt enhets-id (slumpat, lokalt) – en rad per enhet och bana så att en spelare inte fyller hela listan. */
function deviceId(): string {
  let id = load<string>('device', '');
  if (!id) {
    id = crypto.randomUUID?.() ?? 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => ((Math.random() * 16) | (c === 'x' ? 0 : 8)).toString(16));
    save('device', id);
  }
  return id;
}

/** Offentliga värden (den publicerbara nyckeln är gjord för att ligga i appen); kan åsidosättas med VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY. */
const DEFAULT_URL = 'https://bdmfdbhrkfzikduwzkpd.supabase.co';
const DEFAULT_KEY = 'sb_publishable_N0lU_kFXFZCmfINRcIUzxA_uzWiP0kS';

/** Global topplista; faller tillbaka på lokal lagring om servern inte svarar (source visar vilken som användes senast). */
export type ScoreSource = 'global' | 'local';
export interface AppStore extends LeaderboardStore {
  source: ScoreSource;
}
export function createStore(): AppStore {
  const url = import.meta.env.VITE_SUPABASE_URL || DEFAULT_URL;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY || DEFAULT_KEY;
  const local = new LocalStore();
  const remote = new SupabaseStore(url, key);
  const st: AppStore = {
    source: 'global',
    top: (n) => remote.top(n).then((r) => ((st.source = 'global'), r), () => ((st.source = 'local'), local.top(n))),
    qualifies: (ms) => remote.qualifies(ms).then((r) => ((st.source = 'global'), r), () => ((st.source = 'local'), local.qualifies(ms))),
    submit: async (e) => {
      await local.submit(e);
      await remote.submit(e).catch(() => undefined);
    },
  };
  return st;
}
