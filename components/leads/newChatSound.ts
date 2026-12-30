// Short "new chat / new lead" sound for Studio (no-form conversations, 30 Dec 2026). No audio file: a ~0.25 s two-step
// beep made with the Web Audio API. Browsers may refuse to play before the person has used the page (autoplay rules) or
// have no Web Audio at all — that is ignored silently, never thrown.
let ctx: AudioContext | null = null;

export function playNewChatSound(): void {
  try {
    const Ctor: typeof AudioContext | undefined = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!Ctor) return;
    if (!ctx || ctx.state === 'closed') ctx = new Ctor();
    const ac = ctx;
    const beep = () => {
      try {
        const t = ac.currentTime;
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, t);
        osc.frequency.setValueAtTime(1175, t + 0.12);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(t);
        osc.stop(t + 0.26);
      } catch { /* ignore */ }
    };
    if (ac.state === 'suspended') {
      Promise.resolve(ac.resume()).then(() => { if (ac.state === 'running') beep(); }, () => { /* autoplay refused */ });
    } else {
      beep();
    }
  } catch { /* ignore */ }
}
