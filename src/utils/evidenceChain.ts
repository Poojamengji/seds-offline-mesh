import { SavedAlertRecord } from '../types/seds';

/**
 * Every alert is linked to the previous one with a SHA-256 hash. That makes the
 * local incident history tamper-evident: changing an old alert breaks the chain,
 * and a relayed alert can prove which alert it followed.
 *
 * Web Crypto needs a secure context (https or localhost). When it is missing we
 * fall back to a deterministic non-cryptographic hash so the feature degrades
 * instead of breaking.
 */

function fallbackHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 = (Math.imul(h2 ^ code, 0x85ebca6b) + i) >>> 0;
  }
  return (
    h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0')
  ).repeat(2);
}

async function sha256Hex(input: string): Promise<string> {
  const subtle =
    typeof crypto !== 'undefined' ? crypto.subtle : undefined;
  if (subtle?.digest) {
    try {
      const bytes = new TextEncoder().encode(input);
      const digest = await subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // fall through
    }
  }
  return fallbackHash(input);
}

function canonicalAlertPayload(alert: SavedAlertRecord, prevHash: string): string {
  const loc = alert.liveLocation;
  return [
    prevHash || 'genesis',
    alert.id,
    alert.createdAt,
    alert.profileId,
    alert.scenarioId,
    alert.scenarioTitle,
    Number.isFinite(loc?.lat) ? loc.lat.toFixed(6) : 'no-lat',
    Number.isFinite(loc?.lng) ? loc.lng.toFixed(6) : 'no-lng',
    alert.audioClip ? `${alert.audioClip.durationSec}s:${alert.audioClip.capturedAt}` : 'no-audio',
    alert.photo ? alert.photo.capturedAt : 'no-photo',
  ].join('|');
}

export async function buildAlertChainHash(
  alert: SavedAlertRecord,
  prevHash: string | undefined,
): Promise<{ chainHash: string; prevHash?: string }> {
  const prev = prevHash ?? '';
  const chainHash = await sha256Hex(canonicalAlertPayload(alert, prev));
  return { chainHash, prevHash: prevHash || undefined };
}

export function shortHash(hash: string | undefined): string {
  if (!hash) return '—';
  return `${hash.slice(0, 10)}…`;
}

export async function verifyAlertChain(
  alertsNewestFirst: SavedAlertRecord[],
): Promise<{ ok: boolean; brokenAtId?: string }> {
  // alerts are stored newest-first.
  for (let i = 0; i < alertsNewestFirst.length; i += 1) {
    const alert = alertsNewestFirst[i];
    const prev = alertsNewestFirst[i + 1];
    const expectedPrev = prev?.chainHash;
    if (alert.prevHash !== expectedPrev) {
      return { ok: false, brokenAtId: alert.id };
    }
    const rebuilt = await buildAlertChainHash(alert, expectedPrev);
    if (rebuilt.chainHash !== alert.chainHash) {
      return { ok: false, brokenAtId: alert.id };
    }
  }
  return { ok: true };
}
