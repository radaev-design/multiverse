// Funny Moments: титулы матча по реальной статистике, а не наугад.
import type { Award } from '../shared/types.ts';
import { DEATHS } from '../shared/quips.ts';
import type { Stats } from './sim.ts';

export interface Contestant { id: number; name: string; score: number; stats: Stats }
export function awards(list: Contestant[]): Award[] {
  const out: Award[] = [];
  const top = (id: string, f: (c: Contestant) => number, min: number, round = (x: number) => Math.round(x)) => {
    const b = [...list].sort((a, z) => f(z) - f(a) || a.score - z.score)[0];
    if (b && f(b) >= min) out.push({ id, pid: b.id, name: b.name, n: round(f(b)) });
  };
  top('betrayal', (c) => c.stats.betrayals, 1);
  top('fail', (c) => c.stats.falls, 2);
  top('flight', (c) => c.stats.flight, 10);
  top('saboteur', (c) => c.stats.trapKos, 1);
  top('self', (c) => c.stats.selfTrap, 1);
  top('hero', (c) => c.stats.saves, 1);
  top('king', (c) => c.stats.chaos, 5);
  if (list.length > 2) {
    const u = [...list].sort((a, z) => a.stats.useful - z.stats.useful || a.score - z.score)[0];
    out.push({ id: 'useless', pid: u.id, name: u.name, n: u.stats.useful });
  }
  const win = [...list].sort((a, z) => z.score - a.score)[0];
  if (win && win.stats.falls >= 5 && win.score > 0) out.push({ id: 'upset', pid: win.id, name: win.name, n: win.stats.falls });
  for (const cause of Object.keys(DEATHS)) {
    const v = list.find((c) => c.stats.deaths.includes(cause));
    if (v) { out.push({ id: 'death', pid: v.id, name: v.name, n: Object.keys(DEATHS).indexOf(cause) }); break; }
  }
  // не больше двух титулов в одни руки и шесть всего — иначе это уже биография
  const cnt = new Map<number, number>();
  return out.filter((a) => { const k = cnt.get(a.pid) ?? 0; cnt.set(a.pid, k + 1); return k < 2; }).slice(0, 7);
}
