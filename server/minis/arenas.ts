import { go, brawl, nearest, wander, stay } from '../bots.ts';
import { rnd, pick, type Ent, type P, type Sim } from '../sim.ts';
import { qAxis } from '../../shared/motion.ts';
import { ITEMS } from '../../shared/types.ts';
import type { MiniDef } from './index.ts';

/** Гексагональная сетка: [x, z, кольцо]. */
function hexes(rings: number, r: number) {
  const out: [number, number, number][] = [];
  for (let q = -rings; q <= rings; q++) for (let k = Math.max(-rings, -q - rings); k <= Math.min(rings, -q + rings); k++)
    out.push([r * 1.732 * (q + k / 2), r * 1.5 * k, Math.max(Math.abs(q), Math.abs(k), Math.abs(q + k))]);
  return out;
}
const randomFloor = (s: Sim) => { const l = [...s.ents.values()].filter((e) => e.def.k === 'tile' && !e.data.falling); return l.length ? pick(l) : null; };

export const tiles: MiniDef = {
  id: 'tiles', lethal: true, rank: 'survive', dur: 120, noEvents: ['boot', 'doors', 'barrels', 'anvils', 'zerog'],
  build(s, n) {
    s.theme = 'dusk'; s.killY = -24;
    const rings = n <= 4 ? 4 : n <= 10 ? 5 : 6, r = 1.32, col = [[0xf2c230, 0xf7d765], [0xe8663a, 0xf08a5e], [0x3a9fb0, 0x5cbccb]];
    const cells = hexes(rings, r);
    for (let l = 0; l < 3; l++) for (const [x, z, k] of cells)
      s.ent('tile', 'hex', [r * 0.97, 0.22, 0], [x, -l * 7.5 - 0.22, z], { tag: 'crumble', data: { delay: 0.42, l }, c: col[l][k % 2] });
    const far = cells.filter((c) => c[2] >= 1);
    s.spawns = Array.from({ length: 20 }, (_, i) => { const c = far[Math.floor((i * far.length) / 20)]; return [c[0], 0, c[1]] as [number, number, number]; });
    s.m.next = 9;
  },
  tick(s) {
    if (s.frozen || s.t < s.m.next) return;
    s.m.next = s.t + 6;
    const f = randomFloor(s); if (f) s.pickup(pick(['fan', 'hammer', 'fish', 'water', 'banana'] as const), f.def.p[0], f.def.p[1] + 6, f.def.p[2], 15);
  },
  bot(s, p) {
    const ai = p.ai, c = p.pos;
    if (!ai.tile || ai.tile.gone || ai.tile.data.falling || ai.tT < s.t || Math.hypot(ai.tile.def.p[0] - c.x, ai.tile.def.p[2] - c.z) < 0.7) {
      const opts: Ent[] = [];
      for (const e of s.ents.values()) if (e.def.k === 'tile' && !e.data.falling && Math.abs(e.def.p[1] - (c.y - 1)) < 2.2) { const d = Math.hypot(e.def.p[0] - c.x, e.def.p[2] - c.z); if (d > 1.5 && d < 5.4) opts.push(e); }
      ai.tile = opts.length ? pick(opts) : null; ai.tT = s.t + 1.1;
    }
    if (ai.tile) go(s, p, ai.tile.def.p[0], ai.tile.def.p[2], { stop: 0.1, btn: brawl(s, p, 0.02) }); else stay(p, Math.random() < 0.1 ? 1 : 0);
  },
};

