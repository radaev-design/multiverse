import { networkInterfaces } from 'node:os';
import RAPIER from '@dimforge/rapier3d-compat';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { gzipSync } from 'node:zlib';
import { extname, join, normalize, resolve } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import { levelOf } from '../shared/cosmetics.ts';
import { DT, PROTO } from '../shared/types.ts';
import { cleanName, code, DB, type User } from './db.ts';
import { Room, type Member } from './room.ts';

await RAPIER.init();
const PORT = Number(process.env.PORT ?? 3000);
const ROOT = resolve(process.env.STATIC_DIR ?? 'dist/public');
const MAX_ROOMS = Number(process.env.MAX_ROOMS ?? 30);
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const db = new DB(process.env.DB_PATH ?? 'data/multiverse.db');
let ICE: unknown = [{ urls: 'stun:stun.l.google.com:19302' }];
if (process.env.ICE_SERVERS) ICE = JSON.parse(process.env.ICE_SERVERS);

const rooms = new Map<string, Room>();
interface Conn { ws: WebSocket; user: User | null; room: Room | null; m: Member | null; tokens: number; last: number; alive: boolean }
const online = new Map<number, Set<Conn>>();

// ───────────── HTTP ─────────────
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const hits = new Map<string, { n: number; t: number }>();
function limited(ip: string, bucket: string, max: number) {
  const k = ip + bucket, now = Date.now(), h = hits.get(k);
  if (!h || now - h.t > 60_000) { hits.set(k, { n: 1, t: now }); return false; }
  return ++h.n > max;
}
setInterval(() => { const now = Date.now(); for (const [k, h] of hits) if (now - h.t > 60_000) hits.delete(k); }, 60_000).unref();

async function readBody(req: IncomingMessage): Promise<any> {
  let s = ''; for await (const c of req) { s += c; if (s.length > 10_000) throw new Error('big'); }
  const o = s ? JSON.parse(s) : {}; return o && typeof o === 'object' ? o : {};
}
function json(res: ServerResponse, o: unknown, st = 200) { res.writeHead(st, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); }

async function api(req: IncomingMessage, res: ServerResponse, path: string, ip: string) {
  if (path === 'health') return json(res, { ok: true, rooms: rooms.size, online: online.size, loopMs: +loopMs.toFixed(2) });
  if (path === 'config') return json(res, { ice: ICE, proto: PROTO });
  if (path === 'leaderboard') return json(res, db.leaderboard());
  const post = req.method === 'POST', b = post ? await readBody(req) : {};
  if (path === 'guest' && post) {
    if (limited(ip, 'g', 30)) return json(res, { err: 'slow' }, 429);
    const u = db.guest(b.name); return json(res, { token: db.session(u.id), me: db.me(u.id) });
  }
  if (path === 'login' && post) {
    if (limited(ip, 'l', 10)) return json(res, { err: 'slow' }, 429);
    const u = db.login(b.login, b.pass); return u ? json(res, { token: db.session(u.id), me: db.me(u.id) }) : json(res, { err: 'bad_creds' }, 401);
  }
  const u = db.byToken(String(req.headers.authorization ?? '').replace('Bearer ', ''));
  if (!u) return json(res, { err: 'auth' }, 401);
  const fin = (err: string | null) => (err ? json(res, { err }, 400) : (sync(u.id), json(res, { me: db.me(u.id) })));
  if (path === 'me') return json(res, { me: db.me(u.id) });
  if (path === 'friends') {
    const f = db.friends(u.id);
    return json(res, { ...f, ok: f.ok.map((x) => { const cs = online.get(x.id); return { id: x.id, name: x.name, tag: x.tag, level: levelOf(x.xp).level, on: !!cs, room: cs ? [...cs].find((c) => c.room)?.room?.code ?? null : null }; }) });
  }
  if (!post) return json(res, { err: 'method' }, 405);
  if (limited(ip, 'w', 120)) return json(res, { err: 'slow' }, 429);
  switch (path) {
    case 'register': if (limited(ip, 'r', 8)) return json(res, { err: 'slow' }, 429); return fin(db.register(u.id, b.login, b.pass));
    case 'name': { const n = cleanName(b.name); if (n.length < 2) return json(res, { err: 'bad_name' }, 400); db.run('UPDATE users SET name=? WHERE id=?', n, u.id); return fin(null); }
    case 'buy': return fin(db.buy(u.id, String(b.item)));
    case 'equip': return fin(db.equip(u.id, String(b.slot), String(b.id ?? '')));
    case 'friend/add': return fin(db.addFriend(u.id, b.tag));
    case 'friend/drop': db.dropFriend(u.id, Number(b.id) || 0); return fin(null);
    case 'invite': { // приглашение другу, который онлайн
      const id = Number(b.id), me = [...(online.get(u.id) ?? [])].find((c) => c.room);
      if (!me || !db.one('SELECT 1 FROM friends WHERE a=? AND b=? AND ok=1', u.id, id)) return json(res, { err: 'no_user' }, 400);
      for (const c of online.get(id) ?? []) c.ws.send(JSON.stringify({ t: 'invite', name: u.name, code: me.room!.code }));
      return fin(null);
    }
    case 'report': case 'block': {
      const c = [...(online.get(u.id) ?? [])].find((x) => x.room), t = c?.room?.members.find((m) => m.id === Number(b.pid));
      if (!t || t.bot) return json(res, { err: 'no_user' }, 400);
      if (path === 'report') db.report(u.id, t.uid, c!.room!.code, String(b.reason ?? '')); else db.block(u.id, t.uid);
      return fin(null);
    }
  }
  json(res, { err: 'not_found' }, 404);
}
function sync(uid: number) { const u = db.user(uid)!; for (const c of online.get(uid) ?? []) { c.user = u; c.room?.refresh(u); } }

