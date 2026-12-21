import { screenAngle } from './env';
import { load, save } from './storage';
import { Pads } from './gamepad';

export type ControlMode = 'tilt' | 'buttons';
export type GyroResult = 'granted' | 'denied' | 'unavailable' | 'gesture';

interface IOSDeviceOrientation {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

const MAX_DEG = 28; // lutning som ger fullt rattutslag vid känslighet 1
const DEAD = 0.05;

/** Samlar styrning från lutning, skärmknappar och tangentbord. */
export class Input {
  mode: ControlMode = 'buttons';
  sensitivity = load<number>('sens', 1.1);
  invert = load<boolean>('invert', false);
  gyroOk = false;

  private angle = 0; // aktuell rattvinkel i grader (höger = positiv)
  private zero = 0;
  private rest = 0;
  private restT = 0;
  private haveAngle = false;
  private steerTilt = 0;
  private left = false;
  private right = false;
  private boostBtn = false;
  private brakeBtn = false;
  private keys = new Set<string>();
  private itemReq = false;
  private specialReq = false;
  onPause: () => void = () => {};
  readonly pads = new Pads();

  constructor() {
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea')) return; // låt tangenterna skriva i textfält (initialer)
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'Space', 'KeyA', 'KeyD', 'KeyS', 'ArrowDown', 'ShiftLeft', 'KeyE', 'KeyF', 'ControlLeft'].includes(e.code)) e.preventDefault();
      if (e.code === 'Escape' || e.code === 'KeyP') this.onPause();
      if (!e.repeat && ['KeyE', 'KeyF', 'Enter', 'ControlLeft'].includes(e.code)) this.itemReq = true;
      if (!e.repeat && ['KeyQ', 'KeyR'].includes(e.code)) this.specialReq = true;
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    // Android/Chrome kräver ingen tillåtelse: börja lyssna direkt så att lutning är känd redan före Start.
    const DOE = (typeof DeviceOrientationEvent !== 'undefined' ? DeviceOrientationEvent : null) as unknown as IOSDeviceOrientation | null;
    if (DOE && typeof DOE.requestPermission !== 'function') this.listen();
    window.addEventListener('blur', () => this.keys.clear());
    this.pads.onPress = (b) => {
      if (this.menuNav(b)) return;
      if (b === 'x') this.itemReq = true;
      if (b === 'y') this.specialReq = true;
      if (b === 'start') this.onPause();
    };
  }

  /** Meny öppen? Sätts av main: ger styrkorset till menynavigeringen. */
  menuNav: (b: 'up' | 'down' | 'left' | 'right' | 'a' | 'b' | 'x' | 'y' | 'start' | 'lb' | 'rb') => boolean = () => false;

  /** Måste anropas direkt i ett tryck-/klick-handler (iOS kräver användargest). */
  async requestGyro(): Promise<GyroResult> {
    if (typeof DeviceOrientationEvent === 'undefined') return 'unavailable';
    const DOE = DeviceOrientationEvent as unknown as IOSDeviceOrientation;
    if (typeof DOE.requestPermission === 'function') {
      try {
        const r = await DOE.requestPermission();
        if (r !== 'granted') return 'denied';
      } catch {
        return 'gesture'; // iOS frågar bara direkt i ett tryck: be om ett nytt tryck i stället för att tolka det som ett nej
      }
    }
    this.listen();
    // Vänta på första giltiga händelsen (datorer skickar null-värden).
    const t0 = performance.now();
    while (!this.gyroOk && performance.now() - t0 < 2000) await new Promise((r) => setTimeout(r, 50));
    return this.gyroOk ? 'granted' : 'unavailable';
  }
  private listening = false;
  private listen(): void {
    if (this.listening) return;
    this.listening = true;
    window.addEventListener('deviceorientation', (e) => this.onOrient(e));
  }

  private onOrient(e: DeviceOrientationEvent): void {
    if (e.beta === null || e.gamma === null) return;
    this.gyroOk = true; // riktiga sensorvärden finns (även om telefonen råkar ligga plant just nu)
    const b = (e.beta * Math.PI) / 180;
    const g = (e.gamma * Math.PI) / 180;
    // Jordens "upp" uttryckt i enhetens axlar
    const ux = -Math.cos(b) * Math.sin(g);
    const uy = Math.sin(b);
    // Skärmens upp-riktning i enhetens axlar för aktuell orientering
    let sx = 0, sy = 1;
    switch (screenAngle()) {
      case 90: sx = 1; sy = 0; break;
      case 180: sx = 0; sy = -1; break;
      case 270: sx = -1; sy = 0; break;
    }
    const upS = ux * sx + uy * sy; // längs skärmens upp
    const rightS = ux * sy - uy * sx; // längs skärmens höger (höger = (sy,-sx))
    if (Math.hypot(upS, rightS) < 0.15) return; // telefonen ligger plant – vinkeln är ostadig
    this.angle = (Math.atan2(-rightS, upS) * 180) / Math.PI;
    // utjämnat läge (ca 0,4 s) för kalibreringen vid startsignalen; ett stort hopp betyder att telefonen vändes
    const now = performance.now();
    const k = 1 - Math.exp(-Math.min(200, now - this.restT) / 400);
    this.restT = now;
    this.rest = Math.abs(this.angle - this.rest) > 40 ? this.angle : this.rest + (this.angle - this.rest) * k;
    this.haveAngle = true;
  }

  calibrate(): void {
    if (this.haveAngle) this.zero = this.angle;
  }

  /** Telefonen hålls på tvären fast skärmen är stående: rotationslåset är på. */
  get sidewaysInPortrait(): boolean {
    return this.haveAngle && Math.abs(Math.abs(this.angle) - 90) < 35;
  }

  /** Så som telefonen hålls just nu (utjämnat) blir rakt fram. Körs vid varje startsignal. */
  calibrateRest(): void {
    if (this.haveAngle) this.zero = this.rest;
  }

  setInvert(v: boolean): void {
    this.invert = v;
    save('invert', v);
  }

  setSensitivity(v: number): void {
    this.sensitivity = v;
    save('sens', v);
  }

  bindButtons(left: HTMLElement, right: HTMLElement, boost: HTMLElement, brake: HTMLElement): void {
    const hold = (el: HTMLElement, set: (v: boolean) => void) => {
      const on = (e: PointerEvent) => {
        e.preventDefault();
        el.setPointerCapture?.(e.pointerId);
        set(true);
        el.classList.add('down');
      };
      const off = (e: PointerEvent) => {
        e.preventDefault();
        set(false);
        el.classList.remove('down');
      };
      el.addEventListener('pointerdown', on);
      el.addEventListener('pointerup', off);
      el.addEventListener('pointercancel', off);
      el.addEventListener('lostpointercapture', () => {
        set(false);
        el.classList.remove('down');
      });
    };
    hold(left, (v) => (this.left = v));
    hold(right, (v) => (this.right = v));
    hold(boost, (v) => (this.boostBtn = v));
    hold(brake, (v) => (this.brakeBtn = v));
  }

  /** Föremålsknapp (en tryckning = en användning). */
  bindItem(el: HTMLElement): void {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.itemReq = true;
    });
  }

  /** Specialknapp (en tryckning = en aktivering). */
  bindSpecial(el: HTMLElement): void {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.specialReq = true;
    });
  }

  special(): boolean {
    const r = this.specialReq;
    this.specialReq = false;
    return r;
  }

  item(): boolean {
    const r = this.itemReq;
    this.itemReq = false;
    return r;
  }

  releaseAll(): void {
    this.itemReq = false;
    this.specialReq = false;
    this.left = this.right = this.boostBtn = this.brakeBtn = false;
    this.keys.clear();
  }

  steer(dt: number): number {
    if (this.pads.steer) return this.pads.steer;
    const k = (this.keys.has('ArrowRight') || this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('ArrowLeft') || this.keys.has('KeyA') ? 1 : 0);
    if (k) return k;
    const b = (this.right ? 1 : 0) - (this.left ? 1 : 0);
    if (this.mode === 'buttons' || b) return b;
    // lutning: skillnad mot kalibrerad nollvinkel, vikt till ±180
    let d = this.angle - this.zero;
    d = ((((d + 180) % 360) + 360) % 360) - 180;
    if (this.invert) d = -d;
    let v = d / (MAX_DEG / this.sensitivity);
    v = Math.max(-1, Math.min(1, v));
    const a = Math.abs(v);
    v = a < DEAD ? 0 : Math.sign(v) * Math.pow((a - DEAD) / (1 - DEAD), 1.25);
    this.steerTilt += (v - this.steerTilt) * Math.min(1, dt * 22);
    return this.steerTilt;
  }

  brake(): boolean {
    return this.brakeBtn || this.pads.brake || this.keys.has('ArrowDown') || this.keys.has('KeyS');
  }

  boost(): boolean {
    return this.boostBtn || this.pads.boost || this.keys.has('Space') || this.keys.has('ArrowUp') || this.keys.has('ShiftLeft');
  }
}
