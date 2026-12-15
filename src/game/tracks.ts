import { SECRET_IN1, type TrackDef, type ForkDef } from './track';
import type { StringKey } from '../strings';

type P = [number, number, number];

/** Enkel "sköldpadda" för att rita banor: rakor, högersvängar (r) och vänstersvängar (l) med höjdändring. */
export function turtle() {
  const pts: P[] = [[0, 0, 0]];
  let x = 0, y = 0, z = 0, th = 0;
  const marks: Record<string, number> = {};
  const heads: Record<string, number> = {};
  const api = {
    fwd(len: number, dy = 0) {
      const n = Math.max(1, Math.ceil(len / 90));
      for (let i = 1; i <= n; i++) {
        x += (Math.cos(th) * len) / n;
        z += (Math.sin(th) * len) / n;
        y += dy / n;
        pts.push([x, y, z]);
      }
      return api;
    },
    /** dir +1 = höger, −1 = vänster */
    turn(dir: 1 | -1, deg: number, r: number, dy = 0) {
      const n = Math.max(2, Math.ceil(deg / 18));
      const step = (deg * Math.PI) / 180 / n;
      for (let i = 1; i <= n; i++) {
        // ackord av cirkelbåge
        const mid = th + (dir * step) / 2;
        const chord = 2 * r * Math.sin(step / 2);
        x += Math.cos(mid) * chord;
        z += Math.sin(mid) * chord;
        th += dir * step;
        y += dy / n;
        pts.push([x, y, z]);
      }
      return api;
    },
    /** Vertikal loop (cirkel i lodrätt plan). `shift` flyttar utfarten i sidled (+ = höger) så in- och utfart inte krockar. */
    loop(r: number, shift: number, name: string) {
      api.mark(name + 'a');
      const n = Math.max(24, Math.ceil((r * 2 * Math.PI) / 12));
      const fx = Math.cos(th), fz = Math.sin(th), rx = -Math.sin(th), rz = Math.cos(th);
      const x0 = x, y0 = y, z0 = z;
      for (let i = 1; i <= n; i++) {
        const ph = (2 * Math.PI * i) / n;
        const f = r * Math.sin(ph), u = r * (1 - Math.cos(ph)), lat = (shift * ph) / (2 * Math.PI);
        pts.push([x0 + fx * f + rx * lat, y0 + u, z0 + fz * f + rz * lat]);
      }
      x = x0 + rx * shift;
      z = z0 + rz * shift;
      return api.mark(name + 'b');
    },
    mark(name: string) {
      marks[name] = pts.length - 1;
      heads[name] = th;
      return api;
    },
    /** Hopp: vägen saknas över `len` enheter. */
    jump(len: number, name: string) {
      api.mark(name + 'a');
      api.fwd(len);
      return api.mark(name + 'b');
    },
    /** Smalt parti börjar här (avslutas med mark(name+'b')). */
    narrowFrom(name: string) {
      return api.mark(name + 'a');
    },
    /** Hål: halva vägen saknas över `len` enheter. */
    hole(len: number, name: string) {
      api.mark(name + 'a');
      api.fwd(len);
      return api.mark(name + 'b');
    },
    /**
     * Stänger slingan: Dubins-väg (båge–rak–båge) från nuvarande pose till (−lead, 0) med riktning 0, sedan `lead` rakt fram till origo.
     * Höjdskillnaden tillbaka till y = 0 fördelas jämnt över den tillagda sträckan. Returnerar false om ingen väg med radien r finns.
     */
    closeLoop(r: number, lead = 220) {
      const gx = -lead, gz = 0, gth = 0;
      const TAU = Math.PI * 2;
      const mod = (a: number) => ((a % TAU) + TAU) % TAU;
      let best: { s1: 1 | -1; s2: 1 | -1; a1: number; L: number; a2: number } | null = null;
      for (const s1 of [1, -1] as const) {
        for (const s2 of [1, -1] as const) {
          // cirklarnas medelpunkter (th ökar för dir = +1)
          const c1x = x - s1 * r * Math.sin(th), c1z = z + s1 * r * Math.cos(th);
          const c2x = gx - s2 * r * Math.sin(gth), c2z = gz + s2 * r * Math.cos(gth);
          const dx = c2x - c1x, dz = c2z - c1z;
          const d = Math.hypot(dx, dz);
          const phi = Math.atan2(dz, dx);
          const cands: Array<{ psi: number; L: number }> = [];
          if (s1 === s2) cands.push({ psi: phi, L: d });
          else if (d >= 2 * r) {
            const al = Math.asin((2 * r) / d);
            const L = Math.sqrt(d * d - 4 * r * r);
            cands.push({ psi: phi + s1 * al, L }, { psi: phi - s1 * al, L });
          }
          for (const c of cands) {
            // simulera för att verifiera att just denna tangent ger rätt slutpose
            const a1 = mod(s1 * (c.psi - th));
            const a2 = mod(s2 * (gth - c.psi));
            let px = x, pz = z, pth = th;
            const arc = (sg: number, ang: number) => {
              const cx = px - sg * r * Math.sin(pth), cz = pz + sg * r * Math.cos(pth);
              pth += sg * ang;
              px = cx + sg * r * Math.sin(pth);
              pz = cz - sg * r * Math.cos(pth);
            };
            arc(s1, a1);
            px += Math.cos(pth) * c.L;
            pz += Math.sin(pth) * c.L;
            arc(s2, a2);
            if (Math.hypot(px - gx, pz - gz) > 1 || Math.abs(mod(pth - gth + Math.PI) - Math.PI) > 0.01) continue;
            const tot = (a1 + a2) * r + c.L;
            if (!best || tot < best.a1 * r + best.L + best.a2 * r) best = { s1, s2, a1, L: c.L, a2 };
          }
        }
      }
      if (!best) return false;
      const total = (best.a1 + best.a2) * r + best.L + lead;
      const dyAll = -y;
      const deg = (a: number) => (a * 180) / Math.PI;
      if (best.a1 > 1e-3) api.turn(best.s1 === 1 ? 1 : -1, deg(best.a1), r, (dyAll * best.a1 * r) / total);
      if (best.L > 1e-3) api.fwd(best.L, (dyAll * best.L) / total);
      if (best.a2 > 1e-3) api.turn(best.s2 === 1 ? 1 : -1, deg(best.a2), r, (dyAll * best.a2 * r) / total);
      api.fwd(lead, (dyAll * lead) / total);
      return true;
    },
    end() {
      return { pts, marks, heads, x, y, z, th };
    },
  };
  return api;
}