const zipped = new Map<string, Buffer>();
const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  const ip = (TRUST_PROXY && String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)?.trim()) || req.socket.remoteAddress || '';
  res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'same-origin'); res.setHeader('permissions-policy', 'microphone=(self)');
  if (url.pathname.startsWith('/api/')) { api(req, res, url.pathname.slice(5), ip).catch((e) => { if (!(e instanceof SyntaxError) && e?.message !== 'big') console.error(e); if (!res.headersSent) json(res, { err: 'bad' }, 400); }); return; }
  let rel: string; try { rel = normalize(decodeURIComponent(url.pathname)); } catch { res.writeHead(400).end(); return; }
  let f = join(ROOT, rel);
  if (!f.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  if (!existsSync(f) || statSync(f).isDirectory()) f = join(ROOT, 'index.html');
  if (!existsSync(f)) { res.writeHead(404).end('Сначала соберите клиент: npm run build'); return; }
  const ext = extname(f), head: Record<string, string> = { 'content-type': MIME[ext] ?? 'application/octet-stream', 'cache-control': rel.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' };
  if (['.js', '.css', '.html'].includes(ext) && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))) {
    const k = f + statSync(f).mtimeMs; let z = zipped.get(k);
    if (!z) zipped.set(k, (z = gzipSync(readFileSync(f), { level: 9 })));
    res.writeHead(200, { ...head, 'content-encoding': 'gzip', vary: 'accept-encoding' }); res.end(z); return;
  }
  res.writeHead(200, head); createReadStream(f).pipe(res);
});

