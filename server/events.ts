// Random Events Engine. Событие объявляется, через 1.3 с начинается, потом честно заканчивается.
import { G0, ITEMS } from '../shared/types.ts';
import { EVENTS } from '../shared/quips.ts';
import { dropAnvil } from './items.ts';
import { pick, rnd, type P, type Sim } from './sim.ts';

interface Ev { dur: number; w: number; start(s: Sim): void; tick?(s: Sim): void; end?(s: Sim): void }
const spot = (s: Sim, spread = 6) => { const a = s.alive().filter((p) => !p.done); if (!a.length) return null; const p = pick(a).pos; return { x: p.x + rnd(-spread, spread), y: p.y, z: p.z + rnd(-spread, spread) }; };
const every = (s: Sim, n: number) => s.tickN % n === 0;

export const EV: Record<string, Ev> = {
  lowg: { dur: 11, w: 3, start: (s) => s.setMods({ g: [0, G0 * 0.32, 0] }), end: (s) => s.setMods({ g: [0, G0, 0] }) },
  zerog: {
    dur: 5, w: 1.5,
    start(s) { s.setMods({ g: [0, -0.8, 0] }); for (const p of s.alive()) if (p.free && !p.done) p.body.setLinvel({ x: p.vel.x, y: 3.2, z: p.vel.z }, true); },
    end: (s) => s.setMods({ g: [0, G0, 0] }),
  },
  ice: { dur: 11, w: 3, start: (s) => s.setMods({ ice: true }), end: (s) => s.setMods({ ice: false }) },
  legs: { dur: 9, w: 2.5, start: (s) => s.setMods({ legs: true }), end: (s) => s.setMods({ legs: false }) },
  tilt: {
    dur: 11, w: 3,
    start: (s) => { const a = rnd(Math.PI * 2); s.m.tiltA = a; s.setMods({ g: [Math.cos(a) * 7, G0, Math.sin(a) * 7] }); },
    tick(s) { if (every(s, 240)) { const a = (s.m.tiltA += 2.2); s.setMods({ g: [Math.cos(a) * 7.5, G0, Math.sin(a) * 7.5] }); } },
    end: (s) => s.setMods({ g: [0, G0, 0] }),
  },
  wind: {
    dur: 9, w: 2, start: (s) => s.setMods({ g: [pick([-9, 9]), G0, 0] }), end: (s) => s.setMods({ g: [0, G0, 0] }),
  },
  balls: { dur: 8, w: 3, start() {}, tick(s) { if (every(s, 40) && s.dynOk()) { const c = spot(s, 5); if (c) s.ball(c.x, c.y + 9, c.z, rnd(1.2, 1.9), s.t + 14); } } },
  rain: { dur: 6, w: 3, start() {}, tick(s) { if (every(s, 28) && s.dynOk()) { const c = spot(s, 6); if (c) s.pickup(pick(ITEMS), c.x, c.y + 9, c.z, 16); } } },
  anvils: { dur: 7, w: 2.5, start() {}, tick(s) { if (every(s, 45)) { const c = spot(s, 2.5); if (c) dropAnvil(s, c, null); } } },
  barrels: { dur: 5, w: 2.5, start() {}, tick(s) { if (every(s, 45) && s.dynOk()) { const c = spot(s, 5); if (c) s.barrel(c.x, c.y + 6, c.z); } } },
  swap: {
    dur: 1, w: 2.5,
    start(s) {
      const a = s.alive().filter((p) => !p.done && p.free); if (a.length < 2) return;
      const pos = a.map((p) => ({ ...p.pos, cp: p.cp }));
      a.forEach((p, i) => { const t = pos[(i + 1) % a.length]; s.fx('poof', p.pos); s.release(p); p.body.setTranslation({ x: t.x, y: t.y + 0.1, z: t.z }, true); p.body.setLinvel({ x: 0, y: 0, z: 0 }, true); p.cp = t.cp; s.mark(p, a[(i + 1) % a.length], 'push'); });
    },
  },
  super: { dur: 11, w: 2, start(s) { const a = s.alive().filter((p) => !p.done); if (a.length) { const p = pick(a); p.superT = 11; s.evs.push({ k: 'super', id: p.id }); } } },
  doors: { dur: 4, w: 2, start(s) { s.sabotage([...s.ents.values()].filter((e) => e.def.sw), null, 3.5); } },
  boot: {
    dur: 9, w: 3,
    start(s) { s.m.boot = s.ent('boot', 'box', [1.5, 1, 2.4], [0, 60, 0], { b: 'kin', group: 0, c: 0x2a2622 }); s.m.bp = null; },
    tick(s) {
      const e = s.m.boot; if (!e || e.gone) return;
      let b = s.m.bp;
      if (!b) { const c = spot(s, 0.8); if (!c) return; const y = s.floorAt(c.x, c.y + 1, c.z, 14); b = s.m.bp = { x: c.x, y: (y ?? c.y - 1) + 1, z: c.z, t: s.t }; s.fx('mark', { x: c.x, y: b.y - 1, z: c.z }, 2.6); }
      const a = s.t - b.t, y = a < 1 ? 16 : a < 1.18 ? 16 * (1 - (a - 1) / 0.18) : a < 1.9 ? 0 : (a - 1.9) * 22;
      e.body.setNextKinematicTranslation({ x: b.x, y: b.y + y, z: b.z });
      if (a >= 1.18 && !b.hit) {
        b.hit = true; s.fx('stomp', { x: b.x, y: b.y - 1, z: b.z });
        for (const p of s.alive()) { const c = p.pos, dx = c.x - b.x, dz = c.z - b.z, d = Math.hypot(dx, dz); if (d < 4.2 && Math.abs(c.y - b.y) < 3) { if (d < 2.2) s.fx('squash', c); s.knock(p, { x: (dx / (d || 1)) * 11, y: 9, z: (dz / (d || 1)) * 11 }, 1.5, 'boot', null); } }
      }
      if (a > 2.7) s.m.bp = null;
    },
    end(s) { if (s.m.boot && !s.m.boot.gone) s.remove(s.m.boot); },
  },
  disco: { dur: 8, w: 1, start(s) { s.setMods({ legs: true }); for (const p of s.players) s.evs.push({ k: 'emote', id: p.id, e: 'dance' }); }, end: (s) => s.setMods({ legs: false }) },
  heads: { dur: 15, w: 1, start() {} },
  fishrain: { dur: 6, w: 1, start() {}, tick(s) { if (every(s, 16) && s.dynOk()) { const c = spot(s, 6); if (c) s.pickup('fish', c.x, c.y + 9, c.z, 14); } } },
};

