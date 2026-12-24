import type { WebSocket } from 'ws';
import { charOf, CHARS, levelOf } from '../shared/cosmetics.ts';
import { decInputs, encSnap } from '../shared/codec.ts';
import { QUIPS } from '../shared/quips.ts';
import { EMOTES, MAX_PLAYERS, MODES, SNAP_EVERY, SOCIAL, type ModeId, type Phase, type ResultRow, type RoomInfo } from '../shared/types.ts';
import type { DB, User } from './db.ts';
import { EventEngine } from './events.ts';
import { dropAnvil, dropBanana, tickThings } from './items.ts';
import { MINI } from './minis/index.ts';
import { awards } from './moments.ts';
import { P, Sim, newStats, pick, type Stats } from './sim.ts';

export interface Member {
  id: number; uid: number; name: string; level: number; char: string; hat: string; face: string; bot: boolean;
  ws: WebSocket | null; offAt: number; score: number; wins: number; stats: Stats; p: P | null; lastChat: number;
}
const PTS = [10, 8, 6, 5, 4, 3, 3, 2, 2, 2];
const PRIO: Record<string, number> = { mutual: 3, multi: 3, betray: 3, secret: 3, fake: 2, results: 4, win: 4, lose: 4, trap: 2, bridge: 2, gate: 2, door: 0, selftrap: 2, selfboom: 2, event: 2, save: 0, idle: 0, finish: 1, toilet: 1, bonk: 0 };
const BOT_NAMES = ['Бот Аркадий', 'Бот Зинаида', 'Бот Степаныч', 'Бот Люся', 'Бот Геннадий', 'Бот Клава', 'Бот Эдуард', 'Бот Тамара', 'Бот Борис', 'Бот Галина', 'Бот Рустам', 'Бот Семён', 'Бот Альберт', 'Бот Нина', 'Бот Фёдор', 'Бот Жанна', 'Бот Игнат', 'Бот Роза', 'Бот Вадим'];
const T = { intro: 5, roundEnd: 6.5, results: 40 };

export class Room {
  code: string; pub: boolean; db: DB;
  host = 0; owner = 0; mode: ModeId = 'chaos'; rounds = 5; bots = 0;
  members: Member[] = [];
  forced = '';
  phase: Phase = 'lobby'; round = 0; until = 0; order: string[] = [];
  sim!: Sim; eng!: EventEngine;
  emptyAt = Date.now(); started = 0; matchT0 = 0;
  lastQuip = -9; lastPrio = 0; bags = new Map<string, number[]>();
  tick = 0; closing = false; endT = 0;

  constructor(code: string, pub: boolean, db: DB) { this.code = code; this.pub = pub; this.db = db; this.load('lobby'); }