const SCALE = { neon: 1.6, cyber: 1.45, sun: 1.7, abyss: 1.1, cryo: 1.1, kaiten: 1.2 };

type Built = { control: P[]; tunnel?: [number, number]; jumps: Array<[number, number]>; holes: Array<[number, number, -1 | 1]>; narrows: Array<[number, number, number]>; skips: Array<[number, number]>; rolls?: Array<[number, number, number, number?]>; forks?: ForkDef[]; spire?: [number, number]; loops?: Array<[number, number]> };

/** Rak bro mellan två punkter (för en sidoväg som går över dalen): sidoförskjutning håller sig vid kanten och tonar ut. */
function bridge(pa: P, pb: P, side: 1 | -1, x0: number, taper: number, step = 40, bulge = 0): { control: P[]; n: number } {
  const dx = pb[0] - pa[0], dz = pb[2] - pa[2];
  const D = Math.hypot(dx, dz);
  const n = Math.max(4, Math.round(D / step));
  const rx = -dz / D, rz = dx / D;
  const sm = (u: number) => u * u * (3 - 2 * u);
  const control: P[] = [];
  for (let i = 0; i <= n; i++) {
    const t = (D * i) / n;
    const e = Math.min(sm(Math.min(1, t / taper)), sm(Math.min(1, (D - t) / taper)));
    const off = side * (x0 * (1 - e) + bulge * Math.sin((Math.PI * t) / D));
    control.push([pa[0] + (dx * i) / n + rx * off, pa[1] + ((pb[1] - pa[1]) * i) / n, pa[2] + (dz * i) / n + rz * off]);
  }
  return { control, n };
}

