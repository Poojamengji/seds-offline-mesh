import { PERSON_PROFILE_LIST, PERSON_PROFILES } from '../data/beneficiaryProfiles';
import {
  EmergencyContact,
  PersonProfile,
  RELAY_NODE_SEQUENCE,
  SavedAlertRecord,
} from '../types/seds';

export const ALERTS_STORAGE_KEY = 'seds_saved_alerts_v3';
export const PROFILES_STORAGE_KEY = 'seds_protected_profiles_v1';
export const CONTACTS_STORAGE_KEY = 'seds_emergency_contacts_v1';
export const INTERNET_STATE_STORAGE_KEY = 'seds_internet_connected_v2';
export const SILENT_MODE_STORAGE_KEY = 'seds_silent_mode_v2';

export type ContactsByProfile = Record<string, EmergencyContact[]>;

export function loadProtectedProfiles(): PersonProfile[] {
  if (typeof window === 'undefined') return [...PERSON_PROFILE_LIST];
  try {
    const raw = window.localStorage.getItem(PROFILES_STORAGE_KEY);
    if (!raw) return [...PERSON_PROFILE_LIST];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as PersonProfile[];
    }
    return [...PERSON_PROFILE_LIST];
  } catch {
    return [...PERSON_PROFILE_LIST];
  }
}

export function saveProtectedProfiles(profiles: PersonProfile[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(profiles));
  } catch {
    // Ignore storage quota errors
  }
}

export function getDefaultContactsMap(
  profiles: PersonProfile[] = PERSON_PROFILE_LIST,
): ContactsByProfile {
  const map: ContactsByProfile = {};
  for (const profile of profiles) {
    map[profile.id] = [...profile.defaultContacts];
  }
  return map;
}

export function loadContactsByProfile(
  profiles: PersonProfile[] = PERSON_PROFILE_LIST,
): ContactsByProfile {
  const defaults = getDefaultContactsMap(profiles);
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(CONTACTS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<ContactsByProfile>;
    const merged: ContactsByProfile = {};

    for (const profile of profiles) {
      const savedList = parsed[profile.id];
      merged[profile.id] =
        Array.isArray(savedList) && savedList.length > 0
          ? savedList
          : profile.defaultContacts.length > 0
            ? [...profile.defaultContacts]
            : [];
    }

    for (const [id, list] of Object.entries(parsed)) {
      if (!merged[id] && Array.isArray(list)) {
        merged[id] = list;
      }
    }

    return merged;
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

export function resolveProfileFromList(
  profiles: PersonProfile[],
  id: string,
): PersonProfile {
  return (
    profiles.find((p) => p.id === id) ??
    PERSON_PROFILES[id] ??
    profiles[0] ??
    PERSON_PROFILE_LIST[0]
  );
}
