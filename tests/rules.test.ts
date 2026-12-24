import RAPIER from '@dimforge/rapier3d-compat';
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { CHARS, FACES, HATS } from '../shared/cosmetics.ts';
import { AWARDS, EVENTS, QUIPS, fillQuip } from '../shared/quips.ts';
import { BTN, ITEMS, type ItemId } from '../shared/types.ts';
import { DB } from '../server/db.ts';
import { EV, EventEngine } from '../server/events.ts';
import { tickThings } from '../server/items.ts';
import { MINI } from '../server/minis/index.ts';
import { awards } from '../server/moments.ts';
import { Room } from '../server/room.ts';
import { P, Sim, newStats } from '../server/sim.ts';

before(() => RAPIER.init());
const mk = (mini: string, n = 2) => { const ps = Array.from({ length: n }, (_, i) => new P(i + 1, 'P' + (i + 1), false, newStats())), s = new Sim(MINI[mini], ps), q: string[] = []; s.onQuip = (c) => q.push(c); return { s, a: ps[0], b: ps[1], ps, q }; };
const step = (s: Sim, sec: number) => { for (let i = 0; i < sec * 60; i++) { s.tick(); tickThings(s); } };
const hold = (p: P, o: Partial<P['inp']>) => { p.inp = { ...p.inp, mx: 0, mz: 0, btn: 0, ...o }; };
const put = (p: P, x: number, y: number, z: number, yaw = 0) => { p.body.setTranslation({ x, y, z }, true); p.body.setLinvel({ x: 0, y: 0, z: 0 }, true); p.imm = 0; p.inp.yaw = yaw; };

