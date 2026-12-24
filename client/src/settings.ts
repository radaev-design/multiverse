export interface Settings {
  lang: 'ru' | 'en'; sens: number; invert: boolean; fov: number; shake: boolean; quality: 'auto' | 'low' | 'mid' | 'high';
  sfx: number; music: number; voice: number; quips: boolean; filter: boolean; ptt: boolean; mic: boolean; range: 'near' | 'all' | 'off'; fps: boolean; keys: Record<string, string>;
}
export const DEF_KEYS: Record<string, string> = {
  fwd: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space', dive: 'ShiftLeft', interact: 'KeyE', grab: 'KeyF', drop: 'KeyQ', cam: 'KeyV', wheel: 'KeyB', chat: 'Enter', board: 'Tab', talk: 'KeyT',
};
const def: Settings = { lang: 'ru', sens: 1, invert: false, fov: 70, shake: true, quality: 'auto', sfx: 0.8, music: 0.35, voice: 1, quips: true, filter: true, ptt: true, mic: false, range: 'near', fps: false, keys: {} };
function load(): Settings { try { return { ...def, ...JSON.parse(localStorage.getItem('mv_set') ?? '{}') }; } catch { return { ...def }; } }
export const S = load();
S.mic = false; // микрофон включается только явным действием в этой сессии
export const save = () => { try { localStorage.setItem('mv_set', JSON.stringify(S)); } catch { /* приватный режим */ } };
export const key = (k: string) => S.keys[k] ?? DEF_KEYS[k];
