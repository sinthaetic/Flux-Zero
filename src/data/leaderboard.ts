import { detectInAppBrowser } from '../env';
import { load, save } from '../storage';

export interface ScoreEntry {
  name: string; // 3 bokstäver
  ms: number; // bästa varvtid
  ts: number;
  ship?: string | null; // skeppet tiden kördes med (saknas på gamla tider)
  diff?: string | null; // svårighetsgrad (easy/normal/hard; saknas på gamla tider)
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

export interface DailyRank {
  rank: number;
  total: number;
}

/** Dagens utmaning: lokal reserv (bara den här enhetens bästa tid per dag). */
class LocalDaily {
  private k = (day: string) => `dscores.${day}`;
  top(day: string, n: number): ScoreEntry[] {
    return load<ScoreEntry[]>(this.k(day), []).sort((a, b) => a.ms - b.ms).slice(0, n);
  }
  submit(day: string, e: ScoreEntry): void {
    const all = load<ScoreEntry[]>(this.k(day), []);
    const mine = all[0];
    if (!mine || e.ms < mine.ms) save(this.k(day), [e]);
  }
  rank(day: string, ms: number): DailyRank {
    const all = load<ScoreEntry[]>(this.k(day), []);
    return { rank: all.filter((x) => x.ms < ms).length + 1, total: Math.max(1, all.length) };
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
      return await fetch(`${this.url}${path}`, { ...init, headers: { ...this.headers(), ...(init.headers as Record<string, string> | undefined) }, signal: ctl.signal });
    } finally {
      clearTimeout(to);
    }
  }
  async top(n = MAX): Promise<ScoreEntry[]> {
    const q = (cols: string) => this.call(`/rest/v1/scores?select=${cols}&track=eq.${currentTrack}&order=ms.asc&limit=${n}`);
    let r = await q('name,ms,ts,ship,diff');
    if (!r.ok) r = await q('name,ms,ts,ship'); // servern saknar svårighetskolumnen (gammalt schema)
    if (!r.ok) r = await q('name,ms,ts'); // servern saknar skeppskolumnen (gammalt schema)
    if (!r.ok) throw new Error('leaderboard fetch failed');
    return (await r.json()) as ScoreEntry[];
  }
  async qualifies(ms: number): Promise<boolean> {
    const t = await this.top(MAX);
    return t.length < MAX || ms < t[t.length - 1].ms;
  }
  async submit(e: ScoreEntry, track = currentTrack): Promise<void> {
    const send = (withDiff: boolean) => this.call('/rest/v1/rpc/submit_score', {
      method: 'POST',
      body: JSON.stringify({ p_track: track, p_name: asciiName(e.name), p_ms: Math.round(e.ms), p_device: deviceId(), ...(e.ship ? { p_ship: e.ship } : {}), ...(withDiff && e.diff ? { p_diff: e.diff } : {}) }),
    });
    let r = await send(true);
    // servern har inte svårighetsparametern än (gammalt schema): skicka utan
    if (!r.ok && e.diff && r.status >= 400 && r.status < 500) r = await send(false);
    if (!r.ok) throw new Error('leaderboard submit failed');
  }
  async dailyTop(day: string, n = MAX): Promise<ScoreEntry[]> {
    const r = await this.call(`/rest/v1/daily_scores?select=name,ms,ts&day=eq.${day}&order=ms.asc&limit=${n}`);
    if (!r.ok) throw new Error('daily fetch failed');
    return (await r.json()) as ScoreEntry[];
  }
  private async count(query: string): Promise<number> {
    const r = await this.call(`/rest/v1/daily_scores?select=ms&${query}&limit=1`, { headers: { Prefer: 'count=exact' } });
    if (!r.ok) throw new Error('daily count failed');
    const m = /\/(\d+)$/.exec(r.headers.get('content-range') ?? '');
    if (!m) throw new Error('no count');
    return +m[1];
  }
  async dailyRank(day: string, ms: number): Promise<DailyRank> {
    const [better, total] = await Promise.all([this.count(`day=eq.${day}&ms=lt.${Math.round(ms)}`), this.count(`day=eq.${day}`)]);
    return { rank: better + 1, total: Math.max(total, better + 1) };
  }
  async dailySubmit(day: string, e: ScoreEntry): Promise<void> {
    const r = await this.call('/rest/v1/rpc/submit_daily', {
      method: 'POST',
      body: JSON.stringify({ p_day: day, p_name: asciiName(e.name), p_ms: Math.round(e.ms), p_device: deviceId() }),
    });
    if (!r.ok) throw new Error('daily submit failed');
  }
}

