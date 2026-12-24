import * as T from 'three';
import { charOf } from '../../shared/cosmetics.ts';
import { ITEMS, PF, type Emote, type ItemId, type PlayerInfo } from '../../shared/types.ts';
import { Build, textTex } from './geo.ts';
import { MAT, itemGeo } from './models.ts';

// Порода героев MULTIVERSE: мужик-шкаф. Голова и туловище — один предмет мебели, конечности — макароны.
const PI = Math.PI, W = 0.78, D = 0.5;
export interface Look { char: string; hat: string; face: string }
type Geos = { body: T.BufferGeometry; arm: T.BufferGeometry; leg: T.BufferGeometry; dome: boolean };
const cache = new Map<string, Geos>();

function hat(b: Build, id: string) {
  const y = 0.62;
  switch (id) {
    case 'hardhat': b.ball(0xffc91f, [0, y - 0.02, 0], 0.42, [1, 0.72, 0.8]).cyl(0xffc91f, [0, y, -0.06], 0.46, 0.48, 0.05, 18).box(0xe0a800, [0, y + 0.26, 0], [0.12, 0.1, 0.62], 0.04); break;
    case 'band': b.box(0xe8281e, [0, y - 0.13, 0], [W * 1.05, 0.1, D * 1.08], 0.03).box(0xe8281e, [0.12, y - 0.24, D * 0.58], [0.08, 0.3, 0.04], 0.02, [0.3, 0, 0.3]).box(0xe8281e, [-0.02, y - 0.26, D * 0.58], [0.08, 0.34, 0.04], 0.02, [0.3, 0, -0.15]); break;
    case 'bucket': b.cyl(0x8fa3ad, [0, y + 0.2, 0], 0.3, 0.42, 0.52, 18).torus(0x5d6a72, [0, y - 0.04, 0], 0.42, 0.03, [PI / 2, 0, 0]).torus(0x5d6a72, [0, y + 0.05, -0.05], 0.42, 0.02, [0.5, 0, PI], PI); break;
    case 'chef': b.cyl(0xffffff, [0, y + 0.08, 0], 0.3, 0.29, 0.3, 16); for (let i = 0; i < 6; i++) b.ball(0xffffff, [Math.cos(i * 1.05) * 0.2, y + 0.33, Math.sin(i * 1.05) * 0.2], 0.19); break;
    case 'pot': b.cyl(0x6f7b3f, [0, y + 0.1, 0], 0.4, 0.4, 0.36, 18).cyl(0x56602f, [0, y + 0.29, 0], 0.42, 0.42, 0.05, 18).box(0x2b2d33, [0.5, y + 0.12, 0], [0.24, 0.07, 0.12], 0.03).box(0x2b2d33, [-0.5, y + 0.12, 0], [0.24, 0.07, 0.12], 0.03); break;
    case 'police': b.cyl(0x22365f, [0, y + 0.14, 0], 0.46, 0.34, 0.2, 18).cyl(0x16233f, [0, y, 0], 0.35, 0.35, 0.14, 18).box(0x111111, [0, y - 0.05, -0.32], [0.5, 0.04, 0.24], 0.02, [0.25, 0, 0]).ball(0xf2c230, [0, y + 0.1, -0.38], 0.08, [1, 1, 0.5]); break;
    case 'fire': b.ball(0xd8342a, [0, y, 0.02], 0.4, [1, 0.8, 0.85]).cyl(0xd8342a, [0, y - 0.02, 0.06], 0.44, 0.5, 0.05, 18).box(0xf2c230, [0, y + 0.16, -0.3], [0.2, 0.24, 0.06], 0.02, [-0.3, 0, 0]).box(0xf2c230, [0, y + 0.3, 0.04], [0.06, 0.1, 0.5], 0.02); break;
    case 'fedora': b.cyl(0x6b5230, [0, y, 0], 0.54, 0.54, 0.04, 20).cyl(0x6b5230, [0, y + 0.16, 0], 0.27, 0.33, 0.3, 16).cyl(0x2b1c12, [0, y + 0.06, 0], 0.335, 0.34, 0.08, 16); break;
    case 'mirror': b.box(0x333a40, [0, y - 0.13, 0], [W * 1.04, 0.07, D * 1.06], 0.02).cyl(0xe6f2f5, [0, y - 0.05, -0.3], 0.14, 0.14, 0.04, 16, [PI / 2, 0, 0]).cyl(0x333a40, [0, y - 0.05, -0.325], 0.03, 0.03, 0.02, 8, [PI / 2, 0, 0]); break;
    case 'ushanka': b.box(0x5b4230, [0, y + 0.08, 0], [0.84, 0.32, 0.6], 0.12).box(0x7d5d43, [0, y + 0.02, -0.3], [0.7, 0.24, 0.1], 0.05).box(0x7d5d43, [0.46, y - 0.1, 0], [0.12, 0.4, 0.34], 0.05, [0, 0, 0.35]).box(0x7d5d43, [-0.46, y - 0.1, 0], [0.12, 0.4, 0.34], 0.05, [0, 0, -0.35]); break;
    case 'spikes': for (let i = 0; i < 9; i++) { const x = -0.32 + (i % 3) * 0.32, z = -0.14 + Math.floor(i / 3) * 0.16; b.cone(0x2a2233, [x, y + 0.12, z], 0.17, 0.5, 5, [0.5 - z, 0, -x * 1.4]); } break;
    case 'antenna': b.cyl(0x55666f, [0, y + 0.18, 0], 0.03, 0.05, 0.4, 8).ball(0xe8281e, [0, y + 0.42, 0], 0.09).cyl(0x55666f, [0, y - 0.02, 0], 0.16, 0.2, 0.1, 12); break;
    case 'eyes': for (const x of [-0.2, 0.2]) b.cyl(0x7ed957, [x, y + 0.14, 0], 0.04, 0.05, 0.4, 7, [0, 0, -x]).ball(0xffffff, [x * 1.4, y + 0.36, -0.02], 0.14).ball(0x16181d, [x * 1.4, y + 0.37, -0.14], 0.06); break;
    case 'dome': b.torus(0xf0672a, [0, 0.1, 0], 0.5, 0.06, [PI / 2, 0, 0]); break;
    case 'magnetz': b.box(0xe8281e, [-0.24, y - 0.05, -0.27], [0.12, 0.1, 0.04], 0.02).box(0xf2c230, [0.26, y - 0.09, -0.27], [0.1, 0.14, 0.04], 0.02, [0, 0, 0.3]).box(0x2fa84f, [0.1, y, -0.27], [0.1, 0.08, 0.04], 0.02).box(0xb8c4c8, [0, y + 0.02, 0], [W * 1.02, 0.06, D * 1.04], 0.02); break;
    case 'horns': for (const s of [-1, 1]) b.cone(0xf0e4c4, [s * 0.32, y + 0.16, 0], 0.11, 0.42, 8, [0, 0, -s * 0.45]).cone(0x3a2a22, [s * 0.4, y + 0.33, 0], 0.05, 0.16, 8, [0, 0, -s * 0.45]); break;
    case 'sour': b.ball(0xffffff, [0, y + 0.02, 0], 0.36, [1, 0.45, 0.75]).cone(0xffffff, [0.04, y + 0.2, 0], 0.13, 0.22, 10).box(0xb9c4c9, [0.26, y + 0.26, 0.04], [0.06, 0.6, 0.05], 0.02, [0, 0, -0.6]).ball(0x4fa83a, [-0.14, y + 0.17, -0.12], 0.05).ball(0x4fa83a, [0.12, y + 0.15, -0.16], 0.04); break;
    case 'cone': b.box(0x1b1d22, [0, y, 0], [0.84, 0.07, 0.7], 0.03).cone(0xff6a13, [0, y + 0.42, 0], 0.32, 0.86, 18).cyl(0xffffff, [0, y + 0.3, 0], 0.2, 0.265, 0.16, 18).cyl(0xffffff, [0, y + 0.55, 0], 0.115, 0.16, 0.12, 18); break;
    case 'crown': b.cyl(0xffd23a, [0, y + 0.06, 0], 0.34, 0.31, 0.2, 12); for (let i = 0; i < 6; i++) { const a = (i * PI) / 3; b.cone(0xffd23a, [Math.cos(a) * 0.3, y + 0.25, Math.sin(a) * 0.3], 0.09, 0.22, 4).ball(i % 2 ? 0xe8281e : 0x2fa8e0, [Math.cos(a) * 0.33, y + 0.06, Math.sin(a) * 0.33], 0.05); } break;
  }
}
function face(b: Build, id: string, skin: number) {
  const z = -D / 2;
  if (id !== 'visor' && id !== 'shades') for (const s of [-1, 1]) b.ball(0xffffff, [s * 0.17, 0.36, z], 0.125, [1, 1.1, 0.45]).ball(0x16181d, [s * 0.15, 0.35, z - 0.045], 0.06, [1, 1.1, 0.45]);
  if (id !== 'visor' && id !== 'mask') b.box(0x5a1f1c, [0.03, 0.15, z - 0.005], [0.2, 0.05, 0.03], 0.02, [0, 0, 0.12]);
  if (id !== 'visor') b.box(0x2c2019, [0, 0.505, z - 0.02], [0.5, 0.055, 0.05], 0.02, [0, 0, -0.07]);
  b.ball(skin, [0, 0.27, z - 0.05], 0.075, [1, 0.9, 1]);
  switch (id) {
    case 'stache': b.box(0x3b2618, [-0.11, 0.19, z - 0.04], [0.24, 0.09, 0.07], 0.035, [0, 0, 0.25]).box(0x3b2618, [0.11, 0.19, z - 0.04], [0.24, 0.09, 0.07], 0.035, [0, 0, -0.25]); break;
    case 'beard': b.box(0xcfc6b6, [0, 0.08, z - 0.02], [0.6, 0.2, 0.12], 0.06).cone(0xcfc6b6, [0, -0.12, z - 0.02], 0.22, 0.34, 8, [PI, 0, 0]); break;
    case 'glasses': for (const s of [-1, 1]) b.torus(0x1b1d22, [s * 0.17, 0.36, z - 0.08], 0.14, 0.02); b.box(0x1b1d22, [0, 0.37, z - 0.08], [0.08, 0.025, 0.02], 0.01); break;
    case 'shades': b.box(0x101216, [0, 0.38, z - 0.03], [0.7, 0.18, 0.07], 0.05).box(0x3b4a5c, [-0.2, 0.41, z - 0.07], [0.12, 0.03, 0.01], 0.005, [0, 0, 0.5]); break;
    case 'mask': b.box(0xd9eef0, [0, 0.17, z - 0.03], [0.56, 0.24, 0.09], 0.05); break;
    case 'visor': b.box(0x14181c, [0, 0.36, z - 0.02], [0.66, 0.26, 0.07], 0.06).box(0x54f0d8, [-0.15, 0.36, z - 0.06], [0.14, 0.12, 0.02], 0.02).box(0x54f0d8, [0.15, 0.36, z - 0.06], [0.14, 0.12, 0.02], 0.02).box(0x14181c, [0, 0.12, z - 0.01], [0.34, 0.07, 0.03], 0.02); break;
    case 'fangs': b.cone(0xffffff, [-0.06, 0.1, z - 0.02], 0.03, 0.1, 5, [PI, 0, 0]).cone(0xffffff, [0.1, 0.12, z - 0.02], 0.03, 0.1, 5, [PI, 0, 0]); break;
    case 'monocle': b.torus(0xffd23a, [0.17, 0.36, z - 0.07], 0.155, 0.025).cyl(0xffd23a, [0.32, 0.16, z - 0.04], 0.01, 0.01, 0.34, 4); break;
  }
}
function build(l: Look): Geos {
  const c = charOf(l.char), h = l.hat || c.hat, f = l.face || c.face, key = [c.id, h, f].join();
  const hit = cache.get(key); if (hit) return hit;
  const b = new Build(), z = -D / 2, pc = c.pc ?? 0;
  b.box(c.skin, [0, 0.12, 0], [W, 1.0, D], 0.17).box(c.top, [0, -0.13, 0], [W * 1.035, 0.42, D * 1.05], 0.08).box(c.pants, [0, -0.35, 0], [W * 1.045, 0.18, D * 1.07], 0.07);
  for (const s of [-1, 1]) b.ball(c.skin, [s * 0.4, 0.31, 0], 0.08, [0.6, 1, 1]);
  switch (c.pat) {
    case 'stripes': for (const y of [-0.04, -0.15, -0.26]) b.box(pc, [0, y, 0], [W * 1.045, 0.05, D * 1.065], 0.02); break;
    case 'suit': b.box(0xffffff, [0, -0.06, z - 0.015], [0.2, 0.26, 0.02], 0.01).box(pc, [0, -0.1, z - 0.03], [0.07, 0.28, 0.02], 0.01).box(c.pants, [0.13, -0.06, z - 0.02], [0.07, 0.3, 0.03], 0.01, [0, 0, -0.35]).box(c.pants, [-0.13, -0.06, z - 0.02], [0.07, 0.3, 0.03], 0.01, [0, 0, 0.35]); break;
    case 'overall': b.box(pc, [0, -0.2, z - 0.02], [0.42, 0.26, 0.04], 0.03).box(pc, [0.22, 0.0, z - 0.01], [0.08, 0.24, 0.05], 0.02).box(pc, [-0.22, 0.0, z - 0.01], [0.08, 0.24, 0.05], 0.02); break;
    case 'vest': b.box(pc, [0, -0.2, 0], [W * 1.045, 0.06, D * 1.065], 0.02).box(pc, [0.2, -0.13, 0], [0.07, 0.43, D * 1.07], 0.02).box(pc, [-0.2, -0.13, 0], [0.07, 0.43, D * 1.07], 0.02); break;
    case 'dots': for (let i = 0; i < 9; i++) b.ball(pc, [-0.3 + (i % 3) * 0.3 + (i > 2 && i < 6 ? 0.1 : 0), -0.02 - Math.floor(i / 3) * 0.12, z - 0.01], 0.05, [1.3, 1, 0.4]); break;
    case 'belly': b.ball(pc, [0, -0.16, z + 0.02], 0.2, [1.2, 0.95, 0.4]); break;
    case 'panel': b.box(0x2b2d33, [0, -0.12, z - 0.02], [0.38, 0.22, 0.05], 0.03).box(pc, [-0.1, -0.08, z - 0.05], [0.12, 0.07, 0.02], 0.01).ball(0xe8281e, [0.08, -0.08, z - 0.05], 0.03).ball(0xf2c230, [0.08, -0.16, z - 0.05], 0.03).box(pc, [-0.1, -0.17, z - 0.05], [0.12, 0.03, 0.02], 0.01); break;
    case 'apron': b.box(0xf6f0df, [0, -0.17, z - 0.02], [0.5, 0.42, 0.04], 0.03).box(pc, [0, -0.02, z - 0.03], [0.12, 0.12, 0.03], 0.02); break;
  }
  hat(b, h); face(b, f, c.skin);
  const g: Geos = {
    body: b.done(), dome: h === 'dome',
    arm: new Build().add(new T.CapsuleGeometry(0.095, 0.24, 4, 8), c.top, [0, -0.12, 0]).add(new T.CapsuleGeometry(0.08, 0.2, 4, 8), c.skin, [0, -0.36, 0]).ball(c.skin, [0, -0.56, 0], 0.14).done(),
    leg: new Build().add(new T.CapsuleGeometry(0.11, 0.18, 4, 8), c.pants, [0, -0.1, 0]).box(c.shoes, [0, -0.29, -0.05], [0.22, 0.15, 0.36], 0.06).done(),
  };
  cache.set(key, g); return g;
}
const domeGeo = new T.SphereGeometry(0.62, 18, 14), domeMat = new T.MeshPhongMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.25, shininess: 120, depthWrite: false });

