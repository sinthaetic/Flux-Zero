import * as THREE from 'three';
import { load, save } from '../storage';
import { lapMedal, bestFor, medalMs, type LapMedal } from './medals';
import { Probe, type Skin } from './skins';
import { buildSkin, SKIN_GLOW } from './skins2';
import { FORMS } from './shipmodels';

/**
 * Utseende i lager: skin (tillbehör som ändrar formen) och lack (färg och material ovanpå).
 * Inget av det påverkar fysiken. Lacken målas i skeppets shader utifrån texturen:
 * ljus lack byter färg, mättade accenter tar accentfärgen och glödande delar tar glödfärgen.
 */

export interface Lack {
  id: string;
  /** veckonummer för veckolacker */
  week?: number;
  prim: [number, number, number];
  acc: [number, number, number];
  glow: [number, number, number];
  /** metall, råhet, klarlack, 1 = använd */
  mat: [number, number, number, number];
  /** hur mycket glansen dämpas (matta lacker) */
  spec: number;
}

export interface Look {
  skin: string;
  lack: string;
  /** egen siluett för skeppet; saknas = originalet */
  form?: string;
}
export type LookKind = 'skin' | 'lack' | 'form';

export const TRACK_IDS = ['neon', 'sun', 'dusk', 'cyber', 'abyss', 'cryo', 'mecha', 'kaiten'] as const;
const SHIP_IDS = ['vektor', 'kestrel', 'bastion', 'shard', 'corvid', 'mammoth', 'helix', 'ember'] as const;

const PREVIEW = !!import.meta.env.VITE_SHIP_PREVIEW;
/** Förhandsversionen kan låsa upp allt för provtittning; annars gäller samma lås som i spelet. */
export const pvOpen = (): boolean => PREVIEW && load<boolean>('pvOpen2', true);

const FIXED: Lack[] = [
  { id: 'std', prim: [1, 1, 1], acc: [1, 1, 1], glow: [1, 1, 1], mat: [0, 0, 0, 0], spec: 0 },
  { id: 'tech', prim: [0.028, 0.03, 0.033], acc: [1.0, 0.32, 0.04], glow: [1.0, 0.32, 0.04], mat: [0.0, 0.85, 0.0, 1], spec: 0.75 },
  { id: 'gold', prim: [1.0, 0.55, 0.08], acc: [0.025, 0.022, 0.02], glow: [1.0, 0.8, 0.4], mat: [1.0, 0.3, 0.35, 1], spec: 0 },
];

export const SKINS = ['none', 'abyss', 'cryo', 'neon', 'mecha', 'dusk', 'sun', 'cyber', 'kaiten'] as const;
const SKIN_CSS: Record<string, [string, string]> = { none: ['#3a4256', '#c9d3e6'], abyss: ['#06303a', '#2affd0'], cryo: ['#cfefff', '#3a86ff'], neon: ['#ff2bd6', '#19e6ff'], mecha: ['#2b2e34', '#ffa020'], dusk: ['#1b1513', '#ff5a1a'], sun: ['#ffd27a', '#7ad8ff'], cyber: ['#0a1a2a', '#19e6ff'], kaiten: ['#1a0a24', '#ff2bd6'] };

// ---------------------------------------------------------------- veckan

/** ISO-vecka: år och veckonummer. */
export function isoWeek(d = new Date()): { year: number; week: number } {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return { year: t.getUTCFullYear(), week: Math.ceil(((t.getTime() - y0.getTime()) / 86400000 + 1) / 7) };
}
const weekId = (w: { year: number; week: number }): string => `w${w.year}-${w.week}`;

