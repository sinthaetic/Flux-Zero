import type { Track } from '../game/track';
import type { Ship } from '../game/ship';

/** Rund minikarta: banan framför spelaren sedd uppifrån, riktningen alltid uppåt. */
export class Minimap {
  readonly canvas = document.createElement('canvas');
  private g: CanvasRenderingContext2D;
  private px = 0;
  private pz = 0;
  private hx = 0;
  private hz = -1;
  private frame = 0;
  private S = 132;

  constructor() {
    this.canvas.className = 'minimap';
    this.canvas.width = this.canvas.height = this.S * 2;
    this.g = this.canvas.getContext('2d')!;
  }

  update(track: Track, player: Ship, others: Ship[]): void {
    if (++this.frame % 2) return;
    const p = player.group.position;
    const dx = p.x - this.px, dz = p.z - this.pz;
    if (dx * dx + dz * dz > 0.25) {
      const l = Math.hypot(dx, dz);
      this.hx += (dx / l - this.hx) * 0.25;
      this.hz += (dz / l - this.hz) * 0.25;
      const hl = Math.hypot(this.hx, this.hz) || 1;
      this.hx /= hl;
      this.hz /= hl;
    }
    this.px = p.x;
    this.pz = p.z;
    const { g } = this;
    const C = this.S, R = C - 6, RANGE = 520;
    const k = R / RANGE;
    // skärm: framåt = uppåt; höger = (-hz, hx) rotation
    const tx = (x: number, z: number): [number, number] => {
      const rx = x - this.px, rz = z - this.pz;
      const fwd = rx * this.hx + rz * this.hz;
      const side = rx * -this.hz + rz * this.hx;
      return [C + side * k, C * 1.25 - fwd * k];
    };
    g.clearRect(0, 0, C * 2, C * 2);
    g.save();
    g.beginPath();
    g.arc(C, C, R, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = 'rgba(6,10,24,0.72)';
    g.fillRect(0, 0, C * 2, C * 2);
    // bana
    const step = Math.max(1, Math.round(6 / track.ds));
    g.lineJoin = 'round';
    for (const [w, col] of [[9, 'rgba(25,230,255,0.25)'], [3.2, '#e8f6ff']] as const) {
      g.lineWidth = w;
      g.strokeStyle = col;
      g.beginPath();
      let pen = false;
      for (let i = 0; i < track.n; i += step) {
        const x = track.pos[i * 3], z = track.pos[i * 3 + 2];
        if ((x - this.px) ** 2 + (z - this.pz) ** 2 > RANGE * RANGE * 1.6) { pen = false; continue; }
        const [sx, sy] = tx(x, z);
        if (pen) g.lineTo(sx, sy);
        else g.moveTo(sx, sy);
        pen = true;
      }
      g.stroke();
    }
    // rivaler
    for (const o of others) {
      const [sx, sy] = tx(o.group.position.x, o.group.position.z);
      g.fillStyle = '#ff2bd6';
      g.beginPath();
      g.arc(sx, sy, 5, 0, Math.PI * 2);
      g.fill();
    }
    // spelaren
    g.fillStyle = '#19e6ff';
    g.beginPath();
    g.moveTo(C, C * 1.25 - 13);
    g.lineTo(C + 9, C * 1.25 + 9);
    g.lineTo(C, C * 1.25 + 4);
    g.lineTo(C - 9, C * 1.25 + 9);
    g.closePath();
    g.fill();
    g.restore();
    g.strokeStyle = '#19e6ff';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(C, C, R, 0, Math.PI * 2);
    g.stroke();
  }
}