/**
 * Var spelaren först kom ifrån, från länkens ?ref= (t.ex. ?ref=fb). Bara den första sparas, och den tas bort
 * ur adressen så att den inte följer med om någon kopierar länken vidare.
 */
const firstRef: string = (() => {
  try {
    const u = new URL(location.href);
    const r = (u.searchParams.get('ref') ?? '').toLowerCase();
    // i Facebooks och andras inbyggda webbläsare får den ligga kvar, så att den följer med vid ”Öppna i Safari”
    if (u.searchParams.has('ref') && !detectInAppBrowser()) {
      u.searchParams.delete('ref');
      history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    }
    if (/^[a-z0-9]{1,16}$/.test(r) && !load<string>('ref', '')) save('ref', r);
    return load<string>('ref', '') || 'direct';
  } catch {
    return 'direct';
  }
})();

/** Anonym räknare (inga namn): öppnat spelet, startat lopp, kommit i mål, sett rutan i en inbyggd webbläsare (inapp) och kopierat länken där (copy), sett guiden för hemskärmen (guide) och öppnat spelet från hemskärmen (app). En gång per dag och bana räcker – servern ignorerar dubbletter. */
export function logPlay(event: 'open' | 'start' | 'finish' | 'inapp' | 'copy' | 'guide' | 'app', kind: 'phone' | 'desktop' | 'tv'): void {
  const day = new Date().toISOString().slice(0, 10);
  const k = `played.${event}.${currentTrack}`;
  if (load<string>(k, '') === day) return;
  const url = import.meta.env.VITE_SUPABASE_URL || DEFAULT_URL;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY || DEFAULT_KEY;
  const body: Record<string, string> = { p_event: event, p_track: currentTrack, p_kind: kind, p_device: deviceId() };
  const send = (b: Record<string, string>) => fetch(`${url}/rest/v1/rpc/log_play`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(b),
    keepalive: true,
  });
  send({ ...body, p_ref: firstRef })
    // en databas som inte har fått ref-kolumnen ännu känner inte igen p_ref: skicka då utan
    .then((r) => (r.ok || r.status >= 500 ? r : send(body)))
    .then((r) => { if (r.ok) save(k, day); })
    .catch(() => undefined);
}

/** Länkar, mejladresser och telefonnummer skickas inte (spam och personuppgifter). Samma regler som servern. */
export function feedbackBlocked(text: string): 'link' | 'contact' | null {
  const t = text.toLowerCase();
  if (/(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|se|net|org|io|ru|cn|xyz|info|biz|top|link|shop|online|site|app)\b)/.test(t)) return 'link';
  if (/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/.test(t)) return 'contact';
  if (/[0-9]{8,}/.test(t.replace(/[^0-9]/g, '')) && /[0-9][0-9 ()+-]{7,}[0-9]/.test(t)) return 'contact';
  return null;
}

/** Anonym feedback från menyn: text, omdöme och lite sammanhang (bana, skepp, kvalitet). Ingen personinfo.
 *  Svarar 'ok' eller serverns skäl (link, contact, rate limit, too fast, duplicate, busy …), 'net' vid nätfel. */