function rng(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let x = h;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
const hsl = (h: number, s: number, l: number): [number, number, number] => {
  const c = new THREE.Color().setHSL(((h % 1) + 1) % 1, s, l);
  return [c.r, c.g, c.b];
};

/** Veckans lack räknas fram ur veckan: samma för alla spelare, kommer aldrig tillbaka. */
export function weeklyLack(w = isoWeek()): Lack {
  const r = rng(weekId(w) + 'lack');
  const h = r();
  const style = Math.floor(r() * 3);
  const accH = h + (r() < 0.5 ? 0.5 : 0.33) + (r() - 0.5) * 0.08;
  const acc = hsl(accH, 1, 0.55);
  if (style === 0) return { id: weekId(w), week: w.week, prim: hsl(h, 0.35 + r() * 0.3, 0.8), acc, glow: acc, mat: [0, 0, 0, 0], spec: 0 };
  if (style === 1) return { id: weekId(w), week: w.week, prim: hsl(h, 0.6, 0.12 + r() * 0.08), acc, glow: acc, mat: [0.45, 0.4, 0.15, 1], spec: 0.3 };
  return { id: weekId(w), week: w.week, prim: hsl(h, 0.85, 0.4), acc: hsl(h + 0.12, 1, 0.55), glow: hsl(h + 0.12, 1, 0.55), mat: [0.2, 0.3, 0.6, 1], spec: 0 };
}

/** Veckans uppdrag: bana och skepp väljs ur veckan, målet är guldtiden på varvet. */
export function weeklyTask(w = isoWeek()): { track: string; ship: string; ms: number } {
  const r = rng(weekId(w) + 'task');
  const track = TRACK_IDS[Math.floor(r() * TRACK_IDS.length)];
  const ship = SHIP_IDS[Math.floor(r() * SHIP_IDS.length)];
  return { track, ship, ms: medalMs(track, 'gold') };
}

const prevWeek = (_w: { year: number; week: number }, n: number): { year: number; week: number } => {
  const d = new Date();
  d.setDate(d.getDate() - 7 * n);
  return isoWeek(d);
};

function owned(): string[] {
  const o = load<string[]>('lacksOwned', []);
  // förhandsversionen: några tidigare veckors lacker finns redan (och några är missade), så att man ser hur samlingen blir
  if (pvOpen()) for (const n of [1, 2, 4, 5, 7, 8, 9, 11, 12, 13, 15]) { const id = weekId(prevWeek(isoWeek(), n)); if (!o.includes(id)) o.push(id); }
  return o;
}

/** Anropas efter ett lopp. Ger veckans lack om uppdraget klarades. */
export function checkWeekly(track: string, ship: string, bestLapMs: number): Lack | null {
  const task = weeklyTask();
  const lack = weeklyLack();
  const o = load<string[]>('lacksOwned', []);
  if (o.includes(lack.id) || track !== task.track || ship !== task.ship || !(bestLapMs <= task.ms)) return null;
  o.push(lack.id);
  save('lacksOwned', o);
  return lack;
}

function lackById(id: string): Lack | null {
  const f = FIXED.find((l) => l.id === id);
  if (f) return f;
  const m = /^w(\d+)-(\d+)$/.exec(id);
  return m ? weeklyLack({ year: +m[1], week: +m[2] }) : null;
}

// ---------------------------------------------------------------- upplåsning

const medalRank: Record<LapMedal, number> = { flux: 4, gold: 3, silver: 2, bronze: 1, none: 0 };
const countAt = (m: LapMedal): number => TRACK_IDS.filter((t) => medalRank[lapMedal(t, bestFor(t))] >= medalRank[m]).length;

export type Req =
  | { kind: 'free' }
  | { kind: 'medals'; medal: LapMedal; n: number; have: number }
  | { kind: 'track'; medal: LapMedal; track: string; have: LapMedal; ms: number }
  | { kind: 'ship'; ship: string; n: number; have: number; next: string }
  | { kind: 'weekly'; track: string; ship: string; ms: number; week: number };

export interface LookOption {
  id: string;
  locked: boolean;
  req: Req;
  /** färger för knappen (css) */
  css: [string, string];
  week?: number;
}

const css = (c: [number, number, number]): string => '#' + new THREE.Color(c[0], c[1], c[2]).getHexString();

function lackReq(id: string): Req {
  if (id === 'tech') return { kind: 'medals', medal: 'silver', n: 4, have: countAt('silver') };
  if (id === 'gold') return { kind: 'medals', medal: 'gold', n: 8, have: countAt('gold') };
  if (id.startsWith('w')) { const t = weeklyTask(); return { kind: 'weekly', ...t, week: isoWeek().week }; }
  return { kind: 'free' };
}
function reqMet(r: Req, id: string): boolean {
  if (r.kind === 'free') return true;
  if (r.kind === 'medals' || r.kind === 'ship') return r.have >= r.n;
  if (r.kind === 'track') return medalRank[r.have] >= medalRank[r.medal];
  return owned().includes(id);
}

/** Banor där man har kört ett guldvarv, per skepp. Bästa tiden sparas annars utan skepp, så räkningen börjar när formerna finns. */
const FORM_GOLDS = 2;
const shipGolds = (ship: string): string[] => (load<Record<string, string[]>>('shipGold', {}) ?? {})[ship] ?? [];
/** Anropas efter varje lopp. Ger antalet guldbanor med skeppet om loppet gav en ny, annars 0. */
export function noteShipGold(track: string, ship: string, bestLapMs: number): number {
  const have = shipGolds(ship);
  if (!(TRACK_IDS as readonly string[]).includes(track) || have.includes(track) || medalRank[lapMedal(track, bestLapMs)] < medalRank.gold) return 0;
  save('shipGold', { ...load<Record<string, string[]>>('shipGold', {}), [ship]: [...have, track] });
  return have.length + 1;
}
function shipReq(ship: string): Req {
  const have = shipGolds(ship);
  // förslag på nästa bana: den där ens bästa tid ligger närmast (eller under) guldtiden
  const left = TRACK_IDS.filter((id) => !have.includes(id));
  const gap = (id: string): number => bestFor(id) / medalMs(id, 'gold');
  const next = left.reduce((a, b) => (gap(b) < gap(a) ? b : a), left[0] ?? TRACK_IDS[0]);
  return { kind: 'ship', ship, n: FORM_GOLDS, have: have.length, next };
}
/** Skeppets form, om den fortfarande är låst: visar hur långt man har kommit i rutan efter loppet. */
export function formReward(ship: string): { id: string; n: number; have: number } | null {
  const o = formOptions(ship).find((x) => x.locked);
  return o && o.req.kind === 'ship' ? { id: o.id, n: o.req.n, have: o.req.have } : null;
}

/** Former som skeppet kan ha (originalet först), tomt om det bara finns en. Guld på två banor med skeppet låser upp. */
export function formOptions(ship: string): LookOption[] {
  const ids = Object.keys(FORMS).filter((id) => FORMS[id].ship === ship);
  if (!ids.length) return [];
  const req = shipReq(ship);
  return [
    { id: 'std', locked: false, req: { kind: 'free' }, css: ['', ''] },
    ...ids.map((id): LookOption => ({ id, req, locked: !pvOpen() && !reqMet(req, id), css: ['', ''] })),
  ];
}

export function lookOptions(): { skins: LookOption[]; lacks: LookOption[] } {
  const skins: LookOption[] = SKINS.map((id) => {
    // ett banskin låses upp med Flux-medalj på banan med samma namn
    const req: Req = id !== 'none' ? { kind: 'track', medal: 'flux', track: id, have: lapMedal(id, bestFor(id)), ms: medalMs(id, 'flux') } : { kind: 'free' };
    return { id, req, locked: !pvOpen() && !reqMet(req, id), css: SKIN_CSS[id] };
  });
  const cur = weeklyLack();
  const ids = ['std', 'tech', 'gold', ...owned().filter((i) => i !== cur.id).sort().reverse(), cur.id];
  const lacks: LookOption[] = ids.map((id) => {
    const l = lackById(id)!;
    const req = lackReq(id);
    const isCur = id === cur.id;
    const locked = isCur ? !owned().includes(id) : !pvOpen() && !reqMet(req, id);
    return { id, req, locked, css: id === 'std' ? ['#dfe6f5', '#ff2bd6'] : [css(l.prim), css(l.acc)], week: l.week };
  });
  return { skins, lacks };
}

/** Första veckan spelaren fanns med: samlingen visar veckor därifrån, missade som tomma rutor. */
function since(): Date {
  if (pvOpen()) { const d = new Date(); d.setDate(d.getDate() - 7 * 16); return d; }
  let s = load<string | null>('lookSince', null);
  if (!s) { s = new Date().toISOString().slice(0, 10); save('lookSince', s); }
  return new Date(s + 'T12:00:00');
}

export interface CollectionWeek { id: string; week: number; owned: boolean; current: boolean; css: [string, string] }
/** Alla veckor sedan spelaren började, nyast först, grupperade per år. */
export function lackCollection(): { year: number; weeks: CollectionWeek[] }[] {
  const have = owned();
  const now = isoWeek();
  const seen = new Set<string>();
  const list: CollectionWeek[] = [];
  const d = since();
  const end = new Date();
  end.setDate(end.getDate() + 1);
  for (; d <= end; d.setDate(d.getDate() + 7)) {
    const w = isoWeek(d);
    const id = weekId(w);
    if (seen.has(id)) continue;
    seen.add(id);
    const l = weeklyLack(w);
    list.push({ id, week: w.week, owned: have.includes(id), current: id === weekId(now), css: [css(l.prim), css(l.acc)] });
  }
  if (!seen.has(weekId(now))) { const l = weeklyLack(now); list.push({ id: weekId(now), week: now.week, owned: have.includes(weekId(now)), current: true, css: [css(l.prim), css(l.acc)] }); }
  const years = new Map<number, CollectionWeek[]>();
  for (const w of list.reverse()) {
    const y = +w.id.slice(1, 5);
    if (!years.has(y)) years.set(y, []);
    years.get(y)!.push(w);
  }
  return [...years.entries()].sort((a, b) => b[0] - a[0]).map(([year, weeks]) => ({ year, weeks }));
}

export function lookFor(ship: string): Look {
  const all = load<Record<string, Look>>('looks', {});
  const l = all[ship] ?? { skin: 'none', lack: 'std' };
  const o = lookOptions();
  if (o.skins.find((s) => s.id === l.skin)?.locked !== false) l.skin = 'none';
  if (o.lacks.find((s) => s.id === l.lack)?.locked !== false) l.lack = 'std';
  if (l.form && formOptions(ship).find((s) => s.id === l.form)?.locked !== false) delete l.form;
  return l;
}
export function setLookFor(ship: string, kind: LookKind, id: string): void {
  const all = load<Record<string, Look>>('looks', {});
  const l = all[ship] ?? { skin: 'none', lack: 'std' };
  if (kind === 'form' && id === 'std') delete l.form;
  else l[kind] = id;
  all[ship] = l;
  save('looks', all);
}
/** Skinet som hör till banan, om det fortfarande är låst (för rutan efter loppet och menyn). */
export function trackReward(track: string): { id: string; ms: number } | null {
  const o = lookOptions().skins.find((x) => x.id === track);
  return o?.locked && o.req.kind === 'track' ? { id: o.id, ms: o.req.ms } : null;
}
export const lookKey = (l: Look | null): string => (l ? `${l.skin}|${l.lack}|${l.form ?? ''}` : '');

// ---------------------------------------------------------------- påklädning

const FRAG = /* glsl */ `#include <map_fragment>
{
  // masker utifrån skeppets egna färger: grundlacken blir lackens färg, ränderna accentfärgen
  vec3 c = diffuseColor.rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float mx = max(c.r, max(c.g, c.b)); float mn = min(c.r, min(c.g, c.b));
  float sat = (mx - mn) / max(mx, 1e-4);
  vec3 n = c / max(mx, 1e-4);
  float a1 = (1.0 - smoothstep(0.2, 0.42, length(n - uLkS1.rgb))) * uLkS1.a;
  float a2 = (1.0 - smoothstep(0.2, 0.42, length(n - uLkS2.rgb))) * uLkS2.a;
  float accent = max(a1, a2) * smoothstep(0.22, 0.42, sat);
  float near = 1.0 - smoothstep(0.2, 0.42, length(n - uLkBase.rgb));
  float paint = near * smoothstep(uLkBase.a * 0.22, uLkBase.a * 0.55, l) * (1.0 - accent);
  lkPaint = paint;
  float rel = clamp(l / max(uLkBase.a, 0.05), 0.0, 1.6);
  vec3 col = mix(c, uLkPrim * clamp(rel * 1.1, 0.0, 1.15), paint);
  col = mix(col, uLkAcc * clamp(mx * 1.3, 0.3, 1.3), accent);
  diffuseColor.rgb = col;
}`;

export interface ShipColors { base: string; stripe: string; stripe2: string }

/** färgens riktning (delad med största kanalen) i xyz och mättnad/ljushet i w */
function chroma(hex: string, k = 0.72): THREE.Vector4 {
  const c = new THREE.Color(hex);
  const mx = Math.max(c.r, c.g, c.b, 1e-4);
  return new THREE.Vector4(c.r / mx, c.g / mx, c.b / mx, k);
}

function paintMat(src: THREE.MeshStandardMaterial, l: Lack, sc: ShipColors): THREE.MeshStandardMaterial {
  const m = src.clone();
  const lum = (h: string): number => { const c = new THREE.Color(h); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };
  const satOf = (h: string): number => { const c = new THREE.Color(h); const mx = Math.max(c.r, c.g, c.b, 1e-4); return (mx - Math.min(c.r, c.g, c.b)) / mx; };
  // basens w = dess ljushet i texturen (färgen bakas med 0,72), ränderna w = 1 om de är färgstarka nog att räknas som accent
  const base = chroma(sc.base, lum(sc.base) * 0.72);
  // nästan vit/grå grundlack: räkna all neutral yta som lack
  if (satOf(sc.base) < 0.25) base.set(1, 1, 1, base.w);
  const s1 = chroma(sc.stripe, satOf(sc.stripe) > 0.4 ? 1 : 0);
  const s2 = chroma(sc.stripe2, satOf(sc.stripe2) > 0.4 ? 1 : 0);
  const U = {
    uLkPrim: { value: new THREE.Color(...l.prim) },
    uLkAcc: { value: new THREE.Color(...l.acc) },
    uLkMat: { value: new THREE.Vector4(...l.mat) },
    uLkSpec: { value: l.spec },
    uLkBase: { value: base },
    uLkS1: { value: s1 },
    uLkS2: { value: s2 },
  };
  const prevB = src.onBeforeCompile;
  const prevK = src.customProgramCacheKey.bind(src);
  m.customProgramCacheKey = () => prevK() + '|lack';
  m.onBeforeCompile = (sh, r) => {
    prevB.call(src, sh, r);
    Object.assign(sh.uniforms, U);
    sh.fragmentShader =
      'uniform vec3 uLkPrim; uniform vec3 uLkAcc; uniform vec4 uLkMat; uniform float uLkSpec; uniform vec4 uLkBase; uniform vec4 uLkS1; uniform vec4 uLkS2;\nfloat lkPaint = 0.0;\n' +
      sh.fragmentShader
        .replace('#include <map_fragment>', FRAG)
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = mix(metalnessFactor, uLkMat.x, lkPaint * uLkMat.w);')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, uLkMat.y, lkPaint * uLkMat.w);')
        .replace(
          '#include <lights_physical_fragment>',
          '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\n material.clearcoat = mix(material.clearcoat, uLkMat.z, lkPaint * uLkMat.w);\n#endif\n material.specularColor *= 1.0 - lkPaint * uLkMat.w * uLkSpec; material.specularF90 *= 1.0 - lkPaint * uLkMat.w * uLkSpec;',
        );
  };
  return m;
}

