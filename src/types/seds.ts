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
  source: 'live_gps';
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

export interface EvidencePhoto {
  dataUrl: string;
  mimeType: string;
  width: number;
  height: number;
  capturedAt: string;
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
  photo?: EvidencePhoto;
  /** SHA-256 of this alert + the previous alert's hash (tamper-evident chain). */
  chainHash?: string;
  prevHash?: string;
  /** True when the alert was raised covertly (duress cancel). */
  covert?: boolean;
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

export type ShakeIntensity = 'light' | 'medium' | 'strong';

export type ShakeAction = 'ignore' | 'status' | 'share_gps' | 'sos';

export type ShakePermissionState =
  | 'unknown'
  | 'granted'
  | 'denied'
  | 'unsupported'
  | 'not_required';

export interface ShakeActionMap {
  light: ShakeAction;
  medium: ShakeAction;
  strong: ShakeAction;
}

export interface ShakeSettings {
  enabled: boolean;
  /** 0 = least sensitive, 100 = most sensitive. */
  sensitivity: number;
  /** Minimum quiet period between triggered shake actions, in milliseconds. */
  cooldownMs: number;
  /** What each detected shake intensity should do. */
  actions: ShakeActionMap;
}

export interface ShakeSample {
  /** Total acceleration including gravity, in G (1.0 at rest). */
  impactG: number;
  /** Gravity-removed linear acceleration magnitude, in G. */
  linearG: number;
  /** Gyroscope rotation magnitude, in degrees/second. */
  rotationDegPerSec: number;
  tiltDeg: number | null;
}

export interface ShakeEvent {
  intensity: ShakeIntensity;
  /** Combined normalized shake strength (1.0 = threshold). */
  score: number;
  peakAccelerationG: number;
  peakImpactG: number;
  peakRotationDegPerSec: number;
  motionPeaks: number;
  tiltDeg: number | null;
  timestamp: number;
}

export interface LiveSensorFeed {
  isArmed: boolean;
  gpsActive: boolean;
  micActive: boolean;
  motionSupported: boolean;
  ambientSoundPct: number;
  liveImpactG: number | null;
  liveRotationDegPerSec: number | null;
  liveTiltDeg: number | null;
  lastSensorUpdate: string | null;
  shakeEnabled: boolean;
  shakePermission: ShakePermissionState;
  lastShakeIntensity: ShakeIntensity | null;
  lastShakeScore: number | null;
  motionFallbackNote?: string;
}
