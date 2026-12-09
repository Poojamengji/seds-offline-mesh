import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  EmergencyContact,
  PersonProfile,
  SavedAlertRecord,
} from '../types/seds';

function clip(value: string | undefined, max: number): string {
  return (value ?? '').slice(0, max);
}

function safeId(value: string | undefined, fallback: string): string {
  const cleaned = (value ?? '').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return cleaned.length > 0 ? cleaned : fallback;
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  if (typeof val !== 'object' || val === null || Array.isArray(val)) {
    return false;
  }
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefined(item)) as unknown as T;
  }
  if (isPlainRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function sanitizeContacts(list: EmergencyContact[]): EmergencyContact[] {
  return list.slice(0, 10).map((c, idx) => ({
    id: safeId(c.id, `contact-${Date.now()}-${idx}`),
    name: clip(c.name, 80) || 'Contact',
    phone: clip(c.phone, 40),
    email: clip(c.email, 200),
    relation: clip(c.relation, 60) || 'Family',
  }));
}

function timestampToIso(val: unknown, fallback: string): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return fallback;
}

export async function ensureUserAccountDoc(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    const displayName = clip(user.displayName || user.email || 'SEDS Protector', 120) || 'SEDS Protector';
    const rawEmail = clip(user.email || 'user@example.com', 200);
    const email = rawEmail.length >= 3 ? rawEmail : 'user@example.com';

    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName,
        email,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadProtectedPeopleFromCloud(
  uid: string,
): Promise<PersonProfile[]> {
  const path = `users/${uid}/protectedPeople`;
  try {
    const q = query(collection(db, 'users', uid, 'protectedPeople'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: String(data.id ?? d.id),
        displayName: String(data.displayName ?? 'Protected Person'),
        shortName: String(data.shortName ?? 'Person'),
        subtitle: String(data.subtitle ?? ''),
        avatarUrl: String(data.avatarUrl ?? ''),
        relationshipNote: String(data.relationshipNote ?? ''),
        helpfulNote: String(data.helpfulNote ?? ''),
        emergencyContact: String(data.emergencyContact ?? ''),
        defaultContacts: Array.isArray(data.defaultContacts)
          ? (data.defaultContacts as EmergencyContact[])
          : [],
        defaultCoordinates:
          (data.defaultCoordinates as { lat: number; lng: number }) ?? {
            lat: 37.7749,
            lng: -122.4194,
          },
        defaultSilentMode: Boolean(data.defaultSilentMode),
        defaultTelemetry: (data.defaultTelemetry as PersonProfile['defaultTelemetry']) ?? {
          impactG: 1.0,
          heartRateBpm: 75,
          inactivitySeconds: 2,
          tiltAngleDeg: 8,
          locationLabel: 'Current Area',
          areaNote: 'Active protection',
        },
        isCustom: data.isCustom !== undefined ? Boolean(data.isCustom) : true,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveProtectedPersonToCloud(
  uid: string,
  profile: PersonProfile,
  contacts: EmergencyContact[],
): Promise<void> {
  const docId = safeId(profile.id, `person-${Date.now()}`);
  const path = `users/${uid}/protectedPeople/${docId}`;
  const ref = doc(db, 'users', uid, 'protectedPeople', docId);
  const safeContacts = sanitizeContacts(contacts);
  const contactSummary = safeContacts
    .map((c) => `${c.name} (${c.relation}) · ${c.phone}`)
    .join(', ');

  const displayName = clip(profile.displayName, 140) || 'Protected Person';
  const shortName = clip(profile.shortName, 60) || 'Person';
  const safeCoords = stripUndefined(
    profile.defaultCoordinates ?? { lat: 37.7749, lng: -122.4194 },
  );
  const safeTelemetry = stripUndefined(profile.defaultTelemetry);

  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        id: docId,
        ownerId: uid,
        displayName,
        shortName,
        subtitle: clip(profile.subtitle, 180),
        avatarUrl: clip(profile.avatarUrl, 400),
        relationshipNote: clip(profile.relationshipNote, 300),
        helpfulNote: clip(profile.helpfulNote, 500),
        emergencyContact: clip(contactSummary || profile.emergencyContact, 200),
        defaultContacts: safeContacts,
        defaultCoordinates: safeCoords,
        defaultSilentMode: Boolean(profile.defaultSilentMode),
        defaultTelemetry: safeTelemetry,
        isCustom: Boolean(profile.isCustom),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName,
        shortName,
        subtitle: clip(profile.subtitle, 180),
        relationshipNote: clip(profile.relationshipNote, 300),
        helpfulNote: clip(profile.helpfulNote, 500),
        emergencyContact: clip(contactSummary || profile.emergencyContact, 200),
        defaultContacts: safeContacts,
        defaultCoordinates: safeCoords,
        defaultSilentMode: Boolean(profile.defaultSilentMode),
        defaultTelemetry: safeTelemetry,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteProtectedPersonFromCloud(
  uid: string,
  personId: string,
): Promise<void> {
  const docId = safeId(personId, 'unknown');
  const path = `users/${uid}/protectedPeople/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'protectedPeople', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeAlertsFromCloud(
  uid: string,
  onAlerts: (alerts: SavedAlertRecord[]) => void,
): () => void {
  const path = `users/${uid}/alerts`;
  const q = query(collection(db, 'users', uid, 'alerts'), limit(40));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: SavedAlertRecord[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        const nowIso = new Date().toISOString();
        return {
          id: String(data.id ?? d.id),
          createdAt: timestampToIso(data.createdAt, nowIso),
          profileId: String(data.profileId ?? ''),
          profileName: String(data.profileName ?? ''),
          emergencyContact: String(data.emergencyContact ?? ''),
          contactsNotified: Array.isArray(data.contactsNotified)
            ? (data.contactsNotified as EmergencyContact[])
            : [],
          liveLocation: data.liveLocation as SavedAlertRecord['liveLocation'],
          helpfulNote: String(data.helpfulNote ?? ''),
          scenarioId: (data.scenarioId as SavedAlertRecord['scenarioId']) ?? 'live_sos',
          scenarioTitle: String(data.scenarioTitle ?? 'Safety Alert'),
          silentMode: Boolean(data.silentMode),
          telemetry: data.telemetry as SavedAlertRecord['telemetry'],
          plainRiskReason: String(data.plainRiskReason ?? ''),
          deliveryStatus:
            (data.deliveryStatus as SavedAlertRecord['deliveryStatus']) ?? 'DELIVERED',
          hopIndex: Number(data.hopIndex ?? 3),
          hopPath: Array.isArray(data.hopPath)
            ? (data.hopPath as SavedAlertRecord['hopPath'])
            : ['Your Device'],
          summary: data.summary as SavedAlertRecord['summary'] | undefined,
        };
      });

      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onAlerts(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function saveAlertToCloud(
  uid: string,
  alert: SavedAlertRecord,
): Promise<void> {
  const docId = safeId(alert.id, `ALERT-${Date.now()}`);
  const profileDocId = safeId(alert.profileId, 'person-default');
  const path = `users/${uid}/alerts/${docId}`;
  const ref = doc(db, 'users', uid, 'alerts', docId);

  const safeLocation = stripUndefined(alert.liveLocation);
  const safeTelemetry = stripUndefined(alert.telemetry);
  const safeSummary = alert.summary ? stripUndefined(alert.summary) : undefined;
  const safeHopPath =
    alert.hopPath && alert.hopPath.length > 0
      ? alert.hopPath.slice(0, 4)
      : (['Your Device'] as SavedAlertRecord['hopPath']);
  const clampedHopIndex = Math.max(0, Math.min(3, Math.round(alert.hopIndex ?? 0)));

  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      const payload: Record<string, unknown> = {
        id: docId,
        ownerId: uid,
        profileId: profileDocId,
        profileName: clip(alert.profileName, 140) || 'Protected Person',
        emergencyContact: clip(alert.emergencyContact, 400),
        contactsNotified: sanitizeContacts(alert.contactsNotified),
        liveLocation: safeLocation,
        helpfulNote: clip(alert.helpfulNote, 500),
        scenarioId: clip(alert.scenarioId, 64) || 'live_sos',
        scenarioTitle: clip(alert.scenarioTitle, 160) || 'Safety Alert',
        silentMode: Boolean(alert.silentMode),
        telemetry: safeTelemetry,
        plainRiskReason: clip(alert.plainRiskReason, 500) || 'Alert triggered',
        deliveryStatus: alert.deliveryStatus,
        hopIndex: clampedHopIndex,
        hopPath: safeHopPath,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (safeSummary) {
        payload.summary = safeSummary;
      }
      await setDoc(ref, payload);
    } else {
      const existingData = existingSnap.data() as Record<string, unknown>;
      if (existingData.deliveryStatus === 'DELIVERED') {
        if (safeSummary) {
          await updateDoc(ref, {
            summary: safeSummary,
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        const updatePayload: Record<string, unknown> = {
          deliveryStatus: alert.deliveryStatus,
          hopIndex: clampedHopIndex,
          hopPath: safeHopPath,
          updatedAt: serverTimestamp(),
        };
        if (safeSummary) {
          updatePayload.summary = safeSummary;
        }
        await updateDoc(ref, updatePayload);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function clearAlertsInCloud(uid: string): Promise<void> {
  const path = `users/${uid}/alerts`;
  try {
    const q = query(collection(db, 'users', uid, 'alerts'), limit(40));
    const snap = await getDocs(q);
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
