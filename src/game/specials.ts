import type { Ship } from './ship';
import type { ShipId } from './shipmodels';

/**
 * Skeppens egna specialer. Mätaren laddas av bra körning (fart, ligga i släpet, köra nära andra),
 * tappar vid räckesskrap och träffar. Fylld mätare = en aktivering med kort verkan och en nackdel.
 */
export type SpecialId = 'jammer' | 'slip' | 'fortress' | 'ram' | 'dash' | 'glide' | 'overcharge' | 'afterburner';

export const SHIP_SPECIAL: Record<ShipId, SpecialId> = {
  vektor: 'jammer',
  kestrel: 'slip',
  bastion: 'fortress',
  mammoth: 'ram',
  shard: 'dash',
  corvid: 'glide',
  helix: 'overcharge',
  ember: 'afterburner',
};

interface SpecDef {
  /** verkan i sekunder (0 = ögonblicklig) */
  dur: number;
  /** nackdel efteråt i sekunder */
  after: number;
  /** laddningstakt (1 = ungefär ett varv) */
  fill: number;
  /** färg på skimret runt skeppet */
  color: number;
}

export const SPECIALS: Record<SpecialId, SpecDef> = {
  jammer: { dur: 6, after: 0, fill: 1, color: 0x7cf2ff },
  slip: { dur: 8, after: 0, fill: 1, color: 0x9dff5a },
  fortress: { dur: 6, after: 0, fill: 0.95, color: 0x4a8cff },
  ram: { dur: 4, after: 0, fill: 1, color: 0xff7a1a },
  dash: { dur: 0.6, after: 0, fill: 1.8, color: 0xff4fd8 },
  glide: { dur: 8, after: 0, fill: 1.1, color: 0xb8f0ff },
  overcharge: { dur: 4, after: 8, fill: 0.9, color: 0xffe14a },
  afterburner: { dur: 3, after: 2, fill: 0.9, color: 0xff5a2a },
};

/** Grundladdning per sekund: ~45 s ren körning för en full mätare. */
const BASE_FILL = 1 / 45;

/** Nollställ alla modifierare (anropas varje bildruta innan specialen sätter sina). */
function resetMods(s: Ship): void {
  s.spTop = 1;
  s.spAcc = 1;
  s.spHand = 1;
  s.spMass = 1;
  s.spRegen = 1;
  s.spGrav = 1;
  s.spInf = false;
  s.spForceBoost = false;
  s.spNoKO = false;
  s.spNoFall = false;
  s.spJam = false;
  s.spGuard = false;
  s.spRam = false;
}

export interface SpecialCtx {
  ships: Ship[];
  /** avstånd längs banan b - a, inlindat till ±L/2 */
  ds(a: Ship, b: Ship): number;
  racing: boolean;
}

export function specialOf(s: Ship): SpecialId {
  return SHIP_SPECIAL[s.def.id as ShipId] ?? 'jammer';
}

/** Störsändaren och murbräckan verkar bara på andra skepp och deras föremål. Ensam på banan gör de bara skeppet långsammare. */
export const needsRivals = (s: Ship): boolean => specialOf(s) === 'jammer' || specialOf(s) === 'ram';

/** Ladda mätaren, räkna ner verkan/nackdel och sätt skeppets modifierare för den här bildrutan. */
export function updateSpecial(s: Ship, dt: number, ctx: SpecialCtx): void {
  const id = specialOf(s);
  const D = SPECIALS[id];
  resetMods(s);
  s.spColor = D.color;
  if (!ctx.racing) return;
  // laddning (inte medan specialen verkar eller i nackdelsfasen)
  if (s.spT <= 0 && s.spAfter <= 0 && s.spCharge < 1 && s.koT <= 0) {
    let r = 0;
    if (s.speed > 150 && !s.scrape) r += BASE_FILL;
    for (const o of ctx.ships) {
      if (o === s || o.koT > 0 || o.fork !== s.fork) continue;
      const d = ctx.ds(s, o);
      const dx = Math.abs(o.x - s.x);
      if (d > 4 && d < 45 && dx < 5) r += BASE_FILL * 1.2; // i släpet
      else if (Math.abs(d) < 12 && dx < 9) r += BASE_FILL * 0.6; // sida vid sida
    }
    if (s.scrape) r -= 0.12;
    s.spCharge = Math.max(0, Math.min(1, s.spCharge + r * D.fill * dt));
  }
  if (s.spinT > 0 && !s.spHitSeen) {
    s.spHitSeen = true;
    s.spCharge = Math.max(0, s.spCharge - 0.2); // träffad: tappar laddning
  } else if (s.spinT <= 0) s.spHitSeen = false;

  if (s.spT > 0) {
    s.spT = Math.max(0, s.spT - dt);
    applyActive(s, id, ctx);
    if (s.spT <= 0) {
      s.spAfter = D.after;
      if (id === 'overcharge') s.energy = 0;
    }
  } else if (s.spAfter > 0) {
    s.spAfter = Math.max(0, s.spAfter - dt);
    applyAfter(s, id);
  }
}

