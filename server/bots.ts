// Боты честные: управляют персонажем теми же кнопками, что и люди.
import { BTN } from '../shared/types.ts';
import { rnd, type P, type Sim, type Vec } from './sim.ts';

export function go(s: Sim, p: P, x: number, z: number, o: { stop?: number; gaps?: boolean; btn?: number } = {}) {
  const c = p.pos, ai = p.ai;
  const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz);
  let btn = o.btn ?? 0;
  if (d < (o.stop ?? 0.4)) { p.inp = { ...p.inp, mx: 0, mz: 0, btn }; return; }
  // лёгкая нетрезвость траектории
  const w = Math.sin(s.t * 1.7 + p.id * 2.1) * 0.22, a = Math.atan2(-dx, -dz) + w;
  const mx = -Math.sin(a), mz = -Math.cos(a);
  if ((s.tickN + p.id * 3) % 5 === 0 && p.st.ground) {
    if (o.gaps !== false && s.floorAt(c.x + mx * 1.1, c.y, c.z + mz * 1.1, 2.6) === null) ai.jump = 8;
    const v = p.vel;
    ai.stuck = Math.hypot(v.x, v.z) < 1.5 ? (ai.stuck ?? 0) + 1 : 0;
    if (ai.stuck > 3) { ai.jump = 8; if (ai.stuck > 8) { ai.stuck = 0; ai.reroute = true; } }
  }
  if (ai.jump > 0) { ai.jump--; btn |= BTN.JUMP; }
  p.inp = { ...p.inp, mx, mz, yaw: a, btn };
}
export const stay = (p: P, btn = 0) => { p.inp = { ...p.inp, mx: 0, mz: 0, btn }; };

/** Пакостить тем, кто рядом: удар, подкат, предмет. */
export function brawl(s: Sim, p: P, aggression = 0.05): number {
  const c = p.pos;
  if (p.grab) { p.ai.hold = (p.ai.hold ?? 0) + 1; if (p.ai.hold > 50) { p.ai.hold = 0; return BTN.GRAB | BTN.USE; } return BTN.GRAB; }
  const o = s.near(c, 2.3, p).find((q) => !q.done && q.rag <= 0);
  if (o && Math.random() < aggression) {
    p.inp.yaw = Math.atan2(-(o.pos.x - c.x), -(o.pos.z - c.z));
    const r = Math.random();
    return r < 0.12 ? BTN.GRAB : r < 0.2 ? BTN.DIVE : BTN.USE;
  }
  if (p.item && Math.random() < 0.012) return BTN.USE;
  return 0;
}
export function nearest<T>(list: T[], pos: Vec, at: (t: T) => Vec): T | undefined {
  let b: T | undefined, bd = Infinity;
  for (const x of list) { const q = at(x), d = Math.hypot(q.x - pos.x, q.y - pos.y, q.z - pos.z); if (d < bd) { bd = d; b = x; } }
  return b;
}
export const wander = (s: Sim, p: P, r: number) => {
  if (!p.ai.wp || p.ai.wpT < s.t) { p.ai.wp = [rnd(-r, r), rnd(-r, r)]; p.ai.wpT = s.t + rnd(2, 6); }
  return p.ai.wp as [number, number];
};
