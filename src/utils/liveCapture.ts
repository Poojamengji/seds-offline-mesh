import { AudioClip, LiveLocation, SavedAlertRecord } from '../types/seds';

export function buildGoogleMapsLink(loc: LiveLocation): string {
  return `https://maps.google.com/?q=${loc.lat.toFixed(6)},${loc.lng.toFixed(6)}`;
}

export function formatAlertShareText(alert: SavedAlertRecord): string {
  const mapUrl = buildGoogleMapsLink(alert.liveLocation);
  return [
    `SEDS ${alert.silentMode ? 'SILENT ' : ''}EMERGENCY ALERT for ${alert.profileName}`,
    `What happened: ${alert.summary?.whatHappened ?? alert.plainRiskReason}`,
    `Live GPS Location: ${alert.liveLocation.label} (${alert.liveLocation.lat.toFixed(5)}, ${alert.liveLocation.lng.toFixed(5)})`,
    `Google Maps: ${mapUrl}`,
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
  fallbackCoords: { lat: number; lng: number },
): Promise<LiveLocation> {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return {
      lat: fallbackCoords.lat,
      lng: fallbackCoords.lng,
      source: 'area_estimate',
      label: fallbackLabel,
      updatedAt: new Date().toISOString(),
      statusNote: 'Browser geolocation not supported — using profile area.',
    };
  }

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
      label: `${fallbackLabel} (Live GPS)`,
      updatedAt: new Date().toISOString(),
      statusNote: `Live device GPS locked (±${Math.round(pos.coords.accuracy)}m).`,
    };
  } catch (err) {
    const geoErr = err as GeolocationPositionError | undefined;
    // Retry with Wi-Fi/network triangulation when high-accuracy GPS isn't present (common on laptops)
    if (geoErr?.code !== 1) {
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
          label: `${fallbackLabel} (Live GPS)`,
          updatedAt: new Date().toISOString(),
          statusNote: `Live laptop location locked (±${Math.round(pos.coords.accuracy)}m).`,
        };
      } catch {
        // Fall through to area fallback
      }
    }

    const reason =
      geoErr?.code === 1
        ? 'Location permission blocked in browser — allow Location to use exact device GPS.'
        : 'Device GPS unavailable — using saved profile area coordinates.';

    return {
      lat: fallbackCoords.lat,
      lng: fallbackCoords.lng,
      source: 'area_estimate',
      label: fallbackLabel,
      updatedAt: new Date().toISOString(),
      statusNote: reason,
    };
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

export function startLiveSoundMonitor(
  onLevel: (levelPct: number) => void,
  onStatusChange?: (active: boolean) => void,
): () => void {
  let cancelled = false;
  let stream: MediaStream | null = null;
  let audioCtx: AudioContext | null = null;
  let rafId = 0;
  let lastEmit = 0;

  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices?.getUserMedia ||
    typeof AudioContext === 'undefined'
  ) {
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

        if (now - lastEmit > 120) {
          lastEmit = now;
          onLevel(pct);
        }

        rafId = window.requestAnimationFrame(tick);
      };

      rafId = window.requestAnimationFrame(tick);
    })
    .catch(() => {
      onStatusChange?.(false);
    });

  return () => {
    cancelled = true;
    if (rafId) window.cancelAnimationFrame(rafId);
    if (stream) stream.getTracks().forEach((t) => t.stop());
    if (audioCtx) {
      void audioCtx.close().catch(() => {});
    }
    onStatusChange?.(false);
  };
}

export function startLiveMotionMonitor(handlers: {
  onMotion: (impactG: number) => void;
  onOrientation?: (tiltDeg: number) => void;
  onSupportChange?: (supported: boolean) => void;
}): () => void {
  if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
    handlers.onSupportChange?.(false);
    return () => {};
  }

  let receivedSample = false;
  const fallbackTimer = window.setTimeout(() => {
    if (!receivedSample) {
      handlers.onSupportChange?.(false);
    }
  }, 1500);

  const handleMotion = (event: DeviceMotionEvent) => {
    const acc = event.accelerationIncludingGravity;
    if (!acc || (acc.x === null && acc.y === null && acc.z === null)) return;
    receivedSample = true;
    window.clearTimeout(fallbackTimer);
    handlers.onSupportChange?.(true);

    const x = acc.x ?? 0;
    const y = acc.y ?? 0;
    const z = acc.z ?? 0;
    const magG = Math.sqrt(x * x + y * y + z * z) / 9.81;
    handlers.onMotion(Number(magG.toFixed(2)));
  };

  const handleOrientation = (event: DeviceOrientationEvent) => {
    if (event.beta === null && event.gamma === null) return;
    const beta = Math.abs(event.beta ?? 0);
    const gamma = Math.abs(event.gamma ?? 0);
    const tilt = Math.min(
      90,
      Math.round(Math.max(beta > 90 ? 180 - beta : beta, gamma)),
    );
    handlers.onOrientation?.(tilt);
  };

  window.addEventListener('devicemotion', handleMotion);
  window.addEventListener('deviceorientation', handleOrientation);

  return () => {
    window.clearTimeout(fallbackTimer);
    window.removeEventListener('devicemotion', handleMotion);
    window.removeEventListener('deviceorientation', handleOrientation);
  };
}

export interface ActiveAudioRecorder {
  stop: () => void;
  promise: Promise<AudioClip | null>;
}

export function startAudioCapture(maxDurationMs = 4500): ActiveAudioRecorder {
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

        mediaRecorder.start();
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
