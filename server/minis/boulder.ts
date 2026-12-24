import { go, brawl } from '../bots.ts';
import { R, rnd, pick, type Ent, type Sim } from '../sim.ts';
import { qAxis } from '../../shared/motion.ts';
import { ITEMS } from '../../shared/types.ts';
import type { MiniDef } from './index.ts';

const A = 0.15, T = Math.tan(A), LEN = 128, GATES = [-30, -58, -88];
const gy = (z: number) => z * T;
const Q = qAxis(0, -A);

function spawnBoulder(s: Sim) {
  const e = s.ent('boulder', 'ball', [3.5, 0, 0], [0, 6, 13], { b: 'dyn', mass: 900, tag: 'boulder', c: 0x6d6a66, f: 0.9 });
  s.fx('rumble', { x: 0, y: 4, z: 13 }); s.m.ball = e; s.m.born = s.t;
}
export const boulder: MiniDef = {
  id: 'boulder', lethal: true, rank: 'finish', dur: 75, noEvents: ['swap', 'zerog', 'lowg', 'boot'],
  build(s) {
    s.theme = 'cave'; s.killY = -42;
    s.box('floor', 0, 0, 0, 1, 1, 1, { b: 'none', c: 0xb59b7a }); // якорь темы
    const hz = (LEN + 18) / 2 / Math.cos(A), mz = 18 / 2 - LEN / 2;
    s.box('floor', 0, gy(mz) - 0.5 / Math.cos(A), mz, 6, 0.5, hz, { q: Q, c: 0xb59b7a });
    for (const sd of [-1, 1]) {
      s.box('wall', sd * 6.4, gy(mz) + 1.6, mz, 0.4, 2.6, hz, { q: Q, c: 0xb08d68 });
      for (let i = 0; i < 9; i++) s.box('lamp', sd * 6.1, gy(-i * 15) + 3.6, -i * 15, 0.12, 0.3, 0.3, { b: 'none', c: 0xffd06a });
    }
    s.spawns = [];
    for (let i = 0; i < 20; i++) { const z = 1.5 - Math.floor(i / 5) * 2; s.spawns.push([(i % 5) * 2 - 4, gy(z), z]); }
    for (const z of GATES) {
      const y = gy(z);
      for (const sd of [-1, 1]) s.box('gatewall', sd * 4, y + 2, z, 2, 2.4, 0.35, { c: 0x5d6a72, tag: 'smash', data: { z } });
      const gate = s.box('gatedoor', 0, y + 5.4, z, 1.95, 1.9, 0.25, { c: 0xe8482e, tag: 'smash', data: { z }, sw: { off: [0, -3.8, 0], dur: 0.28, on: false, at: -9 } });
      s.button(4.7, gy(z - 6), z - 6, ['Закрыть ворота', 'Shut the gate'], (p) => {
        if (gate.gone) return;
        s.sabotage([gate], null, 2.6);
        // виноват перед всеми, кто остался по ту сторону
        for (const q of s.alive()) if (q !== p && !q.done && q.pos.z > z && q.pos.z < z + 14) s.mark(q, p, 'gate');
      }, 5);
    }
    for (let z = -12; z > -118; z -= 7) {
      if (GATES.some((g) => Math.abs(g - z) < 5 || Math.abs(g - 6 - z) < 2.5)) continue;
      const r = Math.random(), x = rnd(-4, 4), y = gy(z);
      if (r < 0.4) s.box('hurdle', x * 0.4, y + 0.35, z, 2.8, 0.45, 0.22, { c: 0xf2c230 });
      else if (r < 0.65) { s.crate(x, y + 0.7, z); s.crate(-x * 0.7, y + 0.7, z - 1.4); }
      else if (r < 0.8) s.barrel(x, y + 0.8, z);
      else s.pickup(pick(ITEMS), x, y + 0.8, z, 999);
    }
    const fy = gy(-LEN);
    s.box('floor', 0, fy - 1.5, -LEN - 12.5, 8, 0.5, 8, { c: 0xf7f3e6 });
    s.box('finish', 0, fy + 3, -LEN - 7, 6.5, 0.6, 0.2, { b: 'none', c: 0xe8281e, label: ['Спасение', 'Safety'] });
    s.m.cps = [[0, fy - 1, -LEN - 14]];
    s.after(5.2, () => spawnBoulder(s)); // 4 с заставки + фора
  },
  tick(s) {
    const e = s.m.ball as Ent | undefined;
    if (e && !e.gone) {
      const c = e.body!.translation(), v = e.body!.linvel();
      if (c.z < -LEN - 3 || c.y < gy(c.z) - 8) { s.remove(e); if (s.alive().some((p) => !p.done)) s.after(1, () => spawnBoulder(s)); return; }
      const speed = Math.min(8.2, 5.4 + (s.t - s.m.born) * 0.13);
      // шар подруливает к ближайшей жертве
      const prey = s.alive().filter((p) => !p.done && p.pos.z < c.z).sort((a, b) => b.pos.z - a.pos.z)[0];
      const ax = prey ? Math.max(-2, Math.min(2, prey.pos.x - c.x)) : 0;
      e.body!.setLinvel({ x: v.x * 0.95 + ax * 0.08, y: Math.min(v.y, 1), z: v.z + (-speed - v.z) * 0.12 }, true);
      if ((s.tickN % 20) === 0) s.fx('rumble', c);
      for (const w of [...s.ents.values()]) {
        if (w.gone || w === e) continue;
        const wz = w.def.p[2];
        if ((w.tag === 'smash' || w.def.k === 'hurdle' || (w.tag === 'button' && Math.abs(w.def.p[0] - c.x) < 3.6)) && c.z - wz < 4.2 && c.z - wz > -3) { s.fx('crate', { x: w.def.p[0], y: w.def.p[1], z: wz }); s.remove(w); }
        else if (w.def.b === 'dyn') { const o = w.body!.translation(); if (Math.hypot(o.x - c.x, o.y - c.y, o.z - c.z) < 4.6) { if (w.tag === 'crate') s.breakCrate(w); else if (w.tag === 'barrel') s.blowBarrel(w, null); else if (w.tag === 'pickup') s.remove(w); } }
      }
      for (const p of s.alive()) { const q = p.pos; if (!p.done && Math.hypot(q.x - c.x, q.y - c.y, q.z - c.z) < 3.85) { s.fx('squash', q); s.fall(p, 'boulder'); } }
    }
    for (const p of s.alive()) if (!p.done && p.pos.z < -LEN - 6 && p.st.ground) s.finish(p);
  },
  bot(s, p) {
    const c = p.pos, ai = p.ai; ai.lane ??= rnd(-1, 1);
    if (p.done) { go(s, p, ai.lane * 5, -LEN - 14, { stop: 1 }); return; }
    let x = ai.lane * 3.5, btn = brawl(s, p, 0.012);
    if (ai.reroute) { ai.reroute = false; ai.lane = rnd(-1, 1); }
    const g = GATES.find((z) => c.z > z - 0.6 && c.z < z + 8);
    if (g !== undefined) x = Math.max(-1.2, Math.min(1.2, ai.lane));
    else if (GATES.some((z) => c.z < z - 3 && c.z > z - 8) && Math.random() < 0.02) btn |= 4;
    if (c.z < -LEN + 1.8 && p.st.ground) btn |= 1;
    go(s, p, x, c.z - 5, { btn, gaps: false });
    if (p.st.ground && (s.tickN + p.id) % 5 === 0) {
      const h = s.world.castRay(new R.Ray({ x: c.x, y: c.y - 0.4, z: c.z }, { x: 0, y: -T, z: -1 }), 1.7, true, undefined, (4 << 16) | 5);
      if (h) ai.jump = 6;
    }
  },
};
