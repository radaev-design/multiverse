// Весь звук синтезируется на лету: ни одного файла, ни одной лицензии.
import { S } from './settings.ts';
export class Audio2 {
  c: AudioContext | null = null; out!: GainNode; mus!: GainNode; noise!: AudioBuffer; ear = [0, 0, 0]; yaw = 0; private last = new Map<string, number>(); private beat = 0; private nextT = 0; mood = 0;
  unlock() {
    if (this.c) { if (this.c.state === 'suspended') void this.c.resume(); return; }
    const c = (this.c = new AudioContext()); const lim = c.createDynamicsCompressor(); lim.connect(c.destination);
    this.out = c.createGain(); this.out.connect(lim); this.mus = c.createGain(); this.mus.connect(lim);
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.vol(); setInterval(() => this.music(), 90);
  }
  vol() { if (this.c) { this.out.gain.value = S.sfx; this.mus.gain.value = S.music * 0.5; } }
  private env(g: number, a: number, d: number, p?: number[], at = 0) {
    const c = this.c!, n = c.createGain(), t = c.currentTime + at; let k = 1, pan = 0;
    if (p) { const x = p[0] - this.ear[0], y = p[1] - this.ear[1], z = p[2] - this.ear[2], r = Math.hypot(x, y, z); k = 1 / (1 + (r / 9) ** 1.7); const s = Math.sin(this.yaw), q = Math.cos(this.yaw); pan = Math.max(-0.8, Math.min(0.8, (x * q - z * s) / (r + 3))); }
    n.gain.setValueAtTime(0.0001, t); n.gain.exponentialRampToValueAtTime(Math.max(0.0002, g * k), t + a); n.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    const st = c.createStereoPanner(); st.pan.value = pan; n.connect(st); st.connect(this.out); return { n, t, loud: g * k };
  }
  tone(type: OscillatorType, f0: number, f1: number, d: number, g: number, p?: number[], at = 0) { if (!this.c) return; const e = this.env(g, 0.006, d, p, at); if (e.loud < 0.003) return; const o = this.c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, e.t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), e.t + d); o.connect(e.n); o.start(e.t); o.stop(e.t + d + 0.05); }
  hiss(f0: number, f1: number, q: number, d: number, g: number, p?: number[], type: BiquadFilterType = 'bandpass', at = 0) { if (!this.c) return; const e = this.env(g, 0.005, d, p, at); if (e.loud < 0.003) return; const s = this.c.createBufferSource(), f = this.c.createBiquadFilter(); s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, e.t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), e.t + d); s.connect(f); f.connect(e.n); s.start(e.t, Math.random()); s.stop(e.t + d + 0.05); }
  /** Крик падающего: пилообразный голос через две форманты. */
  scream(p?: number[], id = 0) { if (!this.c) return; const c = this.c, d = 0.95, e = this.env(0.5, 0.03, d, p), o = c.createOscillator(), v = c.createOscillator(), vg = c.createGain(), base = 190 + (id % 6) * 45; o.type = 'sawtooth'; o.frequency.setValueAtTime(base * 1.7, e.t); o.frequency.exponentialRampToValueAtTime(base * 0.7, e.t + d); v.frequency.value = 9; vg.gain.value = 22; v.connect(vg); vg.connect(o.frequency); for (const [f, g] of [[820, 1], [1250, 0.6]]) { const b = c.createBiquadFilter(), k = c.createGain(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 7; k.gain.value = g * 2; o.connect(b); b.connect(k); k.connect(e.n); } o.start(e.t); v.start(e.t); o.stop(e.t + d + 0.1); v.stop(e.t + d + 0.1); }
  play(n: string, p?: number[], id = 0) {
    if (!this.c || this.c.state !== 'running') return; const now = this.c.currentTime; if (now - (this.last.get(n) ?? -1) < 0.045) return; this.last.set(n, now);
    const r = 0.92 + Math.random() * 0.16;
    switch (n) {
      case 'jump': this.tone('square', 210 * r, 430 * r, 0.11, 0.07, p); break;
      case 'dive': this.hiss(700, 2400, 1.2, 0.25, 0.25, p); break;
      case 'land': this.hiss(260, 90, 1, 0.12, 0.35, p, 'lowpass'); break;
      case 'punch': this.hiss(1100, 500, 1.4, 0.09, 0.2, p); break;
      case 'hit': this.hiss(1900, 260, 0.8, 0.14, 0.7, p, 'lowpass'); this.tone('triangle', 190 * r, 55, 0.2, 0.6, p); break;
      case 'boom': case 'stomp': this.hiss(1400, 60, 0.5, n === 'boom' ? 1.1 : 0.6, 1.2, p, 'lowpass'); this.tone('sine', 120, 28, 0.75, 1.2, p); break;
      case 'boing': this.tone('sine', 150 * r, 620 * r, 0.16, 0.45, p); this.tone('sine', 620 * r, 280 * r, 0.24, 0.3, p, 0.13); break;
      case 'bounce': this.tone('sine', 230 * r, 110, 0.13, 0.3, p); break;
      case 'button': this.tone('square', 130, 90, 0.07, 0.35, p); this.tone('square', 880, 880, 0.12, 0.12, p, 0.09); break;
      case 'trap': this.hiss(500, 160, 2, 0.3, 0.5, p); this.tone('sawtooth', 95, 55, 0.25, 0.25, p); break;
      case 'crate': this.hiss(1500, 300, 1.2, 0.2, 0.7, p); this.hiss(700, 200, 2, 0.12, 0.5, p, 'bandpass', 0.06); break;
      case 'pick': this.tone('triangle', 520, 780, 0.08, 0.25, p); this.tone('triangle', 780, 1040, 0.1, 0.25, p, 0.07); break;
      case 'throw': case 'swoosh': this.hiss(500, 1900, 1.6, 0.18, 0.35, p); break;
      case 'grab': this.tone('square', 170, 120, 0.06, 0.15, p); break;
      case 'poof': this.hiss(900, 300, 0.7, 0.3, 0.3, p); break;
      case 'slip': this.tone('sine', 480, 1700, 0.28, 0.35, p); break;
      case 'squash': this.hiss(420, 90, 1.3, 0.35, 0.9, p); this.tone('sine', 300, 45, 0.3, 0.6, p); break;
      case 'heart': case 'five': this.hiss(2600, 1500, 0.9, 0.06, 0.7, p); this.tone('triangle', 660, 990, 0.2, 0.2, p, 0.05); break;
      case 'cannon': this.hiss(900, 80, 0.6, 0.5, 1, p, 'lowpass'); this.tone('sine', 170, 40, 0.4, 0.9, p); break;
      case 'spray': this.hiss(1900, 2300, 0.8, 0.12, 0.13, p); break;
      case 'fan': this.tone('sawtooth', 150 * r, 145, 0.12, 0.06, p); this.hiss(700, 800, 0.8, 0.12, 0.13, p); break;
      case 'rumble': this.hiss(110, 70, 0.9, 0.5, 0.9, p, 'lowpass'); break;
      case 'event': for (let i = 0; i < 3; i++) this.tone('sawtooth', 420, 630, 0.24, 0.16, undefined, i * 0.27); break;
      case 'go': this.tone('square', 440, 440, 0.1, 0.2); this.tone('square', 880, 880, 0.4, 0.2, undefined, 0.12); break;
      case 'tick': this.tone('square', 660, 660, 0.06, 0.1); break;
      case 'win': [523, 659, 784, 1047].forEach((f, i) => this.tone('square', f, f, 0.22, 0.17, undefined, i * 0.12)); break;
      case 'lose': [330, 311, 294, 220].forEach((f, i) => this.tone('sawtooth', f, f * 0.97, 0.3, 0.12, undefined, i * 0.24)); break;
      case 'stamp': this.hiss(500, 90, 0.8, 0.14, 1, undefined, 'lowpass'); break;
      case 'ui': this.tone('triangle', 340, 300, 0.05, 0.14); break;
      case 'scream': this.scream(p, id); break;
      case 'laugh': for (let i = 0; i < 5; i++) this.tone('sawtooth', 300 - i * 18, 220 - i * 14, 0.09, 0.12, p, i * 0.13); break;
    }
  }
  /** Музыка: гоповатая полька на трёх аккордах, в матче быстрее. */
  private music() {
    const c = this.c!; if (c.state !== 'running' || S.music <= 0 || document.hidden) { this.nextT = 0; return; }
    const bpm = [96, 128, 144][this.mood] ?? 110, st = 60 / bpm / 2; if (this.nextT < c.currentTime) this.nextT = c.currentTime + 0.05;
    const roots = [45, 45, 50, 50, 52, 52, 45, 43], f = (m: number) => 440 * 2 ** ((m - 69) / 12);
    const note = (ty: OscillatorType, m: number, t: number, d: number, g: number) => { const o = c.createOscillator(), n = c.createGain(); o.type = ty; o.frequency.value = f(m); n.gain.setValueAtTime(g, t); n.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(n); n.connect(this.mus); o.start(t); o.stop(t + d + 0.02); };
    const nz = (t: number, d: number, hp: number, g: number) => { const s = c.createBufferSource(), q = c.createBiquadFilter(), n = c.createGain(); s.buffer = this.noise; q.type = 'highpass'; q.frequency.value = hp; n.gain.setValueAtTime(g, t); n.gain.exponentialRampToValueAtTime(0.0001, t + d); s.connect(q); q.connect(n); n.connect(this.mus); s.start(t, Math.random() * 0.5, d + 0.02); };
    while (this.nextT < c.currentTime + 0.25) {
      const b = this.beat++, t = this.nextT, bar = roots[(b >> 3) % 8], k = b % 8; this.nextT += st;
      if (k % 4 === 0) { note('triangle', bar - 12, t, 0.3, 0.55); note('sine', 30, t, 0.13, 0.7); } if (k % 4 === 2) { note('triangle', bar - 5, t, 0.24, 0.42); nz(t, 0.1, 1800, 0.18); }
      if (k % 2) { for (const m of [12, 15, 19]) note('square', bar + m, t, 0.07, 0.06); nz(t, 0.03, 7000, 0.1); }
      if ((b >> 5) % 2) { const mel = [24, 27, 28, 27, 24, 22, 19, 22, 24, 24, 31, 28, 27, 24, 22, 19][b % 16]; if ((b * 7) % 5 !== 0) note('sawtooth', bar + mel, t, 0.16, 0.07); }
    }
  }
}
