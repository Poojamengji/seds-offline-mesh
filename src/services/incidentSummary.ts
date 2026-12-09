import { REAL_LIFE_SCENARIOS } from '../data/beneficiaryProfiles';
import {
  PersonProfile,
  PlainEnglishSummary,
  SavedAlertRecord,
} from '../types/seds';

export function buildLocalIncidentSummary(
  incident: SavedAlertRecord,
  profile: PersonProfile,
): PlainEnglishSummary {
  const matchedScenario = REAL_LIFE_SCENARIOS.find(
    (s) => s.id === incident.scenarioId,
  );

  if (matchedScenario && !matchedScenario.isFalseAlarm) {
    return {
      headline: `${matchedScenario.title} — ${profile.shortName} may need help`,
      urgencyLabel: incident.silentMode
        ? 'Discreet Safety Alert'
        : 'Urgent Care Needed',
      whatHappened: matchedScenario.localWhatHappened,
      whereTheyAre: matchedScenario.localWhereTheyAre,
      whatToDoNext: matchedScenario.localNextSteps,
      source: 'local_fallback',
      generatedAt: new Date().toISOString(),
    };
  }

  const silentLine = incident.silentMode
    ? ' Silent Mode is active, so no sound or screen flash was triggered.'
    : '';

  return {
    headline: `${profile.shortName} may need help right away`,
    urgencyLabel: incident.silentMode
      ? 'Discreet Safety Alert'
      : 'Urgent Care Needed',
    whatHappened: `${incident.plainRiskReason} They did not cancel the safety check-in.${silentLine}`,
    whereTheyAre: `${incident.telemetry.locationLabel} (${incident.telemetry.areaNote}).`,
    whatToDoNext: [
      `Reach out to emergency contact: ${profile.emergencyContact}.`,
      `Send help to ${incident.telemetry.locationLabel}.`,
      `Share helpful note with responders: ${profile.helpfulNote}`,
    ],
    source: 'local_fallback',
    generatedAt: new Date().toISOString(),
  };
}

export async function generateIncidentSummary(
  incident: SavedAlertRecord,
  profile: PersonProfile,
  apiKey?: string,
  options?: { isOnline?: boolean },
): Promise<PlainEnglishSummary> {
  const browserOffline =
    typeof navigator !== 'undefined' && navigator.onLine === false;
  const appOffline = options?.isOnline === false;

  if (appOffline || browserOffline) {
    return buildLocalIncidentSummary(incident, profile);
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 7000);

    const response = await fetch('/api/incident-summary', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        incident: {
          id: incident.id,
          createdAt: incident.createdAt,
          scenarioTitle: incident.scenarioTitle,
          silentMode: incident.silentMode,
          deliveryStatus: incident.deliveryStatus,
          hopPath: incident.hopPath,
          telemetry: incident.telemetry,
          plainRiskReason: incident.plainRiskReason,
        },
        profile: {
          displayName: profile.displayName,
          subtitle: profile.subtitle,
          relationshipNote: profile.relationshipNote,
          helpfulNote: profile.helpfulNote,
          emergencyContact: profile.emergencyContact,
        },
        ...(apiKey ? { apiKey } : {}),
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      return buildLocalIncidentSummary(incident, profile);
    }

    const payload = (await response.json()) as { summary?: PlainEnglishSummary };
    if (payload?.summary?.headline && payload?.summary?.whatHappened) {
      return payload.summary;
    }

    return buildLocalIncidentSummary(incident, profile);
  } catch {
    return buildLocalIncidentSummary(incident, profile);
  }
}