/** Neonstaden: tekniskt stadskvarter – hopp, hål, esser, kikaner och två hårnålar. */
function neonControl(): Built {
  const t = turtle();
  t.fwd(500)
    .jump(75, 'j1')
    .fwd(120)
    .turn(-1, 50, 150)
    .turn(1, 50, 150)
    .fwd(60)
    .turn(1, 40, 130)
    .turn(-1, 40, 130)
    .turn(-1, 90, 85, 8)
    .fwd(100)
    .hole(150, 'h1')
    .fwd(40, 10)
    .narrowFrom('n1')
    .turn(1, 45, 60)
    .turn(-1, 90, 60)
    .turn(1, 45, 60)
    .mark('n1b')
    .fwd(180, 25)
    .jump(80, 'j2')
    .fwd(120, -20)
    .turn(-1, 90, 70)
    .mark('r1a')
    .fwd(300)
    .mark('r1b')
    .mark('k1a')
    .turn(-1, 180, 42, -5)
    .fwd(100, -5)
    .turn(1, 180, 42, -5)
    .mark('k1b')
    .fwd(250, 12)
    .mark('f1a')
    .fwd(170, -150)
    .fwd(80)
    .fwd(377, 150)
    .mark('f1b')
    .turn(-1, 90, 80)
    .fwd(90)
    .hole(140, 'h2')
    .fwd(40)
    .narrowFrom('n2')
    .turn(1, 60, 90)
    .turn(-1, 60, 90)
    .mark('n2b')
    .fwd(287, -20)
    .turn(-1, 90, 80);
  const r = t.end();
  const m = r.marks;
  return {
    control: r.pts.slice(0, -1),
    jumps: [[m.j1a, m.j1b], [m.j2a, m.j2b]],
    holes: [[m.h1a, m.h1b, 1], [m.h2a, m.h2b, -1]],
    narrows: [[m.n1a, m.n1b, 0.6], [m.n2a, m.n2b, 0.68]],
    skips: [[m.k1a, m.k1b]],
    rolls: [[m.r1a, m.r1b, Math.PI * 2]],
    // Dalen: huvudvägen störtdyker ned i dalen, sidovägen är en bro rakt över (höger fil vid avfarten)
    forks: [(() => {
      const br = bridge(r.pts[m.f1a], r.pts[m.f1b], 1, 6.5 / SCALE.neon, 70 / SCALE.neon);
      const ia = Math.round(br.n * 0.44);
      return { a: m.f1a, b: m.f1b, side: 1 as const, control: br.control, jumps: [[ia, ia + 2]] as Array<[number, number]>, narrows: [[ia + 4, ia + 8, 0.62]] as Array<[number, number, number]>, hole: 55, x0: 6.5, taper: 70 };
    })()],
  };
}

/** Titanverket: mechabana – dubbelloop, spiraler åt alla håll, upp-och-nervänd sträcka, korkskruv och en DNA-dubbelspiral. */
function mechaControl(): Built {
  const t = turtle();
  t.fwd(320)
    .loop(54, 34, 'L1')
    .fwd(150)
    .loop(50, -34, 'L2')
    .fwd(90)
    .turn(1, 90, 90)
    .fwd(70)
    .turn(-1, 360, 75, 100) // vänsterspiral uppåt
    .fwd(60)
    .mark('r1a')
    .fwd(220)
    .mark('r1b')
    .fwd(60)
    .turn(1, 360, 75, -100) // högerspiral nedåt
    .fwd(620)
    .turn(1, 90, 90)
    .fwd(40)
    .mark('r2a')
    .fwd(260)
    .mark('r2b')
    .fwd(60)
    .jump(80, 'j1')
    .fwd(60)
    .fwd(200, 90)
    .turn(-1, 360, 70, -90) // vänsterspiral nedåt
    .fwd(40)
    .turn(1, 60, 100)
    .turn(-1, 60, 100)
    .fwd(100)
    .turn(1, 90, 90)
    .fwd(60)
    .hole(140, 'h1')
    .fwd(40)
    .loop(52, 34, 'L3')
    .fwd(170)
    .turn(1, 360, 70, 60) // DNA: högerspiral upp …
    .fwd(130)
    .turn(-1, 360, 70, -60) // … vänsterspiral ned
    .fwd(40)
    .fwd(340, 140)
    .turn(1, 720, 85, -140) // dubbel nedåtspiral
    .fwd(10)
    .turn(1, 90, 90)
    .fwd(419.2);
  const r = t.end();
  const m = r.marks;
  return {
    control: r.pts.slice(0, -1),
    jumps: [[m.j1a, m.j1b]],
    holes: [[m.h1a, m.h1b, -1]],
    narrows: [],
    skips: [],
    rolls: [[m.r1a, m.r1b, Math.PI, 150], [m.r2a, m.r2b, Math.PI * 2]],
    loops: [[m.L1a, m.L1b], [m.L2a, m.L2b], [m.L3a, m.L3b]],
  };
}