export const sumo: MiniDef = {
  id: 'sumo', lethal: true, rank: 'survive', dur: 110, noEvents: ['doors'],
  build(s) {
    s.theme = 'night'; s.killY = -12;
    const r = 2.35;
    for (const [x, z, k] of hexes(4, r)) s.ent('tile', 'hex', [r * 0.985, 0.6, 0], [x, -0.6, z], { data: { ring: k }, c: k === 4 ? 0xe8482e : k % 2 ? 0x55606b : 0x6c7884 });
    s.ent('post', 'cyl', [0.5, 0.9, 0], [0, 0.9, 0], { c: 0xf2c230 });
    s.box('bar', 0, 0.62, 0, 8.5, 0.24, 0.24, { m: { t: 'spin', ax: 1, sp: 1.15 }, tag: 'bonk', c: 0xf2c230 });
    s.spawns = Array.from({ length: 20 }, (_, i) => { const a = (i / 20) * Math.PI * 2 * 3.05; const d = 10.5 + (i % 3); return [Math.cos(a) * d, 0, Math.sin(a) * d] as [number, number, number]; });
    for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2 + 0.6; (i % 2 ? s.barrel(Math.cos(a) * 6, 0.8, Math.sin(a) * 6) : s.crate(Math.cos(a) * 6, 0.7, Math.sin(a) * 6)); }
    s.m.next = 5; s.m.fallAt = [26, 46, 64, 86]; s.m.ring = 4;
  },
  tick(s) {
    if (s.frozen) return;
    if (s.m.fallAt.length && s.t > s.m.fallAt[0]) {
      s.m.fallAt.shift(); const k = s.m.ring--;
      for (const e of [...s.ents.values()]) if (e.data.ring === k) s.crumble(e, 1.6 + rnd(1.2));
      s.evs.push({ k: 'shrink' });
    }
    if (s.t > s.m.next) {
      s.m.next = s.t + Math.max(2.2, 4.5 - s.players.length * 0.15);
      const f = randomFloor(s); if (!f || !s.dynOk()) return;
      const [x, , z] = f.def.p, u = Math.random();
      if (u < 0.68) s.pickup(pick(ITEMS), x, 8, z, 18); else if (u < 0.82) s.barrel(x, 8, z); else if (u < 0.92) s.crate(x, 8, z); else s.ball(x, 9, z, 1);
    }
  },
  bot(s, p) {
    const c = p.pos, d = Math.hypot(c.x, c.z), safe = [1.5, 4.5, 8.2, 12][Math.max(0, Math.min(3, s.m.ring - 1))];
    let btn = brawl(s, p, 0.1);
    if (d < 9 && Math.random() < 0.02) btn |= 1;
    if (d > safe) { go(s, p, 0, 0, { btn, gaps: true }); return; }
    const it = !p.item && nearest([...s.ents.values()].filter((e) => e.tag === 'pickup'), c, (e) => e.body!.translation());
    const foe = nearest(s.alive().filter((q) => q !== p), c, (q) => q.pos);
    const t = it ? it.body!.translation() : foe?.pos;
    if (t && Math.hypot(t.x, t.z) < safe + 1) go(s, p, t.x, t.z, { stop: it ? 0.1 : 1.2, btn }); else { const w = wander(s, p, safe * 0.6); go(s, p, w[0], w[1], { btn }); }
  },
};