export class EventEngine {
  next: number; cur: { id: string; end: number; on: boolean; at: number } | null = null; last = ''; s: Sim; seen: string[] = [];
  constructor(s: Sim, first: number) { this.s = s; this.next = first; }
  /** Выбрать случайное: 6 % — секретный файл. */
  roll(): string {
    const secret = Math.random() < 0.06, no = this.s.mini.noEvents ?? [], hasSw = [...this.s.ents.values()].some((e) => e.def.sw);
    const l = Object.keys(EV).filter((k) => !!EVENTS[k].secret === secret && !no.includes(k) && k !== this.last && (k !== 'doors' || hasSw));
    let r = Math.random() * l.reduce((a, k) => a + EV[k].w, 0);
    for (const k of l) if ((r -= EV[k].w) <= 0) return k;
    return l[0];
  }
  fire(id = this.roll(), _by?: P) {
    if (this.cur) return false;
    const s = this.s, d = EV[id];
    this.last = id; this.seen.push(id);
    this.cur = { id, at: s.t + 1.3, end: s.t + 1.3 + d.dur, on: false };
    s.evs.push({ k: 'event', id, dur: d.dur });
    s.onQuip(EVENTS[id].secret ? 'secret' : 'event');
    return true;
  }
  tick() {
    const s = this.s, c = this.cur;
    if (c) {
      if (!c.on && s.t >= c.at) { c.on = true; EV[c.id].start(s); }
      if (c.on) EV[c.id].tick?.(s);
      if (s.t >= c.end) this.stop();
    } else if (s.t > this.next) this.fire();
  }
  stop() { const c = this.cur; if (!c) return; if (c.on) EV[c.id].end?.(this.s); this.cur = null; this.next = this.s.t + rnd(10, 17); this.s.evs.push({ k: 'eventEnd', id: c.id }); }
}