/** Solkusten: lång rak, backar, hårnålar, tunnel, hopp och hål. */
function sunControl(): Built {
  const t = turtle();
  t.fwd(300)
    .fwd(250, 6)
    .jump(75, 'j1')
    .fwd(90, 4)
    .turn(1, 90, 120, 5)
    .fwd(150, 10)
    .mark('f1a')
    .fwd(120, 60)
    .fwd(100, -50)
    .fwd(120, 70)
    .fwd(100, -40)
    .mark('f1b')
    .turn(1, 90, 70)
    .fwd(80)
    .narrowFrom('n1')
    .turn(-1, 40, 60)
    .turn(1, 80, 60)
    .turn(-1, 40, 60)
    .mark('n1b')
    .fwd(90)
    .mark('k1a')
    .turn(1, 180, 42, -10)
    .fwd(260, -10)
    .turn(-1, 180, 42, -5)
    .mark('k1b')
    .fwd(80, -5)
    .mark('f2a')
    .fwd(80, -5)
    .mark('tin')
    .fwd(120, -3)
    .narrowFrom('n2')
    .fwd(220, -3)
    .mark('n2b')
    .fwd(111, -2)
    .mark('tout')
    .fwd(40)
    .mark('f2b')
    .fwd(20)
    .hole(130, 'h1')
    .fwd(40, -2)
    .turn(1, 90, 100, -5)
    .fwd(120, -5)
    .jump(80, 'j2')
    .fwd(212, -10)
    .turn(1, 90, 100, -5)
    .fwd(140);
  const r = t.end();
  const m = r.marks;
  // Vägval 1: kustbacken (berg-och-dalbana) eller viadukten – rak och jämn men med ett gap och ett smalt parti
  const via = bridge(r.pts[m.f1a], r.pts[m.f1b], 1, 6.5 / SCALE.sun, 70 / SCALE.sun);
  const ja = Math.round(via.n * 0.45);
  // Vägval 2: tunneln (smal) eller kustslingan – bred, öppen, längre, med en rad boostplattor
  const arc = bridge(r.pts[m.f2a], r.pts[m.f2b], 1, 6.5 / SCALE.sun, 70 / SCALE.sun, 40, 105);
  return {
    control: r.pts.slice(0, -1),
    tunnel: [m.tin, m.tout],
    jumps: [[m.j1a, m.j1b], [m.j2a, m.j2b]],
    holes: [[m.h1a, m.h1b, -1]],
    narrows: [[m.n1a, m.n1b, 0.62], [m.n2a, m.n2b, 0.6]],
    skips: [[m.k1a, m.k1b]],
    forks: [
      { a: m.f1a, b: m.f1b, side: 1, control: via.control, jumps: [[ja, ja + 2]], narrows: [[ja + 3, Math.min(via.n, ja + 6), 0.62]], hole: 55, x0: 6.5, taper: 70, mainKey: 'routeHills', sideKey: 'routeViaduct', sideHigh: true },
      { a: m.f2a, b: m.f2b, side: 1, control: arc.control, hole: 55, x0: 6.5, taper: 70, mainKey: 'routeTunnel', sideKey: 'routeCoast', sideHigh: false, pads: [0.12, 0.3, 0.48, 0.66, 0.84] },
    ],
  };
}

/** Ember Canyon: skymning, klyfta med hopp över ravinen, slalom, hål, tunnel och en genväg. */
function duskControl(): Built {
  const t = turtle();
  t.fwd(600)
    .jump(80, 'j1')
    .fwd(100, -4)
    .turn(-1, 90, 120)
    .fwd(150, 8)
    .narrowFrom('n1')
    .turn(1, 40, 70)
    .turn(-1, 80, 70)
    .turn(1, 40, 70)
    .mark('n1b')
    .fwd(200, 40)
    .hole(140, 'h1')
    .fwd(60, 10)
    .turn(-1, 90, 100)
    .fwd(100, -10)
    .mark('k1a')
    .turn(-1, 180, 42, -6)
    .fwd(240, -6)
    .turn(1, 180, 42, -6)
    .mark('k1b')
    .fwd(80, -4)
    .fwd(120, -4)
    .mark('tin')
    .fwd(220, -4)
    .mark('tout')
    .fwd(150, -4)
    .jump(80, 'j2')
    .fwd(120, -4)
    .mark('r1a')
    .fwd(80, -3)
    .mark('r1b')
    .fwd(90, -3)
    .turn(-1, 90, 90)
    .fwd(100)
    .hole(130, 'h2')
    .fwd(40, -8)
    .fwd(332, 8)
    .turn(-1, 90, 90);
  const r = t.end();
  const m = r.marks;
  return {
    control: r.pts.slice(0, -1),
    tunnel: [m.tin, m.tout],
    jumps: [[m.j1a, m.j1b], [m.j2a, m.j2b]],
    holes: [[m.h1a, m.h1b, -1], [m.h2a, m.h2b, 1]],
    narrows: [[m.n1a, m.n1b, 0.62]],
    skips: [[m.k1a, m.k1b]],
    rolls: [[m.r1a, m.r1b, Math.PI, 130]],
  };
}

