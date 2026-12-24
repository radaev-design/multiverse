// Авторитарная симуляция одного раунда. Всё, что важно для игры, решается здесь.
import RAPIER from '@dimforge/rapier3d-compat';
import { makeCharBody, newCharState, stepChar, type CharState, type MoveInput } from '../shared/movement.ts';
import { poseAt } from '../shared/motion.ts';
import { encBody, type OState, type Own, type PState } from '../shared/codec.ts';
import {
  BTN, CAP_H, CAP_R, DT, GROUP, HINT, ITEMS, PF, defaultMods,
  type EntDef, type ItemId, type Mods, type Q4, type Shape, type V3,
} from '../shared/types.ts';
import { ITEM_DEFS } from './items.ts';
import type { MiniDef } from './minis/index.ts';

export const R = RAPIER;
export type Vec = { x: number; y: number; z: number };

export interface Ent {
  id: number; def: EntDef; body: RAPIER.RigidBody | null; col: RAPIER.Collider | null;
  tag: string; // поведение: 'bonk', 'spring', 'crumble', 'barrel', ...
  data: any; owner: P | null; ownerT: number; ownerCause: string;
  pre: Vec; heldBy: P | null; awake: boolean; stream: boolean; life: number; gone: boolean;
}

export interface Stats {
  kos: number; falls: number; selfTrap: number; flight: number; betrayals: number; saves: number; buttons: number;
  trapKos: number; useful: number; chaos: number; deaths: string[]; roundWins: number; lastWinFalls: number; pickups: number; fives: number; toilet: number;
}
export const newStats = (): Stats => ({
  kos: 0, falls: 0, selfTrap: 0, flight: 0, betrayals: 0, saves: 0, buttons: 0, trapKos: 0, useful: 0, chaos: 0, deaths: [], roundWins: 0, lastWinFalls: 0, pickups: 0, fives: 0, toilet: 0,
});

/** Участник раунда. Живёт столько же, сколько Sim; stats передаются из комнаты и живут весь матч. */
export class P {
  body!: RAPIER.RigidBody; col!: RAPIER.Collider;
  st: CharState = newCharState();
  queue: MoveInput[] = [];
  inp: MoveInput = { seq: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, btn: 0 };
  ack = 0; prevBtn = 0;
  rag = 0; imm = 0; out = false; done = false; standT = 0;
  heldBy: P | null = null; struggle = 0;
  grab: { p?: P; e?: Ent; t: number } | null = null;
  item: ItemId | '' = ''; ammo = 0; itemCd = 0; punchCd = 0; dropT = 0; using = 0;
  stagger = 0; boost = 0; superT = 0; ride: Ent | null = null; inCannon = 0;
  hit: { by: P | null; cause: string; t: number } | null = null;
  pre: Vec = { x: 0, y: 0, z: 0 }; fly: Vec | null = null;
  cp = 0; pts = 0; hint = 0; ghostCd = 5; koT: number[] = []; fellT = -99;
  greet = new Map<number, number>(); offer: { to: number; k: string; t: number } | null = null;
  jumpFrom = -99; idleT = 0; bonkQ = 0;
  ai: any = {};
  id: number; name: string; bot: boolean; stats: Stats;
  constructor(id: number, name: string, bot: boolean, stats: Stats) { this.id = id; this.name = name; this.bot = bot; this.stats = stats; }
  get pos() { return this.body.translation(); }
  get vel() { return this.body.linvel(); }
  get fx() { return -Math.sin(this.inp.yaw); }
  get fz() { return -Math.cos(this.inp.yaw); }
  /** Может ли действовать сам. */
  get free() { return !this.out && this.rag <= 0 && this.standT <= 0 && !this.heldBy && !this.ride; }
}

export const rnd = (a = 1, b?: number) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const pick = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];
const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const MAX_DYN = 90;
/** Причины, у которых есть своя категория реплик. */
const BYCAUSE = ['boulder', 'anvil', 'banana', 'boot', 'fish', 'cart', 'cannon'], TRAPS = ['trap', 'bridge', 'gate'];

export class Sim {
  world: RAPIER.World;
  ents = new Map<number, Ent>();
  byCol = new Map<number, Ent>();
  pCol = new Map<number, P>();
  players: P[] = [];
  t = 0; tickN = 0;
  mods: Mods = defaultMods();
  evs: any[] = [];
  timers: { at: number; fn: () => void }[] = [];
  frozen = false; nextId = 1;
  killY = -14; spawnYaw = 0; theme = 'day';
  spawns: V3[] = [[0, 2, 0]];
  finishOrder: P[] = []; outOrder: P[] = [];
  mini: MiniDef; m: any = {}; // m — личное состояние мини-игры
  onQuip: (cat: string, a?: P | null, b?: P | null, n?: number) => void = () => {};
  onFinish: (p: P) => void = () => {};

  constructor(mini: MiniDef, players: P[]) {
    this.mini = mini;
    this.world = new RAPIER.World({ x: 0, y: this.mods.g[1], z: 0 });
    this.world.timestep = DT;
    mini.build(this, players.length);
    players.forEach((p, i) => this.addPlayer(p, i));
    this.world.step();
  }
  free() { this.world.free(); }