export async function sendFeedback(text: string, mood: string, ctx: { kind: string; ship: string; diff: string; quality: string }): Promise<string> {
  const blocked = feedbackBlocked(text);
  if (blocked) return blocked;
  const url = import.meta.env.VITE_SUPABASE_URL || DEFAULT_URL;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY || DEFAULT_KEY;
  try {
    const r = await fetch(`${url}/rest/v1/rpc/submit_feedback`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p_text: text.slice(0, 500), p_mood: mood || null, p_track: currentTrack, p_ship: ctx.ship, p_diff: ctx.diff,
        p_quality: ctx.quality, p_kind: ctx.kind, p_device: deviceId(),
      }),
    });
    if (r.ok) return 'ok';
    const j = (await r.json().catch(() => null)) as { message?: string } | null;
    return j?.message ?? 'net';
  } catch {
    return 'net';
  }
}

/** Servern tar bara A–Z och 0–9. */
const asciiName = (n: string): string => n.toUpperCase().replace(/[ÅÄ]/g, 'A').replace(/Ö/g, 'O').replace(/[^A-Z0-9]/g, 'A').padEnd(3, 'A').slice(0, 3);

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
  dailyTop(day: string, n?: number): Promise<ScoreEntry[]>;
  dailyRank(day: string, ms: number): Promise<DailyRank>;
  dailySubmit(day: string, e: ScoreEntry): Promise<void>;
}
export function createStore(): AppStore {
  const url = import.meta.env.VITE_SUPABASE_URL || DEFAULT_URL;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY || DEFAULT_KEY;
  const local = new LocalStore();
  const remote = new SupabaseStore(url, key);
  const ld = new LocalDaily();
  const st: AppStore = {
    dailyTop: (day, n = MAX) => remote.dailyTop(day, n).then((r) => ((st.source = 'global'), r), () => ((st.source = 'local'), ld.top(day, n))),
    dailyRank: (day, ms) => remote.dailyRank(day, ms).then((r) => ((st.source = 'global'), r), () => ((st.source = 'local'), ld.rank(day, ms))),
    dailySubmit: async (day, e) => {
      ld.submit(day, e);
      await remote.dailySubmit(day, e).catch(() => undefined);
    },
    source: 'global',
    top: (n) => remote.top(n).then((r) => ((st.source = 'global'), r), () => ((st.source = 'local'), local.top(n))),
    qualifies: (ms) => remote.qualifies(ms).then((r) => ((st.source = 'global'), r), () => ((st.source = 'local'), local.qualifies(ms))),
    submit: async (e) => {
      await local.submit(e);
      const track = currentTrack;
      // kom tiden inte fram (nät, eller banan saknas på servern) – spara den och försök igen vid nästa start
      await remote.submit(e, track).catch(() => addPending(track, e));
    },
  };
  void flushPending(remote);
  return st;
}

/** Tider som inte kom fram till servern: den bästa per bana skickas igen vid nästa start. */
type Pending = Record<string, ScoreEntry>;
function addPending(track: string, e: ScoreEntry): void {
  const all = load<Pending>('pendingScores', {});
  if (!all[track] || e.ms < all[track].ms) all[track] = e;
  save('pendingScores', all);
}
async function flushPending(remote: SupabaseStore): Promise<void> {
  // engångsimport: bästa lokala tid per bana (tider som servern avvisade eller som aldrig kom fram)
  if (!load<boolean>('pendingSeeded2', false)) {
    for (const t of ['neon', 'sun', 'dusk', 'cyber', 'abyss', 'cryo', 'mecha', 'kaiten']) {
      const best = load<ScoreEntry[]>(t === 'neon' ? 'scores' : `scores.${t}`, []).sort((a, b) => a.ms - b.ms)[0];
      if (best) addPending(t, best);
    }
    save('pendingSeeded2', true);
  }
  const all = load<Pending>('pendingScores', {});
  for (const [track, e] of Object.entries(all)) {
    try {
      await remote.submit(e, track);
      const now = load<Pending>('pendingScores', {});
      if (now[track] && now[track].ms >= e.ms) delete now[track];
      save('pendingScores', now);
    } catch {
      /* försök igen nästa gång */
    }
  }
}
