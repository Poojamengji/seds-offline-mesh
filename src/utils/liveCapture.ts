import {
  AudioClip,
  LiveLocation,
  SavedAlertRecord,
  ShakeEvent,
  ShakeSample,
  ShakeSettings,
} from '../types/seds';
import { startShakeDetection } from './shakeDetection';

export function hasValidLiveLocation(
  loc: LiveLocation | null | undefined,
): loc is LiveLocation {
  return Boolean(
    loc &&
      Number.isFinite(loc.lat) &&
      Number.isFinite(loc.lng) &&
      !(loc.lat === 0 && loc.lng === 0),
  );
}

export function buildGoogleMapsLink(loc: LiveLocation): string {
  return `https://maps.google.com/?q=${loc.lat.toFixed(6)},${loc.lng.toFixed(6)}`;
}

export function formatAlertShareText(alert: SavedAlertRecord): string {
  const hasLocation = hasValidLiveLocation(alert.liveLocation);
  const mapUrl = hasLocation ? buildGoogleMapsLink(alert.liveLocation) : '';
  return [
    `SEDS ${alert.silentMode ? 'SILENT ' : ''}EMERGENCY ALERT for ${alert.profileName ?? ''}`,
    `What happened: ${alert.summary?.whatHappened ?? alert.plainRiskReason ?? ''}`,
    hasLocation
      ? `Live GPS Location: ${alert.liveLocation.label ?? ''} (${alert.liveLocation.lat.toFixed(5)}, ${alert.liveLocation.lng.toFixed(5)})`
      : '',
    hasLocation ? `Google Maps: ${mapUrl}` : '',
    alert.audioClip
      ? `Voice recording captured (${alert.audioClip.durationSec}s) on SEDS console.`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildSmsLink(phone: string, text: string): string {
  const cleaned = phone.replace(/[^\d+]/g, '');
  return `sms:${cleaned}?body=${encodeURIComponent(text)}`;
}

export function buildWhatsAppLink(phone: string, text: string): string {
  const digits = phone.replace(/\D/g, '');
  const base = digits ? `https://wa.me/${digits}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(text)}`;
}

export function buildEmailLink(email: string, text: string): string {
  const cleanEmail = email.trim();
  const subject = encodeURIComponent('URGENT: SEDS Emergency Alert & Live GPS');
  return `mailto:${encodeURIComponent(cleanEmail)}?subject=${subject}&body=${encodeURIComponent(text)}`;
}

function getPositionOnce(
  options: PositionOptions,
): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

export async function captureLiveLocation(
  fallbackLabel: string,
): Promise<LiveLocation | null> {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return null;
  }

  const locationLabel = fallbackLabel
    ? `${fallbackLabel} (Live GPS)`
    : 'Current Live GPS';

  try {
    const pos = await getPositionOnce({
      enableHighAccuracy: true,
      timeout: 8000,
      maximumAge: 120000,
    });
    return {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracyM: Math.round(pos.coords.accuracy),
      source: 'live_gps',
      label: locationLabel,
      updatedAt: new Date().toISOString(),
      statusNote: `Live device GPS locked (~${Math.round(pos.coords.accuracy)}m).`,
    };
  } catch (err) {
    const geoErr = err as GeolocationPositionError | undefined;
    if (geoErr?.code === 1) return null;

    try {
      const pos = await getPositionOnce({
        enableHighAccuracy: false,
        timeout: 8000,
        maximumAge: 300000,
      });
      return {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracyM: Math.round(pos.coords.accuracy),
        source: 'live_gps',
        label: locationLabel,
        updatedAt: new Date().toISOString(),
        statusNote: `Live location locked (~${Math.round(pos.coords.accuracy)}m).`,
      };
    } catch {
      // Last resort: wait briefly for a watchPosition fix.
      return await new Promise<LiveLocation | null>((resolve) => {
        let done = false;
        let watchId: number | null = null;
        const finish = (value: LiveLocation | null) => {
          if (done) return;
          done = true;
          if (watchId !== null) navigator.geolocation.clearWatch(watchId);
          window.clearTimeout(timer);
          resolve(value);
        };
        const timer = window.setTimeout(() => finish(null), 7000);
        try {
          watchId = navigator.geolocation.watchPosition(
            (pos) => {
              finish({
                lat: pos.coords.latitude,
                lng: pos.coords.longitude,
                accuracyM: Math.round(pos.coords.accuracy),
                source: 'live_gps',
                label: locationLabel,
                updatedAt: new Date().toISOString(),
                statusNote: `Live GPS locked (~${Math.round(pos.coords.accuracy)}m).`,
              });
            },
            (watchErr) => {
              if (watchErr?.code === 1) finish(null);
            },
            { enableHighAccuracy: false, timeout: 7000, maximumAge: 300000 },
          );
        } catch {
          finish(null);
        }
      });
    }
  }
}

export function watchLiveLocation(
  label: string,
  onUpdate: (loc: LiveLocation) => void,
  onError?: (reason?: string) => void,
): () => void {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    onError?.('Browser geolocation not supported.');
    return () => {};
  }

  let activeWatchId: number | null = null;
  let switchedToStandard = false;

  const startWatch = (highAccuracy: boolean) => {
    activeWatchId = navigator.geolocation.watchPosition(
      (pos) => {
        onUpdate({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyM: Math.round(pos.coords.accuracy),
          source: 'live_gps',
          label: `${label} (Live GPS)`,
          updatedAt: new Date().toISOString(),
          statusNote: `Live GPS locked (±${Math.round(pos.coords.accuracy)}m).`,
        });
      },
      (err) => {
        if (highAccuracy && !switchedToStandard && err.code !== 1) {
          switchedToStandard = true;
          if (activeWatchId !== null) {
            navigator.geolocation.clearWatch(activeWatchId);
          }
          startWatch(false);
          return;
        }
        onError?.(
          err.code === 1
            ? 'Location permission blocked in browser.'
            : 'Live GPS temporarily unavailable.',
        );
      },
      {
        enableHighAccuracy: highAccuracy,
        timeout: 8000,
        maximumAge: 10000,
      },
    );
  };

  startWatch(true);

  return () => {
    if (activeWatchId !== null) {
      navigator.geolocation.clearWatch(activeWatchId);
    }
  };
}

