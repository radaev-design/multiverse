import * as T from 'three';
import { decSnap, quantInput, type Own, type PState, type Snap } from '../../shared/codec.ts';
import type { MoveInput } from '../../shared/movement.ts';
import { BTN, DT, ITEMS, PF, PF_REMOTE, defaultMods, type EntDef, type Mods, type Phase, type PlayerInfo, type RoomInfo, type V3 } from '../../shared/types.ts';
import { Audio2 } from './audio.ts';
import { Char, lookOf, type Look, type Pose } from './chars.ts';
import { Fx } from './fx.ts';
import { Input } from './input.ts';
import { itemGeo, MAT } from './models.ts';
import { Net } from './net.ts';
import { Predict } from './predict.ts';
import { S, key } from './settings.ts';
import { View } from './view.ts';
import { Voice } from './voice.ts';

interface PS { t: number; s: PState }
interface Rem { ch: Char; s: PS[]; pose: Pose; info: PlayerInfo }
const DELAY = 0.1, UP = new T.Vector3(0, 1, 0);

export class Game {
  view: View; fx: Fx; audio = new Audio2(); input: Input; net = new Net(); pre = new Predict(); voice: Voice;
  you = 0; room: RoomInfo | null = null; rem = new Map<number, Rem>(); own: Own | null = null; ownS: PState | null = null;
  mini = 'lobby'; until = 0; srvOff = 0; hasOff = false; mods: Mods = defaultMods(); killY = -14; loaded = false;
  spec = 0; acc = 0; seq = 0; pend: MoveInput[] = []; hist: MoveInput[] = []; last = performance.now(); t = 0; frame = 0;
  menuChar: Char | null = null; look: Look = { char: 'valera', hat: '', face: '' }; menuFocus: 'menu' | 'dress' = 'menu';
  arms = new T.Group(); armR!: T.Mesh; armL!: T.Mesh; vmItem!: T.Mesh; kick = 0; fpsArmKey = '';
  me = new T.Vector3(); camP = new T.Vector3(0, 3, 8); roll = 0; pitchR = 0; bigUntil = 0; superId = 0; ended = 0; slow = 0; ms = 16; tierT = 0; fps = 60; phaseTick = 0;
  onEv: (e: any) => void = () => {}; onRoom: (r: RoomInfo) => void = () => {}; onMap: (mini: string) => void = () => {}; onFrame: () => void = () => {};

  constructor(cv: HTMLCanvasElement) {
    this.view = new View(cv); this.fx = new Fx(this.view.scene); this.input = new Input(cv);
    this.voice = new Voice((o) => this.net.send(o), () => this.audio.c);
    this.view.cam.add(this.arms); this.arms.visible = false;
    this.net.onSnap = (b) => this.snap(decSnap(b));
    addEventListener('resize', () => this.view.resize());
    this.input.onUse = () => { if (this.dead && this.room?.phase === 'play' && this.spec) this.net.send({ t: 'ghost', id: this.spec }); };
    this.applyQuality(); this.menuScene();
  }
  get phase(): Phase { return this.room?.phase ?? 'lobby'; }
  get dead() { return !!this.ownS && !!(this.ownS.f & PF.OUT); }
  get now() { return performance.now() / 1000 + this.srvOff; }
  get isHost() { return this.room?.host === this.you; }
  applyQuality() { const q = { low: 0, mid: 1, high: 2, auto: this.input.touch ? 1 : 2 }[S.quality]; this.view.setQuality(q); this.fx.density = [0.4, 0.7, 1][q]; }