/** Kromspiran: regnig megastad med en korkskruv runt ett torn, hopp, hål och två vägval. */
function cyberControl(): Built {
  const t = turtle();
  t.fwd(420)
    .jump(80, 'j1')
    .fwd(90)
    .turn(1, 90, 95)
    .mark('r1a')
    .fwd(550)
    .mark('r1b')
    .turn(-1, 50, 120)
    .turn(1, 50, 120)
    .fwd(40)
    .turn(1, 90, 80, 8)
    .fwd(120)
    .narrowFrom('n1')
    .fwd(150)
    .mark('n1b')
    .fwd(230)
    .mark('sp0')
    .turn(1, 360, 78, 95)
    .mark('sp1')
    .fwd(130)
    .mark('f1a')
    .fwd(170, -120)
    .fwd(90)
    .fwd(300, 120)
    .mark('f1b')
    .turn(1, 90, 85)
    .fwd(105, -10)
    .hole(140, 'h1')
    .fwd(60)
    .mark('f2a')
    .fwd(170, 120)
    .fwd(60)
    .fwd(170, -120)
    .mark('f2b')
    .fwd(75, -60)
    .turn(1, 90, 85, -33)
    .fwd(269.3)
    .jump(80, 'j2')
    .fwd(150);
  const r = t.end();
  const m = r.marks;
  const sideRoute = (a: number, b: number, cut: number, mainKey: 'routeShaft' | 'routeOver', sideKey: 'routeSky' | 'routeUnder', sideHigh: boolean, hole: number): ForkDef => {
    const br = bridge(r.pts[a], r.pts[b], 1, 6.5 / SCALE.cyber, 70 / SCALE.cyber);
    const ja = Math.round(br.n * cut);
    return { a, b, side: 1, control: br.control, jumps: [[ja, ja + 2]], narrows: [[ja + 3, Math.min(br.n, ja + 7), 0.62]], hole, x0: 6.5, taper: 70, mainKey, sideKey, sideHigh };
  };
  return {
    control: r.pts.slice(0, -1),
    jumps: [[m.j1a, m.j1b], [m.j2a, m.j2b]],
    holes: [[m.h1a, m.h1b, -1]],
    narrows: [[m.n1a, m.n1b, 0.62]],
    skips: [],
    rolls: [[m.r1a, m.r1b, Math.PI * 2]],
    spire: [m.sp0, m.sp1],
    forks: [sideRoute(m.f1a, m.f1b, 0.44, 'routeShaft', 'routeSky', true, 55), sideRoute(m.f2a, m.f2b, 0.3, 'routeOver', 'routeUnder', false, 55)],
  };
}

/** Gemensam byggare för sidovägar över/under en dal eller kulle (som Kromspiran): rak bro mellan två märken. */
function sideRouteFor(r: ReturnType<ReturnType<typeof turtle>['end']>, scale: number, a: number, b: number, cut: number, mainKey: StringKey, sideKey: StringKey, sideHigh: boolean, hole = 55): ForkDef {
  const br = bridge(r.pts[a], r.pts[b], 1, 6.5 / scale, 70 / scale);
  const ja = Math.round(br.n * cut);
  return { a, b, side: 1, control: br.control, jumps: [[ja, ja + 2]], narrows: [[ja + 3, Math.min(br.n, ja + 7), 0.62]], hole, x0: 6.5, taper: 70, mainKey, sideKey, sideHigh };
}

/** Kaiten Tokyos hemliga gränd ligger på den här sidan av startrakan. */
const KAITEN_SECRET_SIDE: 1 | -1 = -1;

/**
 * Hemlig gränd längs en rak sträcka: börjar tätt intill huvudvägen (man kör in genom en hologramvägg),
 * svänger ut bakom husen och ansluter som en vanlig påfart i slutet. Ungefär lika lång som huvudvägen.
 */
function secretAlley(r: ReturnType<ReturnType<typeof turtle>['end']>, scale: number, a: number, b: number, side: 1 | -1): ForkDef {
  const pa = r.pts[a], pb = r.pts[b];
  const dx = pb[0] - pa[0], dz = pb[2] - pa[2];
  const D = Math.hypot(dx, dz);
  const rx = -dz / D, rz = dx / D;
  const half = 13 * ALLEY_W; // vägens halva bredd är 13 m
  const A = (13 + half + 0.6) / scale; // intill huvudvägens kant
  const B = 22 / scale; // hur långt ut gränden svänger
  const X0 = 6.5 / scale; // påfarten: sidovägens mitt mitt i huvudvägens halva
  const sm = (u: number) => { const c = Math.max(0, Math.min(1, u)); return c * c * (3 - 2 * c); };
  const step = 12;
  const n = Math.max(8, Math.round(D / step));
  const control: P[] = [];
  for (let i = 0; i <= n; i++) {
    const t = (D * i) / n;
    const m = t * scale; // meter
    const out = sm((m - (SECRET_IN1 + 8)) / 55); // ut bakom husen
    const back = sm((m - (D * scale - 140)) / 80); // in mot påfarten
    const off = (A + B * out) * (1 - back) + X0 * back;
    const dip = -5 / scale * Math.sin(Math.PI * Math.max(0, Math.min(1, (m - (SECRET_IN1 + 8)) / (D * scale - SECRET_IN1 - 150)))); // gränden går lite lägre
    control.push([pa[0] + (dx * i) / n + rx * off * side, pa[1] + ((pb[1] - pa[1]) * i) / n + dip, pa[2] + (dz * i) / n + rz * off * side]);
  }
  return { a, b, side, control, narrows: [[0, n - 9, ALLEY_W]], hole: 50, x0: 6.5, taper: 40, mainKey: 'routeShaft', sideKey: 'routeSecret', sideHigh: false, pads: [0.5], secret: true };
}
const ALLEY_W = 0.66;