/** Veckonumret som tävlingsnummer: lysande siffror i lackens accentfärg med mörk kant. */
function numberTexture(n: number, acc: [number, number, number]): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  const col = '#' + new THREE.Color(...acc).getHexString();
  const txt = String(n).padStart(2, '0');
  g.font = '900 104px Orbitron, Rajdhani, system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  // snedställd list bakom siffrorna, som på ett racingnummer
  g.save();
  g.translate(128, 64);
  g.transform(1, 0, -0.22, 1, 0, 0);
  g.fillStyle = 'rgba(4, 6, 16, 0.78)';
  g.fillRect(-112, -52, 224, 104);
  g.fillStyle = col;
  g.fillRect(-112, 40, 224, 8);
  g.restore();
  g.save();
  g.translate(128, 62);
  g.transform(1, 0, -0.16, 1, 0, 0);
  g.shadowColor = col;
  g.shadowBlur = 18;
  g.fillStyle = col;
  g.fillText(txt, 0, 0);
  g.shadowBlur = 0;
  g.lineWidth = 3;
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.strokeText(txt, 0, 0);
  g.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Nummerskyltar på skeppets sidor och på ryggen (den syns bakifrån i loppet). */
function numberDecals(model: THREE.Object3D, root: THREE.Object3D, n: number, acc: [number, number, number]): { group: THREE.Group; dispose(): void } {
  const pr = new Probe(model, root);
  const L = pr.len, cx = pr.cx;
  const tex = numberTexture(n, acc);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, side: THREE.DoubleSide, toneMapped: false });
  const w = L * 0.15;
  const geo = new THREE.PlaneGeometry(w, w / 2);
  const grp = new THREE.Group();
  grp.name = 'week_number';
  for (const sgn of [-1, 1]) {
    const p = pr.side(pr.z(0.5), sgn, L * 0.03);
    if (!p) continue;
    const m = new THREE.Mesh(geo, mat);
    m.position.set(p.x + sgn * L * 0.006, p.y, p.z);
    m.rotation.y = sgn * Math.PI / 2; // läses rätt från båda sidor (framåt är −z)
    grp.add(m);
  }
  // på ryggen bakom mitten, vänd så att det läses från jaktkameran bakom
  // ytan: hög percentil av höjden (antenner och spröt ska inte lyfta skylten)
  const zt = pr.z(0.8);
  const ys = pr.pts.filter((q) => Math.abs(q.x - cx) < L * 0.05 && Math.abs(q.z - zt) < L * 0.04).map((q) => q.y).sort((a, b) => a - b);
  const ty = ys.length ? ys[Math.floor(ys.length * 0.8)] : pr.topY(cx, zt, L * 0.04);
  const top = new THREE.Mesh(geo, mat);
  top.position.set(cx, ty + L * 0.008, zt);
  top.rotation.x = -Math.PI / 2;
  grp.add(top);
  root.add(grp);
  return { group: grp, dispose() { root.remove(grp); geo.dispose(); mat.dispose(); tex.dispose(); } };
}

