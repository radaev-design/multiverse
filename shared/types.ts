// Общие для клиента и сервера типы, константы и протокол.
export type V3 = [number, number, number];
export type Q4 = [number, number, number, number];

export const DT = 1 / 60;
export const SNAP_EVERY = 3; // снапшот раз в 3 тика = 20 Гц
export const MAX_PLAYERS = 20;
export const PROTO = 1;

export const BTN = { JUMP: 1, DIVE: 2, USE: 4, GRAB: 8, INTERACT: 16, DROP: 32 } as const;

/** Флаги состояния игрока в снапшоте. */
export const PF = { RAG: 1, GROUND: 2, OUT: 4, HELD: 8, RIDE: 16, DIVE: 32, HOLDING: 64, USING: 128 } as const;
/** Состояния, в которых клиент НЕ предсказывает движение, а следует за сервером. */
export const PF_REMOTE = PF.RAG | PF.OUT | PF.HELD | PF.RIDE;

export const GROUP = {
  WORLD: (0x0001 << 16) | 0xffff,
  PLAYER: (0x0002 << 16) | 0x0007,
  DYN: (0x0004 << 16) | 0x000f,
  HELD: (0x0008 << 16) | 0x0005,
  PICKUP: (0x0010 << 16) | 0x0001,
} as const;

export const CAP_R = 0.42;
export const CAP_H = 0.38;

export type Shape = 'box' | 'cyl' | 'ball' | 'hex';

/** Детерминированное движение: сервер и клиент считают позу по одному и тому же времени. */
export type Motion =
  | { t: 'sine'; a: V3; per: number; ph?: number }
  | { t: 'spin'; ax: 0 | 1 | 2; sp: number; ph?: number }
  | { t: 'swing'; ax: 0 | 1 | 2; amp: number; per: number; ph?: number; arm: number };

export interface EntDef {
  id: number;
  k: string; // визуальный вид: 'floor', 'barrel', 'item:hammer', ...
  s: Shape;
  d: V3; // box: полуразмеры; cyl/hex: [радиус, полувысота, 0]; ball: [радиус,0,0]
  p: V3;
  q?: Q4;
  c?: number;
  b: 'fixed' | 'kin' | 'dyn' | 'none'; // none — только картинка
  m?: Motion;
  /** Переключаемое смещение (двери, люки, мосты). */
  sw?: { off: V3; dur: number; on: boolean; at: number };
  f?: number;
  r?: number;
  label?: [string, string]; // ru, en
}

export interface Mods {
  g: V3;
  ice: boolean;
  legs: boolean;
}
export const G0 = -23;
export const defaultMods = (): Mods => ({ g: [0, G0, 0], ice: false, legs: false });

export type Phase = 'lobby' | 'intro' | 'play' | 'roundEnd' | 'results';

export interface PlayerInfo {
  id: number;
  name: string;
  level: number;
  char: string;
  hat: string;
  face: string;
  bot: boolean;
  on: boolean;
  score: number;
  wins: number;
}

export interface RoomInfo {
  code: string;
  pub: boolean;
  host: number;
  mode: ModeId;
  rounds: number;
  bots: number;
  phase: Phase;
  round: number;
  mini: string;
  until: number; // время симуляции, когда фаза закончится
  players: PlayerInfo[];
}

export type ModeId = 'chaos' | 'last' | 'parkour';
export const MODES: Record<ModeId, { ru: string; en: string; dru: string; den: string; minis: string[] }> = {
  chaos: {
    ru: 'Chaos Party', en: 'Chaos Party',
    dru: 'Все испытания вперемешку. Правила меняются быстрее, чем друзья.',
    den: 'Every challenge shuffled. Rules change faster than your friends do.',
    minis: ['race', 'tiles', 'sumo', 'toilet', 'boulder'],
  },
  last: {
    ru: 'Последний выживший', en: 'Last Man Standing',
    dru: 'Арена исчезает. Дружба — ещё быстрее.',
    den: 'The arena disappears. Friendship goes first.',
    minis: ['tiles', 'sumo'],
  },
  parkour: {
    ru: 'Паркур-хаос', en: 'Parkour Chaos',
    dru: 'Бежать, прыгать, закрывать дверь перед носом товарища.',
    den: 'Run, jump, slam doors in your buddy’s face.',
    minis: ['race', 'boulder'],
  },
};

export const MINIS: Record<string, { ru: string; en: string; dru: string; den: string }> = {
  race: {
    ru: 'Короткий путь', en: 'The Shortcut',
    dru: 'Добеги до финиша. Кнопки по дороге открывают люки и убирают мост — у тех, кто сзади.',
    den: 'Reach the finish. Buttons along the way open trapdoors and pull the bridge — on whoever is behind.',
  },
  tiles: {
    ru: 'Пол по договору', en: 'Leased Floor',
    dru: 'Плитка исчезает после первого шага. Последний на ногах забирает раунд.',
    den: 'Tiles vanish after one step. Last one standing takes the round.',
  },
  sumo: {
    ru: 'Совещание на крыше', en: 'Rooftop Meeting',
    dru: 'Скинь коллег с крыши. Крыша тоже уменьшается. Предметы падают сверху.',
    den: 'Shove colleagues off the roof. The roof shrinks too. Items drop from above.',
  },
  toilet: {
    ru: 'Золотой унитаз', en: 'The Golden Toilet',
    dru: 'Держи унитаз — капают очки. Один из них фальшивый и очень обидчивый.',
    den: 'Hold the toilet to score. One of them is fake and takes it personally.',
  },
  boulder: {
    ru: 'Беги, брат', en: 'Run, Bro',
    dru: 'Сзади шар. Впереди ворота. За воротами кнопка, которая закрывает ворота.',
    den: 'Boulder behind. Gates ahead. Past each gate, a button that shuts it.',
  },
};

/** Подсказка контекстного действия (сервер решает, что доступно). */
export const HINT = { NONE: 0, BUTTON: 1, HELP: 2, CART: 3, CANNON: 4, FIVE: 5 } as const;

export const EMOTES = ['wave', 'dance', 'laugh', 'flex', 'cry', 'tpose'] as const;
export const SOCIAL = ['five', 'shake', 'hug', 'kick', 'boost'] as const;
export type Emote = (typeof EMOTES)[number];
export type Social = (typeof SOCIAL)[number];

export const ITEMS = ['hammer', 'banana', 'sticky', 'fan', 'magnet', 'water', 'vacuum', 'anvil', 'fish'] as const;
export type ItemId = (typeof ITEMS)[number];
export const ITEM_NAMES: Record<ItemId, [string, string]> = {
  hammer: ['Молот премирования', 'Bonus Hammer'],
  banana: ['Банановая кожура', 'Banana Peel'],
  sticky: ['Липкая бомба', 'Sticky Bomb'],
  fan: ['Карманный вентилятор', 'Pocket Fan'],
  magnet: ['Гигантский магнит', 'Giant Magnet'],
  water: ['Водяная пушка', 'Water Cannon'],
  vacuum: ['Пылесос', 'Vacuum'],
  anvil: ['Наковальня по вызову', 'Anvil on Demand'],
  fish: ['Карающая рыба', 'Punishing Fish'],
};

export interface Award { id: string; pid: number; name: string; n?: number }
export interface ResultRow { pid: number; name: string; score: number; place: number; xp: number; coins: number; level: number; up: boolean }
