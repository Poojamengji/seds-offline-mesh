import {
  PersonProfile,
  RealLifeScenario,
  SensorTelemetry,
} from '../types/seds';

export const PERSON_PROFILES: Record<string, PersonProfile> = {
  mom_commuter: {
    id: 'mom_commuter',
    displayName: 'Mom — Walking Home Late',
    shortName: 'Mom',
    subtitle: 'Evening train & walk home from clinic shift',
    avatarUrl: '/src/assets/images/profile_mom_commuter_1796807472058.jpg',
    relationshipNote: 'Prefers discreet silent check-ins on late walks',
    helpfulNote:
      'Usually walks along Elmwood Ave underpass after 9 PM. Keep alerts silent so her phone never rings or flashes.',
    emergencyContact: 'David (Spouse) · +1 (415) 555-0148',
    defaultContacts: [
      {
        id: 'mom-c1',
        name: 'David',
        phone: '+1 (415) 555-0148',
        relation: 'Spouse',
      },
    ],
    defaultCoordinates: { lat: 37.7897, lng: -122.4014 },
    defaultSilentMode: true,
    defaultTelemetry: {
      impactG: 1.0,
      heartRateBpm: 78,
      inactivitySeconds: 2,
      tiltAngleDeg: 10,
      locationLabel: 'Market St Station · Elmwood Exit',
      areaNote: 'Well-lit pedestrian walkway near North Exit stairs',
    },
  },
  grandpa_home: {
    id: 'grandpa_home',
    displayName: 'Grandpa — Living Alone',
    shortName: 'Grandpa',
    subtitle: 'Arthur, 78 · Independent apartment (2nd floor)',
    avatarUrl: '/src/assets/images/profile_grandpa_home_1796807472522.jpg',
    relationshipNote: 'Takes blood thinners; check quickly after any fall',
    helpfulNote:
      'Front door keypad code for family & paramedics is #4819. Spare key is also with neighbor in Apt 2A.',
    emergencyContact: 'Claire (Daughter) · +1 (415) 555-0192',
    defaultContacts: [
      {
        id: 'grandpa-c1',
        name: 'Claire',
        phone: '+1 (415) 555-0192',
        relation: 'Daughter',
      },
    ],
    defaultCoordinates: { lat: 37.7641, lng: -122.4335 },
    defaultSilentMode: false,
    defaultTelemetry: {
      impactG: 0.4,
      heartRateBpm: 68,
      inactivitySeconds: 8,
      tiltAngleDeg: 6,
      locationLabel: '412 Elm Terrace · Apt 2B',
      areaNote: 'Second-floor apartment, hallway near bathroom',
    },
  },
  ravi_warehouse: {
    id: 'ravi_warehouse',
    displayName: 'Ravi — Warehouse Shift',
    shortName: 'Ravi',
    subtitle: 'Night logistics & cold-storage aisle team',
    avatarUrl: '/src/assets/images/profile_ravi_warehouse_1796807473222.jpg',
    relationshipNote: 'Works in thick steel aisles where cell signal drops',
    helpfulNote:
      'Certified forklift operator in Bay 4. Cell reception is weak indoors, so offline neighbor-node relay keeps him covered.',
    emergencyContact: 'Site Safety Lead (Shift B) · +1 (415) 555-0174',
    defaultContacts: [
      {
        id: 'ravi-c1',
        name: 'Site Safety Lead',
        phone: '+1 (415) 555-0174',
        relation: 'Shift B Supervisor',
      },
    ],
    defaultCoordinates: { lat: 37.7484, lng: -122.3879 },
    defaultSilentMode: false,
    defaultTelemetry: {
      impactG: 1.1,
      heartRateBpm: 82,
      inactivitySeconds: 2,
      tiltAngleDeg: 8,
      locationLabel: 'Sector 7 Warehouse · Bay 4',
      areaNote: 'Near Cold Storage Aisle 11 loading ramp',
    },
  },
};

export const PERSON_PROFILE_LIST: PersonProfile[] = [
  PERSON_PROFILES.mom_commuter,
  PERSON_PROFILES.grandpa_home,
  PERSON_PROFILES.ravi_warehouse,
];