  // ───────────── сцена меню ─────────────
  menuScene() {
    this.loaded = false; this.rem.forEach((r) => r.ch.dispose()); this.rem.clear(); this.fx.clear(); this.arms.visible = false; this.voice.close(); this.ownS = null; this.own = null; this.hasOff = false;
    const e = (id: number, k: string, s: EntDef['s'], d: V3, p: V3, o: Partial<EntDef> = {}): EntDef => ({ id, k, s, d, p, b: 'fixed', ...o });
    this.view.load([
      e(1, 'post', 'cyl', [3.4, 0.4, 0], [0, -0.4, 0], { c: 0xd9d2c0 }), e(2, 'post', 'cyl', [3.7, 0.3, 0], [0, -0.95, 0], { c: 0xffc91f }), e(3, 'barrel', 'cyl', [0.48, 0.62, 0], [-1.45, 0.62, -1.5]), e(4, 'crate', 'box', [0.55, 0.55, 0.55], [2.1, 0.55, -1.3], { q: [0, 0.2, 0, 0.98] }),
      e(5, 'toilet', 'box', [0.42, 0.5, 0.5], [2.1, 1.6, -1.3], { q: [0, 0.98, 0, -0.2] }), e(6, 'bar', 'box', [7, 0.2, 0.2], [0, -4.5, -8], { m: { t: 'spin', ax: 1, sp: 0.5 }, b: 'kin' }), e(7, 'floor', 'box', [5, 0.6, 5], [-13, -3, -22], { c: 0xe8663a }), e(8, 'floor', 'box', [4, 0.6, 4], [14, 2, -26], { c: 0x3a9fb0 }),
      e(9, 'pend', 'ball', [0.95, 0, 0], [11, 1, -14], { m: { t: 'swing', ax: 2, amp: 0.8, per: 3.2, arm: 5 }, b: 'kin' }),
    ], [], 'dusk');
    this.menuChar ??= new Char(this.look); this.menuChar.setLook(this.look); this.view.scene.add(this.menuChar.root);
  }
  setLook(l: Look) { this.look = l; this.menuChar?.setLook(l); }