// ───────────── WebSocket ─────────────
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 32_000, perMessageDeflate: false });
wss.on('connection', (ws) => {
  const c: Conn = { ws, user: null, room: null, m: null, tokens: 200, last: Date.now(), alive: true };
  const say = (o: any) => ws.send(JSON.stringify(o));
  const enter = (r: Room) => {
    if (c.room && c.room !== r) leave();
    const m = r.join(c.user!, ws);
    if (typeof m === 'string') { say({ t: 'err', e: m }); return; }
    c.room = r; c.m = m;
  };
  const leave = () => { if (c.room && c.m) c.room.kick(c.m); c.room = null; c.m = null; };
  const make = (pub: boolean) => { if (rooms.size >= MAX_ROOMS) { say({ t: 'err', e: 'busy' }); return null; } let k: string; do k = code(5); while (rooms.has(k)); const r = new Room(k, pub, db); rooms.set(k, r); return r; };
  ws.on('pong', () => (c.alive = true));
  ws.on('error', () => {});
  ws.on('message', (data: Buffer, bin) => {
    const now = Date.now(); c.tokens = Math.min(200, c.tokens + ((now - c.last) / 1000) * 100); c.last = now;
    if (--c.tokens < 0) { if (c.tokens < -400) ws.close(1008, 'flood'); return; }
    try {
      if (bin) { if (c.room && c.m) c.room.input(c.m, new DataView(data.buffer, data.byteOffset, data.byteLength)); return; }
      const o = JSON.parse(data.toString()); if (!o || typeof o !== 'object') return;
      if (o.t === 'ping') { say({ t: 'pong', c: o.c }); return; }
      if (o.t === 'hello') {
        if (c.user) return;
        const u = db.byToken(o.token); if (!u) { say({ t: 'err', e: 'auth' }); return; }
        c.user = u; if (!online.has(u.id)) online.set(u.id, new Set()); online.get(u.id)!.add(c); say({ t: 'hi' }); return;
      }
      if (!c.user) return;
      if (o.t === 'create') { const r = make(!!o.pub); if (r) enter(r); }
      else if (o.t === 'join') { const r = rooms.get(String(o.code ?? '').toUpperCase().trim()); if (r) enter(r); else say({ t: 'err', e: 'no_room' }); }
      else if (o.t === 'quick') {
        const bad = new Set(db.all('SELECT b FROM blocks WHERE a=?', c.user.id).map((x) => x.b));
        const r = [...rooms.values()].filter((x) => x.pub && x.humans.length < 20 && x.humans.some((h) => h.ws) && !x.members.some((m) => bad.has(m.uid))).sort((a, b) => b.humans.length - a.humans.length)[0] ?? make(true);
        if (r) enter(r);
      } else if (o.t === 'leave') { leave(); say({ t: 'left' }); }
      else if (c.room && c.m && c.room.members.includes(c.m)) c.room.msg(c.m, o);
    } catch (e) { if (!(e instanceof SyntaxError)) console.error('ws', e); }
  });
  ws.on('close', () => { if (c.user) { const s = online.get(c.user.id); s?.delete(c); if (!s?.size) online.delete(c.user.id); } if (c.room && c.m) c.room.offline(c.m, ws); });
});
setInterval(() => { for (const ws of wss.clients) { const w = ws as any; if (w._mvMiss) { ws.terminate(); continue; } w._mvMiss = true; ws.once('pong', () => (w._mvMiss = false)); ws.ping(); } }, 5_000).unref();

// ───────────── игровой цикл ─────────────
let acc = 0, prev = performance.now(), loopMs = 0;
setInterval(() => {
  const now = performance.now(); acc = Math.min(acc + (now - prev) / 1000, 0.12); prev = now;
  while (acc >= DT) {
    acc -= DT; const t = performance.now();
    for (const [k, r] of rooms) {
      try { r.step(); } catch (e) { console.error('room', k, e); r.send({ t: 'bye', why: 'crash' }); rooms.delete(k); continue; }
      if (Date.now() - r.emptyAt > 90_000) { r.destroy(); rooms.delete(k); }
    }
    loopMs = loopMs * 0.98 + (performance.now() - t) * 0.02;
  }
}, 4);
server.listen(PORT, () => {
  const lan = Object.values(networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => `http://${i!.address}:${PORT}`);
  console.log([`MULTIVERSE: http://localhost:${PORT}`, ...(lan.length ? ['С телефона в той же сети: ' + lan.join('  ')] : [])].join('\n'));
});
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { db.d.close(); process.exit(0); });
