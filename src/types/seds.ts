export type SafetyStep = 1 | 2 | 3 | 4;

export type PersonProfileId = string;

export type ScenarioId =
  | 'dropped_phone'
  | 'grandpa_slip'
  | 'feeling_unsafe'
  | 'workplace_hazard'
  | 'health_trouble';

export type DeliveryStatus =
  | 'SAVED_OFFLINE'
  | 'PASSED_ALONG'
  | 'DELIVERED';

export type RelayNode = 'Your Device' | 'Peer-Node-A' | 'Peer-Node-B' | 'Rescue Desk';

export const RELAY_NODE_SEQUENCE: RelayNode[] = [
  'Your Device',
  'Peer-Node-A',
  'Peer-Node-B',
  'Rescue Desk',
];

export interface EmergencyContact {
  id: string;
  name: string;
  phone: string;
  email?: string;
  relation: string;
}

export interface LiveLocation {
  lat: number;
  lng: number;
  accuracyM?: number;
  source: 'live_gps' | 'area_estimate';
  label: string;
  updatedAt: string;
  statusNote?: string;
}

export interface AudioClip {
  dataUrl: string;
  durationSec: number;
  capturedAt: string;
  mimeType: string;
}

export interface SensorTelemetry {
  impactG: number;
  heartRateBpm: number;
  inactivitySeconds: number;
  tiltAngleDeg: number;
  locationLabel: string;
  areaNote: string;
}

export interface PersonProfile {
  id: PersonProfileId;
  displayName: string;
  shortName: string;
  subtitle: string;
  avatarUrl: string;
  relationshipNote: string;
  helpfulNote: string;
  emergencyContact: string;
  defaultContacts: EmergencyContact[];
  defaultCoordinates: { lat: number; lng: number };
  defaultSilentMode: boolean;
  defaultTelemetry: SensorTelemetry;
  isCustom?: boolean;
}

export interface RealLifeScenario {
  id: ScenarioId;
  title: string;
  shortSummary: string;
  targetProfileId: PersonProfileId;
  isFalseAlarm: boolean;
  forceSilentMode?: boolean;
  telemetry: SensorTelemetry;
  plainRiskReason: string;
  localWhatHappened: string;
  localWhereTheyAre: string;
  localNextSteps: string[];
}

export interface PlainEnglishSummary {
  headline: string;
  urgencyLabel: string;
  whatHappened: string;
  whereTheyAre: string;
  whatToDoNext: string[];
  source: 'gemini' | 'local_fallback';
  generatedAt: string;
}

export interface SavedAlertRecord {
  id: string;
  createdAt: string;
  deliveredAt?: string;
  profileId: PersonProfileId;
  profileName: string;
  emergencyContact: string;
  contactsNotified: EmergencyContact[];
  liveLocation: LiveLocation;
  audioClip?: AudioClip;
  helpfulNote: string;
  scenarioId: ScenarioId | 'custom_check' | 'live_sos';
  scenarioTitle: string;
  silentMode: boolean;
  telemetry: SensorTelemetry;
  plainRiskReason: string;
  deliveryStatus: DeliveryStatus;
  hopIndex: number;
  hopPath: RelayNode[];
  summary?: PlainEnglishSummary;
  isSummarizing?: boolean;
}

export interface LiveSensorFeed {
  isArmed: boolean;
  gpsActive: boolean;
  micActive: boolean;
  motionSupported: boolean;
  ambientSoundPct: number;
  liveImpactG: number | null;
  liveTiltDeg: number | null;
  lastSensorUpdate: string | null;
}