  // ───────────── сообщения сервера ─────────────
  leaveRoom() { this.net.room = null; this.room = null; this.you = 0; this.menuScene(); }
  setRoom(r: RoomInfo) {
    this.room = r; this.until = r.until;
    for (const [id, x] of this.rem) if (!r.players.some((p) => p.id === id)) { x.ch.dispose(); this.rem.delete(id); }
    for (const p of r.players) {
      const x = this.rem.get(p.id);
      if (!x) { const ch = new Char(lookOf(p), p.id === this.you ? undefined : p.name, p.bot); this.view.scene.add(ch.root); this.rem.set(p.id, { ch, s: [], info: p, pose: { p: [0, -99, 0], v: [0, 0, 0], yaw: 0, pitch: 0, q: [0, 0, 0, 1], f: 0, item: 0 } }); }
      else { x.info = p; x.ch.setLook(lookOf(p)); if (p.id !== this.you && x.ch.name !== p.name) x.ch.setName(p.name, p.bot); }
    }
    const me = r.players.find((p) => p.id === this.you); if (me) this.fpsArms(lookOf(me));
    this.voice.sync(this.you, r.players.filter((p) => !p.bot && p.on).map((p) => p.id));
    this.audio.mood = r.phase === 'play' ? 2 : r.phase === 'intro' ? 1 : 0;
    this.onRoom(r);
  }
  map(o: any) {
    if (this.menuChar) this.menuChar.root.removeFromParent();
    this.mini = o.mini; this.mods = o.mods; this.killY = o.killY; this.until = o.until; this.fx.clear();
    this.view.load(o.ents, o.hid, o.theme); this.pre.load(o.ents.map((e: EntDef) => ({ ...e, sw: e.sw ? { ...e.sw } : undefined })), o.hid, o.mods, o.simT);
    for (const r of this.rem.values()) { r.s = []; r.ch.emote = ''; r.ch.big = 1; }
    this.hasOff = false; this.srvOff = o.simT - performance.now() / 1000; this.ownS = null; this.own = null; this.spec = 0; this.superId = 0; this.bigUntil = 0; this.pend = [];
    this.input.yaw = o.yaw; this.input.pitch = -0.2; this.loaded = true; this.onMap(o.mini);
  }
  private snap(s: Snap) {
    if (!this.loaded) return;
    const off = s.t - performance.now() / 1000;
    // часы сервера: быстро вперёд, медленно назад — так джиттер не дёргает картинку
    if (!this.hasOff || Math.abs(off - this.srvOff) > 0.4) { this.srvOff = off; this.hasOff = true; } else this.srvOff += (off - this.srvOff) * (off > this.srvOff ? 0.2 : 0.02);
    for (const p of s.players) { const r = this.rem.get(p.id); if (!r) continue; r.s.push({ t: s.t, s: p }); if (r.s.length > 8) r.s.shift(); if (p.id === this.you) this.ownS = p; }
    for (const o of s.objs) this.view.push(o.id, s.t, o.p, o.q);
    this.own = s.own;
    const remote = !!this.ownS && !!(this.ownS.f & PF_REMOTE);
    this.pre.reconcile(s, remote, this.rem.get(this.you)?.pose.p as V3 | undefined ?? null);
  }
  ev(at: number, l: any[]) { for (const e of l) { try { this.one(e, at); } catch (x) { console.warn(e, x); } } }
  private who(id: number) { return this.rem.get(id); }
  private one(e: any, at: number) {
    const a = this.audio, fx = this.fx, w = e.id ? this.who(e.id) : undefined, wp = w?.pose.p;
    switch (e.k) {
      case 'add': this.view.add(e.d); this.pre.add({ ...e.d, sw: e.d.sw ? { ...e.d.sw } : undefined }); break;
      case 'rm': this.view.remove(e.id, e.why); this.pre.remove(e.id); break;
      case 'sw': { const o = this.view.objs.get(e.id); if (o?.def.sw) { o.def.sw.on = e.on; o.def.sw.at = e.at; if (e.on) a.play('trap', o.def.p); } this.pre.toggle(e.id, e.on, e.at); break; }
      case 'shake': this.view.shake(e.id); break;
      case 'drop': this.view.drop(e.id); this.pre.enable(e.id, false); break;
      case 'back': this.view.back(e.id); this.pre.enable(e.id, true); break;
      case 'mods': this.mods = e.m; this.pre.setMods(e.m); break;
      case 'press': { const o = this.view.objs.get(e.id); if (o) { o.press = Math.min(e.cd, 9); a.play('button', o.def.p); } break; }
      case 'jump': if (wp && e.id !== this.you) a.play('jump', wp); break;
      case 'dive': if (wp && e.id !== this.you) a.play('dive', wp); break;
      case 'punch': if (w) { w.ch.punchT = 1; a.play('punch', wp); } if (e.id === this.you) this.kick = 1; break;
      case 'swing': if (w) { w.ch.swingT = 1; a.play('throw', wp); } if (e.id === this.you) this.kick = 1.4; break;
      case 'soc': if (w) w.ch.social(e.s); break;
      case 'emote': if (w) { w.ch.play(e.e); if (e.e === 'laugh') a.play('laugh', wp); } break;
      case 'pick': a.play('pick', wp); break;
      case 'boing': { const o = this.view.objs.get(e.id); a.play('boing', o?.def.p); break; }
      case 'super': this.superId = e.id; break;
      case 'ko': { const v = this.who(e.b); if (v) a.play('scream', v.pose.p, e.b); break; }
      case 'event': a.play('event'); if (e.id === 'disco') this.view.discoT = e.dur + 1; if (e.id === 'heads') this.bigUntil = at + 1.3 + e.dur; break;
      case 'go': a.play('go'); break;
      case 'fx': this.effect(e.f, e.p, e.a); break;
    }
    this.onEv(e);
  }
  private effect(f: string, p: V3, a: any) {
    const fx = this.fx, au = this.audio, d = this.view.cam.position.distanceTo(new T.Vector3(...p)), sh = (k: number) => { if (S.shake) fx.shake = Math.min(1.4, fx.shake + k / (1 + d * 0.12)); };
    switch (f) {
      case 'boom': fx.wave(p, a ?? 5); fx.puff(p, 46, [0xffc91f, 0xff7a1c, 0xe8281e, 0x3a3a3a], 13, 0.6, 0.9); fx.puff(p, 16, [0x55504a, 0x77706a], 5, 1.1, 1.4, 2); fx.light.position.set(p[0], p[1] + 1, p[2]); fx.light.intensity = 260; fx.word('boom', p, 1.5); sh(1.6); break;
      case 'hit': fx.puff(p, 9, [0xffffff, 0xffc91f], 6, 0.22, 0.35); if ((a ?? 1) >= 1.2) fx.word('hit', p, 0.7); sh(0.3 * (a ?? 1)); break;
      case 'crate': fx.puff(p, 20, [0xc98f4a, 0x9a6530, 0xe0b070], 7, 0.36, 0.9, -18); break;
      case 'confetti': fx.puff([p[0], p[1] + 1, p[2]], 60, [0xffc91f, 0xe8281e, 0x2fa8a0, 0x5b6fd8, 0xf6f0df], 10, 0.2, 1.8, -9, 1.4); au.play('win'); return;
      case 'poof': fx.puff(p, 14, [0xffffff, 0xd8ecf5], 4, 0.45, 0.6, 1); break;
      case 'mark': fx.mark(p, a ?? 1); au.play('tick'); return;
      case 'stomp': fx.wave(p, 5, 0xd9c7a8, 0.4); fx.puff(p, 30, [0xb59b7a, 0xd9c7a8], 9, 0.5, 0.7); fx.word('stomp', p, 1.3); sh(1.8); break;
      case 'rumble': sh(0.35); break;
      case 'squash': fx.word('squash', p, 1.1); fx.puff(p, 14, [0xe8281e, 0xf6f0df], 6, 0.3, 0.6); break;
      case 'slip': fx.word('slip', p, 0.8); fx.puff(p, 6, [0xffd92e], 5, 0.2, 0.5); break;
      case 'five': fx.word('five', p, 0.9); fx.puff(p, 12, [0xffc91f, 0xffffff], 6, 0.2, 0.5); break;
      case 'heart': fx.puff(p, 8, [0xff5a7a, 0xffa0b0], 3, 0.24, 0.9, 3); break;
      case 'cannon': fx.puff([p[0], p[1] + 1, p[2]], 24, [0x888888, 0xdddddd], 7, 0.7, 0.9, 1); sh(0.8); break;
      case 'bounce': break;
      case 'throw': case 'swoosh': case 'grab': case 'spent': case 'stick': break;
    }
    au.play({ stick: 'grab', spent: 'poof', cart: 'throw' }[f] ?? f, p);
  }