let activeSoundCleanup: (() => void) | null = null;

export function isSoundMonitorActive(): boolean {
  return activeSoundCleanup !== null;
}

// Spoken emergency words (English / Hinglish / Hindi). Matched case-insensitively.
const EMERGENCY_PHRASES = [
  // English
  'help me',
  'help help',
  'help',
  'save me',
  'emergency',
  'ambulance',
  'call police',
  'i am not safe',
  'danger',
  'sos',
  'please help',
  'leave me',
  // Hindi / Marathi (latin + script)
  'bachao',
  'bachaao',
  'bacha lo',
  'bachav',
  'madad',
  'madat',
  'khatra',
  'chhodo',
  'chhod do',
  'मदद',
  'बचाओ',
  'बचाव',
  'खतरा',
  'एम्बुलेंस',
  'पुलिस',
  // Kannada (common transliterations)
  'kapaadi',
  'kapadi',
  'sahaaya',
  'sahaya',
  'ulisi',
  // Tamil (transliterations)
  'kaapathunga',
  'kapathunga',
  'udavi',
  'abatham',
  // Telugu (transliterations)
  'kapadandi',
  'saayam',
  'sahayam',
  'apayam',
  // Malayalam (transliterations)
  'sahaayikkoo',
  'sahayikko',
  'rakshikko',
];

