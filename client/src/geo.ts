import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type N3 = [number, number, number];
const tmp = new T.Color(), M = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler();
/** Сборщик: складывает раскрашенные примитивы в одну геометрию = один draw call. */
export class Build {
  g: T.BufferGeometry[] = [];
  add(geo: T.BufferGeometry, c: number, p: N3 = [0, 0, 0], r: N3 = [0, 0, 0], s: N3 = [1, 1, 1], q?: T.Quaternion) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.deleteAttribute('uv');
    g.applyMatrix4(M.compose(new T.Vector3(...p), q ?? Q.setFromEuler(E.set(...r)), new T.Vector3(...s)));
    const n = g.attributes.position.count, a = new Float32Array(n * 3); tmp.set(c);
    for (let i = 0; i < n; i++) { a[i * 3] = tmp.r; a[i * 3 + 1] = tmp.g; a[i * 3 + 2] = tmp.b; }
    g.setAttribute('color', new T.BufferAttribute(a, 3)); this.g.push(g); return this;
  }
  box(c: number, p: N3, s: N3, rad = 0.05, r: N3 = [0, 0, 0], q?: T.Quaternion) { return this.add(new RoundedBoxGeometry(s[0], s[1], s[2], 2, Math.min(rad, Math.min(...s) * 0.45)), c, p, r, [1, 1, 1], q); }
  cube(c: number, p: N3, s: N3, r: N3 = [0, 0, 0]) { return this.add(new T.BoxGeometry(...s), c, p, r); }
  cyl(c: number, p: N3, r0: number, r1: number, h: number, seg = 14, r: N3 = [0, 0, 0]) { return this.add(new T.CylinderGeometry(r0, r1, h, seg), c, p, r); }
  ball(c: number, p: N3, r: number, s: N3 = [1, 1, 1], seg = 12) { return this.add(new T.SphereGeometry(r, seg, Math.round(seg * 0.7)), c, p, [0, 0, 0], s); }
  cone(c: number, p: N3, r0: number, h: number, seg = 12, r: N3 = [0, 0, 0]) { return this.add(new T.ConeGeometry(r0, h, seg), c, p, r); }
  torus(c: number, p: N3, R: number, r0: number, r: N3 = [0, 0, 0], arc = Math.PI * 2, s: N3 = [1, 1, 1]) { return this.add(new T.TorusGeometry(R, r0, 7, 18, arc), c, p, r, s); }
  done() { const o = mergeGeometries(this.g)!; for (const x of this.g) x.dispose(); this.g = []; return o; }
}

/** Общий материал: вершинные цвета + едва заметная разметка пола в мировых координатах (помогает чувствовать скорость). */
export function solidMat(floor = false): T.MeshLambertMaterial {
  const m = new T.MeshLambertMaterial({ vertexColors: true });
  if (floor) {
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;varying vec3 vN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;vN=normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;varying vec3 vN;').replace('#include <color_fragment>',
        '#include <color_fragment>\nif(vN.y>.7){vec2 c=floor(vW.xz*.5);float k=mod(c.x+c.y,2.);diffuseColor.rgb*=.955+.045*k;vec2 f=abs(fract(vW.xz*.5)-.5);diffuseColor.rgb*=1.-.07*step(.485,max(f.x,f.y));}else{diffuseColor.rgb*=.8+.05*step(.5,fract(vW.y*1.2));}');
    };
  }
  return m;
}
let stripe: T.CanvasTexture | null = null;
export function stripeMat(a: string, b = '#1b1d22') {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!;
  x.fillStyle = a; x.fillRect(0, 0, 64, 64); x.fillStyle = b;
  for (const o of [-64, 0, 64]) { x.beginPath(); x.moveTo(o, 64); x.lineTo(o + 32, 64); x.lineTo(o + 96, 0); x.lineTo(o + 64, 0); x.fill(); }
  const t = (stripe = new T.CanvasTexture(c)); t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = T.SRGBColorSpace;
  return new T.MeshLambertMaterial({ map: t });
}
/** Коробка с UV в метрах, чтобы полосы не растягивались. */
export function stripeBox(w: number, h: number, d: number) {
  const g = new T.BoxGeometry(w, h, d), uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) uv.setXY(f * 4 + i, uv.getX(f * 4 + i) * dims[f][0] * 0.7, uv.getY(f * 4 + i) * dims[f][1] * 0.7);
  return g;
}
export function textTex(s: string, o: { fg?: string; bg?: string; size?: number; w?: number; h?: number; stroke?: string; font?: string } = {}) {
  const c = document.createElement('canvas'); c.width = o.w ?? 512; c.height = o.h ?? 128; const x = c.getContext('2d')!;
  if (o.bg) { x.fillStyle = o.bg; x.fillRect(0, 0, c.width, c.height); }
  let z = o.size ?? 64; const f = o.font ?? '"Dela Gothic One"'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  const fam = f + ', sans-serif'; x.font = `${z}px ${fam}`; const mw = c.width * 0.92, w = x.measureText(s).width; if (w > mw) { z *= mw / w; x.font = `${z}px ${fam}`; }
  if (o.stroke) { x.strokeStyle = o.stroke; x.lineWidth = z * 0.2; x.strokeText(s, c.width / 2, c.height / 2); }
  x.fillStyle = o.fg ?? '#16181d'; x.fillText(s, c.width / 2, c.height / 2);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}
