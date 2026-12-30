let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume();
  }
  return sharedAudioCtx;
}

function playTone(
  ctx: AudioContext,
  frequency: number,
  startOffset: number,
  duration: number,
  type: OscillatorType = 'sine',
  peakGain = 0.22,
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, ctx.currentTime + startOffset);

  gain.gain.setValueAtTime(0.001, ctx.currentTime + startOffset);
  gain.gain.exponentialRampToValueAtTime(peakGain, ctx.currentTime + startOffset + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + startOffset);
  osc.stop(ctx.currentTime + startOffset + duration + 0.02);
}

export function playScanBeep(kind: 'success' | 'late' | 'checkout' | 'duplicate' | 'error'): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  if (kind === 'success') {
    // Crisp high confirmation beep
    playTone(ctx, 1046.5, 0, 0.11, 'sine', 0.25);
    playTone(ctx, 1318.5, 0.09, 0.14, 'sine', 0.22);
  } else if (kind === 'checkout') {
    // Gentle descending two-tone chime for check-out (pulang)
    playTone(ctx, 1174.66, 0, 0.1, 'sine', 0.22);
    playTone(ctx, 880, 0.09, 0.16, 'sine', 0.22);
  } else if (kind === 'late') {
    // Distinct warm double beep for late check-in
    playTone(ctx, 784, 0, 0.12, 'triangle', 0.24);
    playTone(ctx, 659.25, 0.14, 0.16, 'triangle', 0.22);
  } else if (kind === 'duplicate') {
    // Gentle neutral blip
    playTone(ctx, 523.25, 0, 0.1, 'sine', 0.16);
  } else {
    // Low error buzz
    playTone(ctx, 220, 0, 0.18, 'sawtooth', 0.14);
    playTone(ctx, 185, 0.16, 0.2, 'sawtooth', 0.12);
  }
}

export function unlockAudio(): void {
  getAudioContext();
}
