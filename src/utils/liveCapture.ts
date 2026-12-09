import { AudioClip, LiveLocation } from '../types/seds';

export function buildGoogleMapsLink(loc: LiveLocation): string {
  return `https://maps.google.com/?q=${loc.lat.toFixed(6)},${loc.lng.toFixed(6)}`;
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
    };
  }

  return new Promise<LiveLocation>((resolve) => {
    const timer = window.setTimeout(() => {
      resolve({
        lat: fallbackCoords.lat,
        lng: fallbackCoords.lng,
        source: 'area_estimate',
        label: fallbackLabel,
        updatedAt: new Date().toISOString(),
      });
    }, 3500);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        window.clearTimeout(timer);
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyM: Math.round(pos.coords.accuracy),
          source: 'live_gps',
          label: `${fallbackLabel} (Live GPS)`,
          updatedAt: new Date().toISOString(),
        });
      },
      () => {
        window.clearTimeout(timer);
        resolve({
          lat: fallbackCoords.lat,
          lng: fallbackCoords.lng,
          source: 'area_estimate',
          label: fallbackLabel,
          updatedAt: new Date().toISOString(),
        });
      },
      {
        enableHighAccuracy: true,
        timeout: 3200,
        maximumAge: 15000,
      },
    );
  });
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
