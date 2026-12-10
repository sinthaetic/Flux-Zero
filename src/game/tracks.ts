import type { TrackDef, ForkDef } from './track';

type P = [number, number, number];

/** Enkel "sköldpadda" för att rita banor: rakor, högersvängar (r) och vänstersvängar (l) med höjdändring. */
function turtle() {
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
    end() {
      return { pts, marks, heads, x, y, z, th };
    },
  };
  return api;
}

const SCALE = { neon: 1.6, cyber: 1.45, sun: 1.7 };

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

const DUSK = duskControl();
const NEON = neonControl();
const CYBER = cyberControl();
const MECHA = mechaControl();
const SUN = sunControl();

export const TRACKS: TrackDef[] = [
  { id: 'neon', nameKey: 'trackNeon', subKey: 'trackNeonSub', theme: 'night', scale: 1.6, control: NEON.control, jumps: NEON.jumps, holes: NEON.holes, narrows: NEON.narrows, skips: NEON.skips, rolls: NEON.rolls, forks: NEON.forks },
  { id: 'sun', nameKey: 'trackSun', subKey: 'trackSunSub', theme: 'day', scale: 1.7, control: SUN.control, tunnel: SUN.tunnel, jumps: SUN.jumps, holes: SUN.holes, narrows: SUN.narrows, skips: SUN.skips, forks: SUN.forks },
  { id: 'dusk', nameKey: 'trackDusk', subKey: 'trackDuskSub', theme: 'dusk', scale: 1.7, control: DUSK.control, tunnel: DUSK.tunnel, jumps: DUSK.jumps, holes: DUSK.holes, narrows: DUSK.narrows, skips: DUSK.skips, rolls: DUSK.rolls },
  { id: 'cyber', nameKey: 'trackCyber', subKey: 'trackCyberSub', theme: 'cyber', scale: 1.45, control: CYBER.control, jumps: CYBER.jumps, holes: CYBER.holes, narrows: CYBER.narrows, skips: CYBER.skips, rolls: CYBER.rolls, forks: CYBER.forks, spire: CYBER.spire },
  { id: 'mecha', nameKey: 'trackMecha', subKey: 'trackMechaSub', theme: 'mecha', scale: 1.1, control: MECHA.control, jumps: MECHA.jumps, holes: MECHA.holes, narrows: MECHA.narrows, skips: MECHA.skips, rolls: MECHA.rolls, loops: MECHA.loops },
];

export const trackDef = (id: string): TrackDef => TRACKS.find((t) => t.id === id) ?? TRACKS[0];