  // ───────────── кадр ─────────────
  private interp(r: Rem, rt: number): boolean {
    const s = r.s; if (!s.length) return false; let a = s[0], b = s[0];
    for (let i = s.length - 1; i >= 0; i--) if (s[i].t <= rt) { a = s[i]; b = s[i + 1] ?? s[i]; break; }
    const k = b.t > a.t ? Math.min(1, Math.max(0, (rt - a.t) / (b.t - a.t))) : 1, A = a.s, B = b.s, o = r.pose, far = Math.hypot(B.p[0] - A.p[0], B.p[1] - A.p[1], B.p[2] - A.p[2]) > 5 ? 1 : k;
    for (let i = 0; i < 3; i++) { o.p[i] = A.p[i] + (B.p[i] - A.p[i]) * far; o.v[i] = A.v[i] + (B.v[i] - A.v[i]) * k; }
    let dy = B.yaw - A.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); o.yaw = A.yaw + dy * k; o.pitch = A.pitch + (B.pitch - A.pitch) * k;
    const dot = A.q[0] * B.q[0] + A.q[1] * B.q[1] + A.q[2] * B.q[2] + A.q[3] * B.q[3], sg = dot < 0 ? -1 : 1; let l = 0;
    for (let i = 0; i < 4; i++) { o.q[i] = A.q[i] * (1 - k) + B.q[i] * sg * k; l += o.q[i] ** 2; } l = Math.sqrt(l) || 1; for (let i = 0; i < 4; i++) o.q[i] /= l;
    o.f = k > 0.5 ? B.f : A.f; o.item = B.item; return true;
  }
  loop = () => {
    requestAnimationFrame(this.loop);
    const n = performance.now(), raw = (n - this.last) / 1000, dt = Math.min(0.1, raw); this.last = n; this.t += dt; this.frame++;
    this.ms = this.ms * 0.95 + raw * 50; this.fps = 1000 / this.ms; this.adapt(dt);
    if (this.room && this.loaded) this.play(dt); else this.menu(dt);
    this.fx.update(dt); this.onFrame();
  };
  private adapt(dt: number) {
    // авто-качество: три секунды ниже ~42 fps — минус ступень
    if (S.quality !== 'auto' || document.hidden) return; this.tierT = this.ms > 24 ? this.tierT + dt : Math.max(0, this.tierT - dt);
    if (this.tierT > 3 && this.view.quality > 0) { this.tierT = 0; const q = this.view.quality - 1; this.view.setQuality(q); this.fx.density = [0.4, 0.7, 1][q]; }
  }
  private menu(dt: number) {
    const c = this.menuChar!, dress = this.menuFocus === 'dress', wide = innerWidth > innerHeight;
    c.heading = Math.PI + Math.sin(this.t * 0.5) * (dress ? 0.9 : 0.3); if (!c.emote && Math.random() < dt * 0.22) c.play((['wave', 'dance', 'flex', 'laugh', 'tpose'] as const)[(Math.random() * 5) | 0]);
    c.update({ p: [0, 0.8, 0], v: [0, 0, 0], yaw: 0, pitch: 0, q: [0, 0, 0, 1], f: PF.GROUND, item: 0 }, dt);
    this.view.update(dt, 0, this.t, this.t, () => {});
    const cam = this.view.cam, z = dress ? 3.9 : 5.6; if (cam.fov !== 50) { cam.fov = 50; cam.updateProjectionMatrix(); }
    const tx = wide ? (dress ? -1.05 : -1.6) : 0, ty = wide ? 1.05 : dress ? 0.2 : 0.35; this.camP.lerp(new T.Vector3(tx, ty + 0.6, wide ? z : z + 1.6), Math.min(1, dt * 5)); cam.position.copy(this.camP); cam.up.copy(UP); cam.lookAt(tx, ty, 0); this.view.render(new T.Vector3(0, 0, 0));
  }
  private play(dt: number) {
    const inp = this.input, pad = inp.pollPad(dt), ownP = this.pre;
    this.acc = Math.min(this.acc + dt, 0.15);
    while (this.acc >= DT) {
      this.acc -= DT; const s = inp.sample(pad), i = quantInput({ seq: ++this.seq, mx: s.mx, mz: s.mz, yaw: s.yaw, pitch: inp.pitch, btn: s.btn });
      ownP.step(i); this.pend.push(i); if (this.pend.length >= 2) { this.net.inputs(this.pend); this.pend = []; }
    }
    if (ownP.lastEvt.jumped) this.audio.play('jump'); if (ownP.lastEvt.dived) this.audio.play('dive'); if (ownP.lastEvt.landed) { this.audio.play('land'); this.fx.puff([ownP.cur[0], ownP.cur[1] - 0.75, ownP.cur[2]], 5, [0xe8dcc4], 2.4, 0.2, 0.35, 0, 0.2); } ownP.lastEvt = { jumped: false, dived: false, landed: 0 };
    const rt = this.now - DELAY, big = this.now < this.bigUntil ? 1.7 : 1;
    this.view.update(dt, rt, ownP.simT + this.acc, this.t, (id, p, q, st) => ownP.moveObj(id, p, q, st));
    const cam = this.view.cam, camV = cam.position; let myRag = false;
    for (const [id, r] of this.rem) {
      if (!this.interp(r, rt)) { r.ch.root.visible = false; continue; }
      const mine = id === this.you, o = r.pose;
      if (mine) {
        const f = this.ownS?.f ?? 0; myRag = !!(f & PF.RAG);
        if (!ownP.follow) { const v = ownP.view(this.acc / DT, dt), lv = ownP.body.linvel(); o.p = v; o.v = [lv.x, lv.y, lv.z]; o.f = (f & (PF.USING | PF.HOLDING)) | (ownP.st.ground ? PF.GROUND : 0) | (ownP.st.dive > 0.2 ? PF.DIVE : 0); o.yaw = inp.yaw; o.pitch = inp.pitch; }
        else o.f = f;
        this.me.set(o.p[0], o.p[1], o.p[2]);
      }
      const out = !!(o.f & PF.OUT); r.ch.big += (big - r.ch.big) * Math.min(1, dt * 4);
      r.ch.root.visible = !out && !(mine && S.fps && !myRag && !this.dead);
      if (out) continue;
      r.ch.update(o, dt, { cam: mine ? undefined : camV, talking: mine ? S.mic && this.voice.gate() : this.voice.talking.has(id) });
      if (this.superId === id && this.frame % 3 === 0 && (this.own?.bits ?? 0) & 1 && mine) this.fx.stream([o.p[0], o.p[1], o.p[2]], [0, 1, 0], [0xffc91f, 0xff7a1c], 3, 0.18, 1.4);
      if (o.f & PF.USING && o.item) this.useFx(o);
    }
    this.camera(dt, myRag); this.voice.update((id) => { const r = this.rem.get(id); return r ? camV.distanceTo(new T.Vector3(r.pose.p[0], r.pose.p[1], r.pose.p[2])) : 99; });
    this.audio.ear = [camV.x, camV.y, camV.z]; this.audio.yaw = inp.yaw; this.viewmodel(dt, myRag);
    const L = this.until - this.now; if ((this.phase === 'play' || this.phase === 'intro') && L < 5.05 && L > 0 && Math.ceil(L) !== this.phaseTick) { this.phaseTick = Math.ceil(L); if (this.phase === 'play' || L < 3.1) this.audio.play('tick'); }
  }
  private useFx(o: Pose) {
    const it = ITEMS[o.item - 1], d = [-Math.sin(o.yaw), 0.02 + Math.sin(o.pitch) * 0.3, -Math.cos(o.yaw)], p = [o.p[0] + d[0] * 1.1, o.p[1] + 0.25, o.p[2] + d[2] * 1.1];
    if (it === 'water') { for (let i = 0; i < 3; i++) this.fx.stream(p, d, [0x7fd6f2, 0xbfeefc, 0x4fb3d9], 24, 0.2, 0.09); this.audio.play('spray', o.p); }
    else if (it === 'fan') { this.fx.stream(p, d, [0xffffff, 0xd8ecf5], 13, 0.13, 0.5); this.audio.play('fan', o.p); }
    else if (it === 'vacuum' || it === 'magnet') { const c = it === 'magnet' ? [0xe8281e, 0x5b6fd8] : [0xd8ecf5, 0xaaaaaa], r = 5 + Math.random() * 3, a = (Math.random() - 0.5) * 3; this.fx.stream([p[0] + d[0] * r + d[2] * a, p[1] + (Math.random() - 0.5) * 2, p[2] + d[2] * r - d[0] * a], [-d[0], 0, -d[2]], c, 13, 0.16, 0.2); this.audio.play('fan', o.p); }
  }
  nextSpec(dir = 1) { const l = [...this.rem.values()].filter((r) => r.info.id !== this.you && r.s.length && !(r.s.at(-1)!.s.f & PF.OUT)).map((r) => r.info.id); if (!l.length) { this.spec = 0; return; } const i = l.indexOf(this.spec); this.spec = l[(i + dir + l.length) % l.length]; }
  private camera(dt: number, rag: boolean) {
    const cam = this.view.cam, inp = this.input; let f = this.me.clone(), first = S.fps && !rag;
    if (this.dead) { first = false; const s = this.rem.get(this.spec); if (!s || !s.s.length || s.s.at(-1)!.s.f & PF.OUT) this.nextSpec(); const r = this.rem.get(this.spec); if (r) f.set(r.pose.p[0], r.pose.p[1], r.pose.p[2]); }
    if (!this.ownS) f.set(0, 2, 6);
    const cp = Math.cos(inp.pitch), dir = new T.Vector3(-Math.sin(inp.yaw) * cp, Math.sin(inp.pitch), -Math.cos(inp.yaw) * cp);
    // камера кренится вместе с картой
    const g = this.mods.g, rx = g[0] * Math.cos(inp.yaw) - g[2] * Math.sin(inp.yaw); this.roll += (rx * 0.022 - this.roll) * Math.min(1, dt * 2.5);
    const fov = S.fov * (first ? 1.08 : 1) + Math.min(6, Math.hypot(...(this.pre.follow ? [0, 0] : [this.pre.body.linvel().x, this.pre.body.linvel().z])) * 0.35); if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 8); cam.updateProjectionMatrix(); }
    if (first) { cam.position.set(f.x, f.y + 0.52, f.z); cam.position.addScaledVector(new T.Vector3(-Math.sin(inp.yaw), 0, -Math.cos(inp.yaw)), 0.16); }
    else {
      const o = f.clone(); o.y += 1.05; if (f.y < this.killY + 6 && !this.dead) o.y = Math.max(o.y, this.killY + 7);
      if (this.camP.distanceTo(o) > 25) this.camP.copy(o); this.camP.lerp(o, 1 - Math.exp(-dt * 18));
      const back = dir.clone().negate(), max = innerWidth < innerHeight ? 7.4 : 5.6, d = this.pre.camDist(this.camP.toArray() as V3, back.toArray() as V3, max); cam.position.copy(this.camP).addScaledVector(back, d);
    }
    cam.up.copy(UP); cam.lookAt(cam.position.clone().add(dir)); cam.rotateZ(this.roll);
    if (this.fx.shake > 0.01) { const k = this.fx.shake * 0.05; cam.rotateX((Math.random() - 0.5) * k); cam.rotateY((Math.random() - 0.5) * k); cam.rotateZ((Math.random() - 0.5) * k); }
    this.view.render(f);
  }
  // ───────────── руки от первого лица ─────────────
  private fpsArms(l: Look) {
    const k = l.char + l.hat + l.face; if (k === this.fpsArmKey) return; this.fpsArmKey = k; const t = new Char(l), g = t.arms[0].geometry; this.arms.clear();
    this.armL = new T.Mesh(g, MAT); this.armR = new T.Mesh(g, MAT); this.vmItem = new T.Mesh(itemGeo('hammer'), MAT); this.vmItem.position.set(0, -0.58, -0.05); this.vmItem.rotation.x = -1.35; this.armR.add(this.vmItem); this.arms.add(this.armL, this.armR);
  }
  private viewmodel(dt: number, rag: boolean) {
    const on = S.fps && !rag && !this.dead && !!this.ownS && !!this.armR; this.arms.visible = on; this.kick = Math.max(0, this.kick - dt * 4.5); if (!on) return;
    const v = this.pre.follow ? 0 : Math.hypot(this.pre.body.linvel().x, this.pre.body.linvel().z), b = Math.sin(this.t * 11) * 0.03 * Math.min(1, v / 5), it = this.ownS!.item, hold = !!(this.ownS!.f & PF.HOLDING), k = Math.sin(Math.min(1, this.kick) * Math.PI);
    this.armR.position.set(0.36 - k * 0.12, -0.42 + b, -0.2 - k * 0.45); this.armR.rotation.set(it ? 1.35 + (this.kick > 0 ? k * 0.9 : 0) : hold ? 1.75 : 1.15 + k * 0.5, 0, hold ? -0.2 : 0.05);
    this.armL.position.set(-0.36, -0.42 - b, -0.2); this.armL.rotation.set(hold ? 1.75 : 1.05, 0, hold ? 0.2 : -0.08);
    this.vmItem.visible = it > 0; if (it) { const g = itemGeo(ITEMS[it - 1]); if (this.vmItem.geometry !== g) this.vmItem.geometry = g; }
  }
  keyLabel(k: string) { const c = key(k); return c.replace(/^Key|^Digit/, '').replace('ShiftLeft', 'Shift').replace('Space', S.lang === 'en' ? 'Space' : 'Пробел').replace('ControlLeft', 'Ctrl'); }
  static BTN = BTN;
}
