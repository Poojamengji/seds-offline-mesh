import { SavedAlertRecord } from '../types/seds';
import { buildGoogleMapsLink } from '../utils/liveCapture';

export type SosEmailResult =
  | { status: 'sent'; recipients: number; voiceAttached: boolean }
  | { status: 'no_email_contacts' }
  | { status: 'not_configured'; message: string }
  | { status: 'failed'; message: string };

function validEmail(value: string | undefined): value is string {
  if (!value) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export async function sendSosEmailAlert(
  alert: SavedAlertRecord,
): Promise<SosEmailResult> {
  const recipients = alert.contactsNotified
    .map((c) => c.email?.trim())
    .filter(validEmail);

  if (recipients.length === 0) {
    return { status: 'no_email_contacts' };
  }

  try {
    const response = await fetch('/api/sos-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ alert, recipients }),
    });

    if (response.status === 503) {
      const payload = (await response.json().catch(() => null)) as
        | { error?: string }
        | null;
      return {
        status: 'not_configured',
        message:
          payload?.error ??
          'Automatic email is not configured. Set Gmail SMTP or Resend server credentials.',
      };
    }

    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as
        | { error?: string }
        | null;
      return {
        status: 'failed',
        message: payload?.error ?? `Email API failed (${response.status}).`,
      };
    }

    const payload = (await response.json()) as {
      recipients?: number;
      voiceAttached?: boolean;
    };

    return {
      status: 'sent',
      recipients: payload.recipients ?? recipients.length,
      voiceAttached: Boolean(payload.voiceAttached),
    };
  } catch (error) {
    return {
      status: 'failed',
      message: error instanceof Error ? error.message : 'Email request failed.',
    };
  }
}

export function sosEmailShareSummary(alert: SavedAlertRecord): string {
  const mapUrl = buildGoogleMapsLink(alert.liveLocation);
  return [
    `${alert.profileName} - ${alert.scenarioTitle}`,
    mapUrl,
    alert.audioClip ? `Voice recording attached (${alert.audioClip.durationSec}s).` : '',
  ]
    .filter(Boolean)
    .join('\n');
}
