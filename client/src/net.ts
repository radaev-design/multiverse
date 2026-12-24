import type { MoveInput } from '../../shared/movement.ts';
import { encInputs } from '../../shared/codec.ts';

// ?p=2 — второй гостевой профиль в том же браузере, чтобы тестировать вдвоём в двух вкладках.
const slot = new URLSearchParams(location.search).get('p') ?? '';
const TK = 'mv_token' + slot;
export const token = { get: () => { try { return localStorage.getItem(TK); } catch { return mem; } }, set: (t: string | null) => { mem = t; try { t ? localStorage.setItem(TK, t) : localStorage.removeItem(TK); } catch { /* */ } } };
let mem: string | null = null;

export async function api(path: string, body?: any): Promise<any> {
  try {
    const r = await fetch('/api/' + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (token.get() ?? '') }, body: body ? JSON.stringify(body) : undefined });
    return await r.json();
  } catch { return { err: 'net' }; }
}

export class Net {
  ws: WebSocket | null = null; ready = false; rtt = 60; room: string | null = null;
  onMsg: (o: any) => void = () => {}; onSnap: (b: ArrayBuffer) => void = () => {}; onState: (up: boolean) => void = () => {};
  private q: any[] = []; private tries = 0; private want = false; private heard = 0; private beat = 0;
  constructor() {
    setInterval(() => this.watch(), 1000); // сокет умеет умирать молча: смена Wi-Fi на 4G, сон телефона
    addEventListener('offline', () => this.lost());
  }
  private watch() {
    const now = performance.now(), gap = now - this.beat; this.beat = now;
    if (!this.ws || !this.want) return;
    if (gap > 2500) this.heard = now; // вкладка спала или подвисла: ответы ещё в очереди, это не обрыв
    else if (now - this.heard > (this.ready ? 6000 : 9000)) { this.lost(); return; }
    this.ping();
  }
  private lost() {
    const ws = this.ws; if (!ws || !this.want || ws.readyState === 3) return;
    this.heard = performance.now(); ws.onclose?.(new CloseEvent('close')); ws.onclose = ws.onmessage = ws.onopen = null; ws.close();
  }
  connect() {
    this.want = true; this.heard = performance.now();
    const ws = (this.ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'));
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', token: token.get() }));
    ws.onmessage = (e) => {
      if (this.ws !== ws) return; this.heard = performance.now();
      if (typeof e.data !== 'string') { this.onSnap(e.data); return; }
      const o = JSON.parse(e.data);
      if (o.t === 'hi') {
        this.ready = true; this.tries = 0; this.onState(true);
        if (this.room) this.send({ t: 'join', code: this.room }); // возвращаемся в ту же комнату
        for (const m of this.q.splice(0)) this.send(m);
      } else if (o.t === 'pong') this.rtt = this.rtt * 0.7 + (performance.now() - o.c) * 0.3;
      else this.onMsg(o);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ready = false; this.onState(false);
      if (this.want) setTimeout(() => { if (this.want && this.ws === ws) this.connect(); }, Math.min(2500, 400 * 2 ** this.tries++));
    };
  }
  reset() { this.want = false; this.ws?.close(); this.ws = null; this.ready = false; this.room = null; this.connect(); }
  send(o: any) { if (o.t === 'join') this.room = o.code; if (this.ready && this.ws?.readyState === 1) this.ws.send(JSON.stringify(o)); else if (o.t === 'create' || o.t === 'join' || o.t === 'quick') this.q = [o]; }
  inputs(l: MoveInput[]) { if (this.ready && this.ws?.readyState === 1 && this.ws.bufferedAmount < 20_000) this.ws.send(encInputs(l)); }
  ping() { if (this.ready && this.ws?.readyState === 1) this.ws.send(JSON.stringify({ t: 'ping', c: performance.now() })); }
}
