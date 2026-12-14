/** Handkontroll (Gamepad API): körning, menynavigering och TV-läge. */

type Btn = 'up' | 'down' | 'left' | 'right' | 'a' | 'b' | 'x' | 'y' | 'start' | 'lb' | 'rb';

const DEAD = 0.14;
const MAP: Record<number, Btn> = { 0: 'a', 1: 'b', 2: 'x', 3: 'y', 4: 'lb', 5: 'rb', 9: 'start', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };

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
      if (p.mapping !== 'standard') {
        // Android/okända kontroller: styrkorset kommer ofta som axlar 6/7 eller som "hat" på axel 9
        const hx = p.axes[6] ?? 0, hy = p.axes[7] ?? 0;
        if (hx > 0.6) down.add('right'); else if (hx < -0.6) down.add('left');
        if (hy > 0.6) down.add('down'); else if (hy < -0.6) down.add('up');
        const h = p.axes[9];
        if (h !== undefined && h > -1.01 && h < 1.01 && Math.abs(h) <= 1) {
          const k = Math.round((h + 1) * 3.5); // 0..7 medurs från upp (neutral ≈ 3.29 → utanför)
          if (h < 1.01 && [0, 1, 2, 3, 4, 5, 6, 7].includes(k) && Math.abs(h - (k / 3.5 - 1)) < 0.08) {
            if (k === 7 || k === 0 || k === 1) down.add('up');
            if (k >= 1 && k <= 3) down.add('right');
            if (k >= 3 && k <= 5) down.add('down');
            if (k >= 5 && k <= 7) down.add('left');
          }
        }
      }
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
    // i huvudmenyn: börja på den valda banan, så att man kan bläddra banor direkt
    // och markören står kvar på banan efter ett val (menyn ritas om då)
    const pick = its.find((e) => e.classList.contains('tp') && e.classList.contains('on'));
    this.setFocus(pick ?? its.find((e) => e.classList.contains('primary')) ?? its[0] ?? null);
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
    const horiz = b === 'left' || b === 'right';
    const all = this.items();
    // sidledes: håll dig i samma rad om det finns något där (annars hoppar fokus snett upp/ner)
    const sameRow = horiz ? all.filter((e) => e !== cur && Math.abs(e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2 - cy) < cr.height * 0.7) : [];
    for (const e of horiz && sameRow.length ? sameRow : all) {
      if (e === cur) continue;
      const r = e.getBoundingClientRect();
      const dx = r.left + r.width / 2 - cx, dy = r.top + r.height / 2 - cy;
      const along = b === 'right' ? dx : b === 'left' ? -dx : b === 'down' ? dy : -dy;
      const perp = b === 'left' || b === 'right' ? Math.abs(dy) : Math.abs(dx);
      if (along < 4) continue;
      const s = along + perp * 4;
      if (s < bs) { bs = s; best = e; }
    }
    if (best) this.setFocus(best);
    return true;
  }
}
