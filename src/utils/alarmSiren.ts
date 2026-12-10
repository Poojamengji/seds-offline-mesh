// Loud, deliberately irritating alarm used by the emergency flow.
// Synthesised with Web Audio so it works offline and needs no audio file.

let audioCtx: AudioContext | null = null;
let sirenOsc: OscillatorNode | null = null;
let sirenGain: GainNode | null = null;
let sirenTimer: number | null = null;
let vibrateTimer: number | null = null;
let safetyTimer: number | null = null;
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

/** Call from any user gesture so the alarm is allowed to play later. */
export function unlockAlarmAudio(): void {
  getCtx();
}

export function isAlarmRinging(): boolean {
  return ringing;
}

export function startAlarmSiren(): void {
  if (typeof window === 'undefined') return;
  stopAlarmSiren();
  ringing = true;

  const ctx = getCtx();
  if (ctx) {
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      gain.gain.value = 0.22;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      sirenOsc = osc;
      sirenGain = gain;

      let high = true;
      const sweep = () => {
        if (!ringing || !audioCtx || !sirenOsc) return;
        const now = audioCtx.currentTime;
        const from = high ? 1250 : 720;
        const to = high ? 720 : 1250;
        sirenOsc.frequency.cancelScheduledValues(now);
        sirenOsc.frequency.setValueAtTime(from, now);
        sirenOsc.frequency.linearRampToValueAtTime(to, now + 0.28);
        high = !high;
      };
      sweep();
      sirenTimer = window.setInterval(sweep, 320);
    } catch {
      // Audio may be blocked before a gesture; vibration still runs.
    }
  }

  const vibrate = () => {
    if (!ringing) return;
    try {
      navigator.vibrate?.([600, 200, 600, 200, 900]);
    } catch {
      // ignore
    }
  };
  vibrate();
  vibrateTimer = window.setInterval(vibrate, 2400);

  // Never ring forever if the tab is abandoned; a real user stops it manually.
  safetyTimer = window.setTimeout(() => stopAlarmSiren(), 300_000);
}

export function stopAlarmSiren(): void {
  ringing = false;
  if (sirenTimer !== null) {
    window.clearInterval(sirenTimer);
    sirenTimer = null;
  }
  if (vibrateTimer !== null) {
    window.clearInterval(vibrateTimer);
    vibrateTimer = null;
  }
  if (safetyTimer !== null) {
    window.clearTimeout(safetyTimer);
    safetyTimer = null;
  }
  try {
    sirenOsc?.stop();
  } catch {
    // ignore
  }
  try {
    sirenOsc?.disconnect();
    sirenGain?.disconnect();
  } catch {
    // ignore
  }
  sirenOsc = null;
  sirenGain = null;
  try {
    navigator.vibrate?.(0);
  } catch {
    // ignore
  }
}
