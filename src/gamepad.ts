/** Handkontroll (Gamepad API): körning, menynavigering och TV-läge. */

type Btn = 'up' | 'down' | 'left' | 'right' | 'a' | 'b' | 'x' | 'start' | 'lb' | 'rb';

const DEAD = 0.14;
const MAP: Record<number, Btn> = { 0: 'a', 1: 'b', 2: 'x', 3: 'x', 4: 'lb', 5: 'rb', 9: 'start', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };

export class Pads {
  /** En kontroll är ansluten och har använts nyligen. */
  active = false;
  steer = 0;
  boost = false;
  brake = false;
  onPress: (b: Btn) => void = () => {};
  onActive: (v: boolean) => void = () => {};

  private prev = new Set<Btn>();
  private rep = new Map<Btn, number>();
  private last = 0;

  constructor() {
    window.addEventListener('gamepadconnected', () => this.mark(true));
    window.addEventListener('gamepaddisconnected', () => {
      if (!this.list().length) this.mark(false);
    });
    const loop = (t: number) => {
      this.poll(t);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  private list(): Gamepad[] {
    const g = navigator.getGamepads ? navigator.getGamepads() : [];
    return Array.from(g).filter((p): p is Gamepad => !!p && p.connected);
  }

  private mark(v: boolean): void {
    if (this.active === v) return;
    this.active = v;
    if (!v) this.steer = 0;
    this.onActive(v);
  }

  private poll(t: number): void {
    const pads = this.list();
    if (!pads.length) {
      this.steer = 0;
      this.boost = this.brake = false;
      this.prev.clear();
      return;
    }
    const dt = Math.min(0.1, (t - this.last) / 1000 || 0.016);
    this.last = t;
    const down = new Set<Btn>();
    let sx = 0, boost = false, brake = false, any = false;
    for (const p of pads) {
      const ax = p.axes[0] ?? 0;
      if (Math.abs(ax) > Math.abs(sx)) sx = ax;
      p.buttons.forEach((b, i) => {
        const m = MAP[i];
        if (b.pressed && m) down.add(m);
        if (b.pressed) any = true;
      });
      const v = (i: number) => p.buttons[i]?.value ?? 0;
      if (p.buttons[0]?.pressed || p.buttons[5]?.pressed || v(7) > 0.25) boost = true;
      if (p.buttons[1]?.pressed || p.buttons[4]?.pressed || v(6) > 0.25) brake = true;
      if (Math.abs(p.axes[1] ?? 0) > 0.6) down.add((p.axes[1] ?? 0) > 0 ? 'down' : 'up');
      if (Math.abs(ax) > 0.6) down.add(ax > 0 ? 'right' : 'left');
      if (Math.abs(ax) > DEAD) any = true;
    }
    if (any) this.mark(true);
    // rattutslag: analog spak eller styrkors, mjuk kurva
    let st = Math.abs(sx) < DEAD ? 0 : Math.sign(sx) * Math.pow((Math.abs(sx) - DEAD) / (1 - DEAD), 1.3);
    if (!st) st = (down.has('right') ? 1 : 0) - (down.has('left') ? 1 : 0);
    this.steer = st;
    this.boost = boost;
    this.brake = brake;
    // kantutlösta tryck (med upprepning för riktningar)
    for (const b of down) {
      if (!this.prev.has(b)) {
        this.onPress(b);
        this.rep.set(b, 0.38);
      } else if (b === 'up' || b === 'down' || b === 'left' || b === 'right') {
        const r = (this.rep.get(b) ?? 0) - dt;
        if (r <= 0) {
          this.onPress(b);
          this.rep.set(b, 0.12);
        } else this.rep.set(b, r);
      }
    }
    this.prev = down;
  }
}

/** Menynavigering: styrkors/spak flyttar fokus, A väljer, B backar. */
export class PadNav {
  constructor(private host: HTMLElement) {
    // välj en startknapp när en ny skärm dyker upp
    new MutationObserver(() => {
      if (!this.on) return;
      queueMicrotask(() => this.focusDefault());
    }).observe(host, { childList: true });
  }
  on = false;

  private items(): HTMLElement[] {
    return Array.from(this.host.querySelectorAll<HTMLElement>('button, input[type=range], input[type=text], input:not([type])')).filter((e) => {
      if ((e as HTMLButtonElement).disabled) return false;
      const r = e.getBoundingClientRect();
      return r.width > 4 && r.height > 4 && e.offsetParent !== null;
    });
  }
  private cur(): HTMLElement | null {
    const c = this.host.querySelector<HTMLElement>('.pad-focus');
    return c && c.isConnected ? c : null;
  }
  private setFocus(e: HTMLElement | null): void {
    this.host.querySelectorAll('.pad-focus').forEach((x) => x.classList.remove('pad-focus'));
    if (e) {
      e.classList.add('pad-focus');
      e.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  }
  focusDefault(): void {
    const its = this.items();
    this.setFocus(its.find((e) => e.classList.contains('primary')) ?? its[0] ?? null);
  }
  clear(): void {
    this.setFocus(null);
  }

  press(b: Btn): boolean {
    if (!this.host.firstElementChild) return false;
    const cur = this.cur();
    if (b === 'a') {
      if (!cur) { this.focusDefault(); return true; }
      if ((cur as HTMLInputElement).type === 'range') return true;
      if (cur.tagName === 'INPUT') { cur.focus(); return true; }
      cur.click();
      return true;
    }
    if (b === 'b') {
      const back = this.host.querySelector<HTMLElement>('[data-act=close],[data-act=back],[data-act=resume],[data-act=skip],[data-act=menu]');
      back?.click();
      return true;
    }
    if (b === 'lb' || b === 'rb') {
      this.host.querySelector<HTMLElement>(b === 'lb' ? '[data-act=prev]' : '[data-act=next]')?.click();
      return true;
    }
    if (b === 'start' || b === 'x') return false;
    if (!cur) { this.focusDefault(); return true; }
    if ((cur as HTMLInputElement).type === 'range' && (b === 'left' || b === 'right')) {
      const r = cur as HTMLInputElement;
      const step = (Number(r.max) - Number(r.min)) / 20;
      r.value = String(Math.max(Number(r.min), Math.min(Number(r.max), Number(r.value) + (b === 'right' ? step : -step))));
      r.dispatchEvent(new Event('input', { bubbles: true }));
      r.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    const cr = cur.getBoundingClientRect();
    const cx = cr.left + cr.width / 2, cy = cr.top + cr.height / 2;
    let best: HTMLElement | null = null, bs = Infinity;
    for (const e of this.items()) {
      if (e === cur) continue;
      const r = e.getBoundingClientRect();
      const dx = r.left + r.width / 2 - cx, dy = r.top + r.height / 2 - cy;
      const along = b === 'right' ? dx : b === 'left' ? -dx : b === 'down' ? dy : -dy;
      const perp = b === 'left' || b === 'right' ? Math.abs(dy) : Math.abs(dx);
      if (along < 4) continue;
      const s = along + perp * 2.2;
      if (s < bs) { bs = s; best = e; }
    }
    if (best) this.setFocus(best);
    return true;
  }
}
