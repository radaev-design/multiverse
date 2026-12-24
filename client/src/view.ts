import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { poseAt } from '../../shared/motion.ts';
import type { EntDef, ItemId, V3 } from '../../shared/types.ts';
import { Build, stripeBox, stripeMat, textTex } from './geo.ts';
import { L } from './i18n.ts';
import { MAT, MAT_FLOOR, entGeo, itemGeo } from './models.ts';

const THEMES: Record<string, { top: number; mid: number; bot: number; fog: number; far: number; hemi: [number, number, number]; sun: [number, number]; stars?: boolean; city: boolean }> = {
  day: { top: 0x2f86bd, mid: 0x9fd6df, bot: 0xf9e2b0, fog: 0xc3dfdc, far: 210, hemi: [0xeaf6ff, 0xb59a78, 1.75], sun: [0xfff0cf, 2.3], city: true },
  dusk: { top: 0x232b5c, mid: 0xa94f78, bot: 0xffb168, fog: 0xb36d78, far: 190, hemi: [0xffdcc8, 0x6a4a78, 1.7], sun: [0xffcf9a, 2.2], city: true },
  night: { top: 0x060a1c, mid: 0x1b2a58, bot: 0x6a4488, fog: 0x27305c, far: 170, hemi: [0xb9c8ff, 0x4a3a66, 1.7], sun: [0xe4e8ff, 1.9], stars: true, city: true },
  cave: { top: 0x23130c, mid: 0x5a3520, bot: 0xa85c2a, fog: 0x5a3520, far: 130, hemi: [0xffe6c4, 0x9a7050, 2.3], sun: [0xffdcae, 2], city: false },
};
interface Sample { t: number; p: V3; q: number[] }
export interface Obj { def: EntDef; o: T.Object3D; s: Sample[]; still: boolean; stream: boolean; born: number; press: number; kind: string }
interface Inst { mesh: T.InstancedMesh; ids: number[]; st: Map<number, { i: number; def: EntDef; shake: number; fall: number; gone: boolean }> ; live: Set<number> }

const M = new T.Matrix4(), QQ = new T.Quaternion(), P = new T.Vector3(), S1 = new T.Vector3(1, 1, 1), QB = new T.Quaternion();