export interface Pose { p: number[]; v: number[]; yaw: number; pitch: number; q: number[]; f: number; item: number }

export class Char {
  root = new T.Group(); tilt = new T.Group(); body: T.Mesh; arms: T.Mesh[] = []; legs: T.Mesh[] = []; dome: T.Mesh | null = null; item: T.Mesh; tag: T.Sprite | null = null; mic: T.Sprite | null = null;
  heading = 0; phase = Math.random() * 6; punchT = 0; swingT = 0; emote: Emote | '' = ''; emoteT = 0; soc = ''; socT = 0; squash = 0; land = false; wasG = true; big = 1; key = ''; itemId = 0; t = Math.random() * 10; glow = 0; name = '';
  constructor(l: Look, name?: string, bot = false) {
    const g = build(l); this.key = l.char + l.hat + l.face;
    const mk = (geo: T.BufferGeometry) => { const m = new T.Mesh(geo, MAT); m.castShadow = true; return m; };
    this.body = mk(g.body); this.tilt.add(this.body); this.root.add(this.tilt);
    for (const s of [-1, 1]) { const a = mk(g.arm); a.position.set(s * 0.46, 0.06, 0); this.arms.push(a); this.tilt.add(a); const k = mk(g.leg); k.position.set(s * 0.19, -0.42, 0); this.legs.push(k); this.tilt.add(k); }
    if (g.dome) { this.dome = new T.Mesh(domeGeo, domeMat); this.dome.position.y = 0.42; this.body.add(this.dome); }
    this.item = mk(itemGeo('hammer')); this.item.visible = false; this.arms[1].add(this.item); this.item.position.set(0, -0.58, -0.05);
    if (name) this.setName(name, bot);
  }
  setLook(l: Look) {
    const k = l.char + l.hat + l.face; if (k === this.key) return; this.key = k; const g = build(l);
    this.body.geometry = g.body; for (const a of this.arms) a.geometry = g.arm; for (const a of this.legs) a.geometry = g.leg;
    if (this.dome) { this.body.remove(this.dome); this.dome = null; }
    if (g.dome) { this.dome = new T.Mesh(domeGeo, domeMat); this.dome.position.y = 0.42; this.body.add(this.dome); }
  }
  setName(n: string, bot: boolean) {
    this.name = n; if (this.tag) { this.tag.material.map?.dispose(); this.tag.material.dispose(); this.root.remove(this.tag); }
    this.tag = new T.Sprite(new T.SpriteMaterial({ map: textTex(n, { fg: bot ? '#cfd6da' : '#ffffff', stroke: '#16181d', size: 52, w: 512, h: 96 }), depthWrite: false, transparent: true }));
    this.tag.scale.set(2.6, 0.49, 1); this.tag.position.y = 1.35; this.root.add(this.tag);
  }
  setItem(i: number) { if (i === this.itemId) return; this.itemId = i; this.item.visible = i > 0; if (i) this.item.geometry = itemGeo(ITEMS[i - 1] as ItemId); }
  play(e: Emote) { this.emote = e; this.emoteT = e === 'dance' ? 6 : 2.6; }
  social(k: string) { this.soc = k; this.socT = 0.7; }

