import type { P, Sim } from '../sim.ts';
import { race } from './race.ts';
import { boulder } from './boulder.ts';
import { sumo, tiles, toilet } from './arenas.ts';
import { lobby } from './lobby.ts';

export interface MiniDef {
  id: string;
  /** Вылет = выбывание до конца раунда. */
  lethal: boolean;
  /** Как считать места. */
  rank: 'finish' | 'survive' | 'score';
  dur: number;
  noEvents?: string[];
  build(s: Sim, n: number): void;
  tick?(s: Sim): void;
  /** Мозг бота: выставляет p.inp. */
  bot(s: Sim, p: P): void;
}
export const MINI: Record<string, MiniDef> = { race, boulder, tiles, sumo, toilet, lobby };
