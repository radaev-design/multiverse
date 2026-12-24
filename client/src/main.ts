import '@fontsource/dela-gothic-one/cyrillic-400.css';
import '@fontsource/dela-gothic-one/latin-400.css';
import '@fontsource-variable/golos-text/index.css';
import './style.css';
import { Game } from './game.ts';
import { tr } from './i18n.ts';
import { api, token } from './net.ts';
import { R } from './predict.ts';
import { S } from './settings.ts';
import { UI } from './ui.ts';

document.documentElement.lang = S.lang;
const cv = document.getElementById('c') as HTMLCanvasElement;
await Promise.all([R.init(), document.fonts.load('40px "Dela Gothic One"', 'МУaz'), document.fonts.load('16px "Golos Text Variable"', 'Мaz')]).catch(() => {});
const g = new Game(cv), ui = new UI(g);
if (new URLSearchParams(location.search).has('debug')) (window as any).mv = { g, ui, S };
ui.boot(tr('loading'));

async function session() {
  let r = token.get() ? await api('me') : { err: 'auth' };
  if (r.err === 'auth') { r = await api('guest', {}); if (r.token) token.set(r.token); }
  if (r.err) { ui.boot(tr('net')); await new Promise((f) => setTimeout(f, 2000)); return session(); }
  ui.setMe(r.me);
}
async function wake() { await session(); g.net.ws ? g.net.reset() : g.net.connect(); ui.menu(); }
ui.wake = wake;

g.net.onMsg = (o) => {
  switch (o.t) {
    case 'joined': g.you = o.you; g.net.room = o.code; history.replaceState(null, '', url(o.code)); break;
    case 'room': if (g.you) g.setRoom(o.r); break;
    case 'map': g.map(o); break;
    case 'ev': g.ev(o.at, o.l); break;
    case 'round': ui.round(o); break;
    case 'results': ui.showResults(o); break;
    case 'chat': ui.onChat(o); break;
    case 'rtc': void g.voice.signal(o.from, o.d); break;
    case 'invite': ui.onInvite(o); break;
    case 'bye': ui.toast(tr('bye_' + o.why), true); if (o.why === 'dup') { g.net.room = null; } out(); break;
    case 'left': out(); break;
    case 'err': ui.toast(tr(o.e), true); if (o.e === 'no_room') { g.net.room = null; if (g.room) out(); else history.replaceState(null, '', url()); } if (o.e === 'full' && !g.room) { g.net.room = null; history.replaceState(null, '', url()); } if (o.e === 'auth') void wake(); break;
  }
};
const url = (room?: string) => { const p = new URLSearchParams(location.search); room ? p.set('room', room) : p.delete('room'); const s = p.toString(); return location.pathname + (s ? '?' + s : ''); };
async function out() { if (!g.room && ui.screen === 'menu') return; g.leaveRoom(); history.replaceState(null, '', url()); await ui.refresh(); ui.menu(); }

api('config').then((c) => { if (c.ice) g.voice.ice = c.ice; });
await wake();
requestAnimationFrame(g.loop);
const room = new URLSearchParams(location.search).get('room');
if (room) g.net.send({ t: 'join', code: room });
addEventListener('pointerdown', () => g.audio.unlock(), { once: false });