export class View {
  scene = new T.Scene(); cam = new T.PerspectiveCamera(70, 1, 0.08, 420); r: T.WebGLRenderer; sun = new T.DirectionalLight(0xffffff, 2); hemi = new T.HemisphereLight(0xffffff, 0x888888, 1.6);
  sky: T.Mesh; group = new T.Group(); objs = new Map<number, Obj>(); inst: Inst[] = []; city = new T.Group(); quality = 2; mats: Record<string, T.Material> = {}; discoT = 0; baseHemi = 1.6;
  constructor(cv: HTMLCanvasElement) {
    this.r = new T.WebGLRenderer({ canvas: cv, antialias: devicePixelRatio < 2, powerPreference: 'high-performance' });
    this.r.toneMapping = T.NeutralToneMapping; this.r.toneMappingExposure = 1.02; this.r.shadowMap.enabled = true; this.r.shadowMap.type = T.PCFShadowMap;
    this.sky = new T.Mesh(new T.SphereGeometry(380, 24, 16), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: new T.Color() }, b: { value: new T.Color() }, c: { value: new T.Color() }, st: { value: 0 } },
      vertexShader: 'varying vec3 v;void main(){v=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'varying vec3 v;uniform vec3 a,b,c;uniform float st;float h(vec3 p){return fract(sin(dot(p,vec3(12.98,78.23,37.71)))*43758.54);}void main(){vec3 n=normalize(v);float y=n.y;vec3 k=y>0.?mix(b,a,smoothstep(0.,.62,y)):mix(b,c,smoothstep(0.,-.55,y));vec3 g=floor(n*95.);float s=step(.9965,h(g))*smoothstep(.0,.3,y+.15);gl_FragColor=vec4(k+st*s,1.);\n#include <colorspace_fragment>\n}' }));
    this.sky.renderOrder = -1; this.sky.frustumCulled = false;
    this.sun.castShadow = true; this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.03; const c = this.sun.shadow.camera; c.near = 1; c.far = 90;
    this.scene.add(this.sky, this.sun, this.sun.target, this.hemi, this.group, this.city, this.cam);
    this.mats = { bar: stripeMat('#ffc91f'), red: stripeMat('#f6f0df', '#e8281e'), trap: stripeMat('#e0a83a', '#33363d') };
    this.buildCity(); this.theme('dusk'); this.setQuality(2);
  }
  setQuality(q: number) {
    this.quality = q; const dpr = Math.min(devicePixelRatio, [0.85, 1.25, 2][q]); this.r.setPixelRatio(dpr);
    const sh = q > 0; if (this.sun.castShadow !== sh) this.sun.castShadow = sh;
    const s = q === 2 ? 2048 : 1024, w = q === 2 ? 26 : 18; if (this.sun.shadow.mapSize.x !== s) { this.sun.shadow.mapSize.set(s, s); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    const c = this.sun.shadow.camera; c.left = c.bottom = -w; c.right = c.top = w; c.updateProjectionMatrix(); this.city.visible = true; this.resize();
  }
  resize() { this.r.setSize(innerWidth, innerHeight, false); this.cam.aspect = innerWidth / innerHeight; this.cam.updateProjectionMatrix(); }
  theme(n: string) {
    const t = THEMES[n] ?? THEMES.day, u = (this.sky.material as T.ShaderMaterial).uniforms;
    u.a.value.setHex(t.top); u.b.value.setHex(t.mid); u.c.value.setHex(t.bot); u.st.value = t.stars ? 0.9 : 0;
    this.scene.fog = new T.Fog(t.fog, t.far * 0.3, t.far); this.hemi.color.setHex(t.hemi[0]); this.hemi.groundColor.setHex(t.hemi[1]); this.hemi.intensity = this.baseHemi = t.hemi[2]; this.sun.color.setHex(t.sun[0]); this.sun.intensity = t.sun[1]; this.city.visible = t.city;
  }
  /** Фон: панельки соседних вселенных, часть вверх ногами. */
  private buildCity() {
    const c = document.createElement('canvas'); c.width = 128; c.height = 256; const x = c.getContext('2d')!; x.fillStyle = '#b9b2a4'; x.fillRect(0, 0, 128, 256);
    for (let r = 0; r < 12; r++) for (let k = 0; k < 6; k++) { x.fillStyle = '#8f897d'; x.fillRect(k * 21.3, r * 21.3, 21.3, 1.5); x.fillRect(k * 21.3, r * 21.3, 1.5, 21.3); x.fillStyle = Math.random() < 0.38 ? '#ffd98a' : '#4b5a68'; x.fillRect(k * 21.3 + 5, r * 21.3 + 6, 11, 10); if (Math.random() < 0.25) { x.fillStyle = '#7d5d43'; x.fillRect(k * 21.3 + 3, r * 21.3 + 13, 15, 6); } }
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; const n = 18, m = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshLambertMaterial({ map: t }), n), rock = new T.InstancedMesh(new T.ConeGeometry(0.75, 1, 6), new T.MeshLambertMaterial({ color: 0x7b6a5c, flatShading: true }), n);
    const col = new T.Color(), tint = [0xffffff, 0xffe0cc, 0xd8ecf5, 0xf5f0c8];
    for (let i = 0; i < n; i++) {
      const sd = i % 2 ? 1 : -1, h = 26 + ((i * 37) % 30), w = 15 + ((i * 13) % 12), px = sd * (62 + ((i * 53) % 75)), pz = -200 + i * 17, py = -34 + ((i * 29) % 60), flip = i % 5 === 0;
      QQ.setFromEuler(new T.Euler(flip ? Math.PI : 0, i * 0.7, ((i % 3) - 1) * 0.12)); m.setMatrixAt(i, M.compose(P.set(px, py, pz), QQ, new T.Vector3(w, h, w * 0.55))); m.setColorAt(i, col.setHex(tint[i % 4]));
      const down = new T.Vector3(0, -h / 2 - 7, 0).applyQuaternion(QQ); QB.copy(QQ).multiply(new T.Quaternion(1, 0, 0, 0)); rock.setMatrixAt(i, M.compose(P.set(px, py, pz).add(down), QB, new T.Vector3(w, 14, w * 0.7)));
    }
    m.frustumCulled = rock.frustumCulled = false; this.city.add(m, rock);
  }