export type Variant = { d: number[]; r: number; lead: number; e?: number[] };

/** Djuphavet: vatten, dyk under ytan, spiraler, hopp, två vägval och en genväg. */
export function abyssControl(v: Variant = { d: [-1, -1, -1, -1, 1, 1, -1, -1], r: 110, lead: 300, e: [0, 200, 0] }): Built & { ok: boolean; r: ReturnType<ReturnType<typeof turtle>['end']> } {
  const t = turtle();
  const [d1, d2, d3, d4, d5, d6, d7 = 1, d8 = 1] = v.d;
  const [e0, e1, e2] = v.e ?? [0, 0, 0];
  t.fwd(520)
    .jump(80, 'j1')
    .fwd(120)
    .turn(d1 as 1 | -1, 90, 120)
    .fwd(160)
    .narrowFrom('n1')
    .turn(d2 as 1 | -1, 50, 90)
    .turn((-d2) as 1 | -1, 50, 90)
    .mark('n1b')
    .fwd(260, -30)
    .fwd(150, -40)
    .mark('tin')
    .fwd(270, -70)
    .turn(d3 as 1 | -1, 360, 85, -70)
    .fwd(240)
    .turn((-d3) as 1 | -1, 360, 85, 70)
    .fwd(160)
    .hole(120, 'h1')
    .fwd(280, 105)
    .mark('tout')
    .fwd(150)
    .mark('f1a')
    .fwd(170, -110)
    .fwd(80)
    .fwd(300, 110)
    .mark('f1b')
    .turn(d4 as 1 | -1, 180, 100)
    .fwd(200 + e0)
    .jump(100, 'j2')
    .fwd(160)
    .turn(d5 as 1 | -1, 540, 80, 170)
    .fwd(100)
    .jump(90, 'j3')
    .fwd(120)
    .turn((-d5) as 1 | -1, 360, 80, -170)
    .fwd(120)
    .turn(d7 as 1 | -1, 90, 110)
    .fwd(80 + e1)
    .mark('k1a')
    .turn((-d6) as 1 | -1, 180, 42)
    .fwd(240)
    .turn(d6 as 1 | -1, 180, 42)
    .mark('k1b')
    .fwd(100)
    .turn(d8 as 1 | -1, 90, 110)
    .fwd(100 + e2)
    .mark('f2a')
    .fwd(170, 110)
    .fwd(60)
    .fwd(170, -110)
    .mark('f2b')
    .fwd(100)
    .hole(130, 'h2')
    .fwd(80);
  const ok = t.closeLoop(v.r, v.lead);
  const r = t.end();
  const m = r.marks;
  return {
    ok,
    r,
    control: r.pts.slice(0, -1),
    tunnel: [m.tin, m.tout],
    jumps: [[m.j1a, m.j1b], [m.j2a, m.j2b], [m.j3a, m.j3b]],
    holes: [[m.h1a, m.h1b, -1], [m.h2a, m.h2b, 1]],
    narrows: [[m.n1a, m.n1b, 0.62]],
    skips: [[m.k1a, m.k1b]],
    forks: [sideRouteFor(r, SCALE.abyss, m.f1a, m.f1b, 0.44, 'routeTrench', 'routeReef', true), sideRouteFor(r, SCALE.abyss, m.f2a, m.f2b, 0.3, 'routeOver', 'routeUnder', false)],
  };
}

