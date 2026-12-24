// Сервер с перезапуском на 3000 + Vite с горячей перезагрузкой на 5173.
import { spawn } from 'node:child_process';
const run = (c, a) => spawn(c, a, { stdio: 'inherit', shell: process.platform === 'win32' });
const a = run(process.execPath, ['--no-warnings', '--import', 'tsx', '--watch', 'server/main.ts']);
const b = run('npx', ['vite']);
const stop = () => { a.kill(); b.kill(); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
