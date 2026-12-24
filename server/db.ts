import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { CHARS, FACES, HATS, levelOf } from '../shared/cosmetics.ts';
import { ACH, activeQuests, type Metric } from '../shared/quests.ts';

export interface User { id: number; name: string; tag: string; login: string | null; xp: number; coins: number; char: string; hat: string; face: string }
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const AB = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const code = (n: number) => Array.from({ length: n }, () => AB[randomInt(AB.length)]).join('');
export const cleanName = (s: unknown) => String(s ?? '').normalize('NFC').replace(/[^\p{L}\p{N} _.\-!?]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16);

export class DB {
  d: DatabaseSync;
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.d = new DatabaseSync(path);
    this.d.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL, tag TEXT UNIQUE NOT NULL, login TEXT UNIQUE, pass TEXT, xp INTEGER NOT NULL DEFAULT 0, coins INTEGER NOT NULL DEFAULT 0, char TEXT NOT NULL DEFAULT 'valera', hat TEXT NOT NULL DEFAULT '', face TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, uid INTEGER NOT NULL, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS owned(uid INTEGER NOT NULL, item TEXT NOT NULL, PRIMARY KEY(uid,item));
      CREATE TABLE IF NOT EXISTS counters(uid INTEGER NOT NULL, period TEXT NOT NULL, m TEXT NOT NULL, n REAL NOT NULL, PRIMARY KEY(uid,period,m));
      CREATE TABLE IF NOT EXISTS done(uid INTEGER NOT NULL, key TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(uid,key));
      CREATE TABLE IF NOT EXISTS friends(a INTEGER NOT NULL, b INTEGER NOT NULL, ok INTEGER NOT NULL, PRIMARY KEY(a,b));
      CREATE TABLE IF NOT EXISTS blocks(a INTEGER NOT NULL, b INTEGER NOT NULL, PRIMARY KEY(a,b));
      CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY, a INTEGER NOT NULL, b INTEGER NOT NULL, room TEXT, reason TEXT, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS matches(id INTEGER PRIMARY KEY, mode TEXT, humans INTEGER, bots INTEGER, rounds INTEGER, secs INTEGER, at INTEGER NOT NULL);`);
  }
  one<T = any>(q: string, ...a: any[]) { return this.d.prepare(q).get(...a) as T | undefined; }
  all<T = any>(q: string, ...a: any[]) { return this.d.prepare(q).all(...a) as T[]; }
  run(q: string, ...a: any[]) { return this.d.prepare(q).run(...a); }

  user(id: number) { return this.one<User>('SELECT id,name,tag,login,xp,coins,char,hat,face FROM users WHERE id=?', id); }
  byToken(t: unknown) { if (typeof t !== 'string' || t.length > 100) return; const s = this.one('SELECT uid FROM sessions WHERE hash=?', sha(t)); return s && this.user(s.uid); }
  session(uid: number) { const t = randomBytes(32).toString('base64url'); this.run('INSERT INTO sessions VALUES(?,?,?)', sha(t), uid, Date.now()); return t; }
  guest(name: string) {
    const r = this.run('INSERT INTO users(name,tag,created) VALUES(?,?,?)', cleanName(name) || 'Стажёр ' + randomInt(100, 999), code(6), Date.now());
    return this.user(Number(r.lastInsertRowid))!;
  }
  hash(p: string) { const s = randomBytes(16).toString('hex'); return s + ':' + scryptSync(p, s, 32).toString('hex'); }
  register(uid: number, login: string, pass: string): string | null {
    login = String(login ?? '').trim().toLowerCase();
    if (!/^[a-zа-яё0-9_.-]{3,20}$/i.test(login)) return 'bad_login';
    if (typeof pass !== 'string' || pass.length < 6 || pass.length > 100) return 'bad_pass';
    if (this.user(uid)?.login) return 'already';
    if (this.one('SELECT 1 FROM users WHERE login=?', login)) return 'taken';
    this.run('UPDATE users SET login=?, pass=? WHERE id=?', login, this.hash(pass), uid);
    return null;
  }
  login(login: string, pass: string) {
    const u = this.one('SELECT id,pass FROM users WHERE login=?', String(login ?? '').trim().toLowerCase());
    const [s, h] = (u?.pass ?? '00:' + '00'.repeat(32)).split(':');
    const ok = timingSafeEqual(scryptSync(String(pass ?? '').slice(0, 100), s, 32), Buffer.from(h, 'hex'));
    return u && ok ? this.user(u.id)! : null;
  }
  owned(uid: number) { return this.all('SELECT item FROM owned WHERE uid=?', uid).map((r) => r.item as string); }
  price(item: string) {
    const [k, id] = item.split(':');
    return (k === 'char' ? CHARS : k === 'hat' ? HATS : k === 'face' ? FACES : []).find((x) => x.id === id)?.price;
  }
  has(uid: number, item: string) { return this.price(item) === 0 || !!this.one('SELECT 1 FROM owned WHERE uid=? AND item=?', uid, item); }
  buy(uid: number, item: string): string | null {
    const p = this.price(item);
    if (p === undefined) return 'no_item';
    if (this.has(uid, item)) return 'owned';
    const r = this.run('UPDATE users SET coins=coins-? WHERE id=? AND coins>=?', p, uid, p);
    if (!r.changes) return 'poor';
    this.run('INSERT INTO owned VALUES(?,?)', uid, item);
    return null;
  }
  equip(uid: number, slot: string, id: string): string | null {
    if (!['char', 'hat', 'face'].includes(slot)) return 'no_item';
    if (!(slot !== 'char' && id === '') && !this.has(uid, slot + ':' + id)) return 'locked';
    this.run(`UPDATE users SET ${slot}=? WHERE id=?`, id, uid); // slot проверен по белому списку
    return null;
  }
  me(uid: number) {
    const u = this.user(uid)!, cnt = (p: string) => Object.fromEntries(this.all('SELECT m,n FROM counters WHERE uid=? AND period=?', uid, p).map((r) => [r.m, r.n]));
    const total = cnt('all'), done = new Set(this.all('SELECT key FROM done WHERE uid=?', uid).map((r) => r.key));
    return {
      ...u, lvl: levelOf(u.xp), owned: this.owned(uid), stats: total,
      quests: activeQuests().map((q) => ({ id: q.id, n: Math.min(q.n, cnt(q.period)[q.m] ?? 0), done: done.has(q.period + q.id) })),
      ach: ACH.map((a) => ({ id: a.id, n: Math.min(a.n, total[a.m] ?? 0), done: done.has(a.id) })),
    };
  }
  /** Начисление по итогам матча. Вызывается только сервером, клиент сюда ничего не присылает. */
  award(uid: number, xp: number, coins: number, d: Partial<Record<Metric, number>>) {
    const before = levelOf(this.user(uid)!.xp).level, got: string[] = [], now = Date.now(), qs = activeQuests();
    this.d.exec('BEGIN');
    try {
      const periods = ['all', ...new Set(qs.map((q) => q.period))];
      for (const [m, n] of Object.entries(d)) if (n) for (const p of periods)
        this.run(`INSERT INTO counters VALUES(?,?,?,?) ON CONFLICT DO UPDATE SET n=${m === 'flight' ? 'max(n,excluded.n)' : 'n+excluded.n'}`, uid, p, m, n);
      const chk = (key: string, period: string, q: { id: string; m: string; n: number; xp: number; coins: number }) => {
        if (((this.one('SELECT n FROM counters WHERE uid=? AND period=? AND m=?', uid, period, q.m)?.n as number) ?? 0) < q.n) return;
        if (this.run('INSERT OR IGNORE INTO done VALUES(?,?,?)', uid, key, now).changes) { got.push(q.id); xp += q.xp; coins += q.coins; }
      };
      for (const q of qs) chk(q.period + q.id, q.period, q);
      for (const a of ACH) chk(a.id, 'all', a);
      const lv = levelOf(this.user(uid)!.xp + xp).level;
      coins += (lv - before) * 50; // премия за уровень
      this.run('UPDATE users SET xp=xp+?, coins=coins+? WHERE id=?', xp, coins, uid);
      this.d.exec('COMMIT');
      return { xp, coins, level: lv, up: lv > before, got };
    } catch (e) { this.d.exec('ROLLBACK'); throw e; }
  }
  leaderboard() {
    const top = (m: string) => this.all('SELECT u.name, u.char, u.xp, c.n FROM counters c JOIN users u ON u.id=c.uid WHERE c.period=? AND c.m=? AND c.n>0 ORDER BY c.n DESC LIMIT 20', 'all', m).map((r) => ({ name: r.name, level: levelOf(r.xp).level, n: Math.floor(r.n) }));
    return { xp: this.all('SELECT name,xp FROM users WHERE xp>0 ORDER BY xp DESC LIMIT 20').map((r) => ({ name: r.name, level: levelOf(r.xp).level, n: r.xp })), wins: top('wins'), kos: top('kos'), betrayals: top('betrayals'), falls: top('falls') };
  }
  friends(uid: number) {
    return {
      ok: this.all('SELECT u.id,u.name,u.tag,u.char,u.xp FROM friends f JOIN users u ON u.id=f.b WHERE f.a=? AND f.ok=1 ORDER BY u.name', uid),
      inc: this.all('SELECT u.id,u.name,u.tag FROM friends f JOIN users u ON u.id=f.a WHERE f.b=? AND f.ok=0', uid),
      out: this.all('SELECT u.id,u.name,u.tag FROM friends f JOIN users u ON u.id=f.b WHERE f.a=? AND f.ok=0', uid),
    };
  }
  addFriend(uid: number, tag: string): string | null {
    const o = this.one('SELECT id FROM users WHERE tag=?', String(tag ?? '').trim().toUpperCase());
    if (!o) return 'no_user';
    if (o.id === uid) return 'self';
    if (this.one('SELECT 1 FROM blocks WHERE (a=? AND b=?) OR (a=? AND b=?)', o.id, uid, uid, o.id)) return 'no_user';
    if (this.one('SELECT 1 FROM friends WHERE a=? AND b=?', uid, o.id)) return 'already';
    if (this.one('SELECT 1 FROM friends WHERE a=? AND b=?', o.id, uid)) { // встречная заявка = дружба
      this.run('UPDATE friends SET ok=1 WHERE a=? AND b=?', o.id, uid); this.run('INSERT INTO friends VALUES(?,?,1)', uid, o.id);
    } else this.run('INSERT INTO friends VALUES(?,?,0)', uid, o.id);
    return null;
  }
  dropFriend(uid: number, id: number) { this.run('DELETE FROM friends WHERE (a=? AND b=?) OR (a=? AND b=?)', uid, id, id, uid); }
  block(uid: number, id: number) { if (uid === id || !this.user(id)) return; this.dropFriend(uid, id); this.run('INSERT OR IGNORE INTO blocks VALUES(?,?)', uid, id); }
  report(a: number, b: number, room: string, reason: string) { this.run('INSERT INTO reports(a,b,room,reason,at) VALUES(?,?,?,?,?)', a, b, room, reason.slice(0, 200), Date.now()); }
}