  clear() {
    this.group.traverse((o) => { const m = o as T.Mesh; if (m.isMesh && m.userData.own) { m.geometry.dispose(); const mt = m.material as T.MeshBasicMaterial; if (m.userData.ownMat) { mt.map?.dispose(); mt.dispose(); } } if ((m as any).isInstancedMesh) (m as unknown as T.InstancedMesh).dispose(); });
    this.group.clear(); this.objs.clear(); this.inst = [];
  }
  load(ents: EntDef[], hid: number[], theme: string) {
    this.clear(); this.theme(theme);
    const st = new Build(), gr = new Map<string, EntDef[]>();
    for (const e of ents) {
      if (e.b !== 'dyn' && !e.m && !e.sw && ['floor', 'wall', 'post', 'pad', 'lamp'].includes(e.k)) {
        const q = e.q ? QQ.set(...e.q).clone() : undefined;
        if (e.s === 'box') st.add(new RoundedBoxGeometry(e.d[0] * 2, e.d[1] * 2, e.d[2] * 2, 1, Math.min(0.07, Math.min(...e.d) * 0.6)), e.c ?? 0xcccccc, e.p, [0, 0, 0], [1, 1, 1], q);
        else st.cyl(e.c ?? 0xcccccc, e.p, e.d[0], e.d[0], e.d[1] * 2, 20);
      } else if (e.k === 'tile' || e.k === 'plank') { if (!gr.has(e.k)) gr.set(e.k, []); gr.get(e.k)!.push(e); } else this.add(e, true);
    }
    if (st.g.length) { const m = new T.Mesh(st.done(), MAT_FLOOR); m.receiveShadow = m.castShadow = true; m.userData.own = true; this.group.add(m); }
    for (const [, l] of gr) {
      const d = l[0].d, g = l[0].s === 'hex' ? new Build().cyl(0xffffff, [0, 0, 0], d[0], d[0] * 0.95, d[1] * 2, 6).done() : new Build().box(0xffffff, [0, 0, 0], [d[0] * 2, d[1] * 2, d[2] * 2], 0.05).done();
      const m = new T.InstancedMesh(g, MAT, l.length); m.receiveShadow = true; m.castShadow = l[0].s !== 'hex'; m.frustumCulled = false; m.userData.own = true;
      const s: Inst = { mesh: m, ids: l.map((e) => e.id), st: new Map(), live: new Set() }, c = new T.Color();
      l.forEach((e, i) => { s.st.set(e.id, { i, def: e, shake: 0, fall: 0, gone: hid.includes(e.id) }); m.setMatrixAt(i, hid.includes(e.id) ? M.makeScale(0, 0, 0) : M.compose(P.set(...e.p), QQ.identity(), S1)); m.setColorAt(i, c.setHex(e.c ?? 0xffffff)); });
      this.inst.push(s); this.group.add(m);
    }
  }
  add(e: EntDef, initial = false) {
    const o = this.make(e); o.position.set(...e.p); if (e.q) o.quaternion.set(...e.q);
    const stream = e.b === 'dyn' || (e.b === 'kin' && !e.m && !e.sw);
    this.group.add(o); this.objs.set(e.id, { def: e, o, s: [{ t: -1, p: [...e.p], q: e.q ?? [0, 0, 0, 1] }], still: true, stream, born: initial ? 1 : 0, press: 0, kind: e.k });
  }
  private make(e: EntDef): T.Object3D {
    const c = e.c ?? 0xcccccc, d = e.d;
    const mesh = (g: T.BufferGeometry, m: T.Material = MAT, own = false) => { const x = new T.Mesh(g, m); x.castShadow = x.receiveShadow = true; x.userData.own = own; return x; };
    if (e.k.startsWith('item:')) { const g = new T.Group(), m = mesh(itemGeo(e.k.slice(5) as ItemId)); m.position.set(0, 0.25, 0.35); m.scale.setScalar(0.95); g.add(m); const ring = new T.Mesh(new T.RingGeometry(0.5, 0.6, 24), new T.MeshBasicMaterial({ color: 0xffc91f, transparent: true, opacity: 0.8, side: T.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = -0.24; ring.userData.own = ring.userData.ownMat = true; g.add(ring); g.userData.spin = m; return g; }
    if (e.k === 'button') {
      const g = new T.Group(); g.add(mesh(new Build().cyl(0x1b1d22, [0, -0.14, 0], 0.36, 0.46, 0.62, 16).cyl(0xf2c230, [0, 0.17, 0], 0.55, 0.55, 0.1, 20).done(), MAT, true)); const cap = mesh(new Build().cyl(0xe8281e, [0, 0.3, 0], 0.38, 0.42, 0.22, 20).done(), MAT, true); g.add(cap); g.userData.cap = cap;
      if (e.label) g.add(this.label(e.label[L()], 1.35, 2.3, '#ffc91f')); return g;
    }
    if (e.k === 'finish' || e.k === 'sign') {
      const m = new T.Mesh(new T.PlaneGeometry(d[0] * 2, d[1] * 2), new T.MeshBasicMaterial({ map: textTex(e.label?.[L()] ?? '', { bg: e.k === 'finish' ? '#e8281e' : '#ffc91f', fg: e.k === 'finish' ? '#f6f0df' : '#16181d', size: 110, w: 1024, h: Math.max(96, Math.round((1024 * d[1]) / d[0])) }), side: T.DoubleSide })); m.userData.own = m.userData.ownMat = true; m.position.z = 0.02;
      const g = new T.Group(), back = mesh(new T.BoxGeometry(d[0] * 2.04, d[1] * 2.2, 0.12), this.mats.bar, true); back.position.z = -0.08; g.add(m, back); if (e.k === 'sign') g.rotation.y = 0; return g;
    }
    if (e.k === 'gate') return mesh(stripeBox(d[0] * 2, d[1] * 2, d[2] * 2), this.mats.bar, true);
    if (['bar', 'hurdle'].includes(e.k)) return mesh(stripeBox(d[0] * 2, d[1] * 2, d[2] * 2), e.k === 'bar' ? this.mats.red : this.mats.bar, true);
    if (e.k === 'gatedoor') return mesh(stripeBox(d[0] * 2, d[1] * 2, d[2] * 2), this.mats.red, true);
    if (e.k === 'trap') { const g = new T.Group(); g.add(mesh(new T.BoxGeometry(d[0] * 2, d[1] * 2, d[2] * 2), this.mats.trap, true), mesh(new Build().box(c, [0, 0.012, 0], [d[0] * 1.72, d[1] * 2, d[2] * 1.76], 0.02).done(), MAT, true)); return g; }
    const g = entGeo(e.k, d, c); if (g) { const m = mesh(g); if (e.k === 'cannon' && e.label) { const w = new T.Group(); w.add(m, this.label(e.label[L()], 2.2, 2.6, '#f6f0df')); return w; } return m; }
    if (e.s === 'box') return mesh(new Build().box(c, [0, 0, 0], [d[0] * 2, d[1] * 2, d[2] * 2], 0.07).done(), e.k === 'floor' ? MAT_FLOOR : MAT, true);
    if (e.s === 'ball') return mesh(new Build().ball(c, [0, 0, 0], d[0]).done(), MAT, true);
    return mesh(new Build().cyl(c, [0, 0, 0], d[0], d[0], d[1] * 2, 18).done(), MAT, true);
  }
  label(s: string, y: number, w: number, fg: string) { const x = new T.Sprite(new T.SpriteMaterial({ map: textTex(s, { fg, stroke: '#16181d', size: 56, h: 96 }), transparent: true, depthWrite: false })); x.scale.set(w, w * 0.1875, 1); x.position.y = y; return x; }

  remove(id: number, why: string) {
    const o = this.objs.get(id);
    if (o) { this.group.remove(o.o); this.objs.delete(id); return; }
    if (why === 'drop') return;
    for (const s of this.inst) { const x = s.st.get(id); if (x && !x.fall) { x.fall = 0.01; s.live.add(id); } }
  }
  shake(id: number) { for (const s of this.inst) { const x = s.st.get(id); if (x) { x.shake = 0.01; s.live.add(id); } } }
  drop(id: number) { for (const s of this.inst) { const x = s.st.get(id); if (x) { x.shake = 0; x.fall = 0.01; s.live.add(id); } } }
  back(id: number) { for (const s of this.inst) { const x = s.st.get(id); if (x) { x.shake = x.fall = 0; x.gone = false; s.mesh.setMatrixAt(x.i, M.compose(P.set(...x.def.p), QQ.identity(), S1)); s.mesh.instanceMatrix.needsUpdate = true; s.live.delete(id); } } }
  push(id: number, t: number, p: V3, q: number[]) {
    const o = this.objs.get(id); if (!o) return; const l = o.s.at(-1)!;
    if (t - l.t > 0.2) o.s = [{ t: t - 0.05, p: l.p, q: l.q }]; // проснулся после покоя
    o.s.push({ t, p, q }); if (o.s.length > 7) o.s.shift();
  }

  /** rt — время показа чужих объектов, pt — предсказанное время для кинематики. */
  update(dt: number, rt: number, pt: number, t: number, moved: (id: number, p: V3, q: number[], still: boolean) => void) {
    const tp: V3 = [0, 0, 0];
    for (const x of this.objs.values()) {
      const e = x.def;
      if (e.m || e.sw) { const q = poseAt(e, pt, tp); x.o.position.set(tp[0], tp[1], tp[2]); x.o.quaternion.set(q[0], q[1], q[2], q[3]); }
      else if (x.stream) {
        const s = x.s; let a = s[0], b = s[0];
        for (let i = s.length - 1; i >= 0; i--) if (s[i].t <= rt) { a = s[i]; b = s[i + 1] ?? s[i]; break; }
        const k = b.t > a.t ? Math.min(1, Math.max(0, (rt - a.t) / (b.t - a.t))) : 1;
        x.o.position.set(a.p[0] + (b.p[0] - a.p[0]) * k, a.p[1] + (b.p[1] - a.p[1]) * k, a.p[2] + (b.p[2] - a.p[2]) * k);
        x.o.quaternion.set(a.q[0], a.q[1], a.q[2], a.q[3]).slerp(QQ.set(b.q[0], b.q[1], b.q[2], b.q[3]), k);
        const v = b.t > a.t ? Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]) / (b.t - a.t) : 0;
        moved(e.id, x.o.position.toArray() as V3, x.o.quaternion.toArray(), v < 0.6);
        if (e.k === 'bomb') x.o.scale.setScalar(1 + Math.max(0, Math.sin(t * 26)) * 0.28);
      }
      if (x.born < 1) { x.born = Math.min(1, x.born + dt * 5); x.o.scale.setScalar(0.3 + 0.7 * x.born); }
      const sp = x.o.userData.spin as T.Object3D | undefined; if (sp) { x.o.quaternion.identity(); sp.rotation.y = t * 1.6 + e.id; sp.position.set(Math.sin(sp.rotation.y) * 0.4, 0.3 + Math.sin(t * 2.5 + e.id) * 0.08, Math.cos(sp.rotation.y) * 0.4); }
      if (x.press > 0) { x.press = Math.max(0, x.press - dt); const c = x.o.userData.cap; if (c) { c.position.y = -0.14 * Math.min(1, x.press * 6); } }
    }
    for (const s of this.inst) if (s.live.size) {
      for (const id of s.live) {
        const x = s.st.get(id)!; let y = x.def.p[1], ang = 0, dx = 0, sc = 1;
        if (x.shake > 0) { x.shake += dt; dx = Math.sin(x.shake * 70) * 0.05; y -= Math.min(0.1, x.shake * 0.25); }
        if (x.fall > 0) { x.fall += dt; y -= 9 * x.fall * x.fall; ang = x.fall * ((id % 5) - 2) * 0.8; sc = Math.max(0, 1 - Math.max(0, x.fall - 0.6) * 2); if (sc <= 0) { x.gone = true; s.live.delete(id); } }
        s.mesh.setMatrixAt(x.i, M.compose(P.set(x.def.p[0] + dx, y, x.def.p[2]), QQ.setFromEuler(new T.Euler(ang, 0, ang * 0.7)), new T.Vector3(sc, sc, sc)));
      }
      s.mesh.instanceMatrix.needsUpdate = true;
    }
    if (this.discoT > 0) { this.discoT -= dt; this.hemi.color.setHSL((t * 0.9) % 1, 0.9, 0.6); this.hemi.intensity = 2.2 + Math.sin(t * 14); if (this.discoT <= 0) { this.hemi.color.setHex(0xffffff); this.hemi.intensity = this.baseHemi; } }
  }
  render(focus: T.Vector3) {
    const d = P.set(12, 34, 15); this.sun.target.position.copy(focus); this.sun.position.copy(focus).add(d); this.sky.position.copy(this.cam.position); this.city.position.z = Math.min(0, focus.z * 0.25);
    this.r.render(this.scene, this.cam);
  }
}
