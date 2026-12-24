import { BTN } from '../../shared/types.ts';
import { S, key } from './settings.ts';

/** Клавиатура + мышь, тач и геймпад сводятся к одному состоянию. */
export class Input {
  yaw = 0; pitch = -0.15; mx = 0; mz = 0; touch = matchMedia('(pointer: coarse)').matches; active = false; // active — идёт игра, а не меню
  keys = new Set<string>(); mouse = 0; tbtn = 0; stick: { x: number; y: number } = { x: 0, y: 0 }; pad = false; padBtn = 0; private padPrev = 0;
  onKey: (k: string, down: boolean) => boolean | void = () => {};
  onUse = () => {}; canvas: HTMLCanvasElement;
  private latched = 0;

  constructor(cv: HTMLCanvasElement) {
    this.canvas = cv;
    addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).closest?.('input,textarea,select')) return;
      if (e.repeat) { if (this.active) e.preventDefault(); return; }
      if (this.onKey(e.code, true)) { e.preventDefault(); return; }
      if (!this.active) return;
      this.keys.add(e.code); this.latched |= this.bits(e.code);
      if (['Tab', 'Space', 'Quote', 'Slash'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); this.onKey(e.code, false); });
    addEventListener('blur', () => { this.keys.clear(); this.mouse = 0; this.tbtn = 0; });
    cv.addEventListener('mousedown', (e) => {
      if (this.touch || !this.active) return;
      if (document.pointerLockElement !== cv) { this.lock(); return; }
      if (e.button === 0) { this.mouse |= BTN.USE; this.latched |= BTN.USE; this.onUse(); }
      if (e.button === 2) { this.mouse |= BTN.GRAB; this.latched |= BTN.GRAB; }
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.mouse &= ~BTN.USE; if (e.button === 2) this.mouse &= ~BTN.GRAB; });
    addEventListener('contextmenu', (e) => { if (this.active) e.preventDefault(); });
    addEventListener('mousemove', (e) => { if (document.pointerLockElement === cv) this.look(e.movementX * 0.0023, e.movementY * 0.0023); });
    addEventListener('touchstart', () => { if (!this.touch) { this.touch = true; document.body.classList.add('touch'); } }, { passive: true });
    if (this.touch) document.body.classList.add('touch');
    // палец по пустому месту вращает камеру
    let id = -1, lx = 0, ly = 0;
    cv.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' && id < 0) { id = e.pointerId; lx = e.clientX; ly = e.clientY; cv.setPointerCapture(id); } });
    cv.addEventListener('pointermove', (e) => { if (e.pointerId === id) { this.look((e.clientX - lx) * 0.0062, (e.clientY - ly) * 0.0052); lx = e.clientX; ly = e.clientY; } });
    const up = (e: PointerEvent) => { if (e.pointerId === id) id = -1; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  }
  lock() { if (!this.touch) { const r = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined; r?.catch?.(() => {}); } }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }
  look(dx: number, dy: number) { if (!this.active) return; this.yaw -= dx * S.sens; this.pitch = Math.max(-1.35, Math.min(1.3, this.pitch - dy * S.sens * (S.invert ? -1 : 1))); }
  press(b: number) { this.tbtn |= b; this.latched |= b; if (b === BTN.USE) this.onUse(); }
  lift(b: number) { this.tbtn &= ~b; }
  private bits(c: string) {
    let b = 0;
    if (c === key('jump')) b |= BTN.JUMP; if (c === key('dive')) b |= BTN.DIVE; if (c === key('interact')) b |= BTN.INTERACT; if (c === key('grab')) b |= BTN.GRAB; if (c === key('drop')) b |= BTN.DROP;
    return b;
  }
  pollPad(dt: number) {
    const g = [...(navigator.getGamepads?.() ?? [])].find((x) => x?.connected && x.mapping === 'standard'); this.padBtn = 0;
    if (!g) { this.pad = false; return { x: 0, y: 0 }; }
    const dz = (v: number) => (Math.abs(v) < 0.16 ? 0 : v), p = (i: number) => g.buttons[i]?.pressed;
    const lk = [dz(g.axes[2] ?? 0), dz(g.axes[3] ?? 0)];
    if (lk[0] || lk[1]) this.look(lk[0] * dt * 3.2, lk[1] * dt * 2.2);
    if (p(0)) this.padBtn |= BTN.JUMP; if (p(1)) this.padBtn |= BTN.DIVE; if (p(2)) this.padBtn |= BTN.INTERACT; if (p(3)) this.padBtn |= BTN.DROP; if (p(7) || p(5)) this.padBtn |= BTN.USE; if (p(6) || p(4)) this.padBtn |= BTN.GRAB;
    const edge = (this.padBtn & BTN.USE) && !(this.padPrev & BTN.USE); if (edge) this.onUse();
    const cam = p(11) ? 64 : 0, menu = p(9) ? 128 : 0, w = p(12) ? 256 : 0, all = this.padBtn | cam | menu | w, on = all & ~this.padPrev;
    if (on & 64) this.onKey(key('cam'), true); if (on & 128) this.onKey('Escape', true); if (on & 256) this.onKey(key('wheel'), true);
    this.padPrev = all;
    const s = { x: dz(g.axes[0] ?? 0), y: dz(g.axes[1] ?? 0) }; if (all || s.x || s.y || lk[0] || lk[1]) this.pad = true;
    return s;
  }
  /** Собрать вход на тик: направление уже в мировых осях. */
  sample(pad: { x: number; y: number }): { mx: number; mz: number; yaw: number; btn: number } {
    if (!this.active) { this.latched = 0; return { mx: 0, mz: 0, yaw: this.yaw, btn: 0 }; }
    const k = (n: string) => (this.keys.has(key(n)) ? 1 : 0);
    let x = k('right') - k('left') + this.stick.x + pad.x, y = k('back') - k('fwd') + this.stick.y + pad.y;
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const mx = x * c + y * s, mz = -x * s + y * c;
    let btn = this.mouse | this.tbtn | this.padBtn | this.latched; this.latched = 0;
    for (const q of this.keys) btn |= this.bits(q);
    // на таче и геймпаде бьём туда, куда бежим
    const yaw = (this.touch || this.pad) && l > 0.3 && !S.fps ? Math.atan2(-mx, -mz) : this.yaw;
    return { mx, mz, yaw, btn };
  }
}
