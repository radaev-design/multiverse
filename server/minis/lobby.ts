// «Двор» — лобби и песочница: здесь ждут матч, пробуют все предметы и ссорятся заранее.
import { go, brawl, wander, stay } from '../bots.ts';
import { rnd, type Ent } from '../sim.ts';
import { qAxis } from '../../shared/motion.ts';
import { EMOTES, ITEMS } from '../../shared/types.ts';
import type { MiniDef } from './index.ts';

export const lobby: MiniDef = {
  id: 'lobby', lethal: false, rank: 'score', dur: Infinity,
  build(s) {
    s.theme = 'dusk'; s.killY = -12; s.spawnYaw = 0;
    s.box('floor', 0, -0.5, 0, 22, 0.5, 13, { c: 0xd9d2c0 }); s.box('floor', 0, -0.5, 19, 22, 0.5, 6, { c: 0xcbc3ae });
    s.box('floor', -13, -0.5, -17, 9, 0.5, 4, { c: 0xcbc3ae }); s.box('floor', 13, -0.5, -17, 9, 0.5, 4, { c: 0xcbc3ae });
    // яма с люком и мостом посередине
    const tr: Ent[] = [];
    for (const x of [-2, 2]) tr.push(s.box('trap', x, -0.25, -17, 1.98, 0.25, 3.98, { c: 0xe0a83a, sw: { off: [Math.sign(x) * 4.1, -0.9, 0], dur: 0.2, on: false, at: -9 } }));
    s.button(6, 0, -15, ['Не нажимать', 'Do Not Press'], (p) => s.sabotage(tr, p, 2.5), 4);
    for (const [x, z, a, b] of [[0, 25.2, 22, 0.2], [-22.2, 6, 0.2, 19], [22.2, 6, 0.2, 19]]) s.box('wall', x, 0.45, z, a, 0.45, b, { c: 0xf2c230 });
    // полки с предметами
    s.m.pads = ITEMS.map((it, i) => { const x = -12 + i * 3; s.box('pad', x, 0.06, 21, 0.9, 0.06, 0.9, { c: 0x3a9fb0 }); return { it, x, e: null as Ent | null, at: 0 }; });
    // башня, пружины, платформа
    s.box('floor', -17, 2, 2, 3, 2, 3, { c: 0xe8663a }); s.box('floor', -17, 6.5, 2, 1.5, 0.4, 1.5, { c: 0xf2c230 });
    s.spring(-12.5, 0.1, 2, 15, [-4, 0]); s.spring(-18.5, 4.1, 4, 14, [1, -1.5]);
    s.box('plat', -8, 3.2, -9, 1.6, 0.25, 1.6, { c: 0x2fa8a0, m: { t: 'sine', a: [7, 0, 0], per: 9 } });
    s.box('floor', 17, 1, -8, 3.4, 0.2, 2, { q: qAxis(2, 0.32), c: 0xf2c230 });
    s.box('bar', 0, 0.62, 0, 4, 0.22, 0.22, { m: { t: 'spin', ax: 1, sp: 1.4 }, tag: 'bonk', c: 0xe8482e }); s.ent('post', 'cyl', [0.45, 0.8, 0], [0, 0.8, 0], { c: 0x4a4f57 });
    s.ent('pend', 'ball', [0.95, 0, 0], [9, 1.2, 4], { m: { t: 'swing', ax: 0, amp: 0.9, per: 3, arm: 5 }, tag: 'bonk', c: 0x5b6fd8 });
    s.cannon(19, 0, 12, [-17, 16, -4], -Math.PI / 2); s.cannon(-20, 0, -8, [13, 17, 5], Math.PI / 2);
    s.button(0, 0, 9, ['Что она делает?', 'What does it do?'], (p) => s.m.mystery?.(p), 12);
    s.box('sign', 0, 5, -21.4, 9, 2.2, 0.2, { b: 'none', c: 0xf2c230, label: ['Дней без происшествий: 0', 'Days without incident: 0'] });
    s.spawns = Array.from({ length: 20 }, (_, i) => [(i % 7) * 2 - 6, 0, 13 + Math.floor(i / 7) * 1.8] as [number, number, number]);
    s.m.stock = () => {
      const n = (t: string) => [...s.ents.values()].filter((e) => e.tag === t).length;
      if (n('cart') < 2) { s.cart(12, 1, -4); s.cart(16, 1, 6); }
      if (n('ball') < 4) for (let i = 0; i < 3; i++) s.ball(rnd(-6, 10), 4, rnd(-10, -6), rnd(0.6, 1.3));
      if (n('barrel') < 2) for (let i = 0; i < 3; i++) s.barrel(-12 + i * 1.3, 1, -10);
      if (n('crate') < 5) for (let y = 0; y < 3; y++) for (let i = 0; i < 3 - y; i++) s.crate(12 + i * 1.2 + y * 0.6, 0.6 + y * 1.15, -14.5);
      if (n('toilet') < 1) s.toilet(-17, 7.6, 2, false);
    };
    s.m.lost = (_: unknown, e: Ent) => s.remove(e);
    s.m.stock();
  },
  tick(s) {
    if (s.tickN % 900 === 0) s.m.stock();
    for (const d of s.m.pads) if (!d.e || d.e.gone) { if (d.at === 0) d.at = s.t + (d.e ? 6 : 0); if (s.t >= d.at) { d.e = s.pickup(d.it, d.x, 0.6, 21, 1e9); d.at = 0; } }
  },
  bot(s, p) {
    const ai = p.ai;
    if (ai.chill > s.t) { stay(p); return; }
    if (Math.random() < 0.002) { ai.chill = s.t + rnd(2, 5); s.evs.push({ k: 'emote', id: p.id, e: EMOTES[Math.floor(rnd(EMOTES.length))] }); return; }
    const w = wander(s, p, 11); go(s, p, w[0], w[1] + 3, { btn: brawl(s, p, 0.015) });
  },
};
