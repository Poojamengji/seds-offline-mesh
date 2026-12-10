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
    loc && Number.isFinite(loc.lat) && Number.isFinite(loc.lng),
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
      timeout: 4500,
      maximumAge: 30000,
    });
    return {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracyM: Math.round(pos.coords.accuracy),
      source: 'live_gps',
      label: locationLabel,
      updatedAt: new Date().toISOString(),
      statusNote: `Live device GPS locked (±${Math.round(pos.coords.accuracy)}m).`,
    };
  } catch (err) {
    const geoErr = err as GeolocationPositionError | undefined;
    if (geoErr?.code === 1) return null;

    try {
      const pos = await getPositionOnce({
        enableHighAccuracy: false,
        timeout: 4500,
        maximumAge: 60000,
      });
      return {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracyM: Math.round(pos.coords.accuracy),
        source: 'live_gps',
        label: locationLabel,
        updatedAt: new Date().toISOString(),
        statusNote: `Live location locked (±${Math.round(pos.coords.accuracy)}m).`,
      };
    } catch {
      return null;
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
  'help me',
  'help help',
  'help',
  'bachav',
  'bachao',
  'bachaao',
  'bacha lo',
  'madad',
  'madat',
  'save me',
  'emergency',
  'ambulance',
  'call police',
  'i am not safe',
  'danger',
  'sos',
  'मदद',
  'बचाओ',
  'बचाव',
  'खतरा',
  'एम्बुलेंस',
  'पुलिस',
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

export function startAudioCapture(maxDurationMs = 20_000): ActiveAudioRecorder {
  let mediaRecorder: MediaRecorder | null = null;
  let stream: MediaStream | null = null;
  let stoppedEarly = false;
  let timeoutId: number | null = null;

  const stop = () => {
    stoppedEarly = true;
    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
    }
    if (mediaRecorder && mediaRecorder.state === 'recording') {
      mediaRecorder.stop();
    }
  };

  const promise = new Promise<AudioClip | null>((resolve) => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      resolve(null);
      return;
    }

    const startedAt = Date.now();

    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((micStream) => {
        stream = micStream;
        if (stoppedEarly) {
          stream.getTracks().forEach((t) => t.stop());
          resolve(null);
          return;
        }

        const preferredTypes = [
          'audio/webm;codecs=opus',
          'audio/webm',
          'audio/mp4',
          'audio/ogg',
        ];
        const mimeType =
          preferredTypes.find((type) => MediaRecorder.isTypeSupported(type)) ?? '';

        mediaRecorder = mimeType
          ? new MediaRecorder(micStream, { mimeType })
          : new MediaRecorder(micStream);

        const chunks: BlobPart[] = [];
        mediaRecorder.ondataavailable = (event) => {
          if (event.data && event.data.size > 0) {
            chunks.push(event.data);
          }
        };

        mediaRecorder.onerror = () => {
          micStream.getTracks().forEach((t) => t.stop());
          resolve(null);
        };

        mediaRecorder.onstop = () => {
          micStream.getTracks().forEach((t) => t.stop());
          const durationSec = Math.max(
            1,
            Math.round((Date.now() - startedAt) / 1000),
          );
          const resolvedMime = mediaRecorder?.mimeType || mimeType || 'audio/webm';
          const blob = new Blob(chunks, { type: resolvedMime });

          if (blob.size === 0) {
            resolve(null);
            return;
          }

          const reader = new FileReader();
          reader.onloadend = () => {
            const dataUrl = typeof reader.result === 'string' ? reader.result : '';
            if (!dataUrl) {
              resolve(null);
              return;
            }
            resolve({
              dataUrl,
              durationSec,
              capturedAt: new Date().toISOString(),
              mimeType: resolvedMime,
            });
          };
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(blob);
        };

        mediaRecorder.start(1000);
        timeoutId = window.setTimeout(() => {
          if (mediaRecorder && mediaRecorder.state === 'recording') {
            mediaRecorder.stop();
          }
        }, maxDurationMs);
      })
      .catch(() => {
        if (stream) {
          stream.getTracks().forEach((t) => t.stop());
        }
        resolve(null);
      });
  });

  return { stop, promise };
}

