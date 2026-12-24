// Проверка игры в настоящем браузере. Нужны собранный dist (npm run build) и Playwright с Chromium.
// node tests/e2e.mjs [ui|play|maps|match]   SHOTS=папка — сохранить снимки экрана
import assert from 'node:assert/strict';
import { execSync, spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const pw = await import('playwright').catch(() => createRequire(execSync('npm root -g').toString().trim() + '/')('playwright'));
const { chromium, devices } = pw.default ?? pw, parts = process.argv[2] ? [process.argv[2]] : ['ui', 'play', 'maps', 'match'];
if (parts.length > 1) { // части независимы: каждая со своим сервером и браузером
  const codes = await Promise.all(parts.map((p) => new Promise((r) => spawn(process.execPath, [process.argv[1], p], { stdio: 'inherit' }).on('exit', r)))); process.exit(codes.some(Boolean) ? 1 : 0);
}
const part = parts[0], PORT = { ui: 3981, play: 3982, match: 3983, maps: 3984 }[part], U = `http://localhost:${PORT}/?debug`, SH = process.env.SHOTS; if (SH) mkdirSync(SH, { recursive: true });
const srv = spawn(process.execPath, ['--no-warnings', 'dist/server.mjs'], { env: { ...process.env, PORT, DB_PATH: ':memory:', MV_DEV: '1' }, stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise((r) => srv.stdout.once('data', r));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] }), errs = [], ok = (s) => console.log(`✓ [${part}] ${s}`);
const page = async (n, o = {}) => { const p = await (await b.newContext({ viewport: { width: 1280, height: 720 }, permissions: ['microphone'], ...o })).newPage(); p.setDefaultTimeout(20000); p.on('pageerror', (e) => errs.push(n + ' ' + e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(n + ' ' + m.text())); return p; };
const phone = (() => { const { defaultBrowserType, ...d } = devices['Pixel 7 landscape']; return d; })();
const shot = (p, n) => SH && p.screenshot({ path: `${SH}/${part}-${n}.png` }), send = (p, o) => p.evaluate((x) => mv.g.net.send(x), o), wait = (p, f, a, timeout = 20000) => p.waitForFunction(f, a, { timeout });
const start = async (p, q = '') => { await p.goto(U + q); await p.waitForSelector(q.includes('room') ? '.hud' : '.menu'); };

try {
  if (part === 'ui') {
    const p = await page('ui'); await start(p); await p.waitForTimeout(1500); await shot(p, 'menu');
    const links = p.locator('.links button'), n = await links.count(); assert.ok(n >= 5);
    for (let i = 0; i < n; i++) { await links.nth(i).click(); await p.waitForSelector('.panel'); await p.waitForTimeout(500); await shot(p, 'panel' + i); await p.click('.panel .x'); await p.waitForSelector('.panel', { state: 'detached' }); } ok(`${n} панелей меню открываются и закрываются`);
    assert.equal(await p.evaluate(async () => { const w = mv.g.net.ws, t = performance.now(); while (performance.now() - t < 9500); await new Promise((r) => setTimeout(r, 2500)); return w === mv.g.net.ws && mv.g.net.ready; }), true); ok('подвисшая на 9 секунд вкладка не рвёт живое соединение');
    await p.click('text=Гардероб'); for (const t of await p.locator('.tabs button').all()) assert.ok(await t.isVisible());
    const wear = p.locator('.panel li button:enabled').first(); const before = await p.evaluate(() => mv.ui.me.char); await wear.click(); await wait(p, (x) => mv.ui.me.char !== x, before); await p.reload(); await p.waitForSelector('.menu'); assert.notEqual(await p.evaluate(() => mv.ui.me.char), before); ok('персонаж надевается и сохраняется после перезагрузки');
    await p.click('.who'); await p.fill('.panel input[autocomplete=username]', 'tester1'); await p.fill('.panel input[type=password]', 'parol123'); await p.click('text=Создать аккаунт').catch(() => p.locator('.panel .row button').first().click()); await wait(p, () => mv.ui.me.login === 'tester1'); await shot(p, 'profile'); ok('регистрация');
    const p2 = await page('ui2'); await start(p2); await p2.click('.who'); await p2.fill('.panel input[autocomplete=username]', 'tester1'); await p2.fill('.panel input[type=password]', 'parol123'); await p2.locator('.panel .row button').nth(1).click(); await wait(p2, () => mv.ui.me.login === 'tester1'); ok('вход в тот же аккаунт с другого устройства');
    await p.click('.panel .x'); await p.click('text=Настройки'); await p.selectOption('.panel select >> nth=0', 'en'); await p.waitForTimeout(200); await shot(p, 'settings-en'); await p.click('.panel .x'); await p.waitForTimeout(300); await shot(p, 'menu-en');
    const ru = await p.evaluate(() => document.querySelector('.menu nav').innerText); assert.ok(!/[А-Яа-я]/.test(ru), ru);
    await p.locator('nav .big').nth(1).click(); await p.waitForSelector('.lobby b'); await p.waitForTimeout(1000); await shot(p, 'lobby-en'); const hud = await p.evaluate(() => document.querySelector('.hud').innerText); assert.ok(!/[А-Яа-я]/.test(hud), hud); ok('английский интерфейс без русских хвостов');
    await p.keyboard.press('Escape'); await p.waitForSelector('.panel'); await p.waitForTimeout(300); await shot(p, 'pause'); await p.keyboard.press('Escape'); await p.keyboard.press('KeyV'); await p.waitForTimeout(500); await shot(p, 'fps'); await p.keyboard.press('KeyV');
    const v = await page('portrait', { ...phone, viewport: { width: 412, height: 839 }, screen: { width: 412, height: 915 } }); await start(v); await v.waitForTimeout(1200); await shot(v, 'portrait-menu'); assert.ok(await v.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await v.tap('text=Гардероб'); await v.waitForTimeout(600); await shot(v, 'portrait-dress'); await v.tap('.panel .x'); await v.locator('nav .big').nth(1).tap(); await v.waitForSelector('.hud'); await v.waitForTimeout(1000); await shot(v, 'portrait-lobby'); ok('вертикальный телефон: меню, гардероб, комната');
    const l = await page('landscape', phone); await start(l); await l.waitForTimeout(600); await shot(l, 'landscape-menu'); assert.ok(await l.evaluate(() => { const t = document.querySelector('.ticker').getBoundingClientRect().top; return [...document.querySelectorAll('.links button')].every((b) => b.getBoundingClientRect().bottom <= t); })); ok('горизонтальный телефон: все кнопки меню видны');
  }
  if (part === 'play') {
    const A = await page('A'), M = await page('M', phone); await Promise.all([start(A), start(M)]); await A.click('text=Создать комнату'); await A.waitForSelector('.lobby b'); const code = await A.textContent('.lobby b');
    await M.fill('.join input', code); await M.tap('.join button'); await M.waitForSelector('.hud'); await wait(A, () => mv.g.rem.size >= 1 && mv.g.room.players.length === 2); ok('компьютер и телефон в одной комнате по коду');
    const mid = await M.evaluate(() => mv.g.you), pos = (p, id) => p.evaluate((i) => { const g = mv.g; return i ? g.rem.get(i).pose.p.slice() : g.pre.cur.slice(); }, id);
    const cdp = await M.context().newCDPSession(M), st = await M.locator('.stick').boundingBox(), cx = st.x + st.width / 2, cy = st.y + st.height / 2; const a0 = await pos(A, mid);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy, id: 1 }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx, y: cy - 45, id: 1 }] }); await M.waitForTimeout(1500);
    await shot(M, 'touch'); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await M.waitForTimeout(400); const a1 = await pos(A, mid); assert.ok(Math.hypot(a1[0] - a0[0], a1[2] - a0[2]) > 2, 'стик двигает: ' + a0 + ' → ' + a1); ok('телефон бежит стиком, компьютер видит это');
    await M.evaluate(() => { window.top_ = 0; setInterval(() => (window.top_ = Math.max(window.top_, mv.g.pre.cur[1])), 16); }); for (let i = 0; i < 3 && (await M.evaluate(() => window.top_)) < 1.5; i++) { await wait(M, () => !mv.g.pre.follow && mv.g.pre.st.ground); await M.evaluate(() => (window.top_ = 0)); await M.locator('.tb.jump').tap(); await M.waitForTimeout(1200); } assert.ok((await M.evaluate(() => window.top_)) > 1.5); ok('кнопка прыжка на экране');
    await wait(A, () => !mv.g.pre.follow); const p0 = await pos(A); await A.keyboard.down('KeyW'); await A.waitForTimeout(1200); await A.keyboard.up('KeyW'); const p1 = await pos(A); assert.ok(Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) > 2); ok('клавиатура');
    await A.keyboard.press('KeyV'); await A.waitForTimeout(700); assert.equal(await A.evaluate(() => mv.S.fps), true); await shot(A, 'fps'); await A.keyboard.press('KeyV'); ok('вид от первого лица и обратно');
    await A.evaluate(() => mv.ui.micPress(true)); await M.evaluate(() => mv.ui.micPress(true)); await wait(A, () => [...mv.g.voice.peers.values()].some((x) => (x.pc ?? x).connectionState === 'connected')); ok('голос: прямое соединение WebRTC установлено');
    await A.context().setOffline(true); await wait(A, () => !mv.g.net.ready); await wait(M, (n) => mv.g.room.players.some((x) => !x.on)); await A.context().setOffline(false); await wait(A, () => mv.g.net.ready); await wait(M, () => mv.g.room.players.every((x) => x.on)); await wait(A, () => mv.g.rem.size >= 1); await wait(A, () => mv.g.isHost); ok('обрыв связи: вернулся в ту же комнату хозяином');
  }
  if (part === 'maps') {
    const A = await page('A'), M = await page('M', phone); await start(A); await A.click('text=Создать комнату'); await A.waitForSelector('.lobby b'); await start(M, '&room=' + (await A.textContent('.lobby b')));
    await send(A, { t: 'cfg', bots: 6, rounds: 3 });
    for (const mini of ['race', 'boulder', 'tiles', 'sumo', 'toilet']) {
      await send(A, { t: 'dev', mini }); for (const p of [A, M]) await wait(p, (m) => mv.g.mini === m && mv.g.phase === 'play', mini);
      await send(A, { t: 'dev', event: 'zerog' }); await A.waitForSelector('.event:not([hidden])'); await A.waitForTimeout(1800); await shot(A, mini); await shot(M, mini + '-m'); ok('карта ' + mini + ': загрузилась у обоих, событие объявлено');
    }
  }
  if (part === 'match') {
    const A = await page('A'), B = await page('B', phone); await start(A); await A.click('text=Создать комнату'); await A.waitForSelector('.lobby b'); await start(B, '&room=' + (await A.textContent('.lobby b')));
    await send(A, { t: 'cfg', bots: 6, rounds: 3, mode: 'last' }); await A.waitForTimeout(400); assert.equal(await A.evaluate(() => mv.g.room.mode), 'last'); await A.locator('.lobby button').first().click();
    await wait(A, () => mv.g.phase === 'play'); await A.keyboard.down('KeyW'); let r = false; await wait(B, () => mv.g.dead, null, 60000); await B.waitForTimeout(800); await shot(B, 'dead'); ok('выбывший наблюдает');
    await A.waitForSelector('.round', { timeout: 60000 }); await A.waitForTimeout(900); await shot(A, 'round'); await A.keyboard.up('KeyW'); ok('таблица раунда'); await A.waitForSelector('.panel .rank', { timeout: 200000 }); await A.waitForTimeout(1800); await shot(A, 'results'); await shot(B, 'results-guest');
    assert.equal(await A.locator('.rank li').count(), 8); assert.ok((await A.locator('.aw li').count()) >= 2); await wait(A, () => mv.ui.me.lvl.into > 0 || mv.ui.me.lvl.level > 1); ok('акт: места, титулы, награда начислена');
    await A.locator('.rb button').first().click(); await wait(A, () => mv.g.phase === 'intro' || mv.g.phase === 'play'); await A.waitForSelector('.panel', { state: 'detached' }); await wait(B, () => mv.g.phase === 'play'); assert.equal(await B.locator('.panel').count(), 0); ok('повторный матч из таблицы итогов');
  }
  assert.deepEqual(errs.filter((e) => !/ERR_INTERNET_DISCONNECTED|WebSocket connection/.test(e)), []); ok('ошибок в консоли нет');
} catch (e) { console.log(`✗ [${part}]`, e.message.slice(0, 900), e.stack.match(/e2e\.mjs:\d+/)?.[0], errs.slice(0, 5)); process.exitCode = 1; for (const c of b.contexts()) for (const [i, p] of c.pages().entries()) await p.screenshot({ path: (SH ?? '/tmp') + `/fail-${part}-${b.contexts().indexOf(c)}.png` }).catch(() => {}); }
finally { await b.close(); srv.kill(); }
