// Модульный реестр предметов. Новый предмет = запись здесь + имя в shared/types.ts + модель в client/src/models.ts.
import type { ItemId } from '../shared/types.ts';
import type { Ent, P, Sim, Vec } from './sim.ts';

export interface ItemDef {
  ammo: number;
  cd: number;
  /** Расход энергии в секунду, если предмет работает удержанием. */
  hold?: number;
  use(s: Sim, p: P): void;
}
const d3 = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Всё, что попало в конус перед игроком. */
function cone(s: Sim, p: P, range: number, cos: number, fp: (q: P, k: number, d: number) => void, fe: (e: Ent, k: number, d: number) => void) {
  const c = p.pos;
  const test = (o: Vec) => {
    const dx = o.x - c.x, dy = o.y - c.y, dz = o.z - c.z, d = Math.hypot(dx, dy, dz);
    if (d > range || d < 0.05) return 0;
    const h = Math.hypot(dx, dz) || 1;
    return (dx * p.fx + dz * p.fz) / h > cos && Math.abs(dy) < range * 0.5 ? 1 - (d / range) * 0.6 : 0;
  };
  for (const q of s.players) if (q !== p && !q.out && !q.done) { const k = test(q.pos); if (k) fp(q, k, d3(q.pos, c)); }
  for (const e of [...s.ents.values()]) if (e.def.b === 'dyn' && !e.gone && e.tag !== 'boulder' && e.heldBy !== p) { const k = test(e.body!.translation()); if (k) fe(e, k, d3(e.body!.translation(), c)); }
}
function push(s: Sim, p: P, q: P, a: number, up: number, cause = 'push') {
  if (q.ride || q.heldBy) return;
  const v = q.vel;
  const along = v.x * p.fx + v.z * p.fz; if (a > 0 ? along > 13 : along < -9) return;
  q.body.setLinvel({ x: v.x + p.fx * a, y: v.y + up, z: v.z + p.fz * a }, true);
  s.mark(q, p, cause);
}
function shove(e: Ent, p: P, s: Sim, a: number, up: number) {
  const v = e.body!.linvel();
  e.body!.setLinvel({ x: v.x + p.fx * a, y: v.y + up, z: v.z + p.fz * a }, true);
  e.owner = p; e.ownerT = s.t; e.ownerCause = e.tag;
}
function lob(s: Sim, p: P, k: string, tag: string, r: number, speed: number, color: number) {
  const f = s.front(p, 0.9, 0.5), v = p.vel, up = Math.sin(p.inp.pitch) * speed + 3.5;
  const e = s.ent(k, 'box', [r, r * 0.6, r], [f.x, f.y, f.z], { b: 'dyn', mass: 1, tag, c: color, f: 0.9 });
  e.body!.setLinvel({ x: v.x * 0.4 + p.fx * speed, y: up, z: v.z * 0.4 + p.fz * speed }, true);
  e.owner = p; e.ownerT = s.t;
  s.fx('throw', f);
  return e;
}
function swing(s: Sim, p: P, pow: number, up: number, cause: string, dur: number) {
  s.evs.push({ k: 'swing', id: p.id });
  const k = p.superT > 0 ? 1.5 : 1, f = s.front(p, 1.3);
  let n = 0;
  for (const q of s.near(f, 1.75, p)) { q.imm = 0; s.knock(q, { x: p.fx * pow * k, y: up, z: p.fz * pow * k }, dur, cause, p); s.fx('hit', q.pos, 1.7); n++; }
  s.shoveObjects(p, f, 1.6, pow);
  if (!n) s.fx('swoosh', f);
}

export function dropAnvil(s: Sim, at: Vec, by: P | null) {
  s.fx('mark', { x: at.x, y: s.floorAt(at.x, at.y + 1, at.z, 20) ?? at.y - 0.8, z: at.z }, 1.1);
  s.after(1.0, () => {
    if (!s.dynOk()) return;
    const e = s.ent('anvil', 'box', [0.75, 0.5, 0.45], [at.x, at.y + 13, at.z], { b: 'dyn', mass: 60, tag: 'anvil', c: 0x3a3f47, life: s.t + 6, data: { cause: 'anvil' } });
    e.body!.setLinvel({ x: 0, y: -16, z: 0 }, true); e.owner = by; e.ownerT = s.t + 1; e.ownerCause = 'anvil';
  });
}
export function dropBanana(s: Sim, x: number, y: number, z: number, by: P | null) {
  const e = s.ent('banana', 'box', [0.28, 0.12, 0.28], [x, y, z], { b: 'dyn', mass: 0.5, tag: 'banana', group: (0x0010 << 16) | 1, c: 0xffd92e, f: 1, life: s.t + 40 });
  e.owner = by; e.ownerT = s.t; e.data.arm = s.t + 0.7;
  return e;
}

