import {
  PersonProfile,
  RealLifeScenario,
  SensorTelemetry,
} from '../types/seds';

export const EMPTY_TELEMETRY: SensorTelemetry = {
  impactG: 0,
  heartRateBpm: 0,
  inactivitySeconds: 0,
  tiltAngleDeg: 0,
  locationLabel: '',
  areaNote: '',
};

export const EMPTY_PROFILE: PersonProfile = {
  id: '',
  displayName: '',
  shortName: '',
  subtitle: '',
  avatarUrl: '',
  relationshipNote: '',
  helpfulNote: '',
  emergencyContact: '',
  defaultContacts: [],
  defaultSilentMode: true,
  defaultTelemetry: { ...EMPTY_TELEMETRY },
};

export const PERSON_PROFILES: Record<string, PersonProfile> = {};
export const PERSON_PROFILE_LIST: PersonProfile[] = [];

export function createCustomPersonProfile(input: {
  name: string;
  situation: string;
  helpfulNote?: string;
  contactName: string;
  contactPhone: string;
  contactEmail?: string;
  contactRelation?: string;
  silentMode: boolean;
}): PersonProfile {
  const cleanName = input.name.trim();
  const cleanSituation = input.situation.trim();
  const id = `person-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const contactId = `contact-${Date.now()}`;
  const contactName = input.contactName.trim();
  const contactPhone = input.contactPhone.trim();
  const contactRelation = input.contactRelation?.trim() ?? '';
  const defaultContact = {
    id: contactId,
    name: contactName,
    phone: contactPhone,
    email: input.contactEmail?.trim() || undefined,
    relation: contactRelation,
  };

  const emergencyContact = [
    contactName,
    contactRelation ? `(${contactRelation})` : '',
    contactPhone,
  ]
    .filter(Boolean)
    .join(' ');

  return {
    id,
    displayName: cleanSituation ? `${cleanName} - ${cleanSituation}` : cleanName,
    shortName: cleanName,
    subtitle: cleanSituation,
    avatarUrl: '',
    relationshipNote: input.silentMode
      ? 'Prefers quiet, discreet alerts with no ring or flash'
      : 'Real-time emergency alerts active',
    helpfulNote: input.helpfulNote?.trim() ?? '',
    emergencyContact,
    defaultContacts: [defaultContact],
    defaultSilentMode: input.silentMode,
    defaultTelemetry: {
      ...EMPTY_TELEMETRY,
      locationLabel: 'Current Live GPS',
      areaNote: cleanSituation,
    },
    isCustom: true,
  };
}

// No synthetic scenarios, sample people, sample contacts, or sample telemetry.
// Real-time shake/SOS/impact/GPS triggers create alerts from live sensor data.
export const REAL_LIFE_SCENARIOS: RealLifeScenario[] = [];

export function evaluatePlainRisk(telemetry: SensorTelemetry): {
  isLikelyHarmless: boolean;
  reason: string;
} {
  if (
    telemetry.impactG < 3.0 &&
    telemetry.inactivitySeconds < 15 &&
    telemetry.heartRateBpm < 115
  ) {
    return {
      isLikelyHarmless: true,
      reason:
        'Brief bump detected, but normal posture and calm heart rate resumed right away.',
    };
  }

  const cues: string[] = [];
  if (telemetry.impactG >= 3.2) {
    cues.push(`a sudden jolt (${telemetry.impactG.toFixed(1)}G)`);
  }
  if (telemetry.inactivitySeconds >= 30) {
    cues.push(`${telemetry.inactivitySeconds} seconds of stillness`);
  }
  if (telemetry.heartRateBpm >= 115) {
    cues.push(`a sharp heart-rate rise (${telemetry.heartRateBpm} BPM)`);
  }
  if (telemetry.tiltAngleDeg >= 65) {
    cues.push('a lying-down posture');
  }

  return {
    isLikelyHarmless: false,
    reason:
      cues.length > 0
        ? `SEDS noticed ${cues.join(', ')}.`
        : 'Unusual stillness and distress signs detected.',
  };
}
