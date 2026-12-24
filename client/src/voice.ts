// Голос: WebRTC-mesh между игроками комнаты, сигналинг через игровой сервер, громкость по расстоянию.
import { S } from './settings.ts';
interface Peer { pc: RTCPeerConnection; polite: boolean; making: boolean; ignore: boolean; gain: GainNode | null; an: AnalyserNode | null; el: HTMLAudioElement | null; sender: RTCRtpSender | null; level: number; cand: RTCIceCandidateInit[] }
export class Voice {
  peers = new Map<number, Peer>(); me = 0; stream: MediaStream | null = null; ice: RTCIceServer[] = []; muted = new Set<number>(); vol = new Map<number, number>(); talking = new Set<number>(); talkKey = false; ctx: () => AudioContext | null; send: (o: any) => void; private buf = new Uint8Array(256);
  constructor(send: (o: any) => void, ctx: () => AudioContext | null) { this.send = send; this.ctx = ctx; }
  async mic(on: boolean): Promise<'ok' | 'https' | 'denied'> {
    if (!on) { this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null; for (const p of this.peers.values()) void p.sender?.replaceTrack(null); return 'ok'; }
    if (!navigator.mediaDevices?.getUserMedia) return 'https';
    try { this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); } catch { return 'denied'; }
    this.gate(); const t = this.stream.getAudioTracks()[0]; for (const p of this.peers.values()) await p.sender?.replaceTrack(t); return 'ok';
  }
  gate() { const on = !!this.stream && S.mic && (!S.ptt || this.talkKey); this.stream?.getAudioTracks().forEach((t) => (t.enabled = on)); return on; }
  /** Список живых участников: соединения создаются и рвутся сами. Инициатор — игрок с меньшим id. */
  sync(me: number, ids: number[]) { if (me !== this.me) { this.close(); this.me = me; } for (const id of [...this.peers.keys()]) if (!ids.includes(id)) this.drop(id); for (const id of ids) if (id !== me && !this.peers.has(id) && me < id) this.open(id); }
  private open(id: number): Peer {
    const pc = new RTCPeerConnection({ iceServers: this.ice }), p: Peer = { pc, polite: this.me > id, making: false, ignore: false, gain: null, an: null, el: null, sender: null, level: 0, cand: [] }; this.peers.set(id, p);
    pc.onicecandidate = (e) => { if (e.candidate) this.send({ t: 'rtc', to: id, d: { c: e.candidate } }); };
    pc.onnegotiationneeded = async () => { try { p.making = true; await pc.setLocalDescription(); this.send({ t: 'rtc', to: id, d: { s: pc.localDescription } }); } catch { /* закрыто */ } finally { p.making = false; } };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') pc.restartIce(); };
    pc.ontrack = (e) => { const st = e.streams[0] ?? new MediaStream([e.track]); p.el = new window.Audio(); p.el.srcObject = st; p.el.muted = true; void p.el.play().catch(() => {}); this.wire(p, st); }; // muted-элемент нужен Chrome, чтобы поток пошёл в WebAudio
    if (this.me < id) { const tr = pc.addTransceiver('audio', { direction: 'sendrecv' }); p.sender = tr.sender; const t = this.stream?.getAudioTracks()[0]; if (t) void tr.sender.replaceTrack(t); }
    return p;
  }
  private wire(p: Peer, st: MediaStream) { const c = this.ctx(); if (!c) return; const s = c.createMediaStreamSource(st); p.gain = c.createGain(); p.gain.gain.value = 0; p.an = c.createAnalyser(); p.an.fftSize = 256; s.connect(p.an); s.connect(p.gain); p.gain.connect(c.destination); }
  async signal(id: number, d: any) {
    const p = this.peers.get(id) ?? this.open(id), pc = p.pc;
    try {
      if (d?.s) {
        const clash = d.s.type === 'offer' && (p.making || pc.signalingState !== 'stable'); p.ignore = !p.polite && clash; if (p.ignore) return;
        await pc.setRemoteDescription(d.s); for (const c of p.cand.splice(0)) await pc.addIceCandidate(c);
        if (d.s.type === 'offer') { const tr = pc.getTransceivers()[0]; if (tr && !p.sender) { tr.direction = 'sendrecv'; p.sender = tr.sender; const t = this.stream?.getAudioTracks()[0]; if (t) await tr.sender.replaceTrack(t); } await pc.setLocalDescription(); this.send({ t: 'rtc', to: id, d: { s: pc.localDescription } }); }
      } else if (d?.c) { if (pc.remoteDescription) await pc.addIceCandidate(d.c); else p.cand.push(d.c); }
    } catch (e) { if (!p.ignore) console.warn('voice', e); }
  }
  update(dist: (id: number) => number) {
    this.talking.clear(); const c = this.ctx();
    for (const [id, p] of this.peers) {
      if (!p.gain) { if (c && p.el?.srcObject) this.wire(p, p.el.srcObject as MediaStream); continue; }
      const d = dist(id), near = S.range === 'near' ? Math.max(0, 1 - Math.max(0, d - 4) / 32) ** 1.6 : S.range === 'all' ? 1 : 0;
      p.gain.gain.setTargetAtTime(this.muted.has(id) ? 0 : near * S.voice * (this.vol.get(id) ?? 1), c!.currentTime, 0.08);
      p.an!.getByteTimeDomainData(this.buf); let m = 0; for (const v of this.buf) m = Math.max(m, Math.abs(v - 128)); p.level = Math.max(m, p.level * 0.85); if (p.level > 9) this.talking.add(id);
    }
  }
  private drop(id: number) { const p = this.peers.get(id); if (!p) return; p.pc.close(); p.gain?.disconnect(); if (p.el) p.el.srcObject = null; this.peers.delete(id); }
  close() { for (const id of [...this.peers.keys()]) this.drop(id); }
}
