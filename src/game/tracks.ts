import type { TrackDef } from './track';

type P = [number, number, number];

const NEON_CONTROL: P[] = [
  [0, 0, 0],
  [300, 4, -20],
  [650, 14, 0],
  [900, 30, 150],
  [950, 45, 450],
  [750, 55, 650],
  [450, 35, 600],
  [350, 20, 800],
  [500, 40, 1050],
  [250, 60, 1250],
  [-150, 40, 1150],
  [-300, 15, 850],
  [-250, 0, 550],
  [-500, -10, 350],
  [-450, -8, 50],
  [-250, -4, -100],
];

/** Enkel "sköldpadda" för att rita banor: rakor, högersvängar (r) och vänstersvängar (l) med höjdändring. */
function turtle() {
  const pts: P[] = [[0, 0, 0]];
  let x = 0, y = 0, z = 0, th = 0;
  const marks: Record<string, number> = {};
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
    mark(name: string) {
      marks[name] = pts.length - 1;
      return api;
    },
    end() {
      return { pts, marks, x, y, z, th };
    },
  };
  return api;
}

function sunControl(): { control: P[]; tunnel: [number, number] } {
  const t = turtle();
  t.fwd(300)
    .fwd(400, 10)
    .turn(1, 90, 120, 5) // snabb högerkurva
    .fwd(150, 10)
    .fwd(120, 40) // backar
    .fwd(100, -35)
    .fwd(120, 55)
    .fwd(100, -20)
    .turn(1, 90, 70, 0)
    .fwd(250)
    .turn(1, 180, 42, -10) // hårnål 1
    .fwd(260, -10)
    .turn(-1, 180, 42, -5) // hårnål 2
    .fwd(160, -5)
    .mark('tin')
    .fwd(540, -8)
    .mark('tout')
    .fwd(200, -2)
    .turn(1, 90, 100, -5)
    .fwd(412, -15)
    .turn(1, 90, 100, -5)
    .fwd(140, 0);
  const r = t.end();
  const pts = r.pts.slice(0, -1); // sista punkten = startpunkten igen
  return { control: pts, tunnel: [r.marks.tin, r.marks.tout] };
}

const SUN = sunControl();

export const TRACKS: TrackDef[] = [
  { id: 'neon', nameKey: 'trackNeon', subKey: 'trackNeonSub', theme: 'night', scale: 1.6, control: NEON_CONTROL },
  { id: 'sun', nameKey: 'trackSun', subKey: 'trackSunSub', theme: 'day', scale: 1.7, control: SUN.control, tunnel: SUN.tunnel },
];

export const trackDef = (id: string): TrackDef => TRACKS.find((t) => t.id === id) ?? TRACKS[0];