  // ───────────── участники ─────────────
  get humans() { return this.members.filter((m) => !m.bot); }
  freeId() { for (let i = 1; ; i++) if (!this.members.some((m) => m.id === i)) return i; }
  join(u: User, ws: WebSocket): Member | string {
    let m = this.members.find((x) => x.uid === u.id);
    if (m) { // переподключение: возвращаемся в то же тело
      if (m.ws && m.ws !== ws) { this.sendTo(m, { t: 'bye', why: 'dup' }); m.ws.close(); }
      m.ws = ws; m.offAt = 0; m.name = u.name; m.char = u.char; m.hat = u.hat; m.face = u.face;
      if (m.p) { m.p.queue = []; m.p.ack = 0; }
      if (this.owner === m.id) this.host = m.id; // создатель вернулся — права тоже
    } else {
      if (this.humans.length >= MAX_PLAYERS) return 'full';
      if (this.members.length >= MAX_PLAYERS) this.kick(this.members.find((x) => x.bot)!);
      m = { id: this.freeId(), uid: u.id, name: u.name, level: levelOf(u.xp).level, char: u.char, hat: u.hat, face: u.face, bot: false, ws, offAt: 0, score: 0, wins: 0, stats: newStats(), p: null, lastChat: 0 };
      this.members.push(m); this.enter(m);
      if (!this.host) this.host = this.owner = m.id;
    }
    this.sendTo(m, { t: 'joined', you: m.id, code: this.code });
    this.info(); this.sendMap(m);
    return m;
  }
  enter(m: Member) {
    const p = (m.p = new P(m.id, m.name, m.bot, m.stats));
    this.sim.addPlayer(p, m.id - 1);
    if (this.sim.mini.lethal || this.phase === 'roundEnd') { this.sim.eliminate(p, 'late'); this.sim.outOrder = this.sim.outOrder.filter((x) => x !== p); m.stats.deaths = []; }
  }
  kick(m: Member) {
    if (m.p) { this.sim.removePlayer(m.p); m.p = null; }
    this.members = this.members.filter((x) => x !== m);
    if (this.host === m.id) this.host = (this.humans.find((x) => x.ws) ?? this.humans[0])?.id ?? 0; if (this.owner === m.id) this.owner = this.host;
    if (m.ws) this.sendTo(m, { t: 'left' });
    this.info();
  }
  offline(m: Member, ws: WebSocket) {
    if (m.ws !== ws) return;
    m.ws = null; m.offAt = Date.now();
    if (m.p) { m.p.queue = []; m.p.inp = { ...m.p.inp, mx: 0, mz: 0, btn: 0 }; }
    if (this.host === m.id) { const h = this.humans.find((x) => x.ws); if (h) this.host = h.id; }
    this.info();
  }
  syncBots() {
    const want = Math.min(this.bots, MAX_PLAYERS - this.humans.length), have = this.members.filter((m) => m.bot);
    for (let i = have.length; i > want; i--) this.kick(have[i - 1]);
    for (let i = have.length; i < want; i++) {
      const c = pick(CHARS), used = new Set(this.members.map((m) => m.name));
      const m: Member = { id: this.freeId(), uid: -1, name: BOT_NAMES.find((n) => !used.has(n)) ?? 'Бот', level: 1, char: c.id, hat: '', face: '', bot: true, ws: null, offAt: 0, score: 0, wins: 0, stats: newStats(), p: null, lastChat: 0 };
      this.members.push(m); this.enter(m);
    }
  }

  // ───────────── связь ─────────────
  raw(m: Member, d: string | Uint8Array) { if (m.ws && m.ws.readyState === 1 && m.ws.bufferedAmount < 512_000) m.ws.send(d); }
  sendTo(m: Member, o: any) { if (m.ws && m.ws.readyState === 1) m.ws.send(JSON.stringify(o)); }
  send(o: any) { const s = JSON.stringify(o); for (const m of this.members) if (m.ws && m.ws.readyState === 1) m.ws.send(s); }
  infoObj(): RoomInfo {
    return {
      code: this.code, pub: this.pub, host: this.host, mode: this.mode, rounds: this.rounds, bots: this.bots, phase: this.phase, round: this.round, mini: this.sim.mini.id, until: this.until,
      players: this.members.map((m) => ({ id: m.id, name: m.name, level: m.level, char: m.char, hat: m.hat, face: m.face, bot: m.bot, on: m.bot || !!m.ws, score: m.score, wins: m.wins })),
    };
  }
  info() { this.send({ t: 'room', r: this.infoObj() }); }
  sendMap(m?: Member) {
    const s = this.sim;
    const o = { t: 'map', mini: s.mini.id, simT: s.t, mods: s.mods, killY: s.killY, theme: s.theme, until: this.until, ev: this.eng.cur?.id ?? null, ents: [...s.ents.values()].map((e) => s.defNow(e)), hid: [...s.ents.values()].filter((e) => e.tag === 'crumble' && e.col && !e.col.isEnabled()).map((e) => e.id) };
    const j = JSON.stringify(o).slice(1);
    for (const x of m ? [m] : this.members) if (x.ws?.readyState === 1) x.ws.send(`{"yaw":${x.p?.inp.yaw ?? 0},` + j);
  }
  quip(cat: string, a?: P | null, b?: P | null, n?: number) {
    const l = QUIPS[cat]; if (!l) return;
    const pr = PRIO[cat] ?? 1, dt = this.tick / 60 - this.lastQuip;
    if (dt < (pr > this.lastPrio ? 0.9 : 3.4) && pr < 4) return;
    let bag = this.bags.get(cat); // мешок без повторов
    if (!bag?.length) this.bags.set(cat, (bag = l.map((_, i) => i).sort(() => Math.random() - 0.5)));
    this.lastQuip = this.tick / 60; this.lastPrio = pr;
    this.sim.evs.push({ k: 'quip', c: cat, i: bag.pop(), a: a?.name, b: b?.name, n });
  }