export interface Dressing {
  skin: Skin | null;
  /** glödfärg för motorerna, null = skeppets egen */
  glow: number | null;
  /** lacken (null = standard) */
  lack: Lack | null;
  dispose(): void;
}

/**
 * Klä skeppet: lacken på skrovets material (egna kopior, så att andra skepp av samma sort inte påverkas)
 * och skinnets tillbehör på `root` (skeppets kropp).
 */
export function dress(
  model: THREE.Object3D,
  root: THREE.Object3D,
  engines: THREE.Vector3[],
  look: Look | null,
  glowTex: THREE.Texture,
  register: (m: THREE.MeshStandardMaterial) => void,
  colors: ShipColors,
): Dressing {
  const made: THREE.Material[] = [];
  const swaps: [THREE.Mesh, THREE.Material | THREE.Material[]][] = [];
  const lack = look ? lackById(look.lack) : null;
  const useLack = lack && lack.id !== 'std' ? lack : null;
  if (useLack) {
    const cache = new Map<THREE.Material, THREE.Material>();
    const glowCol = new THREE.Color(...useLack.glow);
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const src = mesh.material as THREE.MeshStandardMaterial;
      if (!src.isMeshStandardMaterial) return;
      let m = cache.get(src) as THREE.MeshStandardMaterial | undefined;
      if (!m) {
        const glowing = !!src.emissive && src.emissive.getHex() !== 0;
        if (glowing) {
          m = src.clone();
          m.emissive.copy(glowCol);
          m.color.copy(glowCol);
        } else if (!src.transparent && src.opacity >= 1 && !/glass|canopy|cockpit|visor/i.test(src.name)) {
          m = paintMat(src, useLack, colors);
          register(m);
        } else return;
        made.push(m);
        cache.set(src, m);
      }
      swaps.push([mesh, mesh.material]);
      mesh.material = m;
    });
  }
  const num = useLack?.week ? numberDecals(model, root, useLack.week, useLack.acc) : null;
  let skin: Skin | null = null;
  if (look && look.skin !== 'none') {
    skin = buildSkin(look.skin, model, root, engines, glowTex, register);
    if (skin) root.add(skin.group);
  }
  const glow = useLack ? new THREE.Color(...useLack.glow).getHex() : skin && look ? SKIN_GLOW[look.skin] ?? null : null;
  return {
    skin,
    glow,
    lack: useLack,
    dispose() {
      if (skin) { root.remove(skin.group); skin.dispose(); }
      num?.dispose();
      for (const [mesh, orig] of swaps) mesh.material = orig;
      for (const m of made) m.dispose();
    },
  };
}