  // ───────────── мир ─────────────
  ent(k: string, s: Shape, d: V3, p: V3, o: Partial<EntDef> & { tag?: string; mass?: number; data?: any; group?: number; life?: number; lockRot?: boolean } = {}): Ent {
    const { tag, mass, data, group, life, lockRot, ...rest } = o;
    const def: EntDef = { id: this.nextId++, k, s, d, p: [...p], b: 'fixed', ...rest };
    if (def.m || def.sw) def.b = 'kin';
    let body: RAPIER.RigidBody | null = null, col: RAPIER.Collider | null = null;
    if (def.b !== 'none') {
      const bd = def.b === 'fixed' ? R.RigidBodyDesc.fixed() : def.b === 'kin' ? R.RigidBodyDesc.kinematicPositionBased() : R.RigidBodyDesc.dynamic();
      bd.setTranslation(...def.p);
      if (def.q) bd.setRotation({ x: def.q[0], y: def.q[1], z: def.q[2], w: def.q[3] });
      if (def.b === 'dyn') bd.setCcdEnabled(true).setLinearDamping(0.15).setAngularDamping(0.4);
      if (lockRot) bd.enabledRotations(false, true, false);
      body = this.world.createRigidBody(bd);
      const cd = s === 'box' ? R.ColliderDesc.cuboid(...d) : s === 'ball' ? R.ColliderDesc.ball(d[0]) : R.ColliderDesc.cylinder(d[1], d[0]);
      cd.setFriction(def.f ?? 0.7).setRestitution(def.r ?? 0.1).setCollisionGroups(group ?? (def.b === 'dyn' ? GROUP.DYN : GROUP.WORLD));
      if (def.r) cd.setRestitutionCombineRule(R.CoefficientCombineRule.Max);
      if (def.b === 'dyn') cd.setMass(mass ?? 8);
      col = this.world.createCollider(cd, body);
    }
    const e: Ent = {
      id: def.id, def, body, col, tag: tag ?? '', data: data ?? {}, owner: null, ownerT: -99, ownerCause: '', pre: { x: 0, y: 0, z: 0 },
      heldBy: null, awake: true, stream: def.b === 'dyn' || (def.b === 'kin' && !def.m && !def.sw), life: life ?? Infinity, gone: false,
    };
    this.ents.set(e.id, e);
    if (col) this.byCol.set(col.handle, e);
    if (this.tickN > 0) this.evs.push({ k: 'add', d: this.defNow(e) });
    return e;
  }
  box(k: string, x: number, y: number, z: number, hx: number, hy: number, hz: number, o: Parameters<Sim['ent']>[4] = {}) { return this.ent(k, 'box', [hx, hy, hz], [x, y, z], o); }

