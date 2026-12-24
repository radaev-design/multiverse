import type { EntDef, Q4, V3 } from './types.ts';

export function qAxis(ax: 0 | 1 | 2, a: number): Q4 {
  const s = Math.sin(a / 2), q: Q4 = [0, 0, 0, Math.cos(a / 2)];
  q[ax] = s;
  return q;
}
export function qMul(a: Q4, b: Q4): Q4 {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
const ID: Q4 = [0, 0, 0, 1];

/** Поза кинематического объекта в момент t (секунды симуляции). */
export function poseAt(e: EntDef, t: number, outP: V3): Q4 {
  outP[0] = e.p[0]; outP[1] = e.p[1]; outP[2] = e.p[2];
  let q = e.q ?? ID;
  const m = e.m;
  if (m) {
    const ph = m.ph ?? 0;
    if (m.t === 'sine') {
      const s = Math.sin((t / m.per + ph) * Math.PI * 2);
      outP[0] += m.a[0] * s; outP[1] += m.a[1] * s; outP[2] += m.a[2] * s;
    } else if (m.t === 'spin') {
      q = qMul(qAxis(m.ax, t * m.sp + ph), q);
    } else {
      // маятник: точка подвеса выше на arm
      const a = m.amp * Math.sin((t / m.per + ph) * Math.PI * 2);
      const s = Math.sin(a) * m.arm, c = (1 - Math.cos(a)) * m.arm;
      if (m.ax === 2) outP[0] += s; else outP[2] -= s;
      outP[1] += c;
      q = qMul(qAxis(m.ax, a), q);
    }
  }
  if (e.sw) {
    const k = Math.min(1, Math.max(0, (t - e.sw.at) / e.sw.dur));
    const f = e.sw.on ? k : 1 - k;
    outP[0] += e.sw.off[0] * f; outP[1] += e.sw.off[1] * f; outP[2] += e.sw.off[2] * f;
  }
  return q;
}
