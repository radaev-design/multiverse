// Предсказание клиента против сервера при задержке: насколько картинка расходится с истиной.
import RAPIER from '@dimforge/rapier3d-compat';
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { Predict } from '../client/src/predict.ts';
import { decInputs, decSnap, encInputs, encSnap, quantInput } from '../shared/codec.ts';
import { DT, PF, PF_REMOTE } from '../shared/types.ts';
import { MINI } from '../server/minis/index.ts';
import { P, Sim, newStats } from '../server/sim.ts';

before(() => RAPIER.init());

/** Прогон: вход идёт к серверу delay тиков, снапшот обратно столько же. */
function run(mini: string, delay: number, secs: number, drive: (i: number, sim: Sim, p: P) => { mx: number; mz: number; btn: number }) {
  const p = new P(1, 'Тест', false, newStats()), sim = new Sim(MINI[mini], [p]), c = new Predict();
  c.load(JSON.parse(JSON.stringify([...sim.ents.values()].map((e) => sim.defNow(e)))), [], sim.mods, sim.t);
  const up: { at: number; b: ArrayBuffer }[] = [], down: { at: number; b: Uint8Array }[] = [], errs: number[] = []; let pend: any[] = [], remote = 0;
  for (let i = 1; i <= secs * 60; i++) {
    const d = drive(i, sim, p), inp = quantInput({ seq: i, yaw: 0, pitch: 0, ...d });
    c.step(inp); pend.push(inp);
    if (pend.length === 2) { up.push({ at: i + delay + (i % 3), b: encInputs(pend) }); pend = []; }
    while (up.length && up[0].at <= i) p.queue.push(...decInputs(new DataView(up.shift()!.b))!);
    sim.tick(); sim.evs = [];
    if (i % 3 === 0) down.push({ at: i + delay, b: encSnap(sim.t, sim.own(p), sim.body()) });
    while (down.length && down[0].at <= i) {
      const s = decSnap(down.shift()!.b.slice().buffer), me = s.players[0], rem = !!(me.f & PF_REMOTE); if (rem) remote++;
      const h = c.hist.find((x) => x.seq === s.own.ack);
      if (!rem && !c.follow && h) errs.push(Math.hypot(h.p[0] - s.own.p[0], h.p[1] - s.own.p[1], h.p[2] - s.own.p[2]));
      c.reconcile(s, rem, null);
    }
  }
  errs.sort((a, b) => a - b); sim.free();
  return { med: errs[errs.length >> 1], p95: errs[Math.floor(errs.length * 0.95)], n: errs.length, remote, end: p };
}

test('бег и прыжки по двору при пинге ~130 мс предсказываются без рывков', () => {
  const r = run('lobby', 4, 20, (i) => { const a = Math.floor(i / 50) * 1.3; return { mx: Math.cos(a) * 0.9, mz: Math.sin(a) * 0.9, btn: i % 70 < 4 ? 1 : 0 }; });
  console.log('    двор:', r.med.toFixed(4), 'м медиана,', r.p95.toFixed(3), 'м p95');
  assert.ok(r.n > 200); assert.ok(r.med < 0.03, 'медиана ' + r.med); assert.ok(r.p95 < 0.4, 'p95 ' + r.p95);
});
test('движущаяся платформа и склон не разъезжаются', () => {
  const r = run('boulder', 4, 5, () => ({ mx: 0, mz: -0.7, btn: 0 }));
  console.log('    склон:', r.med.toFixed(4), 'м медиана,', r.p95.toFixed(3), 'м p95');
  assert.ok(r.med < 0.05);
});
test('кодек: битые пакеты отвергаются, корректные восстанавливаются', () => {
  const i = quantInput({ seq: 7, mx: 0.5, mz: -1, yaw: 9, pitch: 0.3, btn: 5 });
  assert.deepEqual(decInputs(new DataView(encInputs([i])))![0], i);
  assert.equal(decInputs(new DataView(new ArrayBuffer(0))), null); assert.equal(decInputs(new DataView(new Uint8Array([1, 200, 3]).buffer)), null); assert.equal(decInputs(new DataView(new Uint8Array([9, 0]).buffer)), null);
  assert.equal(DT * 60, 1); assert.equal(PF.RAG & PF_REMOTE, 1);
});