test('движение: игрок разгоняется, бежит и останавливается', () => { const { s, a } = mk('lobby'); step(s, 1); const z = a.pos.z; hold(a, { mz: -1 }); step(s, 1); assert.ok(z - a.pos.z > 5); hold(a, {}); step(s, 0.5); assert.ok(Math.hypot(a.vel.x, a.vel.z) < 0.3); });
test('удары сбрасывают соперника с крыши, виновник получает KO', () => {
  const { s, a, b, q } = mk('sumo'); step(s, 0.5); put(a, 0, 1, 14.6, Math.PI); put(b, 0, 1, 16.1); // край крыши по +z
  for (let i = 0; i < 6 && !b.out; i++) { hold(a, { btn: BTN.USE }); s.tick(); hold(a, {}); step(s, 0.5); }
  step(s, 2.5); assert.ok(b.out, 'жертва выбыла'); assert.equal(a.stats.kos, 1); assert.ok(q.includes('pushed'), q.join());
});
test('предательство: пожал руку, потом скинул — реплика «betray»', () => {
  const { s, a, b, q } = mk('lobby'); step(s, 0.5); put(a, 0, 1, 5, 0); put(b, 0, 1, 3.6, Math.PI); step(s, 0.2);
  s.social(a, 'shake'); s.social(b, 'shake'); assert.ok(a.boost > 0 && b.boost > 0, 'взаимный жест дал бафф'); s.knock(b, { x: 0, y: 5, z: 0 }, 1, 'push', a); put(b, 40, -5, 0); step(s, 1);
  assert.ok(q.includes('betray'), q.join()); assert.equal(a.stats.betrayals, 1);
});
test('кнопка открывает люк, падение засчитано нажавшему', () => {
  const { s, a, b, q } = mk('race'); step(s, 0.5); put(b, 0, 1, -35.5); put(a, -4.6, 1, -55.3); step(s, 0.3); a.inp.yaw = 0;
  hold(a, { btn: BTN.INTERACT }); s.tick(); hold(a, {}); assert.equal(a.stats.buttons, 1); // жёлтые: (ряд+колонка) нечётно
  step(s, 0.5); const btn = [...s.ents.values()].filter((e) => e.tag === 'button')[1]; btn.data.next = 0; put(a, 4.6, 1, -55.3); hold(a, { btn: BTN.INTERACT }); s.tick(); hold(a, {});
  step(s, 2.4); assert.equal(a.stats.trapKos, 1); assert.ok(q.includes('trap')); assert.ok(!b.out && b.pos.y > -2, 'в гонке — возрождение');
});
test('захват: держит, тащит, бросает; жертва может вырваться', () => {
  const { s, a, b } = mk('lobby'); step(s, 0.5); put(a, 0, 1, 6, 0); put(b, 0, 1, 4.8); step(s, 0.1); hold(a, { btn: BTN.GRAB }); s.tick(); assert.equal(b.heldBy, a);
  hold(a, { btn: BTN.GRAB, mx: 1 }); step(s, 1); assert.ok(b.pos.x > 2, 'жертву утащили'); hold(a, { btn: BTN.GRAB | BTN.USE }); s.tick(); assert.equal(b.heldBy, null); assert.ok(b.rag > 0 && b.vel.y > 3);
  hold(a, {}); step(s, 4); put(a, 0, 1, 6, 0); put(b, 0, 1, 4.8); step(s, 0.1); hold(a, { btn: BTN.GRAB }); s.tick(); for (let i = 0; i < 14; i++) { hold(b, { btn: i % 2 ? BTN.JUMP : 0 }); s.tick(); } assert.equal(b.heldBy, null, 'вырвался'); assert.ok(a.rag > 0);
});
test('бочка взрывается цепочкой и раскидывает игроков', () => { const { s, a } = mk('lobby'); step(s, 0.5); put(a, 0, 1, -5); const e = s.barrel(1.5, 0.7, -5), f = s.barrel(4, 0.7, -5); s.tick(); s.blowBarrel(e, null); assert.ok(a.rag > 0); step(s, 0.6); assert.ok(f.gone, 'вторая бочка тоже'); });
test('каждый из 9 предметов делает своё дело', () => {
  const effect: Record<ItemId, (a: P, b: P, s: Sim) => boolean> = { hammer: (_, b) => b.rag > 0, fish: (_, b) => b.rag > 0, banana: (_, b) => b.hit?.cause === 'banana', sticky: (_, b) => b.hit?.cause === 'boom', anvil: (_, b) => b.hit?.cause === 'anvil', fan: (_, b) => b.pos.z < 3.3, water: (_, b) => b.pos.z < 3.3, magnet: (_, b) => b.pos.z > 3.9, vacuum: (_, b) => b.pos.z > 3.9 };
  for (const it of ITEMS) { const { s, a, b } = mk('lobby'); step(s, 0.3); put(a, -5, 1, 7, 0); put(b, -5, 1, 3.7); if (it === 'hammer' || it === 'fish') put(b, -5, 1, 5.4); step(s, 0.1); a.item = it; a.ammo = 100; let ok = false; for (let i = 0; i < 240 && !ok; i++) { hold(a, { btn: ['fan', 'water', 'magnet', 'vacuum'].includes(it) || i === 0 ? BTN.USE : 0 }); if (it === 'banana' && i > 60) hold(b, { mz: 1 * Math.sign(3.2 - 0) * (b.pos.z > 0 ? -1 : 1) }); s.tick(); tickThings(s); ok = effect[it](a, b, s); if (it === 'banana' && !ok && i === 80) { const e = [...s.ents.values()].find((x) => x.tag === 'banana')!; const c = e.body!.translation(); put(b, c.x, 1, c.z); } } assert.ok(ok, it); s.free(); }
});
test('все события включаются, честно заканчиваются и возвращают гравитацию', () => {
  for (const id of Object.keys(EV)) { const { s } = mk('sumo', 4), e = new EventEngine(s, 1e9); assert.ok(EVENTS[id], id); e.fire(id); let on = false; for (let i = 0; i < 60 * 18 && (e.cur || i < 5); i++) { on ||= !!e.cur?.on; e.tick(); s.tick(); tickThings(s); } assert.ok(on, id); assert.equal(e.cur, null, id); assert.deepEqual([s.mods.g, s.mods.ice, s.mods.legs], [[0, -23, 0], false, false], id); s.free(); }
});
test('полный матч: 5 раундов, победитель, титулы, награда, рестарт', () => {
  const db = new DB(':memory:'), u = db.guest('Тестер'), r = new Room('TEST1', false, db), got: any[] = [], ws: any = { readyState: 1, bufferedAmount: 0, send: (d: any) => { if (typeof d === 'string') got.push(JSON.parse(d)); }, close() {} };
  const m = r.join(u, ws); assert.notEqual(typeof m, 'string'); r.msg(m as any, { t: 'cfg', bots: 7, rounds: 5 }); assert.equal(r.members.length, 8); r.msg(m as any, { t: 'start' });
  for (let i = 0; i < 60 * 900 && !got.some((x) => x.t === 'results'); i++) r.step();
  const res = got.find((x) => x.t === 'results'); assert.ok(res, 'матч закончился'); assert.equal(res.rows.length, 8); assert.ok(res.rows[0].score > 0); assert.ok(res.aw.length >= 2 && res.aw.every((a: any) => AWARDS[a.id])); assert.equal(got.filter((x) => x.t === 'round').length, 5);
  assert.ok(db.user(u.id)!.xp > 0, 'опыт в базе'); assert.equal(db.one('SELECT count(*) n FROM matches').n, 1);
  r.msg(m as any, { t: 'start' }); assert.equal(r.phase, 'intro', 'повторный запуск'); for (let i = 0; i < 400; i++) r.step(); assert.equal(r.phase, 'play');
});
test('20 участников: такт дешевле бюджета', () => { const db = new DB(':memory:'), r = new Room('TEST2', false, db); r.bots = 19; r.syncBots(); r.mode = 'chaos'; r.start(); const t = performance.now(); for (let i = 0; i < 1800; i++) r.step(); const ms = (performance.now() - t) / 1800; console.log('    19 ботов:', ms.toFixed(3), 'мс на такт из 16.7'); assert.ok(ms < 4); });
test('экономика: нельзя купить без монет, надеть чужое, выдать себе опыт', () => {
  const db = new DB(':memory:'), u = db.guest('А'); assert.equal(db.buy(u.id, 'char:konus'), 'poor'); assert.equal(db.equip(u.id, 'char', 'konus'), 'locked'); assert.equal(db.equip(u.id, 'xp=9999, char', 'x'), 'no_item'); assert.equal(db.buy(u.id, 'char:нет'), 'no_item');
  db.award(u.id, 0, 5000, {}); assert.equal(db.buy(u.id, 'char:konus'), null); assert.equal(db.equip(u.id, 'char', 'konus'), null); assert.equal(db.user(u.id)!.coins, 0); assert.equal(db.buy(u.id, 'char:konus'), 'owned');
  assert.equal(db.register(u.id, 'vasya', 'secret1'), null); assert.ok(db.login('VASYA', 'secret1')); assert.equal(db.login('vasya', 'нет'), null); assert.equal(db.login('nobody', 'x'), null);
});
test('контент: ≥150 реплик на двух языках, без дыр и дублей', () => {
  const l = Object.values(QUIPS).flat(); assert.ok(l.length >= 150); console.log('    реплик:', l.length); assert.equal(new Set(l.map((x) => x[0])).size, l.length);
  for (const [ru, en] of l) { assert.ok(ru && en); for (const t of [ru, en]) assert.ok(!/[{}]/.test(fillQuip(t, 'А', 'Б', 3)), t); }
  for (const x of [CHARS, HATS, FACES]) assert.equal(new Set(x.map((c) => c.id)).size, x.length); for (const c of CHARS) { assert.ok(HATS.some((h) => h.id === c.hat), c.hat); assert.ok(FACES.some((h) => h.id === c.face), c.face); }
  assert.deepEqual(awards([]), []);
});