export const ITEM_DEFS: Record<ItemId, ItemDef> = {
  hammer: { ammo: 5, cd: 0.85, use: (s, p) => swing(s, p, 17, 7.5, 'push', 1.5) },
  fish: { ammo: 8, cd: 0.5, use: (s, p) => swing(s, p, 10, 9, 'fish', 1.1) },
  banana: {
    ammo: 3, cd: 0.5,
    use(s, p) {
      const f = s.front(p, 0.7, 0.4), e = dropBanana(s, f.x, f.y, f.z, p), sp = 6 + Math.max(0, p.inp.pitch) * 10;
      e.body!.setLinvel({ x: p.fx * sp, y: 3.5, z: p.fz * sp }, true); s.fx('throw', f);
    },
  },
  sticky: { ammo: 3, cd: 0.7, use(s, p) { const e = lob(s, p, 'bomb', 'sticky', 0.28, 15, 0x4bd14b); e.data.boomAt = s.t + 2.6; } },
  anvil: {
    ammo: 2, cd: 1.2,
    use(s, p) {
      // ближайший перед игроком, иначе просто точка впереди
      const c = p.pos;
      const tgt = s.near(c, 16, p).filter((q) => (q.pos.x - c.x) * p.fx + (q.pos.z - c.z) * p.fz > 0).sort((a, b) => d3(a.pos, c) - d3(b.pos, c))[0];
      const at = tgt ? { x: tgt.pos.x + tgt.vel.x * 0.5, y: tgt.pos.y, z: tgt.pos.z + tgt.vel.z * 0.5 } : s.front(p, 6);
      dropAnvil(s, at, p);
    },
  },
  fan: { ammo: 100, cd: 0, hold: 22, use(s, p) { cone(s, p, 8, 0.75, (q, k) => push(s, p, q, 1.5 * k, 0.12), (e, k) => shove(e, p, s, 1.6 * k, 0.15)); } },
  water: { ammo: 100, cd: 0, hold: 28, use(s, p) { cone(s, p, 13, 0.95, (q, k) => push(s, p, q, 2.1 * k, 0.1), (e, k) => shove(e, p, s, 1.8 * k, 0.1)); } },
  magnet: {
    ammo: 100, cd: 0, hold: 22,
    use(s, p) {
      cone(s, p, 12, 0.55, (q, k) => { if (q.item === 'hammer' || q.item === 'anvil' || q.superT > 0) push(s, p, q, -2.6 * k, 0.1); else push(s, p, q, -1.7 * k, 0.05); },
        (e, k, d) => { if (d > 1.8) shove(e, p, s, -2.4 * k, 0.35 * k); });
    },
  },
  vacuum: {
    ammo: 100, cd: 0, hold: 25,
    use(s, p) {
      cone(s, p, 7, 0.7,
        (q, k, d) => { push(s, p, q, -1.9 * k, 0.03); if (q.item && d < 4 && Math.random() < 0.05) { s.dropItem(q); s.fx('swoosh', q.pos); } if (q.grab?.e && d < 4 && Math.random() < 0.04) s.release(q); },
        (e, k, d) => { if (e.tag === 'pickup' || e.tag === 'banana') { if (d < 1.4 && e.tag === 'pickup') { p.ammo = Math.min(100, p.ammo + 30); s.remove(e); s.fx('swoosh', p.pos); return; } } if (d > 1.5) shove(e, p, s, -1.6 * k, 0.3 * k); });
    },
  },
};

/** Поведение брошенных предметов: бананы ждут жертву, липкие бомбы липнут и считают. */
export function tickThings(s: Sim) {
  for (const e of [...s.ents.values()]) {
    if (e.gone) continue;
    if (e.tag === 'banana' && s.t > e.data.arm) {
      const c = e.body!.translation();
      const p = s.near({ x: c.x, y: c.y + 0.7, z: c.z }, 0.85).find((q) => q.free && !q.done && q.imm <= 0);
      if (p) {
        const v = p.vel, l = Math.hypot(v.x, v.z) || 1;
        s.knock(p, { x: (v.x / l) * 9, y: 6, z: (v.z / l) * 9 }, 1.3, 'banana', e.owner); s.fx('slip', c); s.remove(e);
      }
    } else if (e.tag === 'sticky') {
      const c = e.body!.translation(), st = e.data.stuck as { p?: P; e?: Ent; o: Vec } | undefined;
      if (!st) {
        const p = s.near(c, 0.95).find((q) => q !== e.owner || s.t > e.ownerT + 0.6);
        if (p) { e.data.stuck = { p, o: { x: 0, y: 0.5, z: 0 } }; s.fx('stick', c); s.mark(p, e.owner, 'boom'); }
        else if (Math.hypot(...(Object.values(e.body!.linvel()) as [number, number, number])) < 4) { e.data.stuck = { o: { ...c } }; e.body!.setLinvel({ x: 0, y: 0, z: 0 }, true); s.fx('stick', c); }
      } else if (st.p) {
        if (st.p.out) e.data.stuck = { o: { ...c } };
        else { const t = st.p.pos; e.body!.setTranslation({ x: t.x + st.p.fx * -0.5, y: t.y + 0.2, z: t.z + st.p.fz * -0.5 }, true); e.body!.setLinvel({ x: 0, y: 0, z: 0 }, true); }
      }
      if (s.t > e.data.boomAt) { const at = { ...c }, by = e.owner; s.remove(e); s.explode(at, 4.8, 14, by); }
    }
  }
}