export function createCustomPersonProfile(input: {
  name: string;
  situation: string;
  helpfulNote?: string;
  contactName: string;
  contactPhone: string;
  contactRelation?: string;
  silentMode: boolean;
  coordinates?: { lat: number; lng: number };
}): PersonProfile {
  const cleanName = input.name.trim();
  const cleanSituation = input.situation.trim() || 'Everyday Protection';
  const id = `person-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const contactId = `contact-${Date.now()}`;
  const relation = input.contactRelation?.trim() || 'Family / Trusted';
  const defaultContact = {
    id: contactId,
    name: input.contactName.trim(),
    phone: input.contactPhone.trim(),
    relation,
  };

  return {
    id,
    displayName: `${cleanName} — ${cleanSituation}`,
    shortName: cleanName,
    subtitle: cleanSituation,
    avatarUrl: '',
    relationshipNote: input.silentMode
      ? 'Prefers quiet, discreet alerts with no ring or flash'
      : 'Standard emergency alerts active',
    helpfulNote:
      input.helpfulNote?.trim() ||
      `Added for real-time safety protection (${cleanSituation}).`,
    emergencyContact: `${defaultContact.name} (${defaultContact.relation}) · ${defaultContact.phone}`,
    defaultContacts: [defaultContact],
    defaultCoordinates: input.coordinates ?? { lat: 37.7749, lng: -122.4194 },
    defaultSilentMode: input.silentMode,
    defaultTelemetry: {
      impactG: 1.0,
      heartRateBpm: 76,
      inactivitySeconds: 2,
      tiltAngleDeg: 8,
      locationLabel: 'Current Live Area',
      areaNote: cleanSituation,
    },
    isCustom: true,
  };
}

export const REAL_LIFE_SCENARIOS: RealLifeScenario[] = [
  {
    id: 'dropped_phone',
    title: 'Dropped Phone on Sofa',
    shortSummary: 'Shows how SEDS spots a harmless bump and stays calm—no false panic.',
    targetProfileId: 'grandpa_home',
    isFalseAlarm: true,
    telemetry: {
      impactG: 2.3,
      heartRateBpm: 72,
      inactivitySeconds: 2,
      tiltAngleDeg: 18,
      locationLabel: '412 Elm Terrace · Apt 2B Living Room',
      areaNote: 'Normal upright movement resumed immediately after the bump',
    },
    plainRiskReason:
      'A brief jolt occurred, but normal movement continued right away and heart rate stayed calm.',
    localWhatHappened: 'Phone slipped onto a soft surface; movement resumed normally.',
    localWhereTheyAre: 'At home in the living room.',
    localNextSteps: ['No alert needed. Everything looks normal.'],
  },
  {
    id: 'grandpa_slip',
    title: 'Grandpa Slipped at Home',
    shortSummary: 'Detects a hard slip and prolonged stillness, then alerts family & responders.',
    targetProfileId: 'grandpa_home',
    isFalseAlarm: false,
    telemetry: {
      impactG: 4.1,
      heartRateBpm: 118,
      inactivitySeconds: 120,
      tiltAngleDeg: 86,
      locationLabel: '412 Elm Terrace · Apt 2B Hallway',
      areaNote: 'Second floor near bathroom; door keypad #4819 authorized for help',
    },
    plainRiskReason:
      'Sudden hard fall followed by two minutes of stillness and an elevated pulse.',
    localWhatHappened:
      'Grandpa appears to have slipped in the hallway and has not stood back up. His heart rate rose after the fall, and he did not cancel the gentle check-in.',
    localWhereTheyAre:
      '412 Elm Terrace, Apt 2B (second floor near the bathroom). Front door keypad code is #4819.',
    localNextSteps: [
      'Call Grandpa’s phone or speak through the home intercom right away.',
      'Send medical help to 412 Elm Terrace Apt 2B using door code #4819 (note: he takes blood thinners).',
      'Let Claire (daughter) know help is on the way.',
    ],
  },
  {
    id: 'feeling_unsafe',
    title: 'Feeling Unsafe on the Way Home',
    shortSummary: 'Turns on Silent Mode so help is notified without ringing, buzzing, or flashing.',
    targetProfileId: 'mom_commuter',
    isFalseAlarm: false,
    forceSilentMode: true,
    telemetry: {
      impactG: 2.8,
      heartRateBpm: 136,
      inactivitySeconds: 28,
      tiltAngleDeg: 35,
      locationLabel: 'Elmwood Pedestrian Underpass · North Exit',
      areaNote: 'Walkway between Market St Station and Elmwood Ave',
    },
    plainRiskReason:
      'Sudden stop and sharp heart-rate spike during late-evening walk; Silent Mode kept everything quiet.',
    localWhatHappened:
      'Mom triggered a discreet check while walking home late. Her heart rate spiked sharply and SEDS kept the alert completely silent with no sound or screen flash.',
    localWhereTheyAre:
      'Elmwood Pedestrian Underpass near the North Exit of Market St Station.',
    localNextSteps: [
      'Do NOT call loudly or trigger an audible ring if she needs to stay unnoticed—send a quiet text check-in or dispatch assistance to the North Exit.',
      'Share her live spot at Market St Station North Exit with David and local patrol.',
      'Keep the silent connection open until she confirms she is somewhere safe.',
    ],
  },
  {
    id: 'workplace_hazard',
    title: 'Workplace Fall or Hazard',
    shortSummary: 'Flags an industrial bay fall with exact aisle details—even in weak cell zones.',
    targetProfileId: 'ravi_warehouse',
    isFalseAlarm: false,
    telemetry: {
      impactG: 5.4,
      heartRateBpm: 144,
      inactivitySeconds: 65,
      tiltAngleDeg: 84,
      locationLabel: 'Sector 7 Warehouse · Bay 4, Aisle 11',
      areaNote: 'Inside cold-storage steel bay where mobile reception is weak',
    },
    plainRiskReason:
      'Heavy impact and over a minute without movement inside Bay 4.',
    localWhatHappened:
      'Ravi experienced a heavy fall or impact in the warehouse and has remained still on the floor for over a minute.',
    localWhereTheyAre:
      'Sector 7 Warehouse, Bay 4 near Cold Storage Aisle 11 (weak cell reception zone).',
    localNextSteps: [
      'Alert the Shift B Safety Lead immediately to pause forklifts and machinery in Bay 4.',
      'Send the on-site first-aid team directly to Cold Storage Aisle 11.',
      'Keep emergency medical services ready at the Bay 4 loading ramp entrance.',
    ],
  },
  {
    id: 'health_trouble',
    title: 'Sudden Health Trouble',
    shortSummary: 'Immediate care alert when heart rate spikes and movement stops unexpectedly.',
    targetProfileId: 'grandpa_home',
    isFalseAlarm: false,
    telemetry: {
      impactG: 1.9,
      heartRateBpm: 152,
      inactivitySeconds: 95,
      tiltAngleDeg: 78,
      locationLabel: '412 Elm Terrace · Apt 2B Bedroom',
      areaNote: 'No sudden crash, but sustained high heart rate and stillness',
    },
    plainRiskReason:
      'Rapid heart rate spike with sudden sitting/lying stillness and no response to check-in.',
    localWhatHappened:
      'Grandpa had a sudden heart-rate surge followed by prolonged stillness without a hard fall—consistent with dizziness or sudden medical distress.',
    localWhereTheyAre:
      '412 Elm Terrace, Apt 2B (Bedroom). Front door keypad code is #4819.',
    localNextSteps: [
      'Request priority medical check at 412 Elm Terrace Apt 2B (keypad #4819).',
      'Call Claire (+1 415 555-0192) to meet responders or confirm recent medications.',
      'Monitor for any movement recovery while help is en route.',
    ],
  },
];

export function evaluatePlainRisk(telemetry: SensorTelemetry): {
  isLikelyHarmless: boolean;
  reason: string;
} {
  if (telemetry.impactG < 3.0 && telemetry.inactivitySeconds < 15 && telemetry.heartRateBpm < 115) {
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