  // ───────────── ход матча ─────────────
  load(id: string) {
    this.sim?.free();
    for (const m of this.members) m.p = new P(m.id, m.name, m.bot, m.stats);
    const s = (this.sim = new Sim(MINI[id], this.members.map((m) => m.p!)));
    s.onQuip = (c, a, b, n) => this.quip(c, a, b, n);
    s.onFinish = (p) => {
      if (s.finishOrder.length === 1 && this.until - s.t > 35) { this.until = s.t + 35; s.evs.push({ k: 'hurry', until: this.until }); }
      if (s.finishOrder.length > 1) this.quip('finish', p);
    };
    this.eng = new EventEngine(s, id === 'lobby' ? Infinity : T.intro + 9 + Math.random() * 6);
    s.m.mystery = () => this.eng.fire();
  }
  setPhase(p: Phase, dur: number) { this.phase = p; this.until = this.sim.t + dur; this.info(); }
  start() {
    if (this.phase !== 'lobby' && this.phase !== 'results') return;
    this.syncBots();
    const pool = MODES[this.mode].minis; this.order = [];
    while (this.order.length < this.rounds) {
      const bag = [...pool].sort(() => Math.random() - 0.5);
      if (bag[0] === this.order.at(-1) && bag.length > 1) bag.push(bag.shift()!);
      this.order.push(...bag);
    }
    this.order.length = this.rounds;
    if (this.forced) this.order.fill(this.forced);
    for (const m of this.members) { m.score = 0; m.wins = 0; m.stats = newStats(); }
    this.round = 0; this.matchT0 = Date.now(); this.nextRound();
  }
  nextRound() {
    this.round++;
    this.load(this.order[this.round - 1]);
    this.sim.frozen = true; this.closing = false;
    this.setPhase('intro', T.intro); this.sendMap();
  }
  over(): boolean {
    const s = this.sim, alive = s.alive(), r = s.mini.rank;
    if (s.t > this.until) return true;
    if (!s.players.length) return true;
    if (r === 'survive') return alive.length <= (s.players.length > 1 ? 1 : 0);
    if (r === 'finish') return alive.every((p) => p.done);
    return false;
  }
  /** Места: [участник, место, победа?] */
  ranking(): [P, number, boolean][] {
    const s = this.sim, r = s.mini.rank, out: [P, number, boolean][] = [];
    if (r === 'score') {
      const l = [...s.players].sort((a, b) => b.pts - a.pts);
      l.forEach((p, i) => { const pl = i && Math.floor(l[i - 1].pts) === Math.floor(p.pts) ? out[i - 1][1] : i + 1; out.push([p, pl, pl === 1 && p.pts >= 1]); });
      return out;
    }
    const alive = s.alive();
    if (r === 'survive') alive.forEach((p) => out.push([p, 1, true]));
    else {
      s.finishOrder.forEach((p, i) => out.push([p, i + 1, i === 0]));
      alive.filter((p) => !p.done).sort((a, b) => a.pos.z - b.pos.z).forEach((p) => out.push([p, out.length + 1, false]));
    }
    // выбывшие — в обратном порядке; кто зашёл посреди раунда, в зачёт не идёт
    [...s.outOrder].reverse().forEach((p) => out.push([p, out.length + 1, r === 'survive' && !alive.length && out.length === 0]));
    return out;
  }
  endRound() {
    const s = this.sim, rank = this.ranking(), rows: any[] = [], hot = rank.length > 0 && rank.some((x) => x[2]);
    for (const [p, place, win] of rank) {
      const m = this.members.find((x) => x.p === p); if (!m) continue;
      const dnf = s.mini.rank === 'finish' && !p.done, zero = s.mini.rank === 'score' && p.pts < 1;
      const base = dnf ? 1 : zero ? 0 : PTS[place - 1] ?? 1, ko = Math.min(5, m.stats.kos - (m.p as any).koBase);
      m.score += base + ko;
      if (win) { m.wins++; m.stats.roundWins++; m.stats.useful += 2; }
      rows.push({ id: m.id, name: m.name, place, base, ko, score: m.score, win, pts: s.mini.rank === 'score' ? Math.floor(p.pts) : undefined });
    }
    const w = rank.filter((x) => x[2]).map((x) => x[0]);
    if (hot && w.length === 1) this.quip('win', w[0]); else this.quip('lose');
    this.eng.stop();
    this.setPhase('roundEnd', T.roundEnd);
    this.send({ t: 'round', mini: s.mini.id, round: this.round, total: this.rounds, rows });
  }
  endMatch() {
    const aw = awards(this.members.filter((m) => m.p).map((m) => ({ id: m.id, name: m.name, score: m.score, stats: m.stats })));
    const sorted = [...this.members].sort((a, b) => b.score - a.score || b.wins - a.wins), solo = this.humans.length < 2;
    const rows: ResultRow[] = [], personal = new Map<Member, any>();
    sorted.forEach((m, i) => {
      const place = i + 1; let xp = 0, coins = 0, level = m.level, up = false;
      if (!m.bot) {
        // против одних ботов награда вдвое меньше
        const k = solo ? 0.5 : 1, st = m.stats;
        const r = this.db.award(m.uid, Math.round((25 + m.score * 3 + (place === 1 ? 40 : 0)) * k), Math.round((15 + m.score * 1.5 + aw.filter((a) => a.pid === m.id).length * 10) * k), {
          kos: st.kos, falls: st.falls, buttons: st.buttons, saves: st.saves, pickups: st.pickups, roundWins: st.roundWins, matches: 1, betrayals: st.betrayals, fives: st.fives, wins: place === 1 && m.score > 0 ? 1 : 0, trapKos: st.trapKos, selfTrap: st.selfTrap, flight: Math.round(st.flight),
        });
        xp = r.xp; coins = r.coins; level = m.level = r.level; up = r.up; personal.set(m, r);
      }
      rows.push({ pid: m.id, name: m.name, score: m.score, place, xp, coins, level, up });
    });
    this.db.run('INSERT INTO matches(mode,humans,bots,rounds,secs,at) VALUES(?,?,?,?,?,?)', this.mode, this.humans.length, this.members.length - this.humans.length, this.rounds, Math.round((Date.now() - this.matchT0) / 1000), Date.now());
    this.load('lobby'); this.round = 0;
    this.setPhase('results', T.results); this.sendMap();
    for (const m of this.humans) this.sendTo(m, { t: 'results', rows, aw, me: personal.get(m), mode: this.mode });
    this.quip('results');
  }

