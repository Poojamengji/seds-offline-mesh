import { EvidencePhoto } from '../types/seds';

// Camera evidence is optional. We prime the camera with an explicit user
// action so the SOS itself never waits on a permission prompt.

let cameraPrimed = false;

export function isCameraPrimed(): boolean {
  return cameraPrimed;
}

export async function prepareCamera(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return false;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    });
    stream.getTracks().forEach((track) => track.stop());
    cameraPrimed = true;
    return true;
  } catch {
    return false;
  }
}

function drawFrame(video: HTMLVideoElement): EvidencePhoto | null {
  const sourceWidth = video.videoWidth || 640;
  const sourceHeight = video.videoHeight || 480;
  const width = Math.min(960, sourceWidth);
  const height = Math.max(1, Math.round(sourceHeight * (width / sourceWidth)));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(video, 0, 0, width, height);

  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.7),
    mimeType: 'image/jpeg',
    width,
    height,
    capturedAt: new Date().toISOString(),
  };
}

/**
 * Grabs one frame from the camera. Resolves null quickly when the camera is
 * blocked, unavailable, or slow - an alert must never be held up by it.
 */
export async function captureEvidencePhoto(
  timeoutMs = 2500,
): Promise<EvidencePhoto | null> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return null;
  }

  const capture = async (): Promise<EvidencePhoto | null> => {
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
        },
        audio: false,
      });

      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;

      await video.play();
      // Give the sensor a couple of frames to expose.
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      });

      return drawFrame(video);
    } catch {
      return null;
    } finally {
      stream?.getTracks().forEach((track) => track.stop());
    }
  };

  const timeout = new Promise<null>((resolve) => {
    window.setTimeout(() => resolve(null), timeoutMs);
  });

  return Promise.race([capture(), timeout]);
}
