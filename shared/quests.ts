export type Metric = 'kos' | 'falls' | 'buttons' | 'saves' | 'pickups' | 'roundWins' | 'matches' | 'betrayals' | 'fives' | 'wins' | 'trapKos' | 'selfTrap' | 'flight';
export interface Quest { id: string; m: Metric; n: number; ru: string; en: string; xp: number; coins: number }
const q = (id: string, m: Metric, n: number, ru: string, en: string, xp: number, coins: number): Quest => ({ id, m, n, ru, en, xp, coins });
export const DAILY: Quest[] = [
  q('d_kos', 'kos', 8, 'Скинь 8 человек', 'Knock off 8 players', 80, 60),
  q('d_btn', 'buttons', 6, 'Нажми 6 кнопок, не думая', 'Press 6 buttons without thinking', 60, 50),
  q('d_save', 'saves', 3, 'Подними 3 упавших', 'Help up 3 fallen players', 60, 50),
  q('d_match', 'matches', 3, 'Доиграй 3 матча', 'Finish 3 matches', 90, 70),
  q('d_fall', 'falls', 10, 'Упади 10 раз. Ты справишься', 'Fall 10 times. You can do it', 40, 40),
  q('d_pick', 'pickups', 12, 'Подбери 12 предметов', 'Pick up 12 items', 50, 40),
  q('d_win', 'roundWins', 2, 'Выиграй 2 раунда', 'Win 2 rounds', 80, 60),
  q('d_five', 'fives', 3, 'Обменяйся 3 рукопожатиями или «пятюнями»', 'Trade 3 handshakes or high-fives', 50, 40),
];
export const WEEKLY: Quest[] = [
  q('w_kos', 'kos', 50, 'Скинь 50 человек за неделю', 'Knock off 50 players this week', 350, 250),
  q('w_bet', 'betrayals', 10, 'Предай 10 друзей за неделю', 'Betray 10 friends this week', 350, 250),
  q('w_match', 'matches', 15, 'Доиграй 15 матчей за неделю', 'Finish 15 matches this week', 400, 300),
  q('w_trap', 'trapKos', 12, '12 жертв люков и ворот за неделю', '12 trap victims this week', 350, 250),
];
export const ACH: Quest[] = [
  q('a_first', 'kos', 1, 'Первый пошёл', 'First One Out', 20, 20), q('a_kos100', 'kos', 100, 'Отдел кадров', 'HR Department', 200, 200),
  q('a_fall50', 'falls', 50, 'Почётный испытатель гравитации', 'Gravity Test Pilot', 100, 100), q('a_bet1', 'betrayals', 1, 'И ты, Брут', 'Et Tu', 30, 30),
  q('a_bet25', 'betrayals', 25, 'Друзей не осталось', 'No Friends Left', 200, 200), q('a_btn50', 'buttons', 50, 'Палец-саботажник', 'Saboteur Finger', 100, 100),
  q('a_save10', 'saves', 10, 'Подозрительно добрый', 'Suspiciously Kind', 100, 100), q('a_win1', 'wins', 1, 'Лучший из худших', 'Best of the Worst', 50, 50),
  q('a_win10', 'wins', 10, 'Невыносимый', 'Unbearable', 250, 250), q('a_self5', 'selfTrap', 5, 'Гений тактики', 'Tactical Genius', 60, 60),
  q('a_fly40', 'flight', 40, 'Международный рейс', 'International Flight', 80, 80), q('a_match25', 'matches', 25, 'Зашёл на 15 минут', 'Just 15 Minutes', 200, 200),
];
const h = (s: string) => { let x = 2166136261; for (const c of s) x = Math.imul(x ^ c.charCodeAt(0), 16777619); return x >>> 0; };
function choose(l: Quest[], n: number, key: string) { return [...l].sort((a, b) => h(key + a.id) - h(key + b.id)).slice(0, n); }
export const dayKey = (d = new Date()) => d.toISOString().slice(0, 10);
export const weekKey = (d = new Date()) => 'w' + Math.floor((d.getTime() / 864e5 + 3) / 7);
export const activeQuests = (d = new Date()) => [
  ...choose(DAILY, 3, dayKey(d)).map((x) => ({ ...x, period: dayKey(d) })),
  ...choose(WEEKLY, 2, weekKey(d)).map((x) => ({ ...x, period: weekKey(d) })),
];