  step() {
    this.tick++;
    const s = this.sim;
    for (const p of s.players) if (p.bot && !p.out && !s.frozen && p.rag <= 0) s.mini.bot(s, p);
    s.tick(); tickThings(s);
    if (this.phase === 'play' || this.phase === 'lobby' || this.phase === 'results') this.eng.tick();
    if (this.phase === 'intro' && s.t > this.until) {
      s.frozen = false;
      for (const m of this.members) if (m.p) (m.p as any).koBase = m.stats.kos;
      this.setPhase('play', s.mini.dur); s.evs.push({ k: 'go' });
    } else if (this.phase === 'play') {
      if (this.over()) { if (!this.closing) { this.closing = true; this.endT = s.t + 1.2; } if (s.t > this.endT) this.endRound(); }
      else this.closing = false;
      for (const p of s.players) if (p.idleT > 9 && !p.out && !p.done && !p.bot) { p.idleT = -15; this.quip('idle', null, p); }
    } else if (this.phase === 'roundEnd' && s.t > this.until) { if (this.round >= this.rounds) this.endMatch(); else this.nextRound(); }
    else if (this.phase === 'results' && s.t > this.until) this.setPhase('lobby', 1e9);
    if (this.tick % SNAP_EVERY === 0) this.flush();
    if (this.tick % 60 === 0) {
      const now = Date.now();
      for (const m of this.humans) if (!m.ws && now - m.offAt > 60_000) this.kick(m);
      if (this.humans.some((m) => m.ws)) this.emptyAt = now;
    }
  }
  flush() {
    const s = this.sim;
    if (s.evs.length) { this.send({ t: 'ev', at: s.t, l: s.evs }); s.evs = []; }
    const body = s.body();
    for (const m of this.members) if (m.ws && m.p) this.raw(m, encSnap(s.t, s.own(m.p), body));
  }