  /** Описание с текущей позой — для тех, кто подключился посреди раунда. */
  defNow(e: Ent): EntDef {
    if (!e.stream || !e.body) return e.def;
    const p = e.body.translation(), q = e.body.rotation();
    return { ...e.def, p: [p.x, p.y, p.z], q: [q.x, q.y, q.z, q.w] };
  }
  remove(e: Ent, why = '') {
    if (e.gone) return;
    e.gone = true;
    if (e.heldBy) this.release(e.heldBy);
    for (const p of this.players) if (p.ride === e) this.unride(p);
    this.ents.delete(e.id);
    if (e.col) this.byCol.delete(e.col.handle);
    if (e.body) this.world.removeRigidBody(e.body);
    this.evs.push({ k: 'rm', id: e.id, why });
  }
  after(s: number, fn: () => void) { this.timers.push({ at: this.t + s, fn }); }
  fx(f: string, p: Vec, a?: any) { this.evs.push({ k: 'fx', f, p: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)], a }); }
  toggle(e: Ent, on: boolean) {
    const sw = e.def.sw!;
    if (sw.on === on) return;
    sw.on = on; sw.at = this.t;
    this.evs.push({ k: 'sw', id: e.id, on, at: this.t });
  }
  setMods(m: Partial<Mods>) {
    Object.assign(this.mods, m);
    this.world.gravity = { x: this.mods.g[0], y: this.mods.g[1], z: this.mods.g[2] };
    for (const e of this.ents.values()) if (e.def.b === 'dyn') e.body!.wakeUp();
    this.evs.push({ k: 'mods', m: { ...this.mods } });
  }
  dynCount() { let n = 0; for (const e of this.ents.values()) if (e.def.b === 'dyn') n++; return n; }

  // ───────────── готовые предметы ─────────────
  dynOk() { return this.dynCount() < MAX_DYN; }
  crate(x: number, y: number, z: number) { return this.ent('crate', 'box', [0.55, 0.55, 0.55], [x, y, z], { b: 'dyn', mass: 6, tag: 'crate', c: 0xc98f4a }); }
  barrel(x: number, y: number, z: number) { return this.ent('barrel', 'cyl', [0.48, 0.62, 0], [x, y, z], { b: 'dyn', mass: 9, tag: 'barrel', c: 0xd8342a, f: 0.5 }); }
  ball(x: number, y: number, z: number, r = 0.9, life?: number) { return this.ent('ball', 'ball', [r, 0, 0], [x, y, z], { b: 'dyn', mass: 3 + r * 4, tag: 'ball', r: 0.92, f: 0.4, c: pick([0xf2c230, 0xe8482e, 0x2fa8a0, 0x5b6fd8]), life }); }
  cart(x: number, y: number, z: number) { return this.ent('cart', 'box', [0.6, 0.5, 0.95], [x, y, z], { b: 'dyn', mass: 14, tag: 'cart', f: 0.05, lockRot: true, c: 0xaeb8bd }); }
  toilet(x: number, y: number, z: number, fake: boolean) { return this.ent('toilet', 'box', [0.42, 0.5, 0.5], [x, y, z], { b: 'dyn', mass: 6, tag: 'toilet', c: 0xffc22e, data: { fake, held: 0 } }); }
  pickup(it: ItemId, x: number, y: number, z: number, life = 28, ammo = ITEM_DEFS[it].ammo) {
    return this.ent('item:' + it, 'box', [0.35, 0.3, 0.35], [x, y, z], { b: 'dyn', mass: 1, tag: 'pickup', group: GROUP.PICKUP, life: this.t + life, data: { it, ammo } });
  }
  spring(x: number, y: number, z: number, power = 17, dir: [number, number] = [0, 0], r = 1) { return this.ent('spring', 'cyl', [r, 0.15, 0], [x, y, z], { tag: 'spring', data: { power, dir }, c: 0x2fc4b2 }); }
  button(x: number, y: number, z: number, label: [string, string], act: (p: P) => void, cd = 4) {
    return this.ent('button', 'cyl', [0.55, 0.45, 0], [x, y + 0.45, z], { tag: 'button', c: 0xe8281e, label, data: { act, cd, next: 0 } });
  }
  cannon(x: number, y: number, z: number, vel: V3, yaw = 0) {
    return this.ent('cannon', 'box', [0.8, 0.8, 1.1], [x, y + 0.8, z], { tag: 'cannon', q: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], c: 0x3d4148, data: { vel }, label: ['Доставка', 'Delivery'] });
  }

  // ───────────── игроки ─────────────
  addPlayer(p: P, i: number) {
    const s = this.spawns[i % this.spawns.length];
    const { body, col } = makeCharBody(R, this.world, s[0] + rnd(-0.2, 0.2), s[1] + 1, s[2] + rnd(-0.2, 0.2));
    p.body = body; p.col = col; p.inp = { ...p.inp, mx: 0, mz: 0, yaw: this.spawnYaw, btn: 0 };
    if (this.mini.rank !== 'finish' && this.mini.id !== 'lobby') p.inp.yaw = Math.atan2(s[0], s[2]); // лицом к арене
    this.pCol.set(col.handle, p);
    this.players.push(p);
  }
  removePlayer(p: P) {
    this.release(p); if (p.heldBy) this.release(p.heldBy); this.unride(p);
    for (const e of this.ents.values()) if (e.owner === p) e.owner = null;
    for (const o of this.players) if (o.hit?.by === p) o.hit.by = null;
    this.pCol.delete(p.col.handle);
    this.world.removeRigidBody(p.body);
    this.players = this.players.filter((x) => x !== p);
    this.finishOrder = this.finishOrder.filter((x) => x !== p);
    this.outOrder = this.outOrder.filter((x) => x !== p);
  }
  alive() { return this.players.filter((p) => !p.out); }
  near(pos: Vec, r: number, not?: P) { return this.players.filter((p) => p !== not && !p.out && dist(p.pos, pos) < r); }

  teleport(p: P, x: number, y: number, z: number) {
    this.release(p); if (p.heldBy) this.release(p.heldBy); this.unride(p);
    this.standUp(p, false);
    p.body.setTranslation({ x, y, z }, true); p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  }
  respawn(p: P) {
    const s = this.m.cps?.[p.cp] ?? pick(this.spawns);
    this.teleport(p, s[0] + rnd(-1.6, 1.6), s[1] + 2, s[2] + rnd(-1, 1));
    p.imm = 1.5; p.hit = null; p.fly = null;
    this.fx('poof', p.pos);
  }
  knock(p: P, v: Vec, dur: number, cause: string, by: P | null, force = false) {
    if (p.out || p.done) return;
    if (p.imm > 0 && !force) return;
    if (p.ride) this.unride(p);
    this.mark(p, by, cause);
    const cur = p.vel;
    p.body.setLinvel({ x: cur.x * 0.4 + v.x, y: Math.max(cur.y * 0.4, 0) + v.y, z: cur.z * 0.4 + v.z }, true);
    if (by && by !== p) { by.stats.chaos++; }
    if (dur > 0) this.ragdoll(p, dur);
    else if (p.heldBy === null) p.st.dive = Math.max(p.st.dive, 0.18); // короткая потеря контроля
  }
  mark(p: P, by: P | null, cause: string) {
    // чужой след не затирается безымянной причиной сразу
    if (!by && p.hit?.by && this.t - p.hit.t < 2.5) { p.hit.cause = cause; return; }
    p.hit = { by, cause, t: this.t };
  }
  ragdoll(p: P, dur: number) {
    if (p.rag <= 0) {
      p.body.lockRotations(false, true); p.col.setFriction(0.6); p.col.setFrictionCombineRule(R.CoefficientCombineRule.Average);
      p.body.setAngvel({ x: rnd(-7, 7), y: rnd(-3, 3), z: rnd(-7, 7) }, true);
      p.fly = { ...p.pos };
      this.release(p);
      if (p.item && Math.random() < 0.35) this.dropItem(p);
    }
    p.rag = Math.max(p.rag, dur); p.st.dive = 0;
  }
  standUp(p: P, natural = true) {
    if (p.rag <= 0 && p.standT <= 0 && natural) return;
    p.rag = 0; p.standT = 0;
    const yaw = p.inp.yaw;
    p.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
    p.body.setAngvel({ x: 0, y: 0, z: 0 }, true); p.body.lockRotations(true, true);
    p.col.setFriction(0); p.col.setFrictionCombineRule(R.CoefficientCombineRule.Min);
    if (natural) { const t = p.pos; p.body.setTranslation({ x: t.x, y: t.y + 0.36, z: t.z }, true); p.imm = 0.7; }
    this.endFlight(p);
  }
  endFlight(p: P) {
    if (!p.fly) return;
    const d = Math.hypot(p.pos.x - p.fly.x, p.pos.z - p.fly.z);
    p.fly = null;
    if (d > p.stats.flight) p.stats.flight = d;
    if (d > 14) this.onQuip('flight', null, p, Math.round(d));
  }
  eliminate(p: P, cause: string) {
    if (p.out || p.done) return;
    this.release(p); if (p.heldBy) this.release(p.heldBy); this.unride(p); this.endFlight(p);
    p.stats.deaths.push(cause);
    p.out = true; p.ghostCd = 6; p.item = '';
    this.outOrder.push(p);
    p.body.setEnabled(false);
    this.evs.push({ k: 'out', id: p.id, cause });
  }
  finish(p: P) {
    if (p.done || p.out) return;
    this.release(p); this.standUp(p, false);
    p.done = true; p.stats.useful++;
    this.finishOrder.push(p);
    this.fx('confetti', p.pos);
    this.onFinish(p);
  }
  /** Падение за край или мгновенная смерть. Здесь решается, кто виноват и что скажет Инспектор. */
  fall(p: P, direct?: string) {
    if (p.out) return;
    const recent = p.hit && this.t - p.hit.t < 6 ? p.hit : null;
    const by = recent?.by && recent.by !== p ? recent.by : null;
    // кого закрыли воротами, того добил шар, но виноваты ворота
    const cause = by && TRAPS.includes(recent!.cause) ? recent!.cause : direct ?? recent?.cause ?? 'fall';
    p.stats.falls++; p.fellT = this.t;
    if (p.done) { this.respawn(p); return; }
    if (by) {
      by.stats.kos++; by.stats.chaos += 2; by.stats.useful++;
      by.koT = by.koT.filter((x) => this.t - x < 2.5); by.koT.push(this.t);
      const greeted = (this.t - (p.greet.get(by.id) ?? -99)) < 25;
      const mutual = by.hit?.by === p && this.t - by.fellT < 2.5;
      if (TRAPS.includes(cause)) by.stats.trapKos++;
      if (greeted || by.done) { by.stats.betrayals++; p.greet.delete(by.id); }
      if (mutual) this.onQuip('mutual', by, p);
      else if (by.koT.length > 1) this.onQuip('multi', by, p, by.koT.length);
      else if (greeted || by.done) this.onQuip('betray', by, p);
      else if (TRAPS.includes(cause)) this.onQuip(cause, by, p);
      else if (cause === 'boom') this.onQuip('boom', by, p);
      else this.onQuip(BYCAUSE.includes(cause) ? cause : 'pushed', by, p);
    } else if (recent?.by === p) {
      p.stats.selfTrap++;
      this.onQuip(cause === 'boom' ? 'selfboom' : 'selftrap', null, p);
    } else if (cause === 'fake') this.onQuip('fake', null, p);
    else if (BYCAUSE.includes(cause)) this.onQuip(cause, null, p);
    else if (cause === 'bonk') this.onQuip('bonk', null, p);
    else this.onQuip(this.t - p.jumpFrom < 2.2 ? 'jump' : 'fall', null, p);
    this.evs.push({ k: 'ko', a: by?.id ?? 0, b: p.id, c: cause });
    this.endFlight(p);
    if (this.mini.lethal) this.eliminate(p, cause); else { p.stats.deaths.push(cause); this.respawn(p); }
  }
  explode(at: Vec, radius: number, power: number, by: P | null, cause = 'boom') {
    this.fx('boom', at, radius);
    for (const p of this.players) {
      if (p.out) continue;
      const d = dist(p.pos, at);
      if (d > radius) continue;
      const k = 1 - (d / radius) * 0.65, dx = p.pos.x - at.x, dz = p.pos.z - at.z, h = Math.hypot(dx, dz) || 1;
      this.knock(p, { x: (dx / h) * power * k, y: power * k * 0.75 + 2, z: (dz / h) * power * k }, 1.5, cause, by);
    }
    for (const e of [...this.ents.values()]) {
      if (e.gone || !e.body) continue;
      const c = e.body.translation(), d = dist(c, at);
      if (d > radius || d < 0.01) continue;
      if (e.tag === 'barrel') { e.owner ??= by; this.after(0.12 + rnd(0.15), () => this.blowBarrel(e, by)); continue; }
      if (e.tag === 'crumble') { this.crumble(e, 0.1); continue; }
      if (e.tag === 'crate' && d < radius * 0.7) { this.breakCrate(e); continue; }
      if (e.def.b === 'dyn' && !e.heldBy && e.tag !== 'boulder') {
        const k = (1 - d / radius) * power;
        e.body.setLinvel({ x: ((c.x - at.x) / d) * k, y: k * 0.7 + 2, z: ((c.z - at.z) / d) * k }, true);
        if (by) { e.owner = by; e.ownerT = this.t; }
      }
    }
  }
  blowBarrel(e: Ent, by: P | null) {
    if (e.gone) return;
    const at = { ...e.body!.translation() };
    this.remove(e);
    if (by) by.stats.chaos++;
    this.explode(at, 5.5, 14, by);
  }
  breakCrate(e: Ent) {
    if (e.gone) return;
    const c = { ...e.body!.translation() };
    this.remove(e); this.fx('crate', c);
    if (Math.random() < 0.45) this.pickup(pick(ITEMS), c.x, c.y + 0.3, c.z);
  }
  crumble(e: Ent, delay: number) {
    if (e.data.falling) return;
    e.data.falling = true;
    this.evs.push({ k: 'shake', id: e.id, d: delay });
    this.after(delay, () => {
      if (e.gone) return;
      if (e.data.back) {
        e.col!.setEnabled(false); this.evs.push({ k: 'drop', id: e.id });
        this.after(e.data.back, () => { if (e.gone) return; e.col!.setEnabled(true); e.data.falling = false; this.evs.push({ k: 'back', id: e.id }); });
      } else { this.evs.push({ k: 'drop', id: e.id }); this.remove(e, 'drop'); }
    });
  }

  // ───────────── захват ─────────────
  release(p: P) {
    const g = p.grab; if (!g) return;
    p.grab = null;
    if (g.p) { g.p.heldBy = null; g.p.imm = Math.max(g.p.imm, 0.2); }
    if (g.e) { g.e.heldBy = null; if (!g.e.gone) g.e.col!.setCollisionGroups(GROUP.DYN); }
  }
  tryGrab(p: P) {
    const f = this.front(p, 1.0);
    const o = this.near(f, 1.35, p).filter((q) => !q.heldBy && !q.ride && !q.done && q.imm <= 0 && p.heldBy !== q)
      .sort((a, b) => dist(a.pos, f) - dist(b.pos, f))[0];
    let best: Ent | null = null, bd = 1.8;
    for (const e of this.ents.values()) {
      if (e.def.b !== 'dyn' || e.heldBy || !['crate', 'barrel', 'ball', 'toilet', 'sticky'].includes(e.tag)) continue;
      const d = dist(e.body!.translation(), f) - (e.def.s === 'ball' ? e.def.d[0] : 0.4);
      if (d < bd && !(e.def.s === 'ball' && e.def.d[0] > 1.3)) { best = e; bd = d; }
    }
    // унитаз важнее дружбы
    if (best && (best.tag === 'toilet' || !o)) {
      p.grab = { e: best, t: 0 }; best.heldBy = p; best.owner = p; best.ownerT = this.t; best.col!.setCollisionGroups(GROUP.HELD);
      this.fx('grab', f); p.stats.useful++;
    } else if (o) {
      this.release(o);
      p.grab = { p: o, t: 0 }; o.heldBy = p; o.struggle = 0; o.st.dive = 0;
      this.mark(o, p, 'push'); this.fx('grab', f);
    }
  }
  front(p: P, d: number, up = 0): Vec { const c = p.pos; return { x: c.x + p.fx * d, y: c.y + up, z: c.z + p.fz * d }; }
  stepGrab(p: P, pressed: number) {
    const g = p.grab!; g.t += DT;
    const strong = p.superT > 0 ? 1.7 : 1;
    if (pressed & BTN.USE) {
      this.release(p); p.punchCd = 0.5;
      const up = 5 + Math.max(0, p.inp.pitch) * 7;
      if (g.p) { g.p.imm = 0; this.knock(g.p, { x: p.fx * 12 * strong, y: up + 1.5, z: p.fz * 12 * strong }, 1.3, 'push', p, true); }
      if (g.e && !g.e.gone) {
        const v = p.vel, s = (g.e.tag === 'toilet' ? 9 : 15) * strong;
        g.e.body!.setLinvel({ x: v.x * 0.5 + p.fx * s, y: up, z: v.z * 0.5 + p.fz * s }, true);
        g.e.owner = p; g.e.ownerT = this.t; g.e.ownerCause = g.e.tag;
        g.e.data.armed = true;
      }
      this.fx('throw', p.pos);
      return;
    }
    const heavy = g.p ? 1.1 : 1.25;
    const h = this.front(p, heavy + (g.e?.def.s === 'ball' ? g.e.def.d[0] * 0.8 : 0), g.p ? 0.55 : 0.6);
    const b = g.p ? g.p.body : g.e!.body!;
    const c = b.translation(), dx = h.x - c.x, dy = h.y - c.y, dz = h.z - c.z, d = Math.hypot(dx, dy, dz);
    if (d > 3 || (g.p && (g.p.out || g.t > 5))) { this.release(p); return; }
    const k = Math.min(16, d * 16) / (d || 1), v = p.vel;
    b.setLinvel({ x: v.x + dx * k, y: v.y + dy * k, z: v.z + dz * k }, true);
    if (g.e) b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    if (g.p) { this.mark(g.p, p, 'push'); if (g.p.struggle >= 6) { const o = g.p; this.release(p); this.knock(p, { x: -p.fx * 6, y: 4, z: -p.fz * 6 }, 0.7, 'push', o); o.imm = 0.8; } }
  }

  // ───────────── тележка ─────────────
  unride(p: P, crash = false) {
    const c = p.ride; if (!c) return;
    p.ride = null; c.data.rider = null; p.col.setSensor(false);
    const t = p.pos; p.body.setTranslation({ x: t.x, y: t.y + 0.5, z: t.z }, true);
    if (crash) { const v = c.pre; p.imm = 0; this.knock(p, { x: v.x * 0.9, y: 8, z: v.z * 0.9 }, 1.4, 'cart', c.data.prankster ?? null, true); }
  }
  stepRide(p: P, pressed: number) {
    const c = p.ride!, b = c.body!;
    if (pressed & (BTN.INTERACT | BTN.JUMP)) { this.unride(p); return; }
    const q = b.rotation(), yaw = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z));
    // руль есть, но он с характером
    const wish = Math.hypot(p.inp.mx, p.inp.mz) > 0.2 ? Math.atan2(-p.inp.mx, -p.inp.mz) : yaw;
    let da = wish - yaw; da = Math.atan2(Math.sin(da), Math.cos(da));
    b.setAngvel({ x: 0, y: Math.max(-1.7, Math.min(1.7, da * 2)) + Math.sin(this.t * 5 + c.id) * 0.9, z: 0 }, true);
    const v = b.linvel(), fx = -Math.sin(yaw), fz = -Math.cos(yaw), sp = Math.min(14, Math.hypot(v.x, v.z) + 9 * DT);
    b.setLinvel({ x: v.x * 0.9 + fx * sp * 0.1, y: v.y, z: v.z * 0.9 + fz * sp * 0.1 }, true);
    c.owner = p; c.ownerT = this.t; c.ownerCause = 'cart';
    const t = b.translation();
    p.body.setTranslation({ x: t.x, y: t.y + 1.15, z: t.z }, true); p.body.setLinvel(b.linvel(), true);
  }

  // ───────────── контекстное действие ─────────────
  interact(p: P, dry: boolean): number {
    const c = p.pos;
    const down = this.near(c, 2.3, p).find((q) => q.rag > 0.15 || q.standT > 0);
    if (down) {
      if (!dry) {
        down.rag = 0.01; down.standT = 0; down.greet.set(p.id, this.t); down.body.setLinvel({ x: 0, y: 2, z: 0 }, true);
        p.stats.saves++; p.stats.useful++; this.fx('heart', down.pos); this.onQuip('save', p, down);
      }
      return HINT.HELP;
    }
    let best: Ent | null = null, bd = 2.4;
    for (const e of this.ents.values()) {
      if (e.tag !== 'button' && e.tag !== 'cart' && e.tag !== 'cannon') continue;
      if (e.tag === 'cart' && e.data.rider) continue;
      const d = dist(e.body!.translation(), c);
      if (d < bd) { best = e; bd = d; }
    }
    if (best) {
      if (!dry) {
        if (best.tag === 'button') this.press(best, p);
        else if (best.tag === 'cart') { p.ride = best; best.data.rider = p; best.data.t0 = this.t; this.release(p); p.col.setSensor(true); this.fx('cart', c); }
        else {
          const v = best.data.vel as V3, t = best.body!.translation();
          p.body.setTranslation({ x: t.x + Math.sign(v[0]) * (Math.abs(v[0]) > 2 ? 1.4 : 0), y: t.y + 1.7, z: t.z + Math.sign(v[2]) * (Math.abs(v[2]) > 2 ? 1.4 : 0) }, true);
          p.body.setLinvel({ x: 0, y: 0, z: 0 }, true); p.imm = 0;
          this.knock(p, { x: v[0] + rnd(-1, 1), y: v[1], z: v[2] * rnd(0.95, 1.06) }, 1.2, 'cannon', null, true);
          this.fx('cannon', t);
        }
      }
      return best.tag === 'button' ? HINT.BUTTON : best.tag === 'cart' ? HINT.CART : HINT.CANNON;
    }
    const pal = this.near(c, 2.1, p).find((q) => q.free);
    if (pal) { if (!dry) this.social(p, 'five'); return HINT.FIVE; }
    return HINT.NONE;
  }
  press(e: Ent, p: P) {
    if (this.t < e.data.next) return;
    e.data.next = this.t + e.data.cd;
    p.stats.buttons++; p.stats.useful++; p.stats.chaos++;
    this.evs.push({ k: 'press', id: e.id, cd: e.data.cd, by: p.id });
    e.data.act(p);
  }
  /** Открыть набор люков/мостов/ворот на время. Виноват тот, кто нажал. */
  sabotage(list: Ent[], by: P | null, secs: number, on = true, cause = 'trap') {
    for (const e of list) {
      if (e.gone) continue;
      if (by) for (const p of this.players) {
        const c = p.pos, d = e.def;
        if (!p.out && Math.abs(c.x - d.p[0]) < d.d[0] + 0.4 && Math.abs(c.z - d.p[2]) < d.d[2] + 0.4 && c.y > d.p[1] - 1 && c.y < d.p[1] + 4) this.mark(p, by, cause);
      }
      this.toggle(e, on);
      const stamp = (e.data.stamp = (e.data.stamp ?? 0) + 1);
      e.data.lastBy = by; e.data.lastT = this.t;
      this.after(secs, () => { if (!e.gone && e.data.stamp === stamp) this.toggle(e, !on); });
    }
  }

  /** Дружеские взаимодействия. Взаимные жесты дают маленький бафф, односторонние — конфуз. */
  social(p: P, k: string) {
    if (!p.free || this.frozen || p.punchCd > 0) return;
    const f = this.front(p, 0.9);
    const o = this.near(f, 1.7, p).filter((q) => !q.done && !q.heldBy && q.rag <= 0).sort((a, b) => dist(a.pos, f) - dist(b.pos, f))[0];
    p.punchCd = 0.5;
    this.evs.push({ k: 'soc', id: p.id, s: k, to: o?.id ?? 0 });
    if (!o) return;
    if (k === 'kick') { this.knock(o, { x: p.fx * 9, y: 5, z: p.fz * 9 }, 0.8, 'kick', p); this.fx('hit', o.pos, 1.2); return; }
    if (k === 'boost') { o.imm = 0; this.knock(o, { x: p.fx * 2.5, y: 14, z: p.fz * 2.5 }, 0, 'push', p, true); this.fx('throw', o.pos); return; }
    if (k === 'hug') {
      // обнимашки без спроса — это захват на секунду
      const v = o.vel; o.body.setLinvel({ x: v.x * 0.2, y: v.y, z: v.z * 0.2 }, true); this.fx('heart', o.pos);
    }
    if (o.offer && o.offer.to === p.id && o.offer.k === k && this.t - o.offer.t < 2.5) {
      o.offer = p.offer = null;
      for (const q of [p, o]) { q.boost = 4; q.stats.fives++; }
      p.greet.set(o.id, this.t); o.greet.set(p.id, this.t);
      this.fx('five', { x: (p.pos.x + o.pos.x) / 2, y: p.pos.y + 0.6, z: (p.pos.z + o.pos.z) / 2 });
    } else {
      p.offer = { to: o.id, k, t: this.t };
      o.greet.set(p.id, this.t); // доверился — значит, можно предать
      if (o.bot && Math.random() < 0.7) this.after(0.5, () => { if (!o.out && this.players.includes(p)) this.social(o, k); });
    }
  }

  punch(p: P) {
    p.punchCd = 0.42; p.using = 0.25;
    this.evs.push({ k: 'punch', id: p.id });
    const f = this.front(p, 1.05), s = p.superT > 0 ? 2.1 : 1;
    let any = false;
    for (const q of this.near(f, 1.15, p)) {
      if (q === p.heldBy) { this.release(q); continue; }
      any = true; q.stagger += 1;
      const down = q.stagger >= 2.4 || s > 1 || q.st.dive > 0;
      this.knock(q, { x: p.fx * (down ? 9 : 7.5) * s, y: (down ? 5 : 3) * s, z: p.fz * (down ? 9 : 7.5) * s }, down ? 1.1 : 0, 'push', p);
      if (down) q.stagger = 0;
      this.fx('hit', q.pos, down ? 1.3 : 0.8);
    }
    this.shoveObjects(p, f, 1.3, 9 * s);
    if (any) p.stats.useful++;
  }
  shoveObjects(p: P, f: Vec, r: number, pow: number) {
    for (const e of [...this.ents.values()]) {
      if (e.gone || !e.body) continue;
      const c = e.body.translation();
      if (dist(c, f) > r + (e.def.s === 'ball' ? e.def.d[0] : 0.4)) continue;
      if (e.tag === 'button') this.press(e, p);
      else if (e.tag === 'crate' && pow > 12) { this.breakCrate(e); }
      else if (e.tag === 'barrel' && pow > 12) { this.blowBarrel(e, p); }
      else if (e.def.b === 'dyn' && !e.heldBy && e.tag !== 'pickup' && e.tag !== 'boulder') {
        const v = e.body.linvel();
        e.body.setLinvel({ x: v.x + p.fx * pow, y: v.y + 3.5, z: v.z + p.fz * pow }, true);
        e.owner = p; e.ownerT = this.t; e.ownerCause = e.tag;
        if (e.tag === 'cart') e.data.prankster = p;
      }
    }
  }
  dropItem(p: P) {
    if (!p.item) return;
    const f = this.front(p, 0.8, 0.5);
    const e = this.pickup(p.item, f.x, f.y, f.z, 20, p.ammo);
    e.body!.setLinvel({ x: p.fx * 5, y: 4, z: p.fz * 5 }, true);
    p.item = ''; p.dropT = 0.9;
  }

  // ───────────── такт ─────────────
  tick() {
    this.t += DT; this.tickN++;
    if (this.timers.length) {
      const due = this.timers.filter((x) => x.at <= this.t);
      if (due.length) { this.timers = this.timers.filter((x) => x.at > this.t); for (const d of due) d.fn(); }
    }
    const tp: V3 = [0, 0, 0];
    for (const e of this.ents.values()) {
      if (e.def.m || e.def.sw) {
        const q = poseAt(e.def, this.t, tp);
        e.body!.setNextKinematicTranslation({ x: tp[0], y: tp[1], z: tp[2] });
        if (e.def.m && e.def.m.t !== 'sine') e.body!.setNextKinematicRotation({ x: q[0], y: q[1], z: q[2], w: q[3] });
      }
      if (e.life < this.t) this.remove(e, 'poof');
    }
    for (const p of this.players) this.control(p);
    this.mini.tick?.(this);
    for (const e of this.ents.values()) if (e.def.b === 'dyn') { const v = e.body!.linvel(); e.pre.x = v.x; e.pre.y = v.y; e.pre.z = v.z; }
    for (const p of this.players) if (!p.out) { const v = p.vel; p.pre = { x: v.x, y: v.y, z: v.z }; }
    this.world.step();
    for (const p of [...this.players]) if (!p.out) this.postPlayer(p);
    for (const e of [...this.ents.values()]) if (e.def.b === 'dyn' && !e.gone) this.postDyn(e);
  }

  consume(p: P) {
    if (p.queue.length > 8) p.queue.splice(0, p.queue.length - 4); // клиент отстал — выбрасываем хвост
    const n = p.queue.shift();
    if (n) { p.inp = n; p.ack = n.seq; }
  }

  control(p: P) {
    if (!p.bot) this.consume(p);
    const inp = p.inp, pressed = inp.btn & ~p.prevBtn;
    p.prevBtn = inp.btn;
    for (const k of ['imm', 'itemCd', 'punchCd', 'dropT', 'using', 'boost', 'superT'] as const) if (p[k] > 0) p[k] -= DT;
    p.stagger = Math.max(0, p.stagger - DT * 0.35);
    if (p.out) { p.ghostCd = Math.max(0, p.ghostCd - DT); return; }

    if (p.rag > 0) {
      p.rag -= DT;
      if (p.rag <= 0) p.standT = 1.6;
      return;
    }
    if (p.standT > 0) {
      p.standT -= DT;
      const v = p.vel;
      if (Math.hypot(v.x, v.y, v.z) < 3.5 || p.standT <= 0) { p.standT = 0.0001; this.standUp(p); }
      return;
    }
    if (p.heldBy) { if (pressed & (BTN.JUMP | BTN.USE | BTN.GRAB)) p.struggle++; if (p.bot && Math.random() < 0.03) p.struggle++; return; }
    if (p.ride) { this.stepRide(p, pressed); return; }

    const eff = this.frozen ? { ...inp, mx: 0, mz: 0, btn: 0 } : inp;
    const r = stepChar(R, this.world, p.body, p.st, eff, this.mods, this.speedOf(p));
    if (r.jumped) p.jumpFrom = this.t;
    if (r.jumped || r.dived) this.evs.push({ k: r.dived ? 'dive' : 'jump', id: p.id });
    if (this.frozen) return;

    const moving = Math.hypot(inp.mx, inp.mz) > 0.1 || inp.btn;
    p.idleT = moving ? 0 : p.idleT + DT;
    // подкат сносит тех, кто на пути
    if (p.st.dive > 0.05 && r.dived === false) {
      for (const q of this.near(this.front(p, 0.5, -0.2), 1.0, p)) {
        if (q.imm > 0 || q.rag > 0 || q.heldBy === p) continue;
        const v = p.vel; this.knock(q, { x: v.x * 0.8, y: 5, z: v.z * 0.8 }, 1.1, 'push', p); this.fx('hit', q.pos, 1.2);
        p.st.dive = 0; p.imm = 0; p.stats.useful++;
      }
    }
    if (p.grab) { if (!(inp.btn & BTN.GRAB)) this.release(p); else this.stepGrab(p, pressed); }
    else if (pressed & BTN.GRAB && p.dropT <= 0) this.tryGrab(p);
    if (!p.grab) {
      if (p.item) {
        const def = ITEM_DEFS[p.item];
        if (def.hold) {
          if (inp.btn & BTN.USE) { p.ammo -= DT * def.hold; p.using = 0.12; def.use(this, p); if (p.ammo <= 0) this.spent(p); }
        } else if (pressed & BTN.USE && p.itemCd <= 0) {
          p.itemCd = def.cd; p.using = 0.3; def.use(this, p); p.stats.useful++; p.stats.chaos++;
          if (--p.ammo <= 0) this.spent(p);
        }
      } else if (pressed & BTN.USE && p.punchCd <= 0) this.punch(p);
    }
    if (pressed & BTN.DROP) this.dropItem(p);
    if (pressed & BTN.INTERACT) this.interact(p, false);
    if ((this.tickN + p.id) % 6 === 0 && !p.bot) p.hint = this.interact(p, true);
  }
  spent(p: P) { p.item = ''; p.ammo = 0; this.fx('spent', p.pos); }
  speedOf(p: P) {
    let s = this.frozen ? 0 : 1;
    if (p.boost > 0) s *= 1.3;
    if (p.superT > 0) s *= 1.15;
    if (p.grab) s *= p.grab.p ? 0.62 : p.grab.e!.tag === 'toilet' ? 0.8 : 0.85;
    return s;
  }

  postPlayer(p: P) {
    const c = p.pos, v = p.vel;
    if (c.y < this.killY || !Number.isFinite(c.y) || Math.abs(c.x) > 400 || Math.abs(c.z) > 400) { this.fall(p); return; }
    if (p.done || p.ride) return;
    // опора: пружины, хрупкие плиты
    if (p.st.gh >= 0) {
      const e = this.byCol.get(p.st.gh);
      if (e && !this.frozen) {
        if (e.tag === 'crumble') this.crumble(e, e.data.delay ?? 0.5);
        if (e.tag === 'button' && v.y < -3) this.press(e, p);
      }
    }
    // контакты
    let other: Ent | P | null = null, best = -1;
    this.world.contactPairsWith(p.col, (oc) => {
      const e = this.byCol.get(oc.handle), q = e ? null : this.pCol.get(oc.handle);
      if (e?.tag === 'spring' && c.y > e.def.p[1] && p.pre.y < 8 && Math.hypot(c.x - e.def.p[0], c.z - e.def.p[2]) < e.def.d[0] + 0.3) {
        const { power, dir } = e.data;
        p.body.setLinvel({ x: v.x + dir[0], y: power, z: v.z + dir[1] }, true); p.pre = { x: v.x, y: power, z: v.z };
        this.evs.push({ k: 'boing', id: e.id }); other = null; best = 99; return;
      }
      if (e?.tag === 'soft') { this.fx('crate', e.body!.translation()); this.after(0, () => this.remove(e)); return; }
      const w = e ? (e.tag === 'boulder' || e.tag === 'boot' ? 50 : e.tag === 'bonk' ? 30 : e.def.b === 'dyn' ? 10 + Math.hypot(e.pre.x, e.pre.y, e.pre.z) : 0) : 5;
      if (e?.tag === 'solid' && Math.hypot(p.pre.x, p.pre.z) > 5 && this.t - p.bonkQ > 9 && Math.abs(p.pre.z) - Math.abs(v.z) > 4) { p.bonkQ = this.t; this.fx('hit', c, 1.3); this.onQuip('door', null, p); }
      if (w > best) { best = w; other = e ?? q ?? null; }
    });
    if (best === 99) return;
    const n = p.vel, dx = n.x - p.pre.x, dy = n.y - p.pre.y, dz = n.z - p.pre.z, dv = Math.hypot(dx, dy, dz);
    const o = other as Ent | P | null;
    if (o instanceof P) {
      if (dv > 8.5 && p.imm <= 0) { this.knock(p, { x: dx * 0.6, y: 3.5, z: dz * 0.6 }, 0.8, 'push', o); this.fx('hit', c, 1); }
      return;
    }
    if (o) {
      if (o.tag === 'boulder' && dv > 1.2 && !p.done) { this.fx('squash', c); this.fall(p, 'boulder'); return; }
      if (o.tag === 'bonk' && dv > 3 && p.imm <= 0) {
        this.knock(p, { x: dx * 1.1, y: 6, z: dz * 1.1 }, 1.2, 'bonk', null); this.fx('hit', c, 1.5);
        if (this.t - p.bonkQ > 12) { p.bonkQ = this.t; this.onQuip('bonk', null, p); }
        return;
      }
      if (o.tag === 'toilet' && o.heldBy) return;
      if (o.def.b === 'dyn' && o.heldBy !== p) {
        const rel = Math.hypot(o.pre.x - p.pre.x, o.pre.y - p.pre.y, o.pre.z - p.pre.z);
        if (dv > 4.5 && rel > 6 && p.imm <= 0) {
          const by = this.t - o.ownerT < 5 ? o.owner : null;
          this.knock(p, { x: dx * 0.8, y: 4.5, z: dz * 0.8 }, 1.1, o.data.cause ?? (o.ownerCause || o.tag), by); this.fx('hit', c, 1.2);
        }
        return;
      }
    }
    if (dy > 19 && p.rag <= 0) { this.fx('hit', c, 1); this.ragdoll(p, 0.8); }
  }

  postDyn(e: Ent) {
    const c = e.body!.translation(), v = e.body!.linvel();
    if (c.y < this.killY - 4) {
      if (e.tag === 'toilet') { this.m.lost?.(this, e); return; }
      this.remove(e); return;
    }
    const dv = Math.hypot(v.x - e.pre.x, v.y - e.pre.y, v.z - e.pre.z);
    if (e.tag === 'barrel' && dv > (e.data.armed ? 7 : 11) && !e.heldBy) this.blowBarrel(e, this.t - e.ownerT < 8 ? e.owner : null);
    else if (e.tag === 'cart' && e.data.rider && dv > 6.5 && this.t - e.data.t0 > 0.5) { this.fx('hit', c, 1.6); this.unride(e.data.rider, true); }
    else if (e.tag === 'ball' && dv > 6) { if ((this.tickN & 3) === 0) this.fx('bounce', c, e.def.d[0]); }
    else if (e.tag === 'pickup' && e.data.it) {
      if ((this.tickN + e.id) % 4) return;
      const p = this.near(c, 1.25).find((q) => q.free && !q.item && q.dropT <= 0 && !q.grab && !q.done && !this.frozen);
      if (p) {
        p.item = e.data.it; p.ammo = e.data.ammo; p.stats.pickups++; p.itemCd = 0.2;
        this.evs.push({ k: 'pick', id: p.id, it: p.item }); this.remove(e);
      }
    }
  }

  // ───────────── снапшот ─────────────
  body(): Uint8Array {
    const ps: PState[] = this.players.map((p) => {
      const c = p.pos, v = p.vel, q = p.body.rotation();
      let f = 0;
      if (p.rag > 0 || p.standT > 0) f |= PF.RAG;
      if (p.st.ground) f |= PF.GROUND;
      if (p.out) f |= PF.OUT;
      if (p.heldBy) f |= PF.HELD;
      if (p.ride) f |= PF.RIDE;
      if (p.st.dive > 0.2) f |= PF.DIVE;
      if (p.grab) f |= PF.HOLDING;
      if (p.using > 0) f |= PF.USING;
      return { id: p.id, f, item: p.item ? ITEMS.indexOf(p.item) + 1 : 0, p: [c.x, c.y, c.z], v: [v.x, v.y, v.z], yaw: p.inp.yaw, pitch: p.inp.pitch, q: [q.x, q.y, q.z, q.w] };
    });
    const os: OState[] = [];
    for (const e of this.ents.values()) {
      if (!e.stream) continue;
      const awake = !e.body!.isSleeping();
      if (!awake && !e.awake) continue;
      e.awake = awake;
      const c = e.body!.translation(), q = e.body!.rotation();
      os.push({ id: e.id, p: [c.x, c.y, c.z], q: [q.x, q.y, q.z, q.w] as Q4 });
    }
    return encBody(ps, os);
  }
  own(p: P): Own {
    const c = p.pos, v = p.vel;
    return {
      ack: p.ack, p: [c.x, c.y, c.z], v: [v.x, v.y, v.z], speed: this.speedOf(p), dive: p.st.dive, hint: p.hint,
      ammo: Math.max(0, Math.min(255, Math.ceil(p.ammo))), ghost: Math.ceil(p.ghostCd), bits: (p.superT > 0 ? 1 : 0) | (p.boost > 0 ? 2 : 0) | (p.done ? 4 : 0) | (this.frozen ? 8 : 0),
    };
  }
  /** Есть ли опора под точкой — для ботов и спавна предметов. */
  floorAt(x: number, y: number, z: number, depth = 6): number | null {
    const h = this.world.castRay(new R.Ray({ x, y, z }, { x: 0, y: -1, z: 0 }), depth, true, undefined, (0x0004 << 16) | 0x0001);
    return h ? y - h.timeOfImpact : null;
  }
}
export { CAP_H, CAP_R };
