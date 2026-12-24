// Настоящий сервер отдельным процессом, настоящие сокеты.
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { after, before, test } from 'node:test';
import { WebSocket } from 'ws';
import { decSnap, encInputs, type Snap } from '../shared/codec.ts';

const PORT = 3977, U = `http://127.0.0.1:${PORT}`; let srv: ChildProcess;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => any, ms = 6000) => { const t = Date.now(); for (;;) { const v = f(); if (v) return v; if (Date.now() - t > ms) throw new Error('timeout ' + f); await wait(15); } };
const post = async (p: string, b: any, tk = '') => (await fetch(U + '/api/' + p, { method: 'POST', body: JSON.stringify(b), headers: { authorization: 'Bearer ' + tk } })).json() as any;
class C {
  ws!: WebSocket; msgs: any[] = []; snap: Snap | null = null; id = 0; code = ''; seq = 0; tk = ''; tag = ''; bytes = 0; timer: any;
  async up(tk?: string) { if (!tk) { const g = await post('guest', { name: 'Т' + Math.random().toString().slice(2, 6) }); this.tk = g.token; this.tag = g.me.tag; } this.ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`); this.ws.binaryType = 'arraybuffer';
    this.ws.on('message', (d: any, bin) => { this.bytes += d.byteLength ?? d.length; if (bin) this.snap = decSnap(d); else { const o = JSON.parse(d.toString()); this.msgs.push(o); if (o.t === 'joined') { this.id = o.you; this.code = o.code; } } }); await new Promise((r) => this.ws.once('open', r)); this.tx({ t: 'hello', token: this.tk }); await until(() => this.msgs.some((m) => m.t === 'hi')); return this; }
  tx(o: any) { this.ws.send(JSON.stringify(o)); } me(id = this.id) { return this.snap?.players.find((p) => p.id === id); }
  drive(mx: number, mz: number, btn = 0) { clearInterval(this.timer); this.timer = setInterval(() => { const l = [0, 1].map(() => ({ seq: ++this.seq, mx, mz, yaw: 0, pitch: 0, btn })); if (this.ws.readyState === 1) this.ws.send(encInputs(l)); }, 33); }
  close() { clearInterval(this.timer); this.ws.close(); }
}
before(async () => { srv = spawn(process.execPath, ['--no-warnings', '--import', 'tsx', 'server/main.ts'], { env: { ...process.env, PORT: String(PORT), DB_PATH: ':memory:' }, stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise<void>((r) => srv.stdout!.on('data', (d) => String(d).includes('http') && r())); });
after(() => { srv.kill(); });

test('два клиента: комната по коду, видят движение друг друга, переподключение в то же тело', async () => {
  const a = await new C().up(), b = await new C().up(); a.tx({ t: 'create' }); await until(() => a.code); b.tx({ t: 'join', code: a.code.toLowerCase() }); await until(() => b.code); assert.equal(b.code, a.code); assert.notEqual(a.id, b.id);
  await until(() => a.me(b.id) && b.me(a.id)); await wait(400); const x0 = a.me(b.id)!.p[0]; b.drive(1, 0); await wait(900); b.drive(0, 0); assert.ok(a.me(b.id)!.p[0] - x0 > 3, 'A видит бег B'); assert.ok(b.snap!.own.ack > 10);
  a.tx({ t: 'chat', m: '<b>привет</b>' }); await until(() => b.msgs.find((m) => m.t === 'chat' && m.m === '<b>привет</b>')); a.tx({ t: 'rtc', to: b.id, d: { c: 1 } }); await until(() => b.msgs.find((m) => m.t === 'rtc' && m.from === a.id));
  const id = b.id, px = b.me()!.p[0]; b.close(); await until(() => a.msgs.filter((m) => m.t === 'room').at(-1).r.players.find((p: any) => p.id === id)?.on === false); b.msgs = []; b.snap = null; await b.up(b.tk); b.tx({ t: 'join', code: a.code }); await until(() => b.snap); assert.equal(b.id, id); assert.ok(Math.abs(b.me()!.p[0] - px) < 2);
  a.close(); b.close();
});
test('быстрая игра сводит незнакомых, приватные комнаты не светятся', async () => { const h = await new C().up(), a = await new C().up(), b = await new C().up(); h.tx({ t: 'create' }); await until(() => h.code); a.tx({ t: 'quick' }); await until(() => a.code); b.tx({ t: 'quick' }); await until(() => b.code); assert.equal(a.code, b.code); assert.notEqual(a.code, h.code); b.tx({ t: 'join', code: 'ZZZZZ' }); await until(() => b.msgs.find((m) => m.e === 'no_room')); for (const c of [h, a, b]) c.close(); });
test('права: не хозяин не запускает матч; мусор и чужие токены не роняют сервер', async () => {
  const a = await new C().up(), b = await new C().up(); a.tx({ t: 'create' }); await until(() => a.code); b.tx({ t: 'join', code: a.code }); await until(() => b.code); b.tx({ t: 'start' }); b.tx({ t: 'kick', id: a.id }); b.tx({ t: 'cfg', mode: '__proto__', rounds: 1e9, bots: 1e9 }); await wait(200); assert.equal(b.msgs.filter((m) => m.t === 'room').at(-1).r.phase, 'lobby');
  for (const x of ['{', 'null', '[]', '1', '{"t":"soc","k":"__proto__"}', '{"t":"rtc","to":{}}', '{"t":"cfg","mode":"constructor"}']) b.ws.send(x); b.ws.send(Buffer.from([1, 255, 0])); b.ws.send(Buffer.from([])); a.tx({ t: 'cfg', mode: 'toString', bots: -4 }); await wait(150); assert.equal((await (await fetch(U + '/api/health')).json() as any).ok, true); assert.equal(a.msgs.filter((m) => m.t === 'room').at(-1).r.mode, 'chaos');
  assert.equal((await post('equip', { slot: 'char', id: 'valera' }, 'bad')).err, 'auth'); assert.equal((await fetch(U + '/..%2f..%2fpackage.json')).headers.get('content-type')?.includes('json') ?? false, false); a.close(); b.close();
});
test('друзья: заявка, взаимное принятие, статус и приглашение', async () => { const a = await new C().up(), b = await new C().up(); a.tx({ t: 'create' }); await until(() => a.code); await post('friend/add', { tag: b.tag }, a.tk); await post('friend/add', { tag: a.tag }, b.tk); const f = await (await fetch(U + '/api/friends', { headers: { authorization: 'Bearer ' + b.tk } })).json() as any; assert.equal(f.ok[0].on, true); assert.equal(f.ok[0].room, a.code); await post('invite', { id: (await post('name', { name: 'Вася' }, b.tk)).me.id }, a.tk); await until(() => b.msgs.find((m) => m.t === 'invite' && m.code === a.code)); a.close(); b.close(); });
test('20 живых клиентов в одной комнате: сервер держит темп, 21-й не входит', async () => {
  const l = await Promise.all(Array.from({ length: 20 }, () => new C().up())); l[0].tx({ t: 'create' }); await until(() => l[0].code); for (const c of l.slice(1)) c.tx({ t: 'join', code: l[0].code }); await until(() => l.every((c) => c.snap && c.snap.players.length === 20)); l.forEach((c, i) => c.drive(Math.cos(i), Math.sin(i), i % 3 ? 0 : 4));
  await wait(500); const t0 = l[5].snap!.t, w0 = performance.now(), b0 = l[5].bytes; await wait(3000); const dt = l[5].snap!.t - t0, w = (performance.now() - w0) / 1000; const hl = await (await fetch(U + '/api/health')).json() as any; console.log(`    скорость ${(dt / w).toFixed(3)}x, такт ${hl.loopMs} мс, ${((l[5].bytes - b0) / w / 1024).toFixed(1)} КБ/с на игрока`); assert.ok(dt / w > 0.93);
  const x = await new C().up(); x.tx({ t: 'join', code: l[0].code }); await until(() => x.msgs.find((m) => m.e === 'full')); x.close(); for (const c of l) c.close();
});