/** Kryobanan: snö och is, nedåtspiral, glaciärtunnel, korkskruv, hopp, två vägval och en genväg. */
export function cryoControl(v: Variant = { d: [1, 1, 1, 1, 1, -1], r: 110, lead: 300, e: [0, 0, 0] }): Built & { ok: boolean; r: ReturnType<ReturnType<typeof turtle>['end']> } {
  const t = turtle();
  const [d1, d2, d3, d4, d5, d6] = v.d;
  const [e0, e1, e2] = v.e ?? [0, 0, 0];
  t.fwd(480)
    .jump(90, 'j1')
    .fwd(100)
    .turn(d1 as 1 | -1, 90, 110)
    .fwd(150)
    .narrowFrom('n1')
    .turn(d2 as 1 | -1, 50, 90)
    .turn((-d2) as 1 | -1, 50, 90)
    .mark('n1b')
    .fwd(420, -80)
    .hole(140, 'h1')
    .fwd(80)
    .turn(d2 as 1 | -1, 360, 80, -100)
    .fwd(150)
    .mark('tin')
    .fwd(120)
    .turn(d3 as 1 | -1, 90, 100)
    .fwd(200)
    .turn((-d3) as 1 | -1, 90, 100)
    .fwd(120)
    .mark('tout')
    .fwd(150)
    .mark('f1a')
    .fwd(180, 110)
    .fwd(60)
    .fwd(180, -110)
    .mark('f1b')
    .turn(d4 as 1 | -1, 180, 100)
    .fwd(240 + e0)
    .jump(110, 'j2')
    .fwd(120)
    .mark('r1a')
    .fwd(300)
    .mark('r1b')
    .turn(d5 as 1 | -1, 540, 85, 280)
    .fwd(80)
    .jump(100, 'j3')
    .fwd(120)
    .turn((-d5) as 1 | -1, 360, 85, -100)
    .fwd(160 + e1)
    .mark('k1a')
    .turn((-d6) as 1 | -1, 180, 42)
    .fwd(240)
    .turn(d6 as 1 | -1, 180, 42)
    .mark('k1b')
    .fwd(160 + e2)
    .mark('f2a')
    .fwd(170, -110)
    .fwd(90)
    .fwd(300, 110)
    .mark('f2b')
    .fwd(100)
    .hole(130, 'h2')
    .fwd(80);
  const ok = t.closeLoop(v.r, v.lead);
  const r = t.end();
  const m = r.marks;
  return {
    ok,
    r,
    control: r.pts.slice(0, -1),
    tunnel: [m.tin, m.tout],
    jumps: [[m.j1a, m.j1b], [m.j2a, m.j2b], [m.j3a, m.j3b]],
    holes: [[m.h1a, m.h1b, -1], [m.h2a, m.h2b, 1]],
    narrows: [[m.n1a, m.n1b, 0.62]],
    skips: [[m.k1a, m.k1b]],
    rolls: [[m.r1a, m.r1b, Math.PI * 2]],
    forks: [sideRouteFor(r, SCALE.cryo, m.f1a, m.f1b, 0.3, 'routeOver', 'routeUnder', false), sideRouteFor(r, SCALE.cryo, m.f2a, m.f2b, 0.44, 'routeCave', 'routeBridge', true)],
  };
}

/** Kaiten Tokyo: neo-Tokyo om natten – hopp, två loopar, spiraler, en tunnroll där världen snurrar och två sträckor upp och ner med rättvänd kamera. */
export function kaitenControl(v: Variant & { a?: number[] } = { d: [1, 1, 1, 1, -1], a: [90, 60], r: 110, lead: 300, e: [200, 200, 0] }): Built & { ok: boolean; r: ReturnType<ReturnType<typeof turtle>['end']>; camFixed: Array<[number, number]>; camFollow: Array<[number, number]> } {
  const t = turtle();
  const [d1, d2, d3, d4, d5] = v.d as Array<1 | -1>;
  const [a2, a5] = v.a ?? [70, 90];
  const [e0, e1, e2] = v.e ?? [0, 0, 0];
  t.fwd(60)
    .mark('s1a')
    .fwd(330)
    .mark('s1b')
    .fwd(70)
    .jump(85, 'j1')
    .fwd(110)
    .turn(d1, 90, 110, 12)
    .fwd(60)
    .mark('w1a')
    .fwd(150)
    .mark('r1a')
    .fwd(280)
    .mark('r1b')
    .fwd(150)
    .mark('w1b')
    .turn(d2, a2, 130)
    .fwd(80 + e0)
    .loop(56, 36, 'L1')
    .fwd(60)
    .mark('f1a')
    .fwd(170, -110)
    .fwd(70)
    .fwd(170, 110)
    .mark('f1b')
    .fwd(60)
    .turn(d3, 360, 80, 110) // spiral uppåt
    .fwd(70)
    .jump(95, 'j2') // hopp från toppen
    .fwd(140, -40)
    .mark('c1a')
    .fwd(260, -20)
    .mark('c1b')
    .narrowFrom('n1')
    .turn(1, 40, 75)
    .turn(-1, 80, 75)
    .turn(1, 40, 75)
    .mark('n1b')
    .fwd(90 + e1)
    .hole(130, 'h1')
    .fwd(70)
    .loop(52, -36, 'L2')
    .fwd(220)
    .turn(d4, 540, 85, -80) // nedåtspiral, ett och ett halvt varv
    .fwd(90)
    .mark('w2a')
    .fwd(150)
    .mark('r2a')
    .fwd(220)
    .mark('r2b')
    .fwd(150)
    .mark('w2b')
    .turn(d5, a5, 100)
    .fwd(60)
    .mark('f2a')
    .fwd(170, 110)
    .fwd(60)
    .fwd(170, -110)
    .mark('f2b')
    .fwd(40 + e2)
    .jump(80, 'j3')
    .fwd(120)
    .mark('cl');
  const ok = t.closeLoop(v.r, v.lead);
  const r = t.end();
  const m = r.marks;
  return {
    ok,
    r,
    control: r.pts.slice(0, -1),
    jumps: [[m.j1a, m.j1b], [m.j2a, m.j2b], [m.j3a, m.j3b]],
    holes: [[m.h1a, m.h1b, -1]],
    narrows: [[m.n1a, m.n1b, 0.64]],
    skips: [],
    rolls: [[m.r1a, m.r1b, Math.PI, 120], [m.c1a, m.c1b, Math.PI * 2], [m.r2a, m.r2b, -Math.PI, 120]],
    loops: [[m.L1a, m.L1b], [m.L2a, m.L2b]],
    camFixed: [[m.w1a, m.w1b], [m.w2a, m.w2b]],
    camFollow: [[m.c1a, m.c1b]],
    // vägval: schaktet ned under gatan eller techkvarteret på en hög bro; senare överfarten eller underfarten
    forks: [sideRouteFor(r, SCALE.kaiten, m.f1a, m.f1b, 0.44, 'routeShaft', 'routeTech', true), sideRouteFor(r, SCALE.kaiten, m.f2a, m.f2b, 0.3, 'routeOver', 'routeUnder', false), secretAlley(r, SCALE.kaiten, m.s1a, m.s1b, KAITEN_SECRET_SIDE)],
  };
}

