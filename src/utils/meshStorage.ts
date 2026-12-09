import { PERSON_PROFILES } from '../data/beneficiaryProfiles';
import {
  EmergencyContact,
  PersonProfileId,
  RELAY_NODE_SEQUENCE,
  SavedAlertRecord,
} from '../types/seds';

export const ALERTS_STORAGE_KEY = 'seds_saved_alerts_v3';
export const CONTACTS_STORAGE_KEY = 'seds_emergency_contacts_v1';
export const INTERNET_STATE_STORAGE_KEY = 'seds_internet_connected_v2';
export const SILENT_MODE_STORAGE_KEY = 'seds_silent_mode_v2';

export type ContactsByProfile = Record<PersonProfileId, EmergencyContact[]>;

export function getDefaultContactsMap(): ContactsByProfile {
  return {
    mom_commuter: [...PERSON_PROFILES.mom_commuter.defaultContacts],
    grandpa_home: [...PERSON_PROFILES.grandpa_home.defaultContacts],
    ravi_warehouse: [...PERSON_PROFILES.ravi_warehouse.defaultContacts],
  };
}

export function loadContactsByProfile(): ContactsByProfile {
  const defaults = getDefaultContactsMap();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(CONTACTS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<ContactsByProfile>;
    return {
      mom_commuter:
        Array.isArray(parsed.mom_commuter) && parsed.mom_commuter.length > 0
          ? parsed.mom_commuter
          : defaults.mom_commuter,
      grandpa_home:
        Array.isArray(parsed.grandpa_home) && parsed.grandpa_home.length > 0
          ? parsed.grandpa_home
          : defaults.grandpa_home,
      ravi_warehouse:
        Array.isArray(parsed.ravi_warehouse) && parsed.ravi_warehouse.length > 0
          ? parsed.ravi_warehouse
          : defaults.ravi_warehouse,
    };
  } catch {
    return defaults;
  }
}

export function saveContactsByProfile(map: ContactsByProfile): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CONTACTS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSavedAlerts(): SavedAlertRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ALERTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedAlertRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveAlertsToStorage(alerts: SavedAlertRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ALERTS_STORAGE_KEY, JSON.stringify(alerts));
  } catch {
    // Fallback: store without large audio dataUrl if storage quota exceeded
    try {
      const compact = alerts.map((a) => ({ ...a, audioClip: undefined }));
      window.localStorage.setItem(ALERTS_STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // Ignore storage errors
    }
  }
}

export function clearAlertsFromStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(ALERTS_STORAGE_KEY);
  } catch {
    // Ignore errors
  }
}

export function loadBooleanPref(key: string, fallback: boolean): boolean {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return raw === 'true';
  } catch {
    return fallback;
  }
}

export function saveBooleanPref(key: string, value: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Ignore errors
  }
}

export function stepAlertRelay(
  alert: SavedAlertRecord,
  isConnected: boolean,
): SavedAlertRecord {
  if (alert.deliveryStatus === 'DELIVERED') {
    return alert;
  }

  const nextHopIndex = Math.min(
    RELAY_NODE_SEQUENCE.length - 1,
    alert.hopIndex + 1,
  );

  if (nextHopIndex === alert.hopIndex) {
    if (isConnected) {
      return markAlertDelivered(alert);
    }
    return alert;
  }

  const nextNode = RELAY_NODE_SEQUENCE[nextHopIndex];
  const nextPath = RELAY_NODE_SEQUENCE.slice(0, nextHopIndex + 1);
  const reachedDeskOnline = nextNode === 'Rescue Desk' && isConnected;

  return {
    ...alert,
    hopIndex: nextHopIndex,
    hopPath: nextPath,
    deliveryStatus: reachedDeskOnline ? 'DELIVERED' : 'PASSED_ALONG',
    deliveredAt: reachedDeskOnline ? new Date().toISOString() : alert.deliveredAt,
  };
}

export function markAlertDelivered(alert: SavedAlertRecord): SavedAlertRecord {
  if (alert.deliveryStatus === 'DELIVERED') {
    return alert;
  }
  return {
    ...alert,
    hopIndex: RELAY_NODE_SEQUENCE.length - 1,
    hopPath: [...RELAY_NODE_SEQUENCE],
    deliveryStatus: 'DELIVERED',
    deliveredAt: new Date().toISOString(),
  };
}
