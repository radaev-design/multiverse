import * as T from 'three';
import { textTex } from './geo.ts';
import { L } from './i18n.ts';

const N = 420, M = new T.Matrix4(), Q = new T.Quaternion(), V = new T.Vector3(), SC = new T.Vector3(), E = new T.Euler(), C = new T.Color();
interface Pt { p: T.Vector3; v: T.Vector3; r: number; s: number; t: number; life: number; g: number }
const WORDS: Record<string, [string, string][]> = {
  boom: [['БАБАХ!', 'KABOOM!'], ['БУМ!', 'BOOM!'], ['ХЛОПОК', 'JUST A POP']], hit: [['БАЦ!', 'POW!'], ['ХРЯСЬ!', 'CRUNCH!'], ['ШМЯК!', 'SPLAT!'], ['ТЫДЫЩ!', 'BONK!']],
  squash: [['БЛИН', 'PANCAKE'], ['ПЛЮХ', 'SQUISH']], stomp: [['ТОП!', 'STOMP!']], slip: [['ВЖУХ!', 'WHOOPS!']], five: [['ДАЙ ПЯТЬ!', 'HIGH FIVE!']],
};
export class Fx {
  scene: T.Scene; pts: Pt[] = []; mesh: T.InstancedMesh; next = 0; density = 1; shake = 0;
  waves: { m: T.Mesh; t: number; r: number; life: number }[] = []; words: { s: T.Sprite; t: number }[] = []; marks: { m: T.Mesh; t: number; life: number }[] = []; light: T.PointLight;
  private texs = new Map<string, T.Texture>();
  constructor(scene: T.Scene) {
    this.scene = scene;
    this.mesh = new T.InstancedMesh(new T.IcosahedronGeometry(0.5, 0), new T.MeshLambertMaterial({ emissive: 0x333333 }), N); this.mesh.frustumCulled = false;
    for (let i = 0; i < N; i++) { this.pts.push({ p: new T.Vector3(), v: new T.Vector3(), r: 0, s: 0, t: 1, life: 1, g: 0 }); this.mesh.setMatrixAt(i, M.makeScale(0, 0, 0)); this.mesh.setColorAt(i, C.set(0xffffff)); }
    scene.add(this.mesh); this.light = new T.PointLight(0xffa040, 0, 22, 1.4); scene.add(this.light);
  }
  puff(p: number[], n: number, cols: number[], sp: number, size: number, life = 0.8, g = -12, up = 0.6) {
    n = Math.ceil(n * this.density);
    for (let i = 0; i < n; i++) {
      const k = this.next++ % N, q = this.pts[k];
      q.p.set(p[0], p[1], p[2]); q.v.set(Math.random() - 0.5, Math.random() * up + (up - 0.6) * 0.3, Math.random() - 0.5).normalize().multiplyScalar(sp * (0.4 + Math.random() * 0.8));
      q.s = size * (0.5 + Math.random()); q.t = 0; q.life = life * (0.6 + Math.random() * 0.7); q.g = g; q.r = Math.random() * 9;
      this.mesh.setColorAt(k, C.set(cols[(Math.random() * cols.length) | 0]));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  stream(p: number[], d: number[], cols: number[], sp: number, size: number, spread = 0.12) {
    const k = this.next++ % N, q = this.pts[k];
    q.p.set(p[0], p[1], p[2]); q.v.set(d[0] + (Math.random() - 0.5) * spread, d[1] + (Math.random() - 0.5) * spread, d[2] + (Math.random() - 0.5) * spread).multiplyScalar(sp); q.s = size * (0.6 + Math.random() * 0.8); q.t = 0; q.life = 0.55; q.g = -3; q.r = Math.random() * 9;
    this.mesh.setColorAt(k, C.set(cols[(Math.random() * cols.length) | 0])); this.mesh.instanceColor!.needsUpdate = true;
  }
  word(kind: string, p: number[], size = 1) {
    const l = WORDS[kind]; if (!l || this.words.length > 7) return; const w = l[(Math.random() * l.length) | 0][L()];
    let t = this.texs.get(w); if (!t) this.texs.set(w, (t = textTex(w, { fg: kind === 'boom' ? '#ffc91f' : '#f6f0df', stroke: '#e8281e', size: 92, h: 160 })));
    const s = new T.Sprite(new T.SpriteMaterial({ map: t, depthTest: false, transparent: true })); s.position.set(p[0], p[1] + 1.2, p[2]); s.userData.k = size; s.material.rotation = (Math.random() - 0.5) * 0.4; s.renderOrder = 9; this.scene.add(s); this.words.push({ s, t: 0 });
  }
  wave(p: number[], r: number, col = 0xffd070, life = 0.35) { const m = new T.Mesh(new T.SphereGeometry(1, 20, 14), new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.6, depthWrite: false })); m.position.set(p[0], p[1], p[2]); this.scene.add(m); this.waves.push({ m, t: 0, r, life }); }
  mark(p: number[], life: number) { const m = new T.Mesh(new T.RingGeometry(0.75, 1.1, 28), new T.MeshBasicMaterial({ color: 0xe8281e, transparent: true, side: T.DoubleSide, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(p[0], p[1] + 0.06, p[2]); this.scene.add(m); this.marks.push({ m, t: 0, life }); }
  update(dt: number) {
    for (let i = 0; i < N; i++) {
      const q = this.pts[i]; if (q.t >= q.life) continue;
      q.t += dt; const k = Math.max(0, 1 - q.t / q.life); q.v.y += q.g * dt; q.p.addScaledVector(q.v, dt);
      this.mesh.setMatrixAt(i, M.compose(q.p, Q.setFromEuler(E.set(q.r + q.t * 6, q.r, q.t * 5)), SC.setScalar(q.s * Math.sqrt(k))));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.waves = this.waves.filter((w) => { w.t += dt; const k = w.t / w.life; w.m.scale.setScalar(w.r * (1 - (1 - k) ** 3)); (w.m.material as T.MeshBasicMaterial).opacity = 0.55 * (1 - k); if (k < 1) return true; this.scene.remove(w.m); w.m.geometry.dispose(); (w.m.material as T.Material).dispose(); return false; });
    this.words = this.words.filter((w) => { w.t += dt; const k = Math.min(1, w.t * 9) * (1 + Math.max(0, 0.25 - w.t) * 2) * w.s.userData.k; w.s.scale.set(3.4 * k, 1.06 * k, 1); w.s.position.y += dt * 0.9; w.s.material.opacity = Math.min(1, (0.95 - w.t) * 4); if (w.t < 0.95) return true; this.scene.remove(w.s); w.s.material.dispose(); return false; });
    this.marks = this.marks.filter((w) => { w.t += dt; w.m.scale.setScalar(w.life > 2 ? 2 + Math.sin(w.t * 14) * 0.15 : 1 + Math.sin(w.t * 18) * 0.12); if (w.t < w.life) return true; this.scene.remove(w.m); w.m.geometry.dispose(); (w.m.material as T.Material).dispose(); return false; });
    this.light.intensity *= Math.exp(-dt * 9); this.shake *= Math.exp(-dt * 6);
  }
  clear() { for (const w of this.waves) this.scene.remove(w.m); for (const w of this.words) this.scene.remove(w.s); for (const w of this.marks) this.scene.remove(w.m); this.waves = []; this.words = []; this.marks = []; for (const q of this.pts) q.t = q.life; for (let i = 0; i < N; i++) this.mesh.setMatrixAt(i, M.makeScale(0, 0, 0)); V.set(0, 0, 0); }
}
