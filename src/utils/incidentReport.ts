import { SavedAlertRecord } from '../types/seds';
import { buildGoogleMapsLink } from './liveCapture';

/**
 * Downloads a plain-text incident report. Useful to hand to campus security or
 * police; everything here comes from the real alert record, nothing is invented.
 */
export function downloadIncidentReport(alert: SavedAlertRecord): void {
  const hasLocation =
    Number.isFinite(alert.liveLocation?.lat) &&
    Number.isFinite(alert.liveLocation?.lng);

  const contacts = alert.contactsNotified
    .map((contact) =>
      [contact.name, contact.relation ? `(${contact.relation})` : '', contact.phone, contact.email]
        .filter(Boolean)
        .join(' · '),
    )
    .join('\n  ');

  const lines = [
    'SEDS - INCIDENT REPORT',
    '======================',
    '',
    `Report ID      : ${alert.id}`,
    `Time (UTC)     : ${alert.createdAt}`,
    `Protected person: ${alert.profileName}`,
    `Scenario       : ${alert.scenarioTitle}`,
    `Delivery       : ${alert.deliveryStatus}`,
    `Silent mode    : ${alert.silentMode ? 'Yes' : 'No'}`,
    '',
    'WHAT HAPPENED',
    `  ${alert.summary?.whatHappened ?? alert.plainRiskReason}`,
    '',
    'LOCATION',
    hasLocation
      ? [
          `  Coordinates : ${alert.liveLocation.lat.toFixed(6)}, ${alert.liveLocation.lng.toFixed(6)}`,
          alert.liveLocation.accuracyM !== undefined
            ? `  Accuracy    : ~${Math.round(alert.liveLocation.accuracyM)} m`
            : '',
          `  Map         : ${buildGoogleMapsLink(alert.liveLocation)}`,
        ]
          .filter(Boolean)
          .join('\n')
      : '  No real GPS fix was captured. No location was invented.',
    '',
    'EVIDENCE',
    alert.audioClip
      ? `  Voice clip  : ${alert.audioClip.durationSec}s (${alert.audioClip.mimeType})`
      : '  Voice clip  : not captured',
    alert.photo
      ? `  Photo       : attached (${alert.photo.width}x${alert.photo.height}, ${alert.photo.mimeType})`
      : '  Photo       : not captured',
    '',
    'EVIDENCE CHAIN',
    `  This alert  : ${alert.chainHash ?? 'not recorded'}`,
    `  Previous    : ${alert.prevHash ?? 'genesis (first alert)'}`,
    '  Each alert is SHA-256 linked to the previous one, so a changed record',
    '  breaks the chain and is detectable.',
    alert.covert
      ? '  COVERT ALERT: the alarm was stopped with the duress gesture.'
      : '',
    '',
    'PEOPLE NOTIFIED',
    contacts ? `  ${contacts}` : '  No contacts configured.',
    '',
    'DEMO NOTICE',
    '  112 is shown as a demo escalation contact with a tap-to-call link.',
    '  This app cannot dial or dispatch emergency services automatically.',
    '',
  ];

  const blob = new Blob([lines.join('\n')], {
    type: 'text/plain;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `SEDS-incident-${alert.id}.txt`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
