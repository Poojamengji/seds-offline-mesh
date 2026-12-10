// Simple two-tone phone ring used by the decoy "incoming call".
// Synthesised with Web Audio so it works offline with no asset.

let audioCtx: AudioContext | null = null;
let ringTimer: number | null = null;
let vibrateTimer: number | null = null;
let activeGain: GainNode | null = null;
let activeOscillators: OscillatorNode[] = [];
let ringing = false;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) audioCtx = new Ctor();
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function unlockRingtoneAudio(): void {
  getCtx();
}

export function isRingtonePlaying(): boolean {
  return ringing;
}

function playBurst(ctx: AudioContext): void {
  const gain = ctx.createGain();
  gain.connect(ctx.destination);
  activeGain = gain;

  const oscA = ctx.createOscillator();
  const oscB = ctx.createOscillator();
  oscA.type = 'sine';
  oscB.type = 'sine';
  oscA.frequency.value = 440;
  oscB.frequency.value = 480;
  oscA.connect(gain);
  oscB.connect(gain);
  oscA.start();
  oscB.start();
  activeOscillators = [oscA, oscB];

  const now = ctx.currentTime;
  gain.gain.setValueAtTime(0.0001, now);
  // ring-ring: two short bursts.
  gain.gain.exponentialRampToValueAtTime(0.18, now + 0.05);
  gain.gain.setValueAtTime(0.18, now + 0.42);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
  gain.gain.setValueAtTime(0.0001, now + 0.62);
  gain.gain.exponentialRampToValueAtTime(0.18, now + 0.67);
  gain.gain.setValueAtTime(0.18, now + 1.04);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);

  window.setTimeout(() => {
    try {
      oscA.stop();
      oscB.stop();
      oscA.disconnect();
      oscB.disconnect();
      gain.disconnect();
    } catch {
      // ignore
    }
    if (activeOscillators.includes(oscA)) activeOscillators = [];
    if (activeGain === gain) activeGain = null;
  }, 1200);
}

export function startRingtone(): void {
  if (typeof window === 'undefined') return;
  stopRingtone();
  ringing = true;

  const ctx = getCtx();
  if (ctx) {
    playBurst(ctx);
    ringTimer = window.setInterval(() => {
      if (!ringing) return;
      const c = getCtx();
      if (c) playBurst(c);
    }, 3000);
  }

  const vibrate = () => {
    if (!ringing) return;
    // Browsers block vibration until the user has interacted with the page.
    // Skip it silently instead of logging a console error.
    if (!navigator.userActivation?.hasBeenActive) return;
    try {
      navigator.vibrate?.([700, 300, 700]);
    } catch {
      // ignore
    }
  };
  vibrate();
  vibrateTimer = window.setInterval(vibrate, 3000);
}

export function stopRingtone(): void {
  const wasRinging = ringing;
  ringing = false;
  if (ringTimer !== null) {
    window.clearInterval(ringTimer);
    ringTimer = null;
  }
  if (vibrateTimer !== null) {
    window.clearInterval(vibrateTimer);
    vibrateTimer = null;
  }
  for (const osc of activeOscillators) {
    try {
      osc.stop();
      osc.disconnect();
    } catch {
      // ignore
    }
  }
  activeOscillators = [];
  try {
    activeGain?.disconnect();
  } catch {
    // ignore
  }
  activeGain = null;
  if (wasRinging && navigator.userActivation?.hasBeenActive) {
    try {
      navigator.vibrate?.(0);
    } catch {
      // ignore
    }
  }
}