  update(s: Pose, dt: number, o: { cam?: T.Vector3; talking?: boolean; far?: boolean } = {}) {
    this.t += dt; const t = this.t, f = s.f, sp = Math.hypot(s.v[0], s.v[2]);
    this.root.position.set(s.p[0], s.p[1], s.p[2]); this.setItem(s.item);
    if (this.tag && o.cam) { const d = this.root.position.distanceTo(o.cam); this.tag.visible = d < 45; const k = Math.max(1, d / 13); this.tag.scale.set(1.75 * k, 0.33 * k, 1); this.tag.position.y = 1.2 + 0.1 * k; }
    if (o.talking && !this.mic) { this.mic = new T.Sprite(new T.SpriteMaterial({ map: textTex('•))', { fg: '#ffc91f', stroke: '#16181d', size: 80, w: 256, h: 128 }), depthWrite: false })); this.mic.scale.set(0.9, 0.45, 1); this.mic.position.y = 1.85; this.root.add(this.mic); }
    if (this.mic) this.mic.visible = !!o.talking;
    this.punchT = Math.max(0, this.punchT - dt * 4); this.swingT = Math.max(0, this.swingT - dt * 3); this.socT -= dt;
    const [aL, aR] = this.arms, [lL, lR] = this.legs, tl = this.tilt; const rag = f & PF.RAG;
    const bs = this.big; this.body.scale.set(bs, bs, bs); this.body.position.y = (bs - 1) * 0.35;
    if (rag) {
      // тело крутит серверная физика, конечности болтаются по инерции
      tl.quaternion.set(s.q[0], s.q[1], s.q[2], s.q[3]); tl.position.y = 0; tl.scale.set(1, 1, 1);
      const w = Math.min(1, 0.25 + sp * 0.12), k = 13;
      aL.rotation.set(Math.sin(t * k) * 1.6 * w, 0, -1.2 - Math.sin(t * k * 0.7) * w); aR.rotation.set(Math.cos(t * k * 1.1) * 1.6 * w, 0, 1.2 + Math.cos(t * k * 0.8) * w);
      lL.rotation.set(Math.sin(t * k * 0.9 + 1) * 1.1 * w, 0, -0.3); lR.rotation.set(Math.cos(t * k + 2) * 1.1 * w, 0, 0.3);
      this.emote = ''; return;
    }
    // куда смотрит тело: по движению, а при ударе или переноске — по прицелу
    const aim = f & (PF.USING | PF.HOLDING) || this.punchT > 0 || this.swingT > 0 || this.socT > 0;
    const want = aim ? s.yaw : sp > 0.8 ? Math.atan2(-s.v[0], -s.v[2]) : this.heading;
    let da = want - this.heading; da = Math.atan2(Math.sin(da), Math.cos(da)); this.heading += da * Math.min(1, dt * (aim ? 22 : 13));
    const g = !!(f & PF.GROUND); if (g && !this.wasG) this.squash = 1; this.wasG = g; this.squash = Math.max(0, this.squash - dt * 5);
    const sq = Math.sin(this.squash * PI) * 0.22; tl.scale.set(1 + sq * 0.6, 1 - sq, 1 + sq * 0.6);
    let rx = 0, rz = 0, ry = this.heading, y = -sq * 0.4;
    const run = Math.min(1, sp / 6);
    if (g) { this.phase += sp * dt * 2.3; const w = Math.sin(this.phase); lL.rotation.set(w * 1.05 * run, 0, 0); lR.rotation.set(-w * 1.05 * run, 0, 0); aL.rotation.set(-w * 0.9 * run, 0, -0.18 - run * 0.25); aR.rotation.set(w * 0.9 * run, 0, 0.18 + run * 0.25); rx = -run * 0.16; rz = Math.cos(this.phase) * 0.07 * run; y += Math.abs(Math.cos(this.phase)) * 0.07 * run; if (run < 0.1) y += Math.sin(t * 2.2) * 0.012; }
    else { const fl = Math.sin(t * 22) * 0.35; lL.rotation.set(0.5, 0, -0.15); lR.rotation.set(-0.4, 0, 0.15); aL.rotation.set(0.2, 0, -2.2 + fl); aR.rotation.set(0.2, 0, 2.2 - fl); rx = -0.12; }
    if (f & PF.DIVE) { rx = -1.35; y = -0.25; aL.rotation.set(2.9, 0, -0.2); aR.rotation.set(2.9, 0, 0.2); lL.rotation.set(-0.3, 0, -0.1); lR.rotation.set(-0.2, 0, 0.1); }
    if (f & PF.HELD) { const k = Math.sin(t * 20); aL.rotation.set(k, 0, -1.9); aR.rotation.set(-k, 0, 1.9); lL.rotation.x = k * 1.1; lR.rotation.x = -k * 1.1; ry = s.yaw; }
    if (f & PF.RIDE) { y = 0; lL.rotation.set(1.5, 0, -0.2); lR.rotation.set(1.5, 0, 0.2); aL.rotation.set(1.2, 0, -0.1 + Math.sin(t * 15) * 0.1); aR.rotation.set(1.2, 0, 0.1); }
    if (f & PF.HOLDING) { aL.rotation.set(1.75 + s.pitch * 0.4, 0, 0.15); aR.rotation.set(1.75 + s.pitch * 0.4, 0, -0.15); }
    else if (s.item) { aR.rotation.set(1.1 + s.pitch * 0.5 + (f & PF.USING ? Math.sin(t * 40) * 0.04 : 0), 0, 0.05); this.item.rotation.set(-1.1, 0, 0); }
    if (this.punchT > 0) { const k = Math.sin(this.punchT * PI); aR.rotation.set(1.6 * k + 0.2, 0, -0.2 * k); aR.position.z = -0.3 * k; ry += k * 0.5; } else aR.position.z = 0;
    if (this.swingT > 0) { const k = 1 - this.swingT; aR.rotation.set(3.0 - k * 2.6, 0, 0.1); aL.rotation.set(2.8 - k * 2.4, 0, 0.3); rx += (k - 0.4) * -0.7; }
    if (this.socT > 0) { const k = Math.sin((this.socT / 0.7) * PI); if (this.soc === 'five') aR.rotation.set(2.7 * k, 0, 0); else if (this.soc === 'shake') aR.rotation.set(1.4 * k + Math.sin(t * 30) * 0.15, 0, -0.2); else if (this.soc === 'hug') { aL.rotation.set(1.5 * k, 0, 0.5); aR.rotation.set(1.5 * k, 0, -0.5); } else if (this.soc === 'kick') { lR.rotation.x = 1.8 * k; rx = 0.25 * k; } else { aL.rotation.set(2.9 * k, 0, 0); aR.rotation.set(2.9 * k, 0, 0); } }
    if (this.emote) {
      this.emoteT -= dt; if (this.emoteT <= 0 || (sp > 1.5 && this.emote !== 'dance')) this.emote = '';
      const k = t * 9;
      switch (this.emote) {
        case 'wave': aR.rotation.set(0, 0, 2.6 + Math.sin(t * 12) * 0.4); break;
        case 'dance': ry += Math.sin(k * 0.5) * 0.7; y += Math.abs(Math.sin(k)) * 0.16; rz = Math.sin(k) * 0.2; aL.rotation.set(Math.sin(k) * 1.2 + 1.4, 0, -0.6); aR.rotation.set(-Math.sin(k) * 1.2 + 1.4, 0, 0.6); lL.rotation.set(Math.max(0, Math.sin(k)) * 0.9, 0, -0.1); lR.rotation.set(Math.max(0, -Math.sin(k)) * 0.9, 0, 0.1); break;
        case 'laugh': rx = 0.25 + Math.sin(t * 24) * 0.09; y += Math.sin(t * 24) * 0.02; aL.rotation.set(1.1, 0, 0.6); aR.rotation.set(1.1, 0, -0.6); break;
        case 'flex': aL.rotation.set(0, 0, -2.5 + Math.sin(t * 8) * 0.12); aR.rotation.set(0, 0, 2.5 - Math.sin(t * 8) * 0.12); break;
        case 'cry': rx = -0.45; aL.rotation.set(2.4, 0, 0.45); aR.rotation.set(2.4, 0, -0.45); y += Math.sin(t * 18) * 0.015; break;
        case 'tpose': aL.rotation.set(0, 0, -PI / 2); aR.rotation.set(0, 0, PI / 2); lL.rotation.set(0, 0, 0); lR.rotation.set(0, 0, 0); break;
      }
    }
    tl.rotation.set(rx, ry, rz, 'YXZ'); tl.position.y = y;
  }
  dispose() { this.tag?.material.map?.dispose(); this.tag?.material.dispose(); this.mic?.material.dispose(); this.root.removeFromParent(); }
}
export const lookOf = (p: PlayerInfo | Look): Look => ({ char: p.char, hat: p.hat, face: p.face });