  // ───────────── сообщения игроков ─────────────
  input(m: Member, d: DataView) {
    const l = decInputs(d), p = m.p; if (!l || !p) return;
    const last = p.queue.at(-1)?.seq ?? p.ack;
    for (const i of l) if (i.seq > last || p.ack === 0) p.queue.push(i);
    if (p.queue.length > 40) p.queue.splice(0, p.queue.length - 40);
  }
  msg(m: Member, o: any) {
    const s = this.sim, p = m.p, host = m.id === this.host, idle = this.phase === 'lobby' || this.phase === 'results';
    switch (o.t) {
      case 'cfg':
        if (!host) return;
        if (Object.hasOwn(MODES, o.mode)) this.mode = o.mode;
        if ([3, 5, 7, 10].includes(o.rounds)) this.rounds = o.rounds;
        if (typeof o.pub === 'boolean') this.pub = o.pub;
        if (Number.isInteger(o.bots) && o.bots >= 0 && o.bots < MAX_PLAYERS && idle) { this.bots = o.bots; this.syncBots(); }
        this.info(); break;
      case 'dev': if (process.env.MV_DEV === '1' && host) { if (Object.hasOwn(MINI, o.mini ?? '')) { this.forced = o.mini; this.phase = 'lobby'; this.start(); } if (o.event) this.eng.fire(o.event); } break; // только для автотестов
      case 'start': if (host) this.start(); break;
      case 'kick': { const x = this.members.find((q) => q.id === o.id); if (host && x && x !== m) { if (x.bot) this.bots = Math.max(0, this.bots - 1); if (x.ws) this.sendTo(x, { t: 'bye', why: 'kick' }); this.kick(x); } break; }
      case 'emote': if (EMOTES.includes(o.e) && p && !p.out) s.evs.push({ k: 'emote', id: m.id, e: o.e }); break;
      case 'soc': if (SOCIAL.includes(o.k) && p) s.social(p, o.k); break;
      case 'chat': {
        const x = String(o.m ?? '').replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e]/g, '').trim().slice(0, 140), now = Date.now();
        if (!x || now - m.lastChat < 700) return;
        m.lastChat = now; this.send({ t: 'chat', id: m.id, n: m.name, m: x }); break;
      }
      case 'rtc': { const x = this.members.find((q) => q.id === o.to); if (x?.ws && x !== m && JSON.stringify(o.d ?? null).length < 20_000) this.sendTo(x, { t: 'rtc', from: m.id, d: o.d }); break; }
      case 'voice': this.send({ t: 'voice', id: m.id, on: !!o.on }); break;
      case 'ghost': {
        // месть из загробного мира
        if (!p?.out || p.ghostCd > 0 || this.phase !== 'play') return;
        const v = s.players.find((q) => q.id === o.id && !q.out && !q.done); if (!v || !s.dynOk()) return;
        p.ghostCd = 9; const c = v.pos, r = Math.random();
        if (r < 0.4) dropAnvil(s, { x: c.x + v.vel.x * 0.6, y: c.y, z: c.z + v.vel.z * 0.6 }, p);
        else if (r < 0.75) dropBanana(s, c.x + v.vel.x * 0.5, c.y + 3, c.z + v.vel.z * 0.5, p);
        else { const b = s.ball(c.x, c.y + 8, c.z, 1.3, s.t + 10); b.owner = p; b.ownerT = s.t + 1; b.ownerCause = 'ball'; }
        s.evs.push({ k: 'ghost', by: m.id, to: v.id }); break;
      }
    }
  }
  /** Косметику можно менять прямо в комнате. */
  refresh(u: User) { const m = this.members.find((x) => x.uid === u.id); if (m) { m.name = u.name; m.char = charOf(u.char).id; m.hat = u.hat; m.face = u.face; if (m.p) m.p.name = u.name; this.info(); } }
  destroy() { this.sim.free(); }
}
