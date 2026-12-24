// Предсказание своего персонажа: локальный Rapier-мир с той же геометрией и тем же контроллером, что на сервере.
import RAPIER from '@dimforge/rapier3d-compat';
import { makeCharBody, newCharState, stepChar, type CharState, type MoveInput } from '../../shared/movement.ts';
import { poseAt } from '../../shared/motion.ts';
import { DT, GROUP, defaultMods, type EntDef, type Mods, type V3 } from '../../shared/types.ts';
import type { Snap } from '../../shared/codec.ts';

export const R = RAPIER;
interface B { def: EntDef; body: RAPIER.RigidBody; col: RAPIER.Collider; stream: boolean }
const SOLID = new Set(['crate', 'barrel', 'cart', 'anvil', 'toilet']); // подвижные предметы, о которые можно опереться

export class Predict {
  world: RAPIER.World | null = null;
  ents = new Map<number, B>();
  body!: RAPIER.RigidBody; col!: RAPIER.Collider; st: CharState = newCharState();
  mods: Mods = defaultMods();
  hist: { seq: number; p: V3; v: V3 }[] = [];
  private inputs: MoveInput[] = [];
  seq = 0; simT = 0; speed = 1; frozen = false;
  /** true — телом управляет сервер (ragdoll, захват, тележка). */
  follow = true;
  off: V3 = [0, 0, 0]; prev: V3 = [0, 0, 0]; cur: V3 = [0, 0, 0];
  lastEvt = { jumped: false, dived: false, landed: 0 };

  load(ents: EntDef[], hid: number[], mods: Mods, simT: number) {
    this.world?.free(); this.ents.clear();
    this.world = new R.World({ x: 0, y: mods.g[1], z: 0 }); this.world.timestep = DT;
    this.simT = simT; this.follow = true; this.hist = []; this.inputs = []; this.st = newCharState(); this.off = [0, 0, 0];
    for (const e of ents) this.add(e);
    for (const id of hid) this.ents.get(id)?.col.setEnabled(false);
    const c = makeCharBody(R, this.world, 0, 500, 0); this.body = c.body; this.col = c.col;
    this.setMods(mods);
  }
  setMods(m: Mods) { this.mods = m; if (this.world) this.world.gravity = { x: m.g[0], y: m.g[1], z: m.g[2] }; }
  add(e: EntDef) {
    if (!this.world || e.b === 'none' || e.k === 'boot') return;
    const stream = e.b === 'dyn' || (e.b === 'kin' && !e.m && !e.sw);
    if (stream && !SOLID.has(e.k)) return;
    const bd = (e.b === 'fixed' ? R.RigidBodyDesc.fixed() : R.RigidBodyDesc.kinematicPositionBased()).setTranslation(...e.p);
    if (e.q) bd.setRotation({ x: e.q[0], y: e.q[1], z: e.q[2], w: e.q[3] });
    const body = this.world.createRigidBody(bd);
    const cd = e.s === 'box' ? R.ColliderDesc.cuboid(...e.d) : e.s === 'ball' ? R.ColliderDesc.ball(e.d[0]) : R.ColliderDesc.cylinder(e.d[1], e.d[0]);
    cd.setFriction(e.f ?? 0.7).setRestitution(e.r ?? 0.1).setCollisionGroups(GROUP.WORLD);
    this.ents.set(e.id, { def: e, body, col: this.world.createCollider(cd, body), stream });
  }
  remove(id: number) { const b = this.ents.get(id); if (b) { this.world!.removeRigidBody(b.body); this.ents.delete(id); } }
  enable(id: number, on: boolean) { this.ents.get(id)?.col.setEnabled(on); }
  toggle(id: number, on: boolean, at: number) { const s = this.ents.get(id)?.def.sw; if (s) { s.on = on; s.at = at; } }
  /** Поза подвижного предмета с сервера; движущиеся быстро не мешают предсказанию. */
  moveObj(id: number, p: V3, q: number[], still: boolean) {
    const b = this.ents.get(id); if (!b?.stream) return;
    b.body.setTranslation({ x: p[0], y: p[1], z: p[2] }, false); b.body.setRotation({ x: q[0], y: q[1], z: q[2], w: q[3] }, false);
    if (b.col.isEnabled() !== still) b.col.setEnabled(still);
  }

  step(inp: MoveInput) {
    if (!this.world) return;
    this.seq = inp.seq; this.simT += DT;
    this.prev = [...this.cur];
    this.inputs.push(inp); if (this.inputs.length > 90) this.inputs.shift();
    if (!this.follow) this.advance(inp);
  }
  private advance(inp: MoveInput) {
    const w = this.world!;
    const tp: V3 = [0, 0, 0];
    for (const b of this.ents.values()) if (b.def.m || b.def.sw) {
      const q = poseAt(b.def, this.simT, tp);
      b.body.setNextKinematicTranslation({ x: tp[0], y: tp[1], z: tp[2] });
      if (b.def.m && b.def.m.t !== 'sine') b.body.setNextKinematicRotation({ x: q[0], y: q[1], z: q[2], w: q[3] });
    }
    const eff = this.frozen ? { ...inp, mx: 0, mz: 0, btn: 0 } : inp;
    const e = stepChar(R, w, this.body, this.st, eff, this.mods, this.speed);
    if (e.jumped) this.lastEvt.jumped = true; if (e.dived) this.lastEvt.dived = true; if (e.landed > 3) this.lastEvt.landed = e.landed;
    w.step();
    const p = this.body.translation(), v = this.body.linvel();
    this.cur = [p.x, p.y, p.z];
    this.hist.push({ seq: inp.seq, p: [p.x, p.y, p.z], v: [v.x, v.y, v.z] });
    if (this.hist.length > 150) this.hist.shift();
  }

