// Short notification tones made with the Web Audio API (no sound files needed).
// "notify" is the alert for a new message in another chat; "inChat" is the soft
// tick played for messages sent and received in the chat you have open.

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AC =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx ??= new AC();
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}

function tone(freqs: number[], step: number, volume: number) {
  const ac = audio();
  if (!ac) return;
  const start = ac.currentTime;
  freqs.forEach((f, i) => {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = "sine";
    osc.frequency.value = f;
    const t = start + i * step;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + step * 1.6);
    osc.connect(gain).connect(ac.destination);
    osc.start(t);
    osc.stop(t + step * 1.7);
  });
}

export const sounds = {
  notify: () => tone([880, 1175], 0.09, 0.12),
  inChat: () => tone([660], 0.06, 0.05),
};
