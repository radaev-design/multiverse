import { CHARS, FACES, HATS, RARITY, type PartDef, type Rarity } from '../../shared/cosmetics.ts';
import { ACH, DAILY, WEEKLY } from '../../shared/quests.ts';
import { AWARDS, DEATHS, EVENTS, QUIPS, fillQuip } from '../../shared/quips.ts';
import { BTN, EMOTES, HINT, ITEMS, ITEM_NAMES, MINIS, MODES, PF, SOCIAL, type Award, type ModeId, type ResultRow, type RoomInfo } from '../../shared/types.ts';
import type { Game } from './game.ts';
import { L, lx, tr } from './i18n.ts';
import { api, token } from './net.ts';
import { DEF_KEYS, S, key, save } from './settings.ts';

type Kid = Node | string | number | null | undefined | false | Kid[];
/** Крошечный DOM-хелпер. Текст всегда через textContent — чужие имена и чат не могут внедрить разметку. */
export function h(sel: string, a: Record<string, any> | null = null, ...kids: Kid[]): HTMLElement {
  const [t, ...cls] = sel.split('.'), e = document.createElement(t || 'div'); if (cls.length) e.className = cls.join(' ');
  for (const k in a ?? {}) { const v = a![k]; if (v === undefined || v === false || v === null) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'style') e.style.cssText = v; else if (k in e && k !== 'list' && !k.startsWith('aria')) (e as any)[k] = v; else e.setAttribute(k, v === true ? '' : v); }
  const put = (x: Kid) => { if (Array.isArray(x)) x.forEach(put); else if (x !== null && x !== undefined && x !== false) e.append(x instanceof Node ? x : String(x)); }; put(kids); return e;
}
const svg = (d: string) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', d); s.append(p); return s; };
const IC = {
  horn: 'M3 10v4h3l7 5V5l-7 5H3zm13-2v8c1.6-.7 2.6-2.2 2.6-4S17.600 8.700 16 8z', mic: 'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.900V22h2v-3.100A7 7 0 0 0 19 12h-2z', menu: 'M4 6h16v2.500H4zm0 5h16v2.500H4zm0 5h16v2.500H4z', chat: 'M3 4h18v12H9l-5 4v-4H3z', cam: 'M4 7h3l2-2h6l2 2h3v12H4zm8 2.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z',
  hand: 'M7 11V5.500a1.500 1.500 0 0 1 3 0V10h.7V3.500a1.500 1.500 0 0 1 3 0V10h.7V5a1.500 1.500 0 0 1 3 0v8c0 5-2.400 8-6.400 8-3 0-4.500-1.400-6-4l-2.500-4.300c-.9-1.600 1-2.900 2.200-1.600z', fist: 'M5 9a2 2 0 0 1 3.500-1.300A2 2 0 0 1 12 7a2 2 0 0 1 3.500.7A2 2 0 0 1 19 9v5c0 3.500-2.500 6-6.500 6S5 18 5 14z', up: 'M12 4l8 9h-5v7H9v-7H4z', dive: 'M4 8l9 1V5l8 7-8 7v-4l-9-1z', drop: 'M11 3h2v10h4l-5 6-5-6h4zM5 20h14v2H5z', face: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 9h2v3H8zm6 0h2v3h-2zm-6 5h8c-.5 2-2 3.200-4 3.200S8.500 16 8 14z',
};
const BAD = /(^|[^а-яёa-z])((?:на|по|о|за|у|вы|до|от|при|под|пере|рас|ни|не|ра[зс])*(?:ху[йяеёию]|пизд|[её]б(?:а|у|л|и|о|н|т)|бля(?:д|т|(?![а-яё]))|муд[ао]к|пид[оа]р|гандон|залуп)[а-яё]*|f+u+c+k+\w*|sh[i1]t\w*|cunt\w*|bitch\w*)/gi;
const clean = (s: string) => (S.filter ? s.replace(BAD, (_, a, b) => a + '*'.repeat(Math.min(8, b.length))) : s);
const err = (r: any) => tr(r.err ?? 'net');