export function matchEmergencyPhrase(transcript: string): string | null {
  const text = transcript.toLowerCase().replace(/[.,!?;:"'`]/g, ' ');
  const compact = text.replace(/\s+/g, ' ').trim();
  for (const phrase of EMERGENCY_PHRASES) {
    if (compact.includes(phrase)) return phrase;
  }
  return null;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: unknown) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

let activeKeywordCleanup: (() => void) | null = null;

export function isKeywordMonitorActive(): boolean {
  return activeKeywordCleanup !== null;
}

/**
 * Best-effort spoken-word guard using the browser SpeechRecognition API.
 * Needs a Chromium browser and usually a network connection. It is an extra
 * layer on top of the loudness trigger, never the only trigger.
 */
export function startLiveVoiceKeywordMonitor(
  onKeyword: (phrase: string) => void,
  onStatusChange?: (active: boolean) => void,
): () => void {
  if (activeKeywordCleanup) return () => {};
  if (typeof window === 'undefined') return () => {};

  const SpeechRecognitionCtor =
    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition ??
    (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;

  if (typeof SpeechRecognitionCtor !== 'function') {
    onStatusChange?.(false);
    return () => {};
  }

  let stopped = false;
  let recognizer: SpeechRecognitionLike | null = null;
  let restartTimer: number | null = null;
  let errorCount = 0;

  const start = () => {
    if (stopped) return;
    try {
      const Ctor = SpeechRecognitionCtor as new () => SpeechRecognitionLike;
      const instance = new Ctor();
      recognizer = instance;
      instance.lang = 'en-IN';
      instance.continuous = true;
      instance.interimResults = true;
      instance.maxAlternatives = 3;
      instance.onresult = (event: unknown) => {
        errorCount = 0;
        const results = (event as {
          resultIndex: number;
          results: ArrayLike<ArrayLike<{ transcript?: string }>>;
        }).results;
        const startIndex = (event as { resultIndex: number }).resultIndex ?? 0;
        for (let i = startIndex; i < results.length; i += 1) {
          const alternatives = results[i];
          for (let a = 0; a < alternatives.length; a += 1) {
            const phrase = matchEmergencyPhrase(String(alternatives[a]?.transcript ?? ''));
            if (phrase) {
              onKeyword(phrase);
              return;
            }
          }
        }
      };
      instance.onend = () => {
        if (!stopped) restartTimer = window.setTimeout(start, 700);
      };
      instance.onerror = () => {
        errorCount += 1;
        if (errorCount >= 5) {
          stopped = true;
          activeKeywordCleanup = null;
          if (restartTimer !== null) window.clearTimeout(restartTimer);
          try {
            recognizer?.stop();
          } catch {
            // ignore
          }
          onStatusChange?.(false);
        }
      };
      instance.start();
      onStatusChange?.(true);
    } catch {
      onStatusChange?.(false);
    }
  };

  start();

  const cleanup = () => {
    stopped = true;
    activeKeywordCleanup = null;
    if (restartTimer !== null) window.clearTimeout(restartTimer);
    try {
      recognizer?.stop();
    } catch {
      // ignore
    }
    onStatusChange?.(false);
  };

  activeKeywordCleanup = cleanup;
  return cleanup;
}

export function startLiveSoundMonitor(
  onLevel: (levelPct: number) => void,
  onStatusChange?: (active: boolean) => void,
  onSoundTrigger?: () => void,
  onError?: (reason: string) => void,
): () => void {
  if (activeSoundCleanup) return () => {};
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    onError?.('Mic needs HTTPS. Open the https:// link (or localhost), not http:// on a LAN IP.');
    onStatusChange?.(false);
    return () => {};
  }

  let cancelled = false;
  let stream: MediaStream | null = null;
  let audioCtx: AudioContext | null = null;
  let rafId = 0;
  let lastEmit = 0;
  let loudSince = 0;
  let soundTriggerArmed = true;
  let resumeAudio: (() => void) | null = null;

  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices?.getUserMedia ||
    typeof AudioContext === 'undefined'
  ) {
    onError?.('This browser has no microphone support. Use Chrome on Android or Safari on iPhone.');
    onStatusChange?.(false);
    return () => {};
  }

  navigator.mediaDevices
    .getUserMedia({ audio: true })
    .then((micStream) => {
      if (cancelled) {
        micStream.getTracks().forEach((t) => t.stop());
        return;
      }

      stream = micStream;
      audioCtx = new AudioContext();

      // Browsers start AudioContext suspended until a gesture; resume it so
      // levels are real instead of a flat zero line. Mic keeps working after.
      resumeAudio = () => {
        if (audioCtx && audioCtx.state === 'suspended') {
          void audioCtx.resume().catch(() => {});
        }
      };
      void resumeAudio();
      window.addEventListener('pointerdown', resumeAudio);
      window.addEventListener('keydown', resumeAudio);
      window.addEventListener('touchstart', resumeAudio, { passive: true });

      const source = audioCtx.createMediaStreamSource(micStream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      onStatusChange?.(true);

      const tick = (now: number) => {
        if (cancelled) return;
        analyser.getByteTimeDomainData(data);

        let sumSq = 0;
        for (let i = 0; i < data.length; i += 1) {
          const v = (data[i] - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / data.length);
        const pct = Math.min(100, Math.round(rms * 350));

        // Sustained loud voice / scream trigger. A sudden very loud onset needs
        // 200 ms, an ordinary loud shout needs 400 ms. Loudness only - no
        // keywords, no speaker ID; the app adds the Silent Check on top.
        if (pct >= 65) {
          if (loudSince === 0) loudSince = now;
          if (
            soundTriggerArmed &&
            (now - loudSince >= 400 || (pct >= 82 && now - loudSince >= 200))
          ) {
            soundTriggerArmed = false;
            onSoundTrigger?.();
          }
        } else {
          loudSince = 0;
          if (pct < 35) soundTriggerArmed = true;
        }

        if (now - lastEmit > 120) {
          lastEmit = now;
          onLevel(pct);
        }

        rafId = window.requestAnimationFrame(tick);
      };

      rafId = window.requestAnimationFrame(tick);
    })
    .catch((error: unknown) => {
      activeSoundCleanup = null;
      const name =
        typeof error === 'object' && error !== null && 'name' in error
          ? String((error as { name?: string }).name)
          : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        onError?.(
          'Mic is blocked. Chrome: tap the lock icon next to the URL -> Site settings -> Microphone = Allow. Android Settings -> Apps -> Chrome -> Permissions -> Microphone = Allow. Then reload.',
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        onError?.('No microphone found on this device.');
      } else {
        onError?.('Mic could not start. Close other apps using the mic, then reload.');
      }
      onStatusChange?.(false);
    });

  const cleanup = () => {
    cancelled = true;
    activeSoundCleanup = null;
    if (rafId) window.cancelAnimationFrame(rafId);
    if (resumeAudio) {
      window.removeEventListener('pointerdown', resumeAudio);
      window.removeEventListener('keydown', resumeAudio);
      window.removeEventListener('touchstart', resumeAudio);
    }
    if (stream) stream.getTracks().forEach((t) => t.stop());
    if (audioCtx) {
      void audioCtx.close().catch(() => {});
    }
    onStatusChange?.(false);
  };

  activeSoundCleanup = cleanup;
  return cleanup;
}

export function startLiveMotionMonitor(handlers: {
  onMotion: (impactG: number) => void;
  onOrientation?: (tiltDeg: number) => void;
  onSupportChange?: (supported: boolean) => void;
  onShake?: (event: ShakeEvent) => void;
  onShakeSample?: (sample: ShakeSample) => void;
  onUnavailable?: (reason: string) => void;
  settings?: ShakeSettings | (() => ShakeSettings);
}): () => void {
  const detection = startShakeDetection({
    settings: handlers.settings,
    onShake: (event) => handlers.onShake?.(event),
    onSample: (sample) => {
      handlers.onMotion(sample.impactG);
      handlers.onShakeSample?.(sample);
    },
    onOrientation: handlers.onOrientation,
    onSupportChange: handlers.onSupportChange,
    onUnavailable: handlers.onUnavailable,
  });

  return detection.stop;
}

export interface ActiveAudioRecorder {
  stop: () => void;
  promise: Promise<AudioClip | null>;
}

function encodeWav(samples: Float32Array, sampleRate: number): string {
  // 16-bit PCM mono WAV. Small and universally accepted (email/playback).
  const bytesPerSample = 2;
  const buffer = new ArrayBuffer(44 + samples.length * bytesPerSample);
  const view = new DataView(buffer);

  const writeString = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * bytesPerSample, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * bytesPerSample, true);
  view.setUint16(32, bytesPerSample, true);
  view.setUint16(34, 16, true); // bits per sample
  writeString(36, 'data');
  view.setUint32(40, samples.length * bytesPerSample, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

function mergeFloat32(chunks: Float32Array[], totalLength: number): Float32Array {
  const merged = new Float32Array(totalLength);
  let offset = 0;
  for (const part of chunks) {
    merged.set(part, offset);
    offset += part.length;
  }
  return merged;
}

export function startAudioCapture(maxDurationMs = 20_000): ActiveAudioRecorder {
  let stream: MediaStream | null = null;
  let audioCtx: AudioContext | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let processor: ScriptProcessorNode | null = null;
  let silentGain: GainNode | null = null;
  let stopped = false;
  let settled = false;
  let timeoutId: number | null = null;
  let resolvePromise: ((value: AudioClip | null) => void) | null = null;

  const chunks: Float32Array[] = [];
  let totalLength = 0;
  let startedAt = Date.now();
  let sampleRate = 16000;

  const cleanup = () => {
    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
      timeoutId = null;
    }
    try {
      processor?.disconnect();
      source?.disconnect();
      silentGain?.disconnect();
    } catch {
      // ignore
    }
    processor = null;
    source = null;
    silentGain = null;
    if (audioCtx) {
      const ctx = audioCtx;
      audioCtx = null;
      void ctx.close().catch(() => {});
    }
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
  };

  const finish = (clip: AudioClip | null) => {
    if (settled) return;
    settled = true;
    cleanup();
    resolvePromise?.(clip);
  };

  const stop = () => {
    if (stopped) return;
    stopped = true;

    const durationSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
    const capturedChunks = chunks.slice();
    const capturedLength = totalLength;
    const capturedRate = sampleRate;

    // No samples captured (blocked/empty) -> no fake clip.
    if (capturedLength === 0) {
      finish(null);
      return;
    }

    try {
      const merged = mergeFloat32(capturedChunks, capturedLength);
      const dataUrl = encodeWav(merged, capturedRate);
      finish({
        dataUrl,
        durationSec,
        capturedAt: new Date().toISOString(),
        mimeType: 'audio/wav',
      });
    } catch {
      finish(null);
    }
  };

  const promise = new Promise<AudioClip | null>((resolve) => {
    resolvePromise = resolve;

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      resolve(null);
      return;
    }

    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) {
      resolve(null);
      return;
    }

    startedAt = Date.now();

    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((micStream) => {
        stream = micStream;
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          stream = null;
          resolve(null);
          return;
        }

        audioCtx = new Ctor();
        sampleRate = audioCtx.sampleRate || 16000;
        source = audioCtx.createMediaStreamSource(micStream);
        processor = audioCtx.createScriptProcessor(4096, 1, 1);
        silentGain = audioCtx.createGain();
        silentGain.gain.value = 0;

        processor.onaudioprocess = (event) => {
          if (stopped) return;
          const input = event.inputBuffer.getChannelData(0);
          chunks.push(new Float32Array(input));
          totalLength += input.length;
        };

        source.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(audioCtx.destination);

        timeoutId = window.setTimeout(() => {
          stop();
        }, maxDurationMs);
      })
      .catch(() => {
        finish(null);
      });
  });

  return { stop, promise };
}