const DUSK = duskControl();
const NEON = neonControl();
const CYBER = cyberControl();
const MECHA = mechaControl();
const SUN = sunControl();
const ABYSS = abyssControl();
const CRYO = cryoControl();
const KAITEN = kaitenControl();

export const TRACKS: TrackDef[] = [
  { id: 'neon', nameKey: 'trackNeon', subKey: 'trackNeonSub', theme: 'night', scale: 1.6, control: NEON.control, jumps: NEON.jumps, holes: NEON.holes, narrows: NEON.narrows, skips: NEON.skips, rolls: NEON.rolls, forks: NEON.forks },
  { id: 'sun', nameKey: 'trackSun', subKey: 'trackSunSub', theme: 'day', scale: 1.7, control: SUN.control, tunnel: SUN.tunnel, jumps: SUN.jumps, holes: SUN.holes, narrows: SUN.narrows, skips: SUN.skips, forks: SUN.forks },
  { id: 'dusk', nameKey: 'trackDusk', subKey: 'trackDuskSub', theme: 'dusk', scale: 1.7, control: DUSK.control, tunnel: DUSK.tunnel, jumps: DUSK.jumps, holes: DUSK.holes, narrows: DUSK.narrows, skips: DUSK.skips, rolls: DUSK.rolls },
  { id: 'cyber', nameKey: 'trackCyber', subKey: 'trackCyberSub', theme: 'cyber', scale: 1.45, control: CYBER.control, jumps: CYBER.jumps, holes: CYBER.holes, narrows: CYBER.narrows, skips: CYBER.skips, rolls: CYBER.rolls, forks: CYBER.forks, spire: CYBER.spire },
  { id: 'abyss', nameKey: 'trackAbyss', subKey: 'trackAbyssSub', theme: 'water', scale: SCALE.abyss, control: ABYSS.control, tunnel: ABYSS.tunnel, jumps: ABYSS.jumps, holes: ABYSS.holes, narrows: ABYSS.narrows, skips: ABYSS.skips, forks: ABYSS.forks },
  { id: 'cryo', nameKey: 'trackCryo', subKey: 'trackCryoSub', theme: 'ice', scale: SCALE.cryo, control: CRYO.control, tunnel: CRYO.tunnel, jumps: CRYO.jumps, holes: CRYO.holes, narrows: CRYO.narrows, skips: CRYO.skips, rolls: CRYO.rolls, forks: CRYO.forks },
  { id: 'mecha', nameKey: 'trackMecha', subKey: 'trackMechaSub', theme: 'mecha', scale: 1.1, control: MECHA.control, jumps: MECHA.jumps, holes: MECHA.holes, narrows: MECHA.narrows, skips: MECHA.skips, rolls: MECHA.rolls, loops: MECHA.loops },
  { id: 'kaiten', nameKey: 'trackKaiten', subKey: 'trackKaitenSub', theme: 'tokyo', scale: SCALE.kaiten, control: KAITEN.control, jumps: KAITEN.jumps, holes: KAITEN.holes, narrows: KAITEN.narrows, skips: KAITEN.skips, rolls: KAITEN.rolls, loops: KAITEN.loops, forks: KAITEN.forks, camFixed: KAITEN.camFixed, camFollow: KAITEN.camFollow },
];

export const trackDef = (id: string): TrackDef => TRACKS.find((t) => t.id === id) ?? TRACKS[0];