  /** Сверка с сервером. remote — тело сейчас в руках сервера. */
  reconcile(s: Snap, remote: boolean, visual: V3 | null) {
    if (!this.world) return;
    const o = s.own;
    this.speed = o.speed; this.frozen = !!(o.bits & 8);
    const want = s.t + Math.max(0, Math.min(60, this.seq - o.ack)) * DT, dt = want - this.simT;
    this.simT = Math.abs(dt) > 0.25 ? want : this.simT + dt * 0.1;
    if (remote) { this.follow = true; this.hist = []; this.body.setTranslation({ x: 0, y: 500, z: 0 }, true); return; }
    if (this.follow) {
      this.follow = false; this.st = newCharState(); this.rewind(s);
      if (visual) this.shiftFrom(visual);
      return;
    }
    if (o.dive > 0.05 && this.st.dive <= 0 && o.ack >= this.seq - 30) this.st.dive = Math.min(o.dive, 0.2);
    let i = this.hist.findIndex((h) => h.seq === o.ack);
    if (i < 0) { if (this.hist.length && o.ack > 0 && o.ack < this.hist[0].seq) this.rewind(s); return; }
    this.hist.splice(0, i);
    const h = this.hist[0], ex = o.p[0] - h.p[0], ey = o.p[1] - h.p[1], ez = o.p[2] - h.p[2], e = Math.hypot(ex, ey, ez);
    const vx = o.v[0] - h.v[0], vy = o.v[1] - h.v[1], vz = o.v[2] - h.v[2], ve = Math.hypot(vx, vy, vz);
    if (e > 3) { this.rewind(s); this.off = [0, 0, 0]; return; }
    if (e > 0.015) {
      const p = this.body.translation();
      this.body.setTranslation({ x: p.x + ex, y: p.y + ey, z: p.z + ez }, true);
      this.cur[0] += ex; this.cur[1] += ey; this.cur[2] += ez; this.prev[0] += ex; this.prev[1] += ey; this.prev[2] += ez;
      this.off[0] -= ex; this.off[1] -= ey; this.off[2] -= ez;
    }
    if (ve > 0.6) { const v = this.body.linvel(); this.body.setLinvel({ x: v.x + vx, y: v.y + vy, z: v.z + vz }, true); }
    for (const k of this.hist) { if (e > 0.015) { k.p[0] += ex; k.p[1] += ey; k.p[2] += ez; } if (ve > 0.6) { k.v[0] += vx; k.v[1] += vy; k.v[2] += vz; } }
  }
  private place(p: V3, v: V3) { this.body.setTranslation({ x: p[0], y: p[1], z: p[2] }, true); this.body.setLinvel({ x: v[0], y: v[1], z: v[2] }, true); this.cur = [...p]; this.prev = [...p]; }
  /** Встать в серверное состояние и заново проиграть входы, которых сервер ещё не видел. */
  private rewind(s: Snap) {
    const o = s.own, end = this.simT, tp: V3 = [0, 0, 0];
    this.simT = s.t;
    for (const b of this.ents.values()) if (b.def.m || b.def.sw) { const q = poseAt(b.def, s.t, tp); b.body.setTranslation({ x: tp[0], y: tp[1], z: tp[2] }, false); if (b.def.m && b.def.m.t !== 'sine') b.body.setRotation({ x: q[0], y: q[1], z: q[2], w: q[3] }, false); }
    this.place(o.p, o.v); this.hist = [{ seq: o.ack, p: [...o.p], v: [...o.v] }];
    for (const i of this.inputs) if (i.seq > o.ack) { this.simT += DT; this.prev = [...this.cur]; this.advance(i); }
    this.simT = end;
  }
  private shiftFrom(v: V3) { for (let k = 0; k < 3; k++) this.off[k] = v[k] - this.cur[k]; if (Math.hypot(...this.off) > 4) this.off = [0, 0, 0]; }
  /** Видимая позиция: между тиками + затухающая поправка. */
  view(alpha: number, dt: number): V3 {
    const k = Math.exp(-dt * 12);
    for (let i = 0; i < 3; i++) this.off[i] *= k;
    return [0, 1, 2].map((i) => this.prev[i] + (this.cur[i] - this.prev[i]) * alpha + this.off[i]) as V3;
  }
  /** Камера не проходит сквозь стены. */
  camDist(o: V3, d: V3, max: number): number {
    if (!this.world) return max;
    const h = this.world.castRay(new R.Ray({ x: o[0], y: o[1], z: o[2] }, { x: d[0], y: d[1], z: d[2] }), max, true, R.QueryFilterFlags.ONLY_FIXED);
    return h ? Math.max(0.6, h.timeOfImpact - 0.25) : max;
  }
}