export const toilet: MiniDef = {
  id: 'toilet', lethal: false, rank: 'score', dur: 90, noEvents: [],
  build(s, n) {
    s.theme = 'day'; s.killY = -11;
    const traps: Ent[] = [];
    for (let i = -4; i <= 4; i++) for (let k = -4; k <= 4; k++) {
      const x = i * 4, z = k * 4;
      if (Math.abs(i) === 3 && Math.abs(k) === 3) { traps.push(s.box('trap', x, -0.25, z, 1.98, 0.25, 1.98, { c: 0xe0a83a, sw: { off: [Math.sign(i) * -4.1, -0.9, 0], dur: 0.2, on: false, at: -9 } })); continue; }
      const ice = i === 0 && Math.abs(k) >= 3;
      s.box('floor', x, -0.5, z, 2, 0.5, 2, { c: ice ? 0xa9e2ee : (i + k) % 2 ? 0xd9d2c0 : 0xcbc3ae, f: ice ? 0.02 : 0.7 });
    }
    s.box('floor', 0, 1, 0, 5, 1.2, 5, { c: 0xe8663a });
    const a = Math.atan2(2.2, 6);
    for (const [dx, dz, ax, sg] of [[8, 0, 2, -1], [-8, 0, 2, 1]] as const) s.box('floor', dx, 0.95, dz, 3.25, 0.2, 1.6, { q: qAxis(ax, sg * a), c: 0xf2c230 });
    s.spring(0, 0.1, 9, 16, [0, -4]); s.spring(0, 0.1, -9, 16, [0, 4]);
    for (const [x, z] of [[17, 17], [-17, -17], [17, -17], [-17, 17]]) s.button(x * 0.97, 0, z * 0.97, ['Люки', 'Traps'], (p) => s.sabotage(traps, p, 2.6), 7);
    s.box('bar', 0, 2.95, 0, 4.6, 0.2, 0.2, { m: { t: 'spin', ax: 1, sp: 1.3 }, tag: 'bonk', c: 0x5b6fd8 });
    s.cannon(-16, 0, 4, [15, 13, -3], Math.PI / 2); s.cart(14, 0.7, 6); s.cart(-12, 0.7, -6);
    for (let i = 0; i < 6; i++) (i % 3 ? s.crate : s.barrel).call(s, rnd(-15, 15), 1, pick([-14, 14]) + rnd(-2, 2));
    s.spawns = Array.from({ length: 20 }, (_, i) => { const u = (i / 20) * Math.PI * 2 * 3.05; return [Math.cos(u) * 13, 0, Math.sin(u) * 13] as [number, number, number]; });
    const spawn = (fake: boolean) => { s.toilet(rnd(-3, 3), 5.5, rnd(-3, 3), fake); s.fx('poof', { x: 0, y: 4, z: 0 }); };
    for (let i = 0; i < 1 + Math.floor(n / 6); i++) spawn(false);
    s.after(16, () => spawn(true));
    s.m.lost = (_: Sim, e: Ent) => { const f = e.data.fake; s.remove(e); s.after(1, () => spawn(f)); };
    s.m.spawn = spawn; s.m.next = 7;
  },
  tick(s) {
    if (s.frozen) return;
    for (const e of [...s.ents.values()]) {
      if (e.tag !== 'toilet' || !e.heldBy) continue;
      const p = e.heldBy; p.pts += 1 / 60; p.stats.toilet += 1 / 60; e.data.held += 1 / 60;
      if (e.data.last !== p) { e.data.last = p; s.onQuip('toilet', p); }
      if (e.data.fake && e.data.held > 6) { const at = { ...e.body!.translation() }; s.remove(e); s.explode(at, 5, 15, null, 'fake'); s.onQuip('fake', null, p); s.after(12, () => s.m.spawn(true)); }
    }
    if (s.tickN % 30 === 0) s.evs.push({ k: 'pts', v: s.players.map((p) => [p.id, Math.floor(p.pts)]) });
    if (s.t > s.m.next) { s.m.next = s.t + 5; if (s.dynOk()) { if (Math.random() < 0.8) s.pickup(pick(ITEMS), rnd(-15, 15), 7, rnd(-15, 15), 20); else s.barrel(rnd(-15, 15), 7, rnd(-15, 15)); } }
  },
  bot(s, p) {
    const c = p.pos, far = p.ai;
    if (p.grab?.e?.tag === 'toilet') { const w = wander(s, p, 13); go(s, p, w[0], w[1], { btn: 8 }); return; }
    const t = nearest([...s.ents.values()].filter((e) => e.tag === 'toilet'), c, (e) => e.body!.translation());
    let btn = brawl(s, p, 0.05);
    if (t && (p.id + Math.floor(s.t / 6)) % 4 !== 0) {
      const q = t.body!.translation(), d = Math.hypot(q.x - c.x, q.z - c.z), up = q.y > 2 && c.y < 2;
      if (d < 2 && Math.abs(q.y - c.y) < 1.8) { p.inp.yaw = Math.atan2(-(q.x - c.x), -(q.z - c.z)); if (Math.random() < 0.15) btn |= t.heldBy ? 4 : 8; }
      if (up) { far.sd ??= pick([-1, 1]); go(s, p, Math.abs(c.x) > 10.5 || Math.abs(c.z) < 1.6 ? 0 : far.sd * 11.5, Math.abs(c.x) > 10.5 ? 0 : c.z * 0.5, { btn }); } else go(s, p, q.x, q.z, { stop: 0.8, btn });
    } else { const w = wander(s, p, 14); go(s, p, w[0], w[1], { btn }); }
  },
};