function applyActive(s: Ship, id: SpecialId, ctx: SpecialCtx): void {
  switch (id) {
    case 'jammer':
      // störsändare: missiler tappar låsningen, minor reagerar inte – men egna föremål går inte att använda
      s.spJam = true;
      s.spTop = 0.98;
      break;
    case 'slip': {
      // släpström: en direkt knuff vid aktivering, lite extra fart hela tiden och mycket extra bakom andra skepp
      let behind = false;
      for (const o of ctx.ships) {
        if (o === s || o.koT > 0 || o.fork !== s.fork) continue;
        const d = ctx.ds(s, o);
        if (d > 3 && d < 70 && Math.abs(o.x - s.x) < 7) behind = true;
      }
      const kick = s.spT > SPECIALS.slip.dur - 1.2; // första 1,2 s: full boost
      if (kick) s.spForceBoost = true;
      if (behind) {
        s.spTop = 1.14;
        s.spAcc = 1.7;
      }
      break;
    }
    case 'fortress':
      // fästning: tål en träff i taget (ingen snurr), tung och kan inte prejas – men lite långsammare
      s.spGuard = true;
      s.spMass = 3;
      s.spNoKO = true;
      s.spTop = 0.95;
      break;
    case 'ram':
      // murbräcka: knuffar undan allt den kör på, kan inte prejas – men segare acceleration och styrning
      s.spMass = 5;
      s.spRam = true;
      s.spNoKO = true;
      s.spAcc = 0.6;
      s.spHand = 0.8;
      break;
    case 'dash':
      // sidohopp: kort stund där föremål inte biter
      s.spGuard = true;
      break;
    case 'glide':
      // glidflykt: faller inte i hål, lätt i luften och bättre styrning där
      s.spNoFall = true;
      s.spGrav = 0.4;
      s.spHand = 1.12;
      break;
    case 'overcharge':
      // överladdning: obegränsad boost en kort stund
      s.spInf = true;
      s.energy = 1;
      s.spTop = 1.04;
      break;
    case 'afterburner':
      // efterbrännare: kraftigaste boosten, men svår att styra
      s.spForceBoost = true;
      s.spTop = 1.16;
      s.spAcc = 1.5;
      s.spHand = 0.65;
      break;
  }
}

function applyAfter(s: Ship, id: SpecialId): void {
  if (id === 'overcharge') s.spRegen = 0.35; // tom mätare som fylls långsamt
  if (id === 'afterburner') s.spTop = 0.82; // överhettad motor
}

/** Försök aktivera specialen. `steer` = styrriktning (för sidohoppet). Returnerar true om den tändes. */
export function activateSpecial(s: Ship, steer: number): boolean {
  if (s.spCharge < 1 || s.spT > 0 || s.spAfter > 0 || s.koT > 0 || s.flight) return false;
  const id = specialOf(s);
  s.spCharge = 0;
  s.spT = SPECIALS[id].dur;
  if (id === 'dash') {
    const dir = Math.abs(steer) > 0.15 ? Math.sign(steer) : s.x > 0 ? -1 : 1;
    s.kick += dir * 26;
    s.speed *= 0.97;
  }
  if (id === 'jammer') s.spJamPulse = 1;
  return true;
}

/** Datorns val: när är det läge att använda specialen? */
export function aiWantsSpecial(s: Ship, ctx: SpecialCtx, threatened: boolean, dt: number): boolean {
  if (s.spCharge < 1 || s.spT > 0 || s.spAfter > 0) return false;
  const id = specialOf(s);
  let ahead = false;
  let near = false;
  for (const o of ctx.ships) {
    if (o === s || o.koT > 0 || o.fork !== s.fork) continue;
    const d = ctx.ds(s, o);
    const dx = Math.abs(o.x - s.x);
    if (d > 3 && d < 60 && dx < 7) ahead = true;
    if (Math.abs(d) < 10 && dx < 6) near = true;
  }
  switch (id) {
    case 'jammer':
      return threatened;
    case 'fortress':
      return threatened || near;
    case 'dash':
      return threatened || (ahead && Math.random() < dt * 0.5); // väjer eller kör om
    case 'slip':
      return ahead;
    case 'ram':
      return near || ahead;
    default:
      return Math.random() < dt * 0.25; // överladdning, efterbrännare, glid: inom några sekunder när den är laddad
  }
}
