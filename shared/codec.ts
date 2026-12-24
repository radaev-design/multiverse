// Бинарный протокол: входы игрока (клиент→сервер) и снапшоты мира (сервер→клиент).
import type { MoveInput } from './movement.ts';
import type { Q4, V3 } from './types.ts';

const POS = 64; // шаг 1/64 м, диапазон ±512 м
const c16 = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v)));

export interface PState { id: number; f: number; item: number; p: V3; v: V3; yaw: number; pitch: number; q: Q4 }
export interface OState { id: number; p: V3; q: Q4 }
export interface Own { ack: number; p: V3; v: V3; speed: number; dive: number; hint: number; ammo: number; ghost: number; bits: number }
export interface Snap { t: number; own: Own; players: PState[]; objs: OState[] }

export function encInputs(list: MoveInput[]): ArrayBuffer {
  const b = new ArrayBuffer(2 + list.length * 12), d = new DataView(b);
  d.setUint8(0, 1); d.setUint8(1, list.length);
  let o = 2;
  for (const i of list) {
    d.setUint32(o, i.seq); d.setInt8(o + 4, Math.round(i.mx * 127)); d.setInt8(o + 5, Math.round(i.mz * 127));
    d.setInt16(o + 6, Math.round(wrap(i.yaw) * 10000)); d.setInt16(o + 8, Math.round(i.pitch * 10000)); d.setUint16(o + 10, i.btn);
    o += 12;
  }
  return b;
}
/** Возвращает null на любом некорректном пакете — данные приходят от недоверенного клиента. */
export function decInputs(d: DataView): MoveInput[] | null {
  if (d.byteLength < 2 || d.getUint8(0) !== 1) return null;
  const n = d.getUint8(1);
  if (n > 12 || d.byteLength !== 2 + n * 12) return null;
  const out: MoveInput[] = [];
  for (let k = 0, o = 2; k < n; k++, o += 12) {
    out.push({ seq: d.getUint32(o), mx: d.getInt8(o + 4) / 127, mz: d.getInt8(o + 5) / 127, yaw: d.getInt16(o + 6) / 10000, pitch: d.getInt16(o + 8) / 10000, btn: d.getUint16(o + 10) & 63 });
  }
  return out;
}
export const wrap = (a: number) => { a = (a + Math.PI) % (Math.PI * 2); return a < 0 ? a + Math.PI : a - Math.PI; };
/** Квантование входа — клиент обязан предсказывать ровно то, что увидит сервер. */
export function quantInput(i: MoveInput): MoveInput {
  return { seq: i.seq, mx: Math.round(i.mx * 127) / 127, mz: Math.round(i.mz * 127) / 127, yaw: Math.round(wrap(i.yaw) * 10000) / 10000, pitch: Math.round(i.pitch * 10000) / 10000, btn: i.btn };
}

const HEAD = 1 + 8 + 4 + 24 + 4 + 4 + 1 + 1 + 1 + 1;
export function encBody(players: PState[], objs: OState[]): Uint8Array {
  const b = new ArrayBuffer(3 + players.length * 27 + objs.length * 16), d = new DataView(b);
  let o = 0;
  d.setUint8(o++, players.length);
  for (const p of players) {
    d.setUint8(o, p.id); d.setUint8(o + 1, p.f); d.setUint8(o + 2, p.item);
    for (let k = 0; k < 3; k++) { d.setInt16(o + 3 + k * 2, c16(p.p[k] * POS)); d.setInt16(o + 9 + k * 2, c16(p.v[k] * 256)); }
    d.setInt16(o + 15, c16(wrap(p.yaw) * 10000)); d.setInt16(o + 17, c16(p.pitch * 10000));
    for (let k = 0; k < 4; k++) d.setInt16(o + 19 + k * 2, c16(p.q[k] * 32767));
    o += 27;
  }
  d.setUint16(o, objs.length); o += 2;
  for (const e of objs) {
    d.setUint16(o, e.id);
    for (let k = 0; k < 3; k++) d.setInt16(o + 2 + k * 2, c16(e.p[k] * POS));
    for (let k = 0; k < 4; k++) d.setInt16(o + 8 + k * 2, c16(e.q[k] * 32767));
    o += 16;
  }
  return new Uint8Array(b);
}
export function encSnap(t: number, w: Own, body: Uint8Array): Uint8Array {
  const u = new Uint8Array(HEAD + body.length), d = new DataView(u.buffer);
  d.setUint8(0, 2); d.setFloat64(1, t); d.setUint32(9, w.ack);
  for (let k = 0; k < 3; k++) { d.setFloat32(13 + k * 4, w.p[k]); d.setFloat32(25 + k * 4, w.v[k]); }
  d.setFloat32(37, w.speed); d.setFloat32(41, w.dive);
  d.setUint8(45, w.hint); d.setUint8(46, w.ammo); d.setUint8(47, w.ghost); d.setUint8(48, w.bits);
  u.set(body, HEAD);
  return u;
}
export function decSnap(buf: ArrayBuffer): Snap {
  const d = new DataView(buf);
  const g3 = (o: number): V3 => [d.getFloat32(o), d.getFloat32(o + 4), d.getFloat32(o + 8)];
  const own: Own = { ack: d.getUint32(9), p: g3(13), v: g3(25), speed: d.getFloat32(37), dive: d.getFloat32(41), hint: d.getUint8(45), ammo: d.getUint8(46), ghost: d.getUint8(47), bits: d.getUint8(48) };
  let o = HEAD;
  const i3 = (a: number, s: number): V3 => [d.getInt16(a) / s, d.getInt16(a + 2) / s, d.getInt16(a + 4) / s];
  const q4 = (a: number): Q4 => [d.getInt16(a) / 32767, d.getInt16(a + 2) / 32767, d.getInt16(a + 4) / 32767, d.getInt16(a + 6) / 32767];
  const players: PState[] = [], objs: OState[] = [];
  for (let n = d.getUint8(o++); n > 0; n--, o += 27)
    players.push({ id: d.getUint8(o), f: d.getUint8(o + 1), item: d.getUint8(o + 2), p: i3(o + 3, POS), v: i3(o + 9, 256), yaw: d.getInt16(o + 15) / 10000, pitch: d.getInt16(o + 17) / 10000, q: q4(o + 19) });
  let n = d.getUint16(o); o += 2;
  for (; n > 0; n--, o += 16) objs.push({ id: d.getUint16(o), p: i3(o + 2, POS), q: q4(o + 8) });
  return { t: d.getFloat64(1), own, players, objs };
}
