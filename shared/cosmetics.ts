// Каталог косметики. Только внешность: на геймплей не влияет ничего.
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';
export const RARITY: Record<Rarity, { ru: string; en: string; c: string }> = {
  common: { ru: 'Обычный', en: 'Common', c: '#b9b4a6' },
  rare: { ru: 'Редкий', en: 'Rare', c: '#4fb3d9' },
  epic: { ru: 'Эпический', en: 'Epic', c: '#c86bd8' },
  legendary: { ru: 'Легендарный', en: 'Legendary', c: '#ff8a2a' },
  mythic: { ru: 'Мифический', en: 'Mythic', c: '#ff3d52' },
};
export interface CharDef {
  id: string; ru: string; en: string; r: Rarity; price: number;
  skin: number; top: number; pants: number; shoes: number;
  pat?: 'stripes' | 'suit' | 'overall' | 'vest' | 'dots' | 'belly' | 'panel' | 'apron';
  pc?: number; // цвет узора
  hat: string; face: string;
}
const S = 0xf0b48c, S2 = 0xc98457, S3 = 0x8a5434;
export const CHARS: CharDef[] = [
  { id: 'valera', ru: 'Валера-универсал', en: 'Valera the Handyman', r: 'common', price: 0, skin: S, top: 0xf4f1e6, pants: 0x3557a5, shoes: 0x2b2b30, pat: 'stripes', pc: 0x3b6fb5, hat: 'none', face: 'stache' },
  { id: 'stroitel', ru: 'Прораб без проекта', en: 'Foreman, No Plan', r: 'common', price: 0, skin: S, top: 0xff7a1c, pants: 0x37506b, shoes: 0x5b3a21, pat: 'vest', pc: 0xf5f06a, hat: 'hardhat', face: 'none' },
  { id: 'ofis', ru: 'Менеджер среднего звена', en: 'Middle Manager', r: 'common', price: 0, skin: S2, top: 0x39404f, pants: 0x2a2f3b, shoes: 0x15161a, pat: 'suit', pc: 0xd8433b, hat: 'none', face: 'glasses' },
  { id: 'povar', ru: 'Шеф подгоревшего', en: 'Chef of Burnt Things', r: 'common', price: 150, skin: S, top: 0xffffff, pants: 0x6b6f78, shoes: 0x222222, pat: 'apron', pc: 0xd8433b, hat: 'chef', face: 'stache' },
  { id: 'gym', ru: 'Абонемент на год', en: 'Annual Gym Pass', r: 'common', price: 150, skin: S3, top: 0x23c16b, pants: 0x1c1c22, shoes: 0xffffff, pat: 'stripes', pc: 0x0f7f43, hat: 'band', face: 'none' },
  { id: 'patrul', ru: 'Сержант Свисток', en: 'Sergeant Whistle', r: 'rare', price: 350, skin: S, top: 0x2d4f8f, pants: 0x1f2f52, shoes: 0x111111, pat: 'suit', pc: 0xe8c84a, hat: 'police', face: 'shades' },
  { id: 'doktor', ru: 'Доктор «Само пройдёт»', en: 'Dr. Walk-It-Off', r: 'rare', price: 350, skin: S2, top: 0xf7fbfb, pants: 0x69b7ad, shoes: 0xffffff, pat: 'suit', pc: 0x69b7ad, hat: 'mirror', face: 'mask' },
  { id: 'pozhar', ru: 'Пожарный-поджигатель', en: 'Arsonist Firefighter', r: 'rare', price: 400, skin: S, top: 0xb5341f, pants: 0x33302c, shoes: 0x111111, pat: 'vest', pc: 0xf2dc4e, hat: 'fire', face: 'stache' },
  { id: 'soldat', ru: 'Рядовой Самоволка', en: 'Private AWOL', r: 'rare', price: 400, skin: S2, top: 0x66743d, pants: 0x4d5a30, shoes: 0x2b2118, pat: 'dots', pc: 0x3c4726, hat: 'pot', face: 'none' },
  { id: 'dachnik', ru: 'Хранитель дачи', en: 'Allotment Guardian', r: 'rare', price: 400, skin: S, top: 0x86a84a, pants: 0x7b6a55, shoes: 0x2f6b3a, pat: 'overall', pc: 0x5e4a36, hat: 'bucket', face: 'beard' },
  { id: 'kosmo', ru: 'Космонавт третьей смены', en: 'Third-Shift Cosmonaut', r: 'epic', price: 800, skin: S, top: 0xe9eaee, pants: 0xd6d8de, shoes: 0xf0672a, pat: 'panel', pc: 0xf0672a, hat: 'dome', face: 'none' },
  { id: 'robot', ru: 'Робот ТО-2', en: 'Service Robot TO-2', r: 'epic', price: 800, skin: 0x9fb0b8, top: 0x7d929c, pants: 0x55666f, shoes: 0x2c363b, pat: 'panel', pc: 0x54f0d8, hat: 'antenna', face: 'visor' },
  { id: 'alien', ru: 'Инопланетянин по обмену', en: 'Exchange Alien', r: 'epic', price: 850, skin: 0x7ed957, top: 0x5a3f8c, pants: 0x39275c, shoes: 0x7ed957, pat: 'dots', pc: 0xb78cf2, hat: 'eyes', face: 'none' },
  { id: 'ninzya', ru: 'Громкий ниндзя', en: 'Loud Ninja', r: 'epic', price: 850, skin: S, top: 0x25232c, pants: 0x25232c, shoes: 0x111111, pat: 'belly', pc: 0xd8433b, hat: 'band', face: 'mask' },
  { id: 'senpai', ru: 'Сэмпай из бухгалтерии', en: 'Accounting Senpai', r: 'epic', price: 900, skin: S, top: 0x28304a, pants: 0x28304a, shoes: 0x5b3a21, pat: 'suit', pc: 0xffffff, hat: 'spikes', face: 'glasses' },
  { id: 'noir', ru: 'Детектив Туман', en: 'Detective Fog', r: 'epic', price: 900, skin: S2, top: 0xa8875a, pants: 0x50422f, shoes: 0x2b1c12, pat: 'suit', pc: 0x3a2c1b, hat: 'fedora', face: 'stache' },
  { id: 'holod', ru: 'Холодильник «Север»', en: 'The Fridge', r: 'legendary', price: 1800, skin: 0xf3f6f7, top: 0xf3f6f7, pants: 0xcfd8da, shoes: 0x8d999c, pat: 'panel', pc: 0x7fc6e8, hat: 'magnetz', face: 'none' },
  { id: 'demon', ru: 'Демон понедельника', en: 'Monday Demon', r: 'legendary', price: 2000, skin: 0xb3202c, top: 0x4a1016, pants: 0x2a090d, shoes: 0x111111, pat: 'suit', pc: 0xf2c14e, hat: 'horns', face: 'fangs' },
  { id: 'pelmen', ru: 'Пельмень судьбы', en: 'Dumpling of Fate', r: 'legendary', price: 2000, skin: 0xf6e3bf, top: 0xf6e3bf, pants: 0xe8cd9c, shoes: 0xc9a56a, pat: 'belly', pc: 0xfff4dc, hat: 'sour', face: 'none' },
  { id: 'zakat', ru: 'Герой из трейлера', en: 'Trailer Hero', r: 'legendary', price: 2200, skin: S, top: 0x1b1b1f, pants: 0x1b1b1f, shoes: 0x3a3a40, pat: 'belly', pc: S, hat: 'spikes', face: 'shades' },
  { id: 'konus', ru: 'Верховный Конус', en: 'The Supreme Cone', r: 'mythic', price: 5000, skin: 0xff6a13, top: 0xff6a13, pants: 0xffffff, shoes: 0xff6a13, pat: 'stripes', pc: 0xffffff, hat: 'cone', face: 'monocle' },
  { id: 'zoloto', ru: 'Золотой Акционер', en: 'Golden Shareholder', r: 'mythic', price: 6000, skin: 0xffc832, top: 0xffb400, pants: 0xe09a00, shoes: 0xfff0a8, pat: 'suit', pc: 0xfff3b8, hat: 'crown', face: 'monocle' },
];
export interface PartDef { id: string; ru: string; en: string; r: Rarity; price: number }
const p = (id: string, ru: string, en: string, r: Rarity, price: number): PartDef => ({ id, ru, en, r, price });
export const HATS: PartDef[] = [
  p('none', 'Без шапки', 'No hat', 'common', 0), p('hardhat', 'Каска', 'Hard hat', 'common', 80), p('band', 'Повязка', 'Headband', 'common', 80),
  p('bucket', 'Ведро', 'Bucket', 'common', 120), p('chef', 'Колпак', 'Chef hat', 'common', 120), p('pot', 'Кастрюля', 'Pot', 'rare', 250),
  p('police', 'Фуражка', 'Police cap', 'rare', 250), p('fire', 'Пожарный шлем', 'Fire helmet', 'rare', 250), p('fedora', 'Шляпа', 'Fedora', 'rare', 300),
  p('mirror', 'Зеркальце', 'Head mirror', 'rare', 200), p('ushanka', 'Ушанка', 'Ushanka', 'epic', 600), p('spikes', 'Гелевая причёска', 'Gel Spikes', 'epic', 600),
  p('antenna', 'Антенна', 'Antenna', 'epic', 500), p('eyes', 'Глаза на стебельках', 'Eyestalks', 'epic', 500), p('dome', 'Гермошлем', 'Space Dome', 'epic', 700),
  p('magnetz', 'Магнитики', 'Fridge Magnets', 'epic', 500), p('horns', 'Рога', 'Horns', 'legendary', 1200), p('sour', 'Ложка сметаны', 'Sour Cream', 'legendary', 1200),
  p('cone', 'Дорожный конус', 'Traffic Cone', 'legendary', 1500), p('crown', 'Корона', 'Crown', 'mythic', 3500),
];
export const FACES: PartDef[] = [
  p('none', 'Своё лицо', 'Own face', 'common', 0), p('stache', 'Усы', 'Moustache', 'common', 60), p('glasses', 'Очки', 'Glasses', 'common', 60),
  p('beard', 'Борода', 'Beard', 'rare', 200), p('mask', 'Маска', 'Mask', 'rare', 200), p('shades', 'Тёмные очки', 'Shades', 'rare', 250),
  p('visor', 'Визор', 'Visor', 'epic', 500), p('fangs', 'Клыки', 'Fangs', 'epic', 500), p('monocle', 'Монокль', 'Monocle', 'legendary', 1200),
];
export const charOf = (id: string) => CHARS.find((c) => c.id === id) ?? CHARS[0];
export const xpFor = (level: number) => 100 + (level - 1) * 40; // опыт до следующего уровня
export function levelOf(xp: number): { level: number; into: number; need: number } {
  let level = 1;
  while (xp >= xpFor(level)) { xp -= xpFor(level); level++; }
  return { level, into: xp, need: xpFor(level) };
}
