// A visitor asked to talk to someone while the team is online (Chris, 2 Jan 2027): a short call-style ring, played once
// per alert ("ring once", Deepak). No audio file: two short trills of the classic 440 + 480 Hz ring tone made with the
// Web Audio API (~1 s), clearly different from the two-beep new-chat sound (newChatSound.ts). Browsers may refuse to play
// before the person has used the page (autoplay rules) or have no Web Audio at all: ignored silently, never thrown.
let ctx: AudioContext | null = null;

/** Tone frequencies (Hz), also what a test can look for. */
export const RING_TONES = [440, 480];
const BURSTS: [number, number][] = [[0, 0.4], [0.6, 1.0]]; // [start, end] seconds: ring, pause, ring

export function playPersonRequestRing(): void {
  try {
    const Ctor: typeof AudioContext | undefined = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!Ctor) return;
    if (!ctx || ctx.state === 'closed') ctx = new Ctor();
    const ac = ctx;
    const ring = () => {
      try {
        const t = ac.currentTime;
        const gain = ac.createGain();
        gain.gain.setValueAtTime(0.0001, t);
        for (const [from, to] of BURSTS) {
          gain.gain.setValueAtTime(0.0001, t + from);
          gain.gain.exponentialRampToValueAtTime(0.18, t + from + 0.02);
          gain.gain.setValueAtTime(0.18, t + to - 0.03);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + to);
        }
        gain.connect(ac.destination);
        const end = t + BURSTS[BURSTS.length - 1][1] + 0.02;
        for (const hz of RING_TONES) {
          const osc = ac.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(hz, t);
          osc.connect(gain);
          osc.start(t);
          osc.stop(end);
        }
      } catch { /* ignore */ }
    };
    if (ac.state === 'suspended') {
      Promise.resolve(ac.resume()).then(() => { if (ac.state === 'running') ring(); }, () => { /* autoplay refused */ });
    } else {
      ring();
    }
  } catch { /* ignore */ }
}