export class UI {
  root: HTMLElement; g: Game; me: any = null; screen = 'boot'; modal = ''; panel!: HTMLElement; hud: Record<string, HTMLElement> = {}; tab = 'char'; setTab = 'general'; seen = 0; hintKey = '-'; itemKey = '-'; quipT = 0; evT = 0; wake: (() => void) | null = null; invite: { name: string; code: string } | null = null; results: any = null; pts = new Map<number, number>(); chatOpen = false; board = false; wheel = false; boardKey = ''; lastTimer = '';
  constructor(g: Game) {
    this.g = g; this.root = document.getElementById('ui')!;
    g.onRoom = (r) => { if (this.screen !== 'game') { this.screen = 'game'; this.close(); this.buildHud(); } this.roomChanged(r); };
    g.onMap = (m) => { this.pts.clear(); this.hud.out?.replaceChildren(); this.hintKey = this.itemKey = '-'; if (m !== 'lobby') { if (this.modal === 'results' || this.modal === 'round') this.close(); this.intro(m); } };
    g.onEv = (e) => this.ev(e); g.onFrame = () => this.frame();
    g.input.onKey = (c, d) => this.key(c, d); document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && this.screen === 'game' && !this.modal && !this.chatOpen && !g.input.touch && document.hasFocus()) this.sync(); });
  }
  click = () => this.g.audio.play('ui');
  btn(label: Kid, fn: () => void, cls = '', o: any = {}) { return h('button' + (cls ? '.' + cls : ''), { type: 'button', onclick: () => { this.g.audio.unlock(); this.click(); fn(); }, ...o }, label); }
  toast(s: string, bad = false) { const t = h('div.toast' + (bad ? '.bad' : ''), { role: 'status' }, s); let b = document.getElementById('toasts'); if (!b) { b = h('div', { id: 'toasts' }); document.body.append(b); } b.append(t); setTimeout(() => t.remove(), bad ? 5000 : 2800); }
  boot(msg: string) { this.root.replaceChildren(h('div.boot', null, h('div.logo', null, h('b', null, 'MULTI'), h('b', null, 'VERSE')), h('p', null, msg), h('div.stripe.run'))); }
  sync() { document.body.classList.toggle('modal', !!this.modal); this.g.input.active = this.screen === 'game' && !this.modal && !this.chatOpen; if (this.modal || this.chatOpen || this.screen !== 'game') this.g.input.unlock(); if (this.hud.lockHint) this.hud.lockHint.hidden = !(this.g.input.active && !this.g.input.touch && !this.g.input.pad && !document.pointerLockElement); }
  close() { this.modal = ''; this.panel?.remove(); this.g.menuFocus = 'menu'; this.sync(); }
  open(name: string, title: string, body: Kid, cls = '') {
    this.panel?.remove(); this.modal = name;
    this.panel = h('section.panel' + (cls ? '.' + cls : ''), { role: 'dialog', 'aria-label': title }, h('header', null, h('h2', null, title), this.btn(this.screen === 'game' ? tr('close') : tr('back'), () => (this.screen === 'game' && name !== 'pause' && name !== 'results' ? this.pause() : this.close()), 'x')), h('div.body', null, body));
    this.root.append(this.panel); this.sync(); (this.panel.querySelector('.body') as HTMLElement).focus?.();
  }

  // ───────────── меню ─────────────
  menu() {
    this.screen = 'menu'; this.modal = ''; this.hud = {}; const m = this.me, code = h('input', { placeholder: tr('code'), maxLength: 5, autocapitalize: 'characters', autocomplete: 'off', spellcheck: false, 'aria-label': tr('code'), onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') go(); } }) as HTMLInputElement;
    const go = () => { const c = code.value.trim().toUpperCase(); if (c.length === 5) this.enter({ t: 'join', code: c }); else code.focus(); }, q = Object.values(QUIPS).flat(), line = fillQuip(q[(Math.random() * q.length) | 0][L()], S.lang === 'en' ? 'Valera' : 'Валера', m.name, 17);
    this.root.replaceChildren(h('main.menu', null,
      h('div.left', null, h('h1.logo', { 'aria-label': 'MULTIVERSE' }, h('b', null, 'MULTI'), h('b', null, 'VERSE')), h('p.tag', null, tr('tagline')),
        h('nav', null, this.btn(tr('play'), () => this.enter({ t: 'quick' }), 'big.hot'), this.btn(tr('create'), () => this.enter({ t: 'create', pub: false }), 'big'), h('div.join', null, code, this.btn(tr('enter'), go)), h('div.links', null, ([['wardrobe', () => this.wardrobe()], ['friends', () => this.friends()], ['tasks', () => this.tasks()], ['top', () => this.top()], ['settings', () => this.settings()]] as [string, () => void][]).map(([k, f]) => this.btn(tr(k), f, 'link'))))),
      h('button.who', { type: 'button', onclick: () => { this.g.audio.unlock(); this.click(); this.profile(); } }, h('strong', null, m.name), h('span', null, tr('level', { n: m.lvl.level })), h('i.xp', null, h('i', { style: `width:${(m.lvl.into / m.lvl.need) * 100}%` })), h('span.coins', null, m.coins)),
      h('p.ticker', null, svg(IC.horn), line)));
    this.sync();
  }
  enter(o: any) { this.g.audio.unlock(); this.g.net.send(o); }
  async refresh() { const r = await api('me'); if (r.me) this.setMe(r.me); return r; }
  setMe(m: any) { this.me = m; this.g.setLook({ char: m.char, hat: m.hat, face: m.face }); }

  profile() {
    const m = this.me, name = h('input', { value: m.name, maxLength: 16, 'aria-label': tr('name') }) as HTMLInputElement, lg = h('input', { placeholder: tr('login'), autocomplete: 'username', maxLength: 20 }) as HTMLInputElement, pw = h('input', { type: 'password', placeholder: tr('pass'), autocomplete: m.login ? 'current-password' : 'new-password', maxLength: 100 }) as HTMLInputElement;
    const act = async (p: string, b: any) => { const r = await api(p, b); if (r.err) { this.toast(err(r), true); return; } if (r.token) { token.set(r.token); this.g.net.reset(); } this.setMe(r.me); this.menu(); this.profile(); this.toast(tr('saved')); };
    const st = m.stats, row = (k: string, v: any) => h('li', null, h('span', null, k), h('b', null, Math.floor(v ?? 0)));
    this.open('profile', tr('profile'), [
      h('div.field', null, h('label', null, tr('name'), name), this.btn(tr('saveName'), () => act('name', { name: name.value }))),
      h('p.code', null, tr('tag') + ': ', h('b', null, m.tag)),
      h('ul.stats', null, row(tr('tWins'), st.wins), row(tr('tKos'), st.kos), row(tr('tBet'), st.betrayals), row(tr('tFalls'), st.falls)),
      m.login ? [h('p', null, tr('signed', { n: m.login })), this.btn(tr('logout'), async () => { token.set(null); await this.wake?.(); }, 'ghost')]
        : [h('p', null, tr('guestNote')), h('form.field', { onsubmit: (e: Event) => e.preventDefault() }, lg, pw), h('div.row', null, this.btn(tr('register'), () => act('register', { login: lg.value, pass: pw.value })), this.btn(tr('signin'), () => act('login', { login: lg.value, pass: pw.value }), 'ghost'))],
    ]);
  }
  wardrobe() {
    this.g.menuFocus = 'dress'; const m = this.me, slot = this.tab as 'char' | 'hat' | 'face', own = new Set(m.owned), list: PartDef[] = slot === 'char' ? CHARS : slot === 'hat' ? HATS : FACES;
    const eq = async (s: string, id: string) => { const r = await api('equip', { slot: s, id }); if (r.err) this.toast(err(r), true); else { this.setMe(r.me); this.wardrobe(); } };
    const card = (p: PartDef) => {
      const has = p.price === 0 || own.has(slot + ':' + p.id), on = m[slot] === p.id, r = RARITY[p.r as Rarity];
      const act = has ? (on ? h('em', null, tr('worn')) : this.btn(tr('wear'), () => eq(slot, p.id))) : m.coins >= p.price ? this.btn(tr('buy', { n: p.price }), async () => { const q = await api('buy', { item: slot + ':' + p.id }); if (q.err) this.toast(err(q), true); else { this.setMe(q.me); await eq(slot, p.id); } }, 'hot') : h('em', null, tr('poor', { n: p.price - m.coins }));
      return h('li' + (on ? '.on' : ''), { style: `--r:${r.c}`, onmouseenter: () => this.g.setLook({ ...pick(m), [slot]: p.id, ...(slot === 'char' ? { hat: '', face: '' } : {}) }), onclick: () => this.g.setLook({ ...pick(m), [slot]: p.id, ...(slot === 'char' ? { hat: '', face: '' } : {}) }) }, h('small', null, lx(r)), h('strong', null, lx(p)), act);
    }, pick = (x: any) => ({ char: x.char, hat: x.hat, face: x.face });
    const scroll = this.modal === 'wardrobe' ? this.panel.querySelector('.body')!.scrollTop : 0;
    this.open('wardrobe', tr('wardrobe'), [h('div.tabs', null, (['char', 'hat', 'face'] as const).map((t) => this.btn(tr({ char: 'chars', hat: 'hats', face: 'faces' }[t]), () => { this.tab = t; this.wardrobe(); }, t === slot ? 'on' : '')), h('span.coins', null, m.coins)), slot !== 'char' && h('p.row', null, m[slot] === '' ? h('em', null, tr('own')) : this.btn(tr('own'), () => eq(slot, ''), 'ghost')), h('ul.cards', { onmouseleave: () => this.g.setLook(pick(m)) }, list.map(card)), h('p.note', null, tr('shopNote'))], 'side');
    this.g.menuFocus = 'dress'; this.panel.querySelector('.body')!.scrollTop = scroll;
  }
  async tasks() {
    await this.refresh(); const all = [...DAILY, ...WEEKLY], q = (x: any, def: any) => { const d = def.find((y: any) => y.id === x.id); return d && h('li' + (x.done ? '.done' : ''), null, h('span', null, lx(d)), h('i.bar', null, h('i', { style: `width:${(x.n / d.n) * 100}%` })), h('b', null, `${Math.floor(x.n)}/${d.n}`), h('small.coins', null, '+' + d.coins)); };
    this.open('tasks', tr('tasks'), [h('h3', null, tr('daily')), h('ul.quests', null, this.me.quests.filter((x: any) => x.id[0] === 'd').map((x: any) => q(x, all))), h('h3', null, tr('weekly')), h('ul.quests', null, this.me.quests.filter((x: any) => x.id[0] === 'w').map((x: any) => q(x, all))), h('h3', null, tr('ach')), h('ul.quests', null, this.me.ach.map((x: any) => q(x, ACH)))]);
  }
  async top(k = 'xp') {
    const r = await api('leaderboard'); if (r.err) { this.toast(err(r), true); return; } const l = r[k] as any[];
    this.open('top', tr('top'), [h('div.tabs', null, [['xp', 'tXp'], ['wins', 'tWins'], ['kos', 'tKos'], ['betrayals', 'tBet'], ['falls', 'tFalls']].map(([a, b]) => this.btn(tr(b), () => this.top(a), a === k ? 'on' : ''))), l.length ? h('ol.top', null, l.map((x) => h('li', null, h('strong', null, x.name), h('span', null, tr('level', { n: x.level })), h('b', null, x.n)))) : h('p', null, tr('empty'))]);
  }
  async friends() {
    const r = await api('friends'); if (r.err) { this.toast(err(r), true); return; } const tag = h('input', { placeholder: tr('tag'), maxLength: 6, autocapitalize: 'characters', 'aria-label': tr('tag') }) as HTMLInputElement;
    const act = async (p: string, b: any, ok = 'friendOk') => { const x = await api(p, b); this.toast(x.err ? err(x) : tr(ok), !!x.err); if (this.modal === 'friends') this.friends(); };
    this.open('friends', tr('friends'), [h('p.code', null, tr('tag') + ': ', h('b', null, this.me.tag)), h('div.field', null, tag, this.btn(tr('add'), () => act('friend/add', { tag: tag.value }))),
      r.inc.length > 0 && [h('h3', null, tr('reqIn')), h('ul.people', null, r.inc.map((f: any) => h('li', null, h('strong', null, f.name), this.btn(tr('accept'), () => act('friend/add', { tag: f.tag })), this.btn(tr('decline'), () => act('friend/drop', { id: f.id }), 'ghost'))))],
      r.ok.length ? h('ul.people', null, r.ok.map((f: any) => h('li', null, h('strong', null, f.name), h('span' + (f.on ? '.on' : ''), null, f.room ? tr('inRoom') : f.on ? tr('online') : tr('offline')), f.room && f.room !== this.g.room?.code && this.btn(tr('joinF'), () => { this.close(); this.enter({ t: 'join', code: f.room }); }), f.on && this.g.room && f.room !== this.g.room.code && this.btn(tr('invite'), () => act('invite', { id: f.id }, 'invited')), this.btn(tr('remove'), () => act('friend/drop', { id: f.id }), 'ghost')))) : h('p', null, tr('noFriends')),
      r.out.length > 0 && [h('h3', null, tr('reqOut')), h('ul.people', null, r.out.map((f: any) => h('li', null, h('strong', null, f.name), h('span', null, f.tag))))]]);
  }
  settings(t = this.setTab) {
    this.setTab = t; const g = this.g, ch = () => { save(); g.audio.vol(); };
    const range = (k: 'sens' | 'fov' | 'sfx' | 'music' | 'voice', a: number, b: number, st: number, lbl: string) => { const o = h('output', null, k === 'fov' ? S[k] : Math.round((S[k] as number) * 100)); return h('label.opt', null, tr(lbl), h('input', { type: 'range', min: a, max: b, step: st, value: S[k], oninput: (e: any) => { (S as any)[k] = +e.target.value; o.textContent = String(k === 'fov' ? S[k] : Math.round((S[k] as number) * 100)); ch(); } }), o); };
    const tog = (k: 'invert' | 'shake' | 'quips' | 'filter' | 'ptt', lbl = k as string) => h('label.opt', null, tr(lbl), h('input', { type: 'checkbox', checked: S[k], onchange: (e: any) => { S[k] = e.target.checked; ch(); } }));
    const sel = (k: 'lang' | 'quality' | 'range', o: [string, string][], lbl: string, f?: () => void) => h('label.opt', null, tr(lbl), h('select', { onchange: (e: any) => { (S as any)[k] = e.target.value; ch(); f?.(); } }, o.map(([v, n]) => h('option', { value: v, selected: S[k] === v }, n))));
    const keyBtn = (k: string) => { const b: HTMLElement = this.btn(g.keyLabel(k), () => { b.textContent = tr('pressKey'); const f = (e: KeyboardEvent) => { e.preventDefault(); e.stopImmediatePropagation(); removeEventListener('keydown', f, true); if (e.code !== 'Escape') { for (const o in DEF_KEYS) if (o !== k && key(o) === e.code) S.keys[o] = key(k); S.keys[k] = e.code; save(); } this.settings('controls'); }; addEventListener('keydown', f, true); }); return h('div.opt', null, tr('k_' + k), b); };
    const body = { general: [sel('lang', [['ru', 'Русский'], ['en', 'English']], 'lang', () => { document.documentElement.lang = S.lang; if (this.screen === 'menu') this.menu(); else { this.buildHud(); this.roomChanged(this.g.room!); } this.settings(); }), sel('quality', ['auto', 'low', 'mid', 'high'].map((q) => [q, tr('q_' + q)]), 'quality', () => g.applyQuality()), range('fov', 55, 100, 1, 'fov'), tog('shake'), tog('quips'), tog('filter')], sound: [range('sfx', 0, 1, 0.05, 'sfx'), range('music', 0, 1, 0.05, 'music'), range('voice', 0, 2, 0.05, 'voiceV'), sel('range', ['near', 'all', 'off'].map((q) => [q, tr('r_' + q)]), 'range'), tog('ptt')], controls: [range('sens', 0.2, 3, 0.05, 'sens'), tog('invert'), h('div.opt', null, tr('k_use'), h('em', null, tr('mouseL'))), h('div.opt', null, tr('k_grab'), h('em', null, tr('mouseR'))), Object.keys(DEF_KEYS).map(keyBtn), this.btn(tr('resetKeys'), () => { S.keys = {}; save(); this.settings(); }, 'ghost')] }[t] as Kid;
    this.open('settings', tr('settings'), [h('div.tabs', null, ['general', 'sound', 'controls'].map((x) => this.btn(tr(x), () => this.settings(x), x === t ? 'on' : ''))), body]);
  }

  // ───────────── комната ─────────────
  roomBox() {
    const r = this.g.room!, host = this.g.isHost, net = this.g.net, idle = r.phase === 'lobby' || r.phase === 'results', link = location.origin + '/?room=' + r.code;
    const cfg = (o: any) => net.send({ t: 'cfg', ...o });
    return [h('div.codebox', null, h('span', null, tr('code')), h('b', null, r.code), this.btn(tr('copy'), async () => { try { await navigator.clipboard.writeText(link); this.toast(tr('copied')); } catch { prompt(tr('copy'), link); } })),
      h('div.modes', { role: 'radiogroup', 'aria-label': tr('mode') }, (Object.keys(MODES) as ModeId[]).map((k) => h('button' + (r.mode === k ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': String(r.mode === k), disabled: !host || !idle, onclick: () => { this.click(); cfg({ mode: k }); } }, h('strong', null, lx(MODES[k])), h('span', null, L() ? MODES[k].den : MODES[k].dru)))),
      host ? [h('label.opt', null, tr('rounds'), h('select', { disabled: !idle, onchange: (e: any) => cfg({ rounds: +e.target.value }) }, [3, 5, 7, 10].map((n) => h('option', { value: n, selected: r.rounds === n }, n)))), h('label.opt', null, tr('bots'), h('select', { disabled: !idle, onchange: (e: any) => cfg({ bots: +e.target.value }) }, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 15, 19].map((n) => h('option', { value: n, selected: r.bots === n }, n)))), h('label.opt', { title: tr('pubHint') }, tr('pub'), h('input', { type: 'checkbox', checked: r.pub, onchange: (e: any) => cfg({ pub: e.target.checked }) }))] : idle && h('p', null, tr('waitHost', { n: r.players.find((p) => p.id === r.host)?.name ?? '' }))];
  }
  people() {
    const g = this.g, r = g.room!;
    return h('ul.people', null, [...r.players].sort((a, b) => b.score - a.score).map((p) => { const mut = g.voice.muted.has(p.id), other = p.id !== g.you && !p.bot; return h('li', null, h('strong', null, p.name), h('span', null, p.id === r.host ? tr('host') : p.id === g.you ? tr('you') : !p.on ? tr('away') : p.bot ? '' : tr('level', { n: p.level })), h('b', null, p.score),
      other && h('input', { type: 'range', min: 0, max: 2, step: 0.1, value: g.voice.vol.get(p.id) ?? 1, title: tr('voiceV'), 'aria-label': tr('voiceV'), oninput: (e: any) => g.voice.vol.set(p.id, +e.target.value) }), other && this.btn(tr(mut ? 'unmute' : 'mute'), () => { mut ? g.voice.muted.delete(p.id) : g.voice.muted.add(p.id); this.pause(); }, 'ghost'),
      other && this.btn(tr('report'), async () => { const x = await api('report', { pid: p.id, reason: 'ingame' }); this.toast(x.err ? err(x) : tr('reported'), !!x.err); }, 'ghost'), other && this.btn(tr('block'), async () => { g.voice.muted.add(p.id); const x = await api('block', { pid: p.id }); this.toast(x.err ? err(x) : tr('blocked'), !!x.err); }, 'ghost'), p.id !== g.you && g.isHost && this.btn(tr('kick'), () => { g.net.send({ t: 'kick', id: p.id }); }, 'ghost')); }));
  }
  pause() { const g = this.g, r = g.room; if (!r) return; const idle = r.phase === 'lobby' || r.phase === 'results'; this.open('pause', tr('room'), [h('div.row', null, idle && g.isHost && this.btn(tr('start'), () => { g.net.send({ t: 'start' }); this.close(); g.input.lock(); }, 'hot'), this.btn(tr('resume'), () => { this.close(); g.input.lock(); }), this.btn(tr('friends'), () => this.friends(), 'ghost'), this.btn(tr('settings'), () => this.settings(), 'ghost'), this.btn(tr('leave'), () => { g.net.send({ t: 'leave' }); }, 'ghost')), this.roomBox(), h('h3', null, tr('players')), this.people()]); }
  roomChanged(r: RoomInfo) {
    if (!this.hud.top) return; if (this.modal === 'pause' && !this.panel.contains(document.activeElement as Node | null)) this.pause(); else if (this.modal === 'pause') { const a = document.activeElement as HTMLElement, y = this.panel.querySelector('.body')!.scrollTop; if (a.tagName !== 'INPUT') { this.pause(); this.panel.querySelector('.body')!.scrollTop = y; } }
    const lob = r.phase === 'lobby' || r.phase === 'results', g = this.g; this.hud.lobby.hidden = !(lob && r.phase === 'lobby');
    if (r.phase === 'lobby') this.hud.lobby.replaceChildren(h('b', null, r.code), h('span', null, `${tr('players')}: ${r.players.length}/20`), h('p', null, g.isHost ? '' : tr('waitHost', { n: r.players.find((p) => p.id === r.host)?.name ?? '' })), g.isHost ? this.btn([tr('start'), !g.input.touch && h('kbd', null, 'M')], () => g.net.send({ t: 'start' }), 'hot') : '', this.btn([tr('room'), !g.input.touch && h('kbd', null, 'Esc')], () => this.pause()));
    this.hud.name.textContent = lob ? tr('yard') : `${tr('round', { a: r.round, b: r.rounds })}. ${lx(MINIS[r.mini] ?? MINIS.race)}`;
    this.scores(); if (this.modal === 'results') this.resultsBtns(); this.sync();
  }
  scores() { const r = this.g.room!; if (r.phase === 'lobby' || r.phase === 'results') { this.hud.scores.replaceChildren(); return; } const t = r.mini === 'toilet' && r.phase === 'play', v = (p: any) => (t ? this.pts.get(p.id) ?? 0 : p.score); this.hud.scores.replaceChildren(...[...r.players].sort((a, b) => v(b) - v(a)).filter((p, i) => i < (innerWidth < 900 ? 3 : 6) || p.id === this.g.you).map((p) => h('li' + (p.id === this.g.you ? '.me' : ''), null, h('span', null, p.name), h('b', null, v(p))))); }

  // ───────────── HUD ─────────────
  buildHud() {
    const g = this.g, H = this.hud = {} as Record<string, HTMLElement>, mk = (k: string, s: string, a: any = null, ...c: Kid[]) => (H[k] = h(s, a, ...c));
    const hold = (b: number, icon: string, lbl: string, cls: string) => { const e = h('button.tb.' + cls, { type: 'button', 'aria-label': tr(lbl) }, svg(icon)); const on = (x: PointerEvent) => { x.preventDefault(); e.setPointerCapture(x.pointerId); g.audio.unlock(); e.classList.add('dn'); g.input.press(b); }, off = () => { e.classList.remove('dn'); g.input.lift(b); }; e.addEventListener('pointerdown', on); e.addEventListener('pointerup', off); e.addEventListener('pointercancel', off); return e; };
    const stick = h('div.stick', null, h('i')), nub = stick.firstChild as HTMLElement; let sid = -1; const mv = (e: PointerEvent) => { const b = stick.getBoundingClientRect(); let x = (e.clientX - b.left - b.width / 2) / (b.width * 0.36), y = (e.clientY - b.top - b.height / 2) / (b.height * 0.36); const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } g.input.stick = { x, y }; nub.style.transform = `translate(${x * 60}%,${y * 60}%)`; }, end = () => { sid = -1; g.input.stick = { x: 0, y: 0 }; nub.style.transform = ''; };
    stick.addEventListener('pointerdown', (e) => { e.preventDefault(); g.audio.unlock(); sid = e.pointerId; stick.setPointerCapture(sid); mv(e); }); stick.addEventListener('pointermove', (e) => { if (e.pointerId === sid) mv(e); }); stick.addEventListener('pointerup', end); stick.addEventListener('pointercancel', end);
    const input = h('input', { maxLength: 140, placeholder: tr('say'), 'aria-label': tr('chat'), onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') { if ((input as HTMLInputElement).value.trim()) g.net.send({ t: 'chat', m: (input as HTMLInputElement).value }); this.chat(false); } if (e.key === 'Escape') this.chat(false); e.stopPropagation(); }, onblur: () => setTimeout(() => this.chatOpen && this.chat(false), 120) });
    this.root.replaceChildren(h('div.hud', null,
      mk('top', 'div.top', null, mk('name', 'span'), mk('timer', 'b')), mk('scores', 'ul.scores'), mk('feed', 'ul.feed'), mk('lobby', 'div.lobby', { hidden: true }),
      mk('event', 'div.event', { hidden: true }), mk('quip', 'div.quip', { hidden: true, 'aria-live': 'polite' }), mk('intro', 'div.intro', { hidden: true }), mk('center', 'div.center'), mk('out', 'div.out'), mk('hint', 'div.hint', { hidden: true }), mk('item', 'div.item', { hidden: true }), h('i.cross'),
      h('div.chat', null, mk('log', 'ul'), mk('say', 'div', { hidden: true }, input)), mk('net', 'div.netbar', { hidden: true }, tr('reconnect')), mk('board', 'div.board', { hidden: true }), mk('wheel', 'div.wheel', { hidden: true }), mk('lockHint', 'div.lock', { hidden: true }, tr('clickPlay')),
      h('div.tools', null, h('button.tb.sm', { type: 'button', 'aria-label': tr('k_talk'), onpointerdown: (e: PointerEvent) => { e.preventDefault(); void this.micPress(true); }, onpointerup: () => this.micPress(false), onpointercancel: () => this.micPress(false) }, svg(IC.mic)), h('button.tb.sm.t', { type: 'button', 'aria-label': tr('k_wheel'), onclick: () => this.toggleWheel() }, svg(IC.face)), h('button.tb.sm.t', { type: 'button', 'aria-label': tr('k_cam'), onclick: () => this.camSwitch() }, svg(IC.cam)), h('button.tb.sm.t', { type: 'button', 'aria-label': tr('chat'), onclick: () => this.chat(true) }, svg(IC.chat)), h('button.tb.sm', { type: 'button', 'aria-label': tr('room'), onclick: () => this.pause() }, svg(IC.menu))),
      h('div.pads', null, stick, hold(BTN.JUMP, IC.up, 'jumpB', 'jump'), hold(BTN.USE, IC.fist, 'hitB', 'use'), hold(BTN.GRAB, IC.hand, 'grabB', 'grab'), hold(BTN.DIVE, IC.dive, 'diveB', 'dive'), hold(BTN.DROP, IC.drop, 'k_drop', 'dropb')), h('div.rotate', null, tr('rotate'))));
    H.sayI = input; H.micB = this.root.querySelector('.tools .tb')!; (H.hint as HTMLElement).addEventListener('pointerdown', (e) => { e.preventDefault(); g.input.press(BTN.INTERACT); setTimeout(() => g.input.lift(BTN.INTERACT), 90); }); H.out.addEventListener('pointerdown', (e) => { e.preventDefault(); if (g.input.touch) { const t = e.target as HTMLElement; if (t.dataset.a === 'n') g.nextSpec(); else if (t.dataset.a === 'g') g.input.onUse(); } });
  }
  camSwitch() { S.fps = !S.fps; save(); }
  async micPress(down: boolean) {
    const v = this.g.voice; this.g.audio.unlock(); v.talkKey = down;
    if (down && (S.ptt ? !S.mic : true)) { const want = S.ptt ? true : !S.mic; const r = await v.mic(want); if (r !== 'ok') { this.toast(tr(r === 'https' ? 'micHttps' : 'micErr'), true); return; } S.mic = want; if (!S.ptt) this.toast(tr(want ? 'micOn' : 'micOff')); } v.gate();
  }
  chat(on: boolean) { this.chatOpen = on; this.hud.say.hidden = !on; const i = this.hud.sayI as HTMLInputElement; if (on) { i.value = ''; this.sync(); i.focus(); } else { i.blur(); this.sync(); if (!this.modal) this.g.input.lock(); } }
  toggleWheel(v = !this.wheel) {
    this.wheel = v; const w = this.hud.wheel; w.hidden = !v; if (!v) return; const all = [...SOCIAL.map((k) => ['s', k]), ...EMOTES.map((k) => ['e', k])];
    w.replaceChildren(...all.map(([t, k], i) => h('button', { type: 'button', onclick: () => { this.gesture(i); this.toggleWheel(false); } }, !this.g.input.touch && h('kbd', null, '1234567890-'[i]), tr(t + '_' + k))));
  }
  gesture(i: number) { const n = SOCIAL.length; if (i < n) this.g.net.send({ t: 'soc', k: SOCIAL[i] }); else if (EMOTES[i - n]) this.g.net.send({ t: 'emote', e: EMOTES[i - n] }); }
  key(c: string, down: boolean): boolean {
    if (this.screen !== 'game') { if (down && c === 'Escape' && this.modal) this.close(); return false; }
    if (c === key('talk')) { if (down && !this.modal) void this.micPress(true); else if (!down) void this.micPress(false); return !this.modal; }
    if (c === key('board')) { this.board = down && !this.modal; this.hud.board.hidden = !this.board; if (this.board) this.hud.board.replaceChildren(h('ol', null, [...this.g.room!.players].sort((a, b) => b.score - a.score).map((p) => h('li' + (p.id === this.g.you ? '.me' : ''), null, h('strong', null, p.name), h('span', null, p.on ? '' : tr('away')), h('b', null, p.score)))), h('p', null, `${tr('ping', { n: Math.round(this.g.net.rtt) })}, ${Math.round(this.g.fps)} fps`)); return !this.modal; }
    if (!down) return false;
    if (c === 'Escape') { if (this.modal === 'results') return true; if (this.modal) { if (this.modal === 'pause') { this.close(); this.g.input.lock(); } else this.pause(); } else if (this.wheel) this.toggleWheel(false); else this.pause(); return true; }
    if (this.modal || this.chatOpen) return false;
    if (c === key('chat')) { this.chat(true); return true; } if (c === key('cam')) { this.camSwitch(); return true; } if (c === key('wheel')) { this.toggleWheel(); return true; }
    if (c === 'KeyM' && this.g.isHost && this.g.phase === 'lobby') { this.g.net.send({ t: 'start' }); return true; }
    if (this.g.dead && (c === key('interact') || c === key('right'))) { this.g.nextSpec(); return true; } if (this.g.dead && c === key('left')) { this.g.nextSpec(-1); return true; }
    const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus'].indexOf(c); if (n >= 0) { this.gesture(n); this.toggleWheel(false); return true; }
    return false;
  }
  big(s: string, cls = '', ms = 1300) { const e = h('div' + (cls ? '.' + cls : ''), null, s); this.hud.center.replaceChildren(e); setTimeout(() => e.remove(), ms); }
  intro(m: string) { const x = MINIS[m], e = this.hud.intro; if (!x || !e) return; e.hidden = false; e.replaceChildren(h('h2', null, lx(x)), h('p', null, L() ? x.den : x.dru)); setTimeout(() => (e.hidden = true), 4700); }
  nm(id: number) { return this.g.room?.players.find((p) => p.id === id)?.name ?? '?'; }
  ev(e: any) {
    const H = this.hud; if (!H.top) return;
    if (e.k === 'quip' && S.quips) { const q = QUIPS[e.c]?.[e.i]; if (q) { const s = fillQuip(q[L()], e.a, e.b, e.n); H.quip.replaceChildren(svg(IC.horn), h('p', null, s)); H.quip.hidden = false; H.quip.classList.remove('in'); void H.quip.offsetWidth; H.quip.classList.add('in'); this.quipT = 4.2; } }
    else if (e.k === 'event') { const x = EVENTS[e.id]; H.event.replaceChildren(h('b', null, lx(x))); H.event.className = 'event' + (x.secret ? ' secret' : ''); H.event.hidden = false; this.evT = 3.2; }
    else if (e.k === 'ko') { const li = h('li' + (e.b === this.g.you || e.a === this.g.you ? '.me' : ''), null, e.a ? [h('b', null, this.nm(e.a)), h('i', null, '→')] : '', h('span', null, this.nm(e.b))); H.feed.prepend(li); while (H.feed.children.length > 5) H.feed.lastChild!.remove(); setTimeout(() => li.remove(), 6000); }
    else if (e.k === 'go') this.big(tr('go')); else if (e.k === 'hurry') { this.g.until = e.until; this.big(tr('hurry'), 'red'); } else if (e.k === 'cp' && e.id === this.g.you) this.big(tr('cp'), 'small'); else if (e.k === 'shrink') this.big(tr('shrink'), 'small.red');
    else if (e.k === 'super' && e.id === this.g.you) this.big(tr('superYou'), 'small', 3500); else if (e.k === 'pts') { this.pts = new Map(e.v); this.scores(); } else if (e.k === 'pick' && e.id === this.g.you) this.itemKey = '';
  }
  onChat(o: any) { const l = this.hud.log; if (!l) return; const li = h('li', null, h('b', null, o.n + ' '), clean(o.m)); l.append(li); while (l.children.length > 7) l.firstChild!.remove(); setTimeout(() => li.classList.add('old'), 9000); }
  frame() {
    const H = this.hud, g = this.g; if (!H.top || !g.room) return; const r = g.room, left = g.until - g.now, t = r.phase === 'play' || r.phase === 'intro' ? (left < 0 ? '0' : left >= 60 ? `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}` : String(Math.ceil(left))) : '';
    if (t !== this.lastTimer) { this.lastTimer = t; H.timer.textContent = t; H.timer.classList.toggle('low', r.phase === 'play' && left < 11); }
    if (this.quipT > 0 && (this.quipT -= 1 / 60) <= 0) H.quip.hidden = true; if (this.evT > 0 && (this.evT -= 1 / 60) <= 0) H.event.hidden = true;
    H.net.hidden = g.net.ready; const o = g.own, f = g.ownS?.f ?? 0, touch = g.input.touch, k = (n: string) => (touch ? '' : g.keyLabel(n));
    let hint = ''; const kk = (s: string, key: string) => s + '|' + key; if (g.dead || !o) hint = ''; else if (f & PF.HELD) hint = kk(tr('struggle', { k: touch ? tr('jumpB') : k('jump') }), ''); else if (f & PF.RIDE) hint = kk(tr('ride', { k: '' }).replace(/[:\s]+$/, ''), k('interact')); else if (o.hint !== HINT.NONE && !(f & PF.RAG) && r.phase !== 'intro') hint = kk(tr('h' + o.hint), k('interact'));
    if (hint !== this.hintKey) { this.hintKey = hint; H.hint.hidden = !hint; const [a, b] = hint.split('|'); H.hint.replaceChildren(b ? h('kbd', null, b) : '', a); }
    const it = g.ownS?.item ?? 0, ik = it + ':' + (o?.ammo ?? 0); if (ik !== this.itemKey) { this.itemKey = ik; H.item.hidden = !it || g.dead; if (it) { const id = ITEMS[it - 1], cont = ['fan', 'water', 'magnet', 'vacuum'].includes(id); H.item.replaceChildren(h('strong', null, ITEM_NAMES[id][L()]), cont ? h('i.bar', null, h('i', { style: `width:${o!.ammo}%` })) : h('span.pips', null, Array.from({ length: o!.ammo }, () => h('i')))); } }
    const ok = g.dead && r.phase === 'play' ? `${g.spec}:${o?.ghost}` : (o?.bits ?? 0) & 4 && r.phase === 'play' ? 'done' : ''; if (H.out.dataset.k !== ok) { H.out.dataset.k = ok; H.out.replaceChildren(...(ok === 'done' ? [h('p', null, tr('done'))] : ok ? [h('p', null, tr('out')), h('small', null, touch ? '' : tr('outHint', { k: tr('mouseL').toLowerCase(), n: k('interact') })), h('div.row', null, h('button', { type: 'button', 'data-a': 'g', disabled: !!o!.ghost }, o!.ghost ? tr('ghostIn', { n: o!.ghost }) : tr('ghostReady')), h('button', { type: 'button', 'data-a': 'n' }, this.nm(g.spec)))] : [])); }
    document.body.classList.toggle('dead', !!g.dead && r.phase === 'play'); H.micB.classList.toggle('dn', S.mic && (!S.ptt || g.voice.talkKey)); if (H.lockHint) H.lockHint.hidden = !(g.input.active && !touch && !g.input.pad && !document.pointerLockElement && r.phase !== 'intro' && !g.dead);
  }
  // ───────────── итоги ─────────────
  round(o: any) {
    const me = o.rows.find((x: any) => x.id === this.g.you); this.g.audio.play(me?.win ? 'win' : 'lose'); this.toggleWheel(false);
    const e = h('div.round', null, h('h2', null, lx(MINIS[o.mini])), h('ol', null, o.rows.slice(0, 10).map((r: any) => h('li' + (r.id === this.g.you ? '.me' : '') + (r.win ? '.win' : ''), null, h('i', null, r.place), h('strong', null, r.name), h('span', null, `+${r.base}` + (r.ko ? ` +${r.ko} ${tr('kos').toLowerCase()}` : '')), h('b', null, r.score))))); this.hud.center.replaceChildren(e); setTimeout(() => e.remove(), 6300);
  }
  resultsBtns() { const b = this.panel.querySelector('.rb'); b?.replaceChildren(...this.rbtns()); }
  private rbtns() { const g = this.g; return [g.isHost ? this.btn(tr('again'), () => g.net.send({ t: 'start' }), 'hot') : h('p', null, tr('waitHost', { n: this.nm(g.room!.host) })), this.btn(tr('toYard'), () => { this.close(); g.input.lock(); })]; }
  showResults(o: any) {
    const g = this.g, rows = o.rows as ResultRow[], aw = o.aw as Award[], me = rows.find((r) => r.pid === g.you), all = [...DAILY, ...WEEKLY, ...ACH], no = String(Date.now() % 100000).padStart(5, '0');
    const dsc = (a: Award) => (a.id === 'death' ? Object.values(DEATHS)[a.n ?? 0][L()] : (L() ? AWARDS[a.id].den : AWARDS[a.id].dru).replace('{n}', String(a.n ?? '')));
    this.open('results', tr('act'), [h('p.no', null, `${tr('actNo', { n: no })}, ${lx(MODES[o.mode as ModeId])}, ${new Date().toLocaleDateString(L() ? 'en-GB' : 'ru-RU')}`),
      h('div.cols', null, h('div', null, h('h3', null, tr('guilty')), h('ol.rank', null, rows.map((r) => h('li' + (r.pid === g.you ? '.me' : ''), null, h('i', null, r.place), h('strong', null, r.name), h('b', null, r.score))))), h('div', null, h('h3', null, tr('titles')), h('ul.aw', null, aw.map((a, i) => h('li', { style: `--i:${i}` }, h('small', null, lx(AWARDS[a.id])), h('strong', null, a.name), h('span', null, dsc(a))))))),
      h('div.stamp', { 'aria-hidden': 'true' }, tr('stamp')), me && h('p.rew', null, tr('reward', { x: me.xp, c: me.coins }), me.up && h('b', null, ' ' + tr('lvlup', { n: me.level })), g.room!.players.filter((p) => !p.bot).length < 2 && h('small', null, tr('halfNote'))), o.me?.got?.length > 0 && h('p.rew', null, tr('got') + ': ' + o.me.got.map((x: string) => lx(all.find((q) => q.id === x)!)).join(', ')), h('div.row.rb', null, this.rbtns())], 'act');
    g.audio.play('stamp'); setTimeout(() => g.audio.play('stamp'), 900); void this.refresh();
  }
  onInvite(o: any) { const e = h('div.toast.inv', null, tr('inviteMsg', { n: o.name }), this.btn(tr('enter'), () => { e.remove(); this.enter({ t: 'join', code: o.code }); })); let b = document.getElementById('toasts'); if (!b) { b = h('div', { id: 'toasts' }); document.body.append(b); } b.append(e); setTimeout(() => e.remove(), 15000); this.g.audio.play('event'); }
}
