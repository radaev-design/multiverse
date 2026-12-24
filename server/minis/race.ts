import { go, brawl } from '../bots.ts';
import { rnd, pick, type Ent } from '../sim.ts';
import type { MiniDef } from './index.ts';
import { ITEMS } from '../../shared/types.ts';

const C = { a: 0xd9d2c0, b: 0xc7bfab, edge: 0xf2c230, dark: 0x4a4f57, trap: 0xe0a83a, ice: 0xa9e2ee, plank: 0xb9834c, door: 0x2f7f8f };

export const race: MiniDef = {
  id: 'race', lethal: false, rank: 'finish', dur: 150,
  build(s) {
    s.theme = 'day'; s.killY = -11; s.spawnYaw = 0;
    const fl = (z0: number, z1: number, w: number, y = 0, c = C.a, f = 0.7, x = 0) => s.box('floor', x, y - 0.5, (z0 + z1) / 2, w / 2, 0.5, Math.abs(z1 - z0) / 2, { c, f });
    s.spawns = [];
    for (let i = 0; i < 20; i++) s.spawns.push([(i % 5) * 2 - 4, 0, 5.5 - Math.floor(i / 5) * 2.2]);
    // старт
    fl(14, -8, 14); for (const x of [-7.2, 7.2]) s.box('wall', x, 0.6, 3, 0.2, 0.6, 11, { c: C.edge }); s.box('wall', 0, 0.6, 14.2, 7.4, 0.6, 0.2, { c: C.edge });
    // вертушки
    fl(-8, -30, 9, 0, C.b);
    s.box('bar', 0, 0.6, -14, 4.3, 0.22, 0.22, { m: { t: 'spin', ax: 1, sp: 1.5 }, tag: 'bonk', c: 0xe8482e });
    s.box('bar', 0, 0.6, -24, 4.3, 0.22, 0.22, { m: { t: 'spin', ax: 1, sp: -2 }, tag: 'bonk', c: 0xe8482e });
    s.crate(3.5, 0.6, -19); s.crate(-3.5, 0.6, -19);
    // аллея люков
    const A: Ent[] = [], B: Ent[] = [];
    for (let r = 0; r < 4; r++) for (let k = 0; k < 3; k++) {
      const e = s.box('trap', (k - 1) * 3, -0.25, -35.5 - r * 5, 1.48, 0.25, 2.48, { c: (r + k) % 2 ? C.trap : C.dark, sw: { off: [k === 0 ? -3.2 : 3.2, -0.8, 0], dur: 0.2, on: false, at: -9 } });
      ((r + k) % 2 ? A : B).push(e);
    }
    // чекпоинт 1 и кнопки для тех, кто сзади
    fl(-53, -60, 12); s.box('gate', 0, 3.4, -53.4, 6, 0.25, 0.25, { b: 'none', c: C.edge });
    s.button(-4.6, 0, -56.5, ['Жёлтые люки', 'Yellow traps'], (p) => s.sabotage(A, p, 2.4), 6);
    s.button(4.6, 0, -56.5, ['Серые люки', 'Grey traps'], (p) => s.sabotage(B, p, 2.4), 6);
    // мост и объезд
    const bridge: Ent[] = [];
    for (let i = 0; i < 8; i++) bridge.push(s.box('bridge', 0, -0.2, -61.25 - i * 2.5, 1.4, 0.2, 1.22, { c: C.plank, sw: { off: [i % 2 ? 3.4 : -3.4, -0.6, 0], dur: 0.25, on: false, at: -9 } }));
    for (const sd of [-1, 1]) s.box('plat', sd * 5.6, -0.3, -70, 1.4, 0.3, 1.5, { c: 0x2fa8a0, m: { t: 'sine', a: [0, 0, 8.2], per: 7, ph: sd > 0 ? 0.5 : 0 } });
    fl(-80, -104, 12.4); s.box('gate', 0, 3.4, -80.4, 6.2, 0.25, 0.25, { b: 'none', c: C.edge });
    s.button(4.8, 0, -83, ['Убрать мост', 'Pull the bridge'], (p) => s.sabotage(bridge, p, 2.8, true, 'bridge'), 7);
    s.barrel(-4.5, 0.7, -84); s.barrel(-5.3, 0.7, -85.2);
    // стены с дверями: часть нарисована
    for (const z of [-91, -98]) {
      const soft = new Set<number>(); while (soft.size < 2) soft.add(Math.floor(rnd(5)));
      for (let i = 0; i < 5; i++) {
        const x = (i - 2) * 2.45;
        s.box('door', x, 1.6, z, 1.05, 1.6, 0.14, { c: C.door, tag: soft.has(i) ? 'soft' : 'solid' });
      }
      for (let i = 0; i < 6; i++) s.box('wall', (i - 2.5) * 2.45, 1.7, z, 0.17, 1.7, 0.25, { c: C.edge });
      s.box('wall', 0, 3.6, z, 6.3, 0.3, 0.3, { c: C.edge });
    }
    // лёд и маятники
    fl(-104, -128, 3.4, 0, C.ice, 0.02);
    [-109, -115.5, -122].forEach((z, i) => s.ent('pend', 'ball', [0.95, 0, 0], [0, 1.15, z], { m: { t: 'swing', ax: 2, amp: 0.95, per: 2.7, ph: i * 0.33, arm: 5 }, tag: 'bonk', c: 0x5b6fd8 }));
    // пружины и доставка пушкой
    fl(-128, -137, 12); s.box('gate', 0, 3.4, -128.4, 6, 0.25, 0.25, { b: 'none', c: C.edge });
    s.spring(-3, 0.1, -134.5, 15.5, [0, -3]); s.spring(0, 0.1, -134.5, 15.5, [0, -3]);
    s.cannon(4.2, 0, -133, [0, 17, -16]);
    fl(-140, -146, 9, 4);
    const fake = s.toilet(3, 4.6, -143, true); s.m.fake = fake;
    // разваливающийся мост
    for (let r = 0; r < 7; r++) for (let k = 0; k < 3; k++) s.box('plank', (k - 1) * 2.1, 3.8, -147.05 - r * 2.1, 1, 0.2, 1, { c: k === 1 ? C.plank : 0xa36f3c, tag: 'crumble', data: { delay: 0.4, back: 5 } });
    fl(-160.7, -176, 13, 4, 0xf7f3e6);
    s.box('finish', 0, 7.8, -164, 6.5, 0.6, 0.2, { b: 'none', c: 0xe8281e, label: ['Финиш', 'Finish'] });
    for (const sd of [-1, 1]) s.box('wall', sd * 6.4, 6, -164, 0.25, 2, 0.25, { c: C.dark });
    // пульт победителя
    s.button(-3.5, 4, -172, ['Все люки', 'All traps'], (p) => s.sabotage([...A, ...B], p, 2.2), 9);
    s.button(3.5, 4, -172, ['Мост', 'Bridge'], (p) => s.sabotage(bridge, p, 2.8, true, 'bridge'), 9);
    s.m.cps = [[0, 0, 4], [0, 0, -57], [0, 0, -84], [0, 0, -131], [0, 4, -169]];
    for (const [x, z] of [[-2, -57], [2, -57], [0, -86], [-4, -131], [3, -17], [-3, -17]]) s.pickup(pick(ITEMS), x, 0.6, z, 999);
    s.m.next = 12;
  },
  tick(s) {
    for (const p of s.players) {
      if (p.done || p.out) continue;
      const { x, y, z } = p.pos;
      const cp = z < -128 && y > -1 ? 3 : z < -80.5 && y > -1 ? 2 : z < -53.5 && y > -1 ? 1 : 0;
      if (cp > p.cp && p.st.ground) { p.cp = cp; s.evs.push({ k: 'cp', id: p.id }); }
      if (z < -164 && y > 3.6 && Math.abs(x) < 7) { p.cp = 4; s.finish(p); }
    }
    const f = s.m.fake as Ent;
    if (!f.gone) {
      const c = f.body!.translation(), v = s.near(c, 1.5).find((p) => !p.done);
      if (v || f.heldBy) { const at = { ...c }; s.remove(f); s.explode(at, 4.5, 15, null, 'fake'); if (v) s.onQuip('fake', null, v); s.after(14, () => { s.m.fake = s.toilet(rnd(-3, 3), 4.6, -143, true); }); }
    }
    if (s.t > s.m.next) { s.m.next = s.t + 9; const [x, y, z] = pick(s.m.cps.slice(1, 4) as number[][]); if (s.dynOk()) s.pickup(pick(ITEMS), x + rnd(-3, 3), y + 5, z, 20); }
  },
  bot(s, p) {
    const c = p.pos, ai = p.ai; ai.lane ??= rnd(-1, 1);
    let btn = brawl(s, p, 0.02), x = ai.lane * 2.5, z = c.z - 5;
    if (p.done) { go(s, p, -3.5 + (p.id % 2) * 7, -171, { stop: 1.5, btn: Math.random() < 0.01 ? 16 : 0 }); return; }
    if (c.z < -29 && c.z > -53) x = ai.lane * 3.5;
    else if (c.z < -53 && c.z > -80) { x = 0; if (c.z > -60 && Math.abs(c.x) > 1) z = -58.5; if (c.z > -58 && Math.random() < 0.004) btn |= 16; }
    else if (c.z <= -86 && c.z > -98.5) {
      if (ai.reroute || ai.door === undefined) {
        // если кто-то уже пробил нарисованную дверь — бежим туда
        const w = c.z > -91.2 ? -91 : -98, shut = new Set([...s.ents.values()].filter((e) => e.def.k === 'door' && e.def.p[2] === w).map((e) => Math.round(e.def.p[0] / 2.45 + 2)));
        const open = [0, 1, 2, 3, 4].filter((i) => !shut.has(i));
        ai.door = open.length && Math.random() < 0.7 ? pick(open) : Math.floor(rnd(5)); ai.reroute = false;
      }
      x = (ai.door - 2) * 2.45; const wz = c.z > -91.2 ? -91 : -98;
      if (Math.abs(c.x - x) > 0.6 && c.z - wz < 2.2) z = c.z + (c.z - wz < 1.2 ? 1 : 0); else z = wz - 2;
    } else if (c.z <= -98.5 && c.z > -128) { x = 0; if (c.z > -105 && Math.abs(c.x) > 1) z = -102.5; }
    else if (c.z <= -128 && c.y < 2) { x = (p.id % 2) * -3; z = -134.5; go(s, p, x, z, { stop: 0.1, gaps: false }); return; }
    else if (c.z <= -139) x = c.x > 0 && c.z > -146 ? -2 : ai.lane;
    // прыжок через вертушки
    for (const bz of [-14, -24]) if (Math.abs(c.z - bz) < 4.5 && Math.random() < 0.035) btn |= 1;
    go(s, p, x, z, { btn });
  },
};
