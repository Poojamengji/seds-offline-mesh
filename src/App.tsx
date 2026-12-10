import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { RotateCcw, ShieldAlert, BellRing, Shield, Users, Bell, LayoutDashboard, Menu, X, ChevronDown } from 'lucide-react';
import { CapabilityBar } from './components/CapabilityBar';
import { CenterActionStage, HoldToCancelButton } from './components/CenterActionStage';
import { FakeCallOverlay } from './components/FakeCallOverlay';
import { AddPersonInput, LeftControlRail } from './components/LeftControlRail';
import { RightOutputFeed } from './components/RightOutputFeed';
import { SafetyToolsPanel } from './components/SafetyToolsPanel';
import {
  createCustomPersonProfile,
} from './data/beneficiaryProfiles';
import { auth } from './firebase';
import {
  clearAlertsInCloud,
  deleteProtectedPersonFromCloud,
  ensureUserAccountDoc,
  loadProtectedPeopleFromCloud,
  saveAlertToCloud,
  saveProtectedPersonToCloud,
  subscribeAlertsFromCloud,
} from './services/firestoreSync';
import {
  buildLocalIncidentSummary,
  generateIncidentSummary,
} from './services/incidentSummary';
import {
  AudioClip,
  EmergencyContact,
  EvidencePhoto,
  LiveLocation,
  LiveSensorFeed,
  PersonProfile,
  PersonProfileId,
  RealLifeScenario,
  SafetyStep,
  SavedAlertRecord,
  ScenarioId,
  SensorTelemetry,
  ShakeEvent,
  ShakeSettings,
} from './types/seds';
import {
  ActiveAudioRecorder,
  captureLiveLocation,
  hasValidLiveLocation,
  isSoundMonitorActive,
  startAudioCapture,
  startLiveMotionMonitor,
  startLiveSoundMonitor,
  startLiveVoiceKeywordMonitor,
  watchLiveLocation,
} from './utils/liveCapture';
import {
  clearAlertsFromStorage,
  ContactsByProfile,
  INTERNET_STATE_STORAGE_KEY,
  loadBooleanPref,
  loadContactsByProfile,
  loadProtectedProfiles,
  loadSavedAlerts,
  markAlertDelivered,
  resolveProfileFromList,
  saveAlertsToStorage,
  saveBooleanPref,
  saveContactsByProfile,
  saveProtectedProfiles,
  SILENT_MODE_STORAGE_KEY,
  stepAlertRelay,
} from './utils/meshStorage';
import { MeshInboundMessage, RealtimeMeshClient } from './utils/realtimeMesh';
import { sendSosEmailAlert } from './services/sosEmail';
import {
  startAlarmSiren,
  stopAlarmSiren,
  unlockAlarmAudio,
} from './utils/alarmSiren';
import { captureEvidencePhoto, isCameraPrimed, prepareCamera } from './utils/evidencePhoto';
import { buildAlertChainHash } from './utils/evidenceChain';
import { unlockRingtoneAudio } from './utils/ringTone';
import {
  loadShakeSettings,
  requestMotionPermission,
  requiresMotionPermission,
  saveShakeSettings,
} from './utils/shakeDetection';

function createAlertId(): string {
  return `ALERT-${Math.floor(1000 + Math.random() * 9000)}-${Date.now().toString(36).slice(-4)}`;
}

const VOICE_RECORDING_MAX_MS = 20_000;

// Prank Guard: automatic triggers get a short cancellable check window.
const SILENT_CHECK_SECONDS = 20;
// After an explicit "I'm okay" cancel, stay in a watch-only cooldown.
const PRANK_COOLDOWN_MS = 60_000;

// Demo escalation target. Browsers cannot place calls themselves, so this is
// shown as a notified contact plus a tap-to-call 112 link; it is never claimed
// as a real dispatch to emergency services.
const EMERGENCY_112_CONTACT: EmergencyContact = {
  id: 'emergency-112-demo',
  name: 'Emergency Services 112 (Demo)',
  phone: '112',
  relation: 'Emergency',
};

const DEFAULT_SENSOR_FEED: LiveSensorFeed = {
  isArmed: false,
  gpsActive: false,
  micActive: false,
  motionSupported: false,
  ambientSoundPct: 0,
  liveImpactG: null,
  liveRotationDegPerSec: null,
  liveTiltDeg: null,
  lastSensorUpdate: null,
  shakeEnabled: true,
  shakePermission: 'unknown',
  lastShakeIntensity: null,
  lastShakeScore: null,
  motionFallbackNote: undefined,
};

export default function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);

  const [profiles, setProfiles] = useState<PersonProfile[]>(() =>
    loadProtectedProfiles(),
  );
  const [selectedProfileId, setSelectedProfileId] = useState<PersonProfileId>(
    () => loadProtectedProfiles()[0]?.id ?? '',
  );
  const activeProfile = resolveProfileFromList(profiles, selectedProfileId);

  const [contactsByProfile, setContactsByProfile] = useState<ContactsByProfile>(() =>
    loadContactsByProfile(loadProtectedProfiles()),
  );
  const activeContacts =
    contactsByProfile[activeProfile.id] ?? activeProfile.defaultContacts;

  const [isConnected, setIsConnected] = useState<boolean>(() =>
    loadBooleanPref(INTERNET_STATE_STORAGE_KEY, true),
  );
  const [silentMode, setSilentMode] = useState<boolean>(() =>
    loadBooleanPref(SILENT_MODE_STORAGE_KEY, true),
  );

  const [wsSynced, setWsSynced] = useState<boolean>(false);
  const [connectedDevices, setConnectedDevices] = useState<number>(1);
  const meshRef = useRef<RealtimeMeshClient | null>(null);

  const [liveLocation, setLiveLocation] = useState<LiveLocation | null>(null);
  const [isFetchingGps, setIsFetchingGps] = useState<boolean>(false);
  const [liveSensors, setLiveSensors] = useState<LiveSensorFeed>(DEFAULT_SENSOR_FEED);
  const [micNote, setMicNote] = useState<string>('');
  const [alarmRinging, setAlarmRinging] = useState<boolean>(false);

  // Walk Me Home (dead man's switch)
  const [walkHomeDeadline, setWalkHomeDeadline] = useState<number | null>(null);
  const [walkHomeRemaining, setWalkHomeRemaining] = useState<number>(0);
  const walkHomeFiredRef = useRef<boolean>(false);

  // Extra safety tools
  const [fakeCallOpen, setFakeCallOpen] = useState<boolean>(false);
  const [cameraReady, setCameraReady] = useState<boolean>(() => isCameraPrimed());
  const [cameraBusy, setCameraBusy] = useState<boolean>(false);
  const [guardianUrl, setGuardianUrl] = useState<string | null>(null);
  const [guardianBusy, setGuardianBusy] = useState<boolean>(false);
  const guardianTokenRef = useRef<string | null>(null);

  const [view, setView] = useState<'protect' | 'people' | 'alerts'>('protect');
  const [menuOpen, setMenuOpen] = useState(false);
  const [showStatusBar, setShowStatusBar] = useState(false);
  const [shakeSettings, setShakeSettings] = useState<ShakeSettings>(() =>
    loadShakeSettings(),
  );
  const shakeSettingsRef = useRef(shakeSettings);
  shakeSettingsRef.current = shakeSettings;

  const motionTriggerCooldownRef = useRef<number>(0);
  const guardStartingRef = useRef<boolean>(false);
  const shareGpsActionRef = useRef<() => void>(() => {});
  const escalatePendingCheckRef = useRef<((reason: string) => void) | null>(null);
  const voiceDangerRef = useRef<() => void>(() => {});
  const voiceKeywordRef = useRef<(phrase: string) => void>(() => {});

  const [autoRecordAudio, setAutoRecordAudio] = useState<boolean>(true);
  const [isRecordingNow, setIsRecordingNow] = useState<boolean>(false);
  const [draftAudioClip, setDraftAudioClip] = useState<AudioClip | null>(null);
  const manualRecorderRef = useRef<ActiveAudioRecorder | null>(null);
  const scenarioRecorderRef = useRef<ActiveAudioRecorder | null>(null);

  // Siren controls. The siren never starts while the mic is capturing voice,
  // otherwise the speaker output would drown out / contaminate the recording.
  const ringAlarm = useCallback(() => {
    startAlarmSiren();
    setAlarmRinging(true);
  }, []);

  const silenceAlarm = useCallback(() => {
    stopAlarmSiren();
    setAlarmRinging(false);
  }, []);

  const [alerts, setAlerts] = useState<SavedAlertRecord[]>(() => loadSavedAlerts());
  const [selectedAlertId, setSelectedAlertId] = useState<string | null>(
    () => loadSavedAlerts()[0]?.id ?? null,
  );

  const [activeScenarioId, setActiveScenarioId] = useState<
    ScenarioId | 'custom_check' | 'live_sos' | null
  >(null);

  const [currentStep, setCurrentStep] = useState<SafetyStep>(1);
  const [phaseState, setPhaseState] = useState<
    'idle' | 'checking' | 'false_alarm_cleared' | 'alert_sent'
  >('idle');
  const [statusMessage, setStatusMessage] = useState<string>(
    'Start Live Guard or send a real-time SOS.',
  );
  const [remainingSeconds, setRemainingSeconds] = useState<number>(2);
  const [falseAlarmClearedCount, setFalseAlarmClearedCount] = useState<number>(0);
  const [isAutoReplaying, setIsAutoReplaying] = useState<boolean>(false);

  const timersRef = useRef<number[]>([]);
  const replayTimersRef = useRef<number[]>([]);
  const guardCleanupRef = useRef<Array<() => void>>([]);
  const silentCheckClockRef = useRef<number | null>(null);
  const prankCooldownUntilRef = useRef<number>(0);

  const clearScheduledTimers = useCallback(() => {
    timersRef.current.forEach((t) => window.clearTimeout(t));
    timersRef.current = [];
    if (silentCheckClockRef.current !== null) {
      window.clearInterval(silentCheckClockRef.current);
      silentCheckClockRef.current = null;
    }
  }, []);

  const clearReplayTimers = useCallback(() => {
    replayTimersRef.current.forEach((t) => window.clearTimeout(t));
    replayTimersRef.current = [];
    setIsAutoReplaying(false);
  }, []);

  const stopLiveGuardSensors = useCallback(() => {
    guardCleanupRef.current.forEach((fn) => fn());
    guardCleanupRef.current = [];
    motionTriggerCooldownRef.current = 0;
    setLiveSensors(DEFAULT_SENSOR_FEED);
  }, []);

  useEffect(() => {
    return () => {
      clearScheduledTimers();
      clearReplayTimers();
      stopLiveGuardSensors();
    };
  }, [clearScheduledTimers, clearReplayTimers, stopLiveGuardSensors]);

  useEffect(() => {
    saveProtectedProfiles(profiles);
  }, [profiles]);

  useEffect(() => {
    saveAlertsToStorage(alerts);
  }, [alerts]);

  useEffect(() => {
    saveContactsByProfile(contactsByProfile);
  }, [contactsByProfile]);

  useEffect(() => {
    saveBooleanPref(INTERNET_STATE_STORAGE_KEY, isConnected);
  }, [isConnected]);

  useEffect(() => {
    saveBooleanPref(SILENT_MODE_STORAGE_KEY, silentMode);
  }, [silentMode]);

  useEffect(() => {
    saveShakeSettings(shakeSettings);
  }, [shakeSettings]);

  useEffect(() => {
    setLiveSensors((prev) =>
      prev.isArmed
        ? { ...prev, shakeEnabled: shakeSettings.enabled }
        : prev,
    );
  }, [shakeSettings.enabled]);

  const latestRef = useRef({
    currentUser,
    profiles,
    activeProfile,
    isConnected,
    silentMode,
    contactsByProfile,
    liveLocation,
    draftAudioClip,
    autoRecordAudio,
    alerts,
    phaseState,
  });
  latestRef.current = {
    currentUser,
    profiles,
    activeProfile,
    isConnected,
    silentMode,
    contactsByProfile,
    liveLocation,
    draftAudioClip,
    autoRecordAudio,
    alerts,
    phaseState,
  };

  // Pushes the current position to the guardian page, if one is active.
  const pushGuardianUpdate = useCallback(
    async (extra?: { status?: 'alert'; alertTitle?: string }) => {
      const token = guardianTokenRef.current;
      if (!token) return;
      const loc = latestRef.current.liveLocation;
      try {
        await fetch(`/api/guardian/${token}/update`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            location: loc
              ? {
                  lat: loc.lat,
                  lng: loc.lng,
                  accuracyM: loc.accuracyM,
                  label: loc.label,
                }
              : undefined,
            ...extra,
          }),
          keepalive: true,
        });
      } catch {
        // Best effort - the guardian page keeps its last known position.
      }
    },
    [],
  );

  // Firebase Auth Readiness Gate + Initial Cloud Profile Load
  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);

      if (user?.emailVerified) {
        try {
          await ensureUserAccountDoc(user);
          const cloudPeople = await loadProtectedPeopleFromCloud(user.uid);
          if (cloudPeople.length > 0) {
            setProfiles((prev) => {
              const byId = new Map<string, PersonProfile>();
              prev.forEach((p) => byId.set(p.id, p));
              cloudPeople.forEach((p) => byId.set(p.id, p));
              return Array.from(byId.values());
            });
            setContactsByProfile((prev) => {
              const next = { ...prev };
              cloudPeople.forEach((p) => {
                if (p.defaultContacts.length > 0) {
                  next[p.id] = p.defaultContacts;
                }
              });
              return next;
            });
          }
        } catch (err) {
          console.warn('Cloud profile sync deferred — using local cache:', err);
        }
      }
    });

    return unsubscribeAuth;
  }, []);

  // Firestore Live Alerts Subscription (only when a verified account is available)
  useEffect(() => {
    if (!currentUser?.uid || !currentUser.emailVerified) return;
    const unsubscribeAlerts = subscribeAlertsFromCloud(
      currentUser.uid,
      (cloudAlerts) => {
        setAlerts((prev) => {
          const byId = new Map<string, SavedAlertRecord>();
          cloudAlerts.forEach((a) => byId.set(a.id, a));
          prev.forEach((local) => {
            const existing = byId.get(local.id);
            if (existing) {
              byId.set(local.id, {
                ...existing,
                audioClip: local.audioClip ?? existing.audioClip,
                summary: existing.summary ?? local.summary,
              });
            } else if (local.deliveryStatus !== 'DELIVERED') {
              byId.set(local.id, local);
            }
          });
          return Array.from(byId.values()).sort((a, b) =>
            b.createdAt.localeCompare(a.createdAt),
          );
        });
      },
    );
    return unsubscribeAlerts;
  }, [currentUser?.uid, currentUser?.emailVerified]);

  // Automatic real-time protection. Browsers that require a permission gesture
  // (iOS Safari) start on the first normal tap/key press anywhere in the app.
  useEffect(() => {
    if (liveSensors.isArmed) return;

    if (!requiresMotionPermission()) {
      void startLiveGuard({ userGesture: false });
      return;
    }

    setStatusMessage(
      'Tap anywhere once to allow motion sensors and enable automatic shake protection.',
    );

    const startOnUserGesture = () => {
      void startLiveGuard({ userGesture: true });
    };

    window.addEventListener('click', startOnUserGesture);
    window.addEventListener('keydown', startOnUserGesture);
    window.addEventListener('touchend', startOnUserGesture, { passive: true });

    return () => {
      window.removeEventListener('click', startOnUserGesture);
      window.removeEventListener('keydown', startOnUserGesture);
      window.removeEventListener('touchend', startOnUserGesture);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveSensors.isArmed]);

  // Retry mic on any gesture until it is actually on; no Record button.
  useEffect(() => {
    if (!autoRecordAudio || liveSensors.micActive) return;

    const retryMic = () => {
      unlockAlarmAudio();
      void handleRequestMicrophone();
    };

    window.addEventListener('click', retryMic);
    window.addEventListener('keydown', retryMic);
    window.addEventListener('touchend', retryMic, { passive: true });
    document.addEventListener('visibilitychange', retryMic);

    return () => {
      window.removeEventListener('click', retryMic);
      window.removeEventListener('keydown', retryMic);
      window.removeEventListener('touchend', retryMic);
      document.removeEventListener('visibilitychange', retryMic);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRecordAudio, liveSensors.micActive]);

  // Real-time WebSocket mesh sync
  useEffect(() => {
    const handleInbound = (msg: MeshInboundMessage) => {
      switch (msg.type) {
        case 'state:init': {
          const serverSnapshot = msg.payload;
          setConnectedDevices(serverSnapshot.connectedDevices);

          if (serverSnapshot.profiles.length > 0) {
            setProfiles((prev) => {
              const map = new Map<string, PersonProfile>();
              prev.forEach((p) => map.set(p.id, p));
              serverSnapshot.profiles.forEach((p) => map.set(p.id, p));
              return Array.from(map.values());
            });
          }

          if (Object.keys(serverSnapshot.contactsByProfile).length > 0) {
            setContactsByProfile((prev) => ({
              ...prev,
              ...serverSnapshot.contactsByProfile,
            }));
          }

          // Merge server alerts with local alerts & flush any unsynced local ones
          setAlerts((prev) => {
            const byId = new Map<string, SavedAlertRecord>();
            serverSnapshot.alerts.forEach((a) => byId.set(a.id, a));
            prev.forEach((local) => {
              const existing = byId.get(local.id);
              if (!existing) {
                byId.set(local.id, local);
              } else {
                byId.set(local.id, {
                  ...existing,
                  ...local,
                  audioClip: local.audioClip ?? existing.audioClip,
                  summary: local.summary ?? existing.summary,
                });
              }
            });
            return Array.from(byId.values()).sort((a, b) =>
              b.createdAt.localeCompare(a.createdAt),
            );
          });

          const localAlerts = latestRef.current.alerts;
          if (localAlerts.length > 0) {
            meshRef.current?.send({
              type: 'alert:sync_batch',
              payload: localAlerts,
            });
          }
          break;
        }

        case 'peers:count': {
          setConnectedDevices(msg.payload.connectedDevices);
          break;
        }

        case 'profile:upsert': {
          const incoming = msg.payload;
          setProfiles((prev) => {
            const exists = prev.some((p) => p.id === incoming.id);
            return exists
              ? prev.map((p) => (p.id === incoming.id ? incoming : p))
              : [...prev, incoming];
          });
          setContactsByProfile((prev) =>
            prev[incoming.id]
              ? prev
              : { ...prev, [incoming.id]: incoming.defaultContacts },
          );
          break;
        }

        case 'profile:delete': {
          const targetId = msg.payload.profileId;
          setProfiles((prev) => {
            const remaining = prev.filter((p) => p.id !== targetId);
            return remaining.length > 0 ? remaining : prev;
          });
          break;
        }

        case 'contacts:update': {
          const { profileId, contacts } = msg.payload;
          setContactsByProfile((prev) => ({ ...prev, [profileId]: contacts }));
          break;
        }

        case 'alert:upsert': {
          const incoming = msg.payload;
          setAlerts((prev) => {
            const exists = prev.some((a) => a.id === incoming.id);
            if (exists) {
              return prev.map((a) =>
                a.id === incoming.id
                  ? {
                      ...a,
                      ...incoming,
                      audioClip: incoming.audioClip ?? a.audioClip,
                      summary: incoming.summary ?? a.summary,
                    }
                  : a,
              );
            }
            return [incoming, ...prev];
          });
          setSelectedAlertId((curr) => curr ?? incoming.id);
          break;
        }

        case 'alerts:reset': {
          setAlerts([]);
          setSelectedAlertId(null);
          clearAlertsFromStorage();
          break;
        }
      }
    };

    const client = new RealtimeMeshClient({
      onMessage: handleInbound,
      onStatusChange: (connected) => setWsSynced(connected),
    });
    meshRef.current = client;
    // Mesh does not require internet; keep it connected in Connected or Offline
    // mode. `isConnected` controls external/cloud sync, not local mesh.
    client.connect();

    return () => {
      client.disconnect();
      meshRef.current = null;
    };
  }, []);


  const handleStartManualRecord = () => {
    if (isRecordingNow) return;

    if (typeof window === 'undefined' || !window.isSecureContext) {
      setStatusMessage('Microphone recording needs HTTPS. Open the secure Cloudflare link, not plain HTTP.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setStatusMessage('Microphone recording is not supported by this browser.');
      return;
    }

    setIsRecordingNow(true);
    const recorder = startAudioCapture(VOICE_RECORDING_MAX_MS);
    manualRecorderRef.current = recorder;
    void recorder.promise.then((clip) => {
      setIsRecordingNow(false);
      manualRecorderRef.current = null;
      if (clip) {
        setDraftAudioClip(clip);
        setStatusMessage(`Voice recording ready (${clip.durationSec}s).`);
      } else {
        setStatusMessage(
          'No voice recorded. Check microphone permission, speak, then try again.',
        );
      }
    });
  };

  const handleStopManualRecord = () => {
    manualRecorderRef.current?.stop();
    scenarioRecorderRef.current?.stop();
  };

  const handleAddProfile = async (input: AddPersonInput) => {
    let coords =
      liveLocation?.source === 'live_gps'
        ? { lat: liveLocation.lat, lng: liveLocation.lng }
        : null;

    if (!coords) {
      const realLocation = await captureLiveLocation(activeProfile.shortName);
      if (realLocation?.source === 'live_gps') {
        coords = { lat: realLocation.lat, lng: realLocation.lng };
        setLiveLocation(realLocation);
      }
    }

    // GPS is helpful but should not block saving a person.
    if (!coords) {
      setStatusMessage('Saving person without GPS fix (you can enable Live GPS later).');
    }

    const newProfile = createCustomPersonProfile(input);
    setProfiles((prev) => [...prev, newProfile]);
    setContactsByProfile((prev) => ({
      ...prev,
      [newProfile.id]: newProfile.defaultContacts,
    }));
    setSelectedProfileId(newProfile.id);
    setSilentMode(newProfile.defaultSilentMode);
    setStatusMessage(`Now protecting ${newProfile.displayName}.`);
    meshRef.current?.send({ type: 'profile:upsert', payload: newProfile });
    if (currentUser?.emailVerified && isConnected) {
      saveProtectedPersonToCloud(
        currentUser.uid,
        newProfile,
        newProfile.defaultContacts,
      ).catch((err) => console.warn('Cloud person sync deferred:', err));
    }
  };

  const handleDeleteProfile = (profileId: string) => {
    if (profiles.length <= 1) return;
    const remaining = profiles.filter((p) => p.id !== profileId);
    setProfiles(remaining);
    if (selectedProfileId === profileId && remaining[0]) {
      setSelectedProfileId(remaining[0].id);
      setSilentMode(remaining[0].defaultSilentMode);
    }
    meshRef.current?.send({ type: 'profile:delete', payload: { profileId } });
    if (currentUser?.emailVerified && isConnected) {
      deleteProtectedPersonFromCloud(currentUser.uid, profileId).catch((err) =>
        console.warn('Cloud person delete deferred:', err),
      );
    }
  };

  const handleAddContact = (contact: Omit<EmergencyContact, 'id'>) => {
    const newContact: EmergencyContact = {
      ...contact,
      id: `contact-${Date.now()}`,
    };
    const updatedList = [...activeContacts, newContact];
    setContactsByProfile((prev) => ({
      ...prev,
      [activeProfile.id]: updatedList,
    }));
    meshRef.current?.send({
      type: 'contacts:update',
      payload: { profileId: activeProfile.id, contacts: updatedList },
    });
    if (currentUser?.emailVerified && isConnected) {
      saveProtectedPersonToCloud(currentUser.uid, activeProfile, updatedList).catch(
        (err) => console.warn('Cloud contact sync deferred:', err),
      );
    }
  };

  const handleRemoveContact = (contactId: string) => {
    const updatedList = activeContacts.filter((c) => c.id !== contactId);
    setContactsByProfile((prev) => ({
      ...prev,
      [activeProfile.id]: updatedList,
    }));
    meshRef.current?.send({
      type: 'contacts:update',
      payload: { profileId: activeProfile.id, contacts: updatedList },
    });
    if (currentUser?.emailVerified && isConnected) {
      saveProtectedPersonToCloud(currentUser.uid, activeProfile, updatedList).catch(
        (err) => console.warn('Cloud contact sync deferred:', err),
      );
    }
  };

  const finalizeAlert = useCallback(
    async (params: {
      profileId: PersonProfileId;
      scenarioId: ScenarioId | 'custom_check' | 'live_sos';
      scenarioTitle: string;
      telemetry: SensorTelemetry;
      plainRiskReason: string;
      silentMode: boolean;
    }) => {
      const profile = resolveProfileFromList(
        latestRef.current.profiles,
        params.profileId,
      );
      const onlineNow = latestRef.current.isConnected;
      const contacts =
        latestRef.current.contactsByProfile[profile.id] ?? profile.defaultContacts;
      const now = new Date().toISOString();
      const id = createAlertId();

      let capturedAudio: AudioClip | undefined =
        latestRef.current.draftAudioClip ?? undefined;
      if (scenarioRecorderRef.current) {
        // Record up to VOICE_RECORDING_MAX_MS. `startAudioCapture` stops
        // itself at that limit; SOS/GPS/alert dispatch waits for audio attach.
        const recorded = await scenarioRecorderRef.current.promise;
        scenarioRecorderRef.current = null;
        setIsRecordingNow(false);
        if (recorded) {
          capturedAudio = recorded;
        }
      }

      // Optional scene snapshot. Never blocks the alert for more than ~2s and
      // only runs when the camera was already authorised.
      let capturedPhoto: EvidencePhoto | undefined;
      if (isCameraPrimed()) {
        capturedPhoto = (await captureEvidencePhoto(2200)) ?? undefined;
      }

      const liveGps = latestRef.current.liveLocation;
      const resolvedLocation =
        liveGps?.source === 'live_gps'
          ? liveGps
          : (await captureLiveLocation(params.telemetry.locationLabel)) ?? {
              lat: 0,
              lng: 0,
              accuracyM: undefined,
              source: 'live_gps' as const,
              label: 'GPS unavailable - permission not granted',
              updatedAt: new Date().toISOString(),
              statusNote: 'Location not captured. Turn on GPS and allow Location permission.',
            };
      const locationMissing = !hasValidLiveLocation(resolvedLocation);

      setLiveLocation(resolvedLocation);

      // Each SOS must carry its own fresh clip. Without this, a later alert
      // would silently reuse the first recording.
      setDraftAudioClip(null);

      // Voice is captured and GPS is ready - now start the siren. Ringing any
      // earlier would be picked up by the microphone.
      ringAlarm();

      // Tell an open guardian page that an SOS fired.
      void pushGuardianUpdate({
        status: 'alert',
        alertTitle: params.scenarioTitle,
      });

      const primaryContactSummary =
        contacts.length > 0
          ? contacts
              .map((c) =>
                [c.name, c.relation ? `(${c.relation})` : '', c.phone]
                  .filter(Boolean)
                  .join(' '),
              )
              .join(', ')
          : profile.emergencyContact;

      const draftAlert: SavedAlertRecord = {
        id,
        createdAt: now,
        deliveredAt: onlineNow ? now : undefined,
        profileId: profile.id,
        profileName: profile.displayName,
        emergencyContact: primaryContactSummary,
        contactsNotified: [...contacts, EMERGENCY_112_CONTACT],
        liveLocation: resolvedLocation,
        audioClip: capturedAudio,
        photo: capturedPhoto,
        helpfulNote: profile.helpfulNote,
        scenarioId: params.scenarioId,
        scenarioTitle: params.scenarioTitle,
        silentMode: params.silentMode,
        telemetry: {
          ...params.telemetry,
          locationLabel: resolvedLocation.label,
          areaNote:
            resolvedLocation.accuracyM !== undefined
              ? `Real-time GPS accuracy ±${resolvedLocation.accuracyM}m`
              : resolvedLocation.statusNote ?? '',
        },
        plainRiskReason: params.plainRiskReason,
        deliveryStatus: onlineNow ? 'DELIVERED' : 'SAVED_OFFLINE',
        hopIndex: onlineNow ? 3 : 0,
        hopPath: onlineNow
          ? ['Your Device', 'Peer-Node-A', 'Peer-Node-B', 'Rescue Desk']
          : ['Your Device'],
        isSummarizing: onlineNow,
      };

      const localSummary = buildLocalIncidentSummary(draftAlert, profile);
      // Link this alert to the previous one so the local history is
      // tamper-evident (SHA-256 hash chain).
      const previousAlert = latestRef.current.alerts[0];
      const chain = await buildAlertChainHash(draftAlert, previousAlert?.chainHash);
      const initialRecord: SavedAlertRecord = {
        ...draftAlert,
        chainHash: chain.chainHash,
        prevHash: chain.prevHash,
        summary: onlineNow ? undefined : localSummary,
      };

      setAlerts((prev) => [initialRecord, ...prev]);
      setSelectedAlertId(id);
      setCurrentStep(4);
      setPhaseState('alert_sent');
      setStatusMessage(
        params.silentMode
          ? onlineNow
            ? `Silent alert + location sent to ${contacts.length} contact(s) for ${profile.shortName}.`
            : `Silent alert saved offline for ${contacts.length} contact(s).`
          : onlineNow
            ? `Alert + live location sent to ${contacts.length} contact(s) for ${profile.shortName}.`
            : `Saved offline for ${contacts.length} contact(s) — ready to pass along.`,
      );

      meshRef.current?.send({ type: 'alert:upsert', payload: initialRecord });

      const finalSummary = await generateIncidentSummary(
        initialRecord,
        profile,
        undefined,
        { isOnline: onlineNow },
      );

      let completedRecord: SavedAlertRecord = {
        ...initialRecord,
        summary: finalSummary,
        isSummarizing: false,
      };

      setAlerts((prev) =>
        prev.map((item) => {
          if (item.id === id) {
            completedRecord = {
              ...item,
              summary: finalSummary,
              isSummarizing: false,
            };
            return completedRecord;
          }
          return item;
        }),
      );

      meshRef.current?.send({ type: 'alert:upsert', payload: completedRecord });

      if (onlineNow) {
        if (latestRef.current.currentUser?.emailVerified) {
          saveAlertToCloud(latestRef.current.currentUser.uid, completedRecord).catch(
            (err) => console.warn('Cloud alert sync deferred:', err),
          );
        }

        const emailResult = await sendSosEmailAlert(completedRecord);
        const hasEmailContacts = contacts.some((c) => Boolean(c.email?.trim()));
        if (emailResult.status === 'sent') {
          setStatusMessage(
            `Automatic email sent to ${emailResult.recipients} contact(s) with live GPS${
              emailResult.voiceAttached ? ' + voice recording' : ''
            }.`,
          );
        } else if (emailResult.status === 'no_email_contacts') {
          setStatusMessage(
            'Real-time alert sent in app. Add contact email to enable automatic email.',
          );
        } else if (
          hasEmailContacts &&
          (emailResult.status === 'not_configured' || emailResult.status === 'failed')
        ) {
          console.warn('Automatic SOS email failed:', emailResult.message);
          setStatusMessage(
            `Real-time alert sent in app, but automatic email failed: ${emailResult.message}`,
          );
        }
      }
    },
    [ringAlarm, pushGuardianUpdate],
  );

  // ------------------------- Covert duress (coercion) -------------------------
  // If the alarm is stopped by tapping the red button 3 times in a row, the app
  // *looks* like it simply obeyed. In reality it raises a silent alert so an
  // attacker forcing a cancel does not actually stop help.
  const alarmTapTimesRef = useRef<number[]>([]);
  const covertDuressBusyRef = useRef<boolean>(false);

  const triggerCovertDuress = useCallback(async () => {
    if (covertDuressBusyRef.current) return;
    covertDuressBusyRef.current = true;

    // Visible behaviour: the siren stops, nothing red flashes up.
    stopAlarmSiren();
    setAlarmRinging(false);
    setStatusMessage('Alarm stopped.');

    const profile = latestRef.current.activeProfile;
    const contacts =
      latestRef.current.contactsByProfile[profile.id] ?? profile.defaultContacts;
    const onlineNow = latestRef.current.isConnected;
    const now = new Date().toISOString();
    const id = createAlertId();

    let location = latestRef.current.liveLocation;
    if (!location || !hasValidLiveLocation(location)) {
      location = (await captureLiveLocation('Covert duress')) ?? {
        lat: 0,
        lng: 0,
        accuracyM: undefined,
        source: 'live_gps' as const,
        label: 'GPS unavailable - permission not granted',
        updatedAt: new Date().toISOString(),
        statusNote: 'Location not captured. Turn on GPS and allow Location permission.',
      };
    }

    const record: SavedAlertRecord = {
      id,
      createdAt: now,
      deliveredAt: onlineNow ? now : undefined,
      profileId: profile.id,
      profileName: profile.displayName,
      emergencyContact: profile.emergencyContact,
      contactsNotified: [...contacts, EMERGENCY_112_CONTACT],
      liveLocation: location,
      audioClip: latestRef.current.draftAudioClip ?? undefined,
      helpfulNote: profile.helpfulNote,
      scenarioId: 'live_sos',
      scenarioTitle: 'Covert Duress - Alarm Forced Off',
      silentMode: true,
      covert: true,
      telemetry: {
        ...profile.defaultTelemetry,
        impactG: 0,
        tiltAngleDeg: 0,
        locationLabel: location.label,
        areaNote: 'Covert duress gesture - cancel may have been coerced',
      },
      plainRiskReason:
        'The alarm was stopped with the covert duress gesture. The user may be under coercion; treat this as a live emergency and call them.',
      deliveryStatus: onlineNow ? 'DELIVERED' : 'SAVED_OFFLINE',
      hopIndex: onlineNow ? 3 : 0,
      hopPath: onlineNow
        ? ['Your Device', 'Peer-Node-A', 'Peer-Node-B', 'Rescue Desk']
        : ['Your Device'],
    };

    const chain = await buildAlertChainHash(record, latestRef.current.alerts[0]?.chainHash);
    const finalRecord: SavedAlertRecord = {
      ...record,
      chainHash: chain.chainHash,
      prevHash: chain.prevHash,
      summary: buildLocalIncidentSummary(record, profile),
      isSummarizing: false,
    };

    setAlerts((prev) => [finalRecord, ...prev]);
    meshRef.current?.send({ type: 'alert:upsert', payload: finalRecord });
    void pushGuardianUpdate({
      status: 'alert',
      alertTitle: 'Covert duress - alarm forced off',
    });

    if (onlineNow) {
      void sendSosEmailAlert(finalRecord).catch(() => {});
    }

    covertDuressBusyRef.current = false;
    // Deliberately no "help is coming" message: the screen must stay safe to
    // show to whoever forced the cancel.
  }, [pushGuardianUpdate]);

  const handleAlarmStopTap = useCallback(() => {
    const now = Date.now();
    const taps = [
      ...alarmTapTimesRef.current.filter((t) => now - t < 1600),
      now,
    ];
    alarmTapTimesRef.current = taps;
    if (taps.length >= 3) {
      alarmTapTimesRef.current = [];
      void triggerCovertDuress();
      return;
    }
    silenceAlarm();
  }, [silenceAlarm, triggerCovertDuress]);

  const pendingCheckRef = useRef<{
    profileId: PersonProfileId;
    scenarioId: ScenarioId | 'custom_check' | 'live_sos';
    scenarioTitle: string;
    telemetry: SensorTelemetry;
    plainRiskReason: string;
    silentMode: boolean;
  } | null>(null);

  const stopScenarioRecorder = () => {
    if (scenarioRecorderRef.current) {
      scenarioRecorderRef.current.stop();
      scenarioRecorderRef.current = null;
      setIsRecordingNow(false);
    }
  };

  const beginLiveDetectionPipeline = useCallback(
    (payload: {
      profileId: PersonProfileId;
      scenarioId: ScenarioId | 'custom_check' | 'live_sos';
      scenarioTitle: string;
      telemetry: SensorTelemetry;
      plainRiskReason: string;
      silentMode: boolean;
    }) => {
      clearScheduledTimers();

      // Keep a clip that is already recording (e.g. from the shake check).
      // Otherwise grab a short clip, then send without waiting for the 20s cap.
      if (
        !scenarioRecorderRef.current &&
        latestRef.current.autoRecordAudio &&
        !latestRef.current.draftAudioClip
      ) {
        setIsRecordingNow(true);
        const recorder = startAudioCapture(VOICE_RECORDING_MAX_MS);
        scenarioRecorderRef.current = recorder;
        void recorder.promise.then((clip) => {
          setIsRecordingNow(false);
          if (clip) setDraftAudioClip(clip);
        });
        window.setTimeout(() => recorder.stop(), 3000);
      } else {
        scenarioRecorderRef.current?.stop();
      }
      setActiveScenarioId(payload.scenarioId);
      setCurrentStep(4);
      setPhaseState('alert_sent');
      setStatusMessage(
        payload.silentMode
          ? 'Danger detected — automatically sending silent GPS & audio to contacts...'
          : 'Danger detected — automatically sending live GPS & audio to contacts...',
      );

      void finalizeAlert(payload);
    },
    [clearScheduledTimers, finalizeAlert],
  );

  // ------------------------- Walk Me Home -------------------------
  const handleWalkHomeExpired = useCallback(() => {
    if (latestRef.current.phaseState !== 'idle') return;
    const prof = latestRef.current.activeProfile;
    const loc = latestRef.current.liveLocation;
    setStatusMessage(
      'Walk Me Home check-in missed - sending live GPS and voice to contacts now.',
    );
    beginLiveDetectionPipeline({
      profileId: prof.id,
      scenarioId: 'custom_check',
      scenarioTitle: 'Walk Me Home - Check-In Missed',
      telemetry: {
        ...prof.defaultTelemetry,
        impactG: 0,
        tiltAngleDeg: 0,
        locationLabel: loc?.label ?? '',
        areaNote:
          loc?.accuracyM !== undefined
            ? `Real-time GPS accuracy ~${loc.accuracyM}m`
            : '',
      },
      plainRiskReason:
        'A Walk Me Home timer expired without a check-in. This is treated as a possible emergency, not a prank.',
      silentMode: latestRef.current.silentMode,
    });
  }, [beginLiveDetectionPipeline]);

  const stopWalkHome = useCallback(() => {
    walkHomeFiredRef.current = true;
    setWalkHomeDeadline(null);
    setWalkHomeRemaining(0);
  }, []);

  const startWalkHome = (seconds: number) => {
    if (latestRef.current.phaseState !== 'idle') {
      setStatusMessage('Finish the current alert before starting a Walk Me Home timer.');
      return;
    }
    walkHomeFiredRef.current = false;
    const deadline = Date.now() + seconds * 1000;
    setWalkHomeDeadline(deadline);
    setWalkHomeRemaining(seconds);
    const minutes = seconds >= 60 ? `${Math.round(seconds / 60)} min` : `${seconds}s`;
    setStatusMessage(
      `Walk Me Home armed for ${minutes}. Tap "I'm safe" before the timer ends or an SOS is sent automatically.`,
    );
  };

  const handleWalkHomeSafe = () => {
    stopWalkHome();
    setStatusMessage('Checked in safely - Walk Me Home timer cancelled.');
  };

  useEffect(() => {
    if (walkHomeDeadline === null) return;
    const tick = () => {
      const leftMs = walkHomeDeadline - Date.now();
      if (leftMs > 0) {
        setWalkHomeRemaining(Math.ceil(leftMs / 1000));
        return;
      }
      if (walkHomeFiredRef.current) return;
      walkHomeFiredRef.current = true;
      setWalkHomeDeadline(null);
      setWalkHomeRemaining(0);
      handleWalkHomeExpired();
    };
    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [walkHomeDeadline, handleWalkHomeExpired]);

  // ------------------------- Camera evidence -------------------------
  const handleEnableCamera = async () => {
    setCameraBusy(true);
    const ok = await prepareCamera();
    setCameraBusy(false);
    setCameraReady(ok);
    setStatusMessage(
      ok
        ? 'Camera evidence ready - the next SOS attaches a snapshot automatically.'
        : 'Camera blocked or unavailable. Alerts still send live GPS and voice.',
    );
  };

  // ------------------------- Guardian live link -------------------------
  const handleCreateGuardianLink = async () => {
    setGuardianBusy(true);
    try {
      const response = await fetch('/api/guardian/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profileName: activeProfile.displayName,
          location: liveLocation
            ? {
                lat: liveLocation.lat,
                lng: liveLocation.lng,
                accuracyM: liveLocation.accuracyM,
                label: liveLocation.label,
              }
            : null,
        }),
      });
      if (!response.ok) throw new Error('Guardian session failed');
      const data = (await response.json()) as { token: string; path: string };
      guardianTokenRef.current = data.token;
      const absolute = `${window.location.origin}${data.path}`;
      setGuardianUrl(absolute);
      try {
        await navigator.clipboard.writeText(absolute);
      } catch {
        // Clipboard can be blocked; the link is still shown in the field.
      }
      setStatusMessage(
        'Live guardian link created. Open it on any device to watch this location update.',
      );
    } catch {
      setStatusMessage(
        'Could not create the guardian link. Check the server and try again.',
      );
    } finally {
      setGuardianBusy(false);
    }
  };

  useEffect(() => {
    if (!guardianUrl) return;
    void pushGuardianUpdate();
    const timer = window.setInterval(() => {
      void pushGuardianUpdate();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [guardianUrl, pushGuardianUpdate]);

  const consumeMotionActionSlot = useCallback((): boolean => {
    const now = Date.now();
    if (now < prankCooldownUntilRef.current) {
      const leftSec = Math.ceil((prankCooldownUntilRef.current - now) / 1000);
      setStatusMessage(
        `Prank Guard cooldown: ${leftSec}s watch-only. Movement is ignored; tap "Send Real SOS Now" to send instantly.`,
      );
      return false;
    }
    if (latestRef.current.phaseState === 'checking') {
      // A second independent signal during the Silent Check escalates at once.
      escalatePendingCheckRef.current?.('second strong signal');
      return false;
    }
    if (latestRef.current.phaseState !== 'idle') {
      setStatusMessage('An alert is already in progress.');
      return false;
    }
    if (now < motionTriggerCooldownRef.current) return false;
    motionTriggerCooldownRef.current = now + 4000;
    // A real alert supersedes any Walk Me Home countdown.
    stopWalkHome();
    return true;
  }, [stopWalkHome]);

  const escalatePendingCheck = (reason: string) => {
    const payload = pendingCheckRef.current;
    pendingCheckRef.current = null;
    clearScheduledTimers();
    if (!payload) return;

    // Stop the voice clip now so the alert goes out immediately with the captured audio
    // instead of waiting for the 20s cap.
    scenarioRecorderRef.current?.stop();
    setRemainingSeconds(0);
    setCurrentStep(4);
    setPhaseState('alert_sent');
    setStatusMessage(
      `Silent check ended (${reason}) - sending live GPS and voice to contacts now.`,
    );
    void finalizeAlert(payload);
  };
  escalatePendingCheckRef.current = escalatePendingCheck;

  const beginAutoDetectionPipeline = (payload: {
    profileId: PersonProfileId;
    scenarioId: ScenarioId | 'custom_check' | 'live_sos';
    scenarioTitle: string;
    telemetry: SensorTelemetry;
    plainRiskReason: string;
    silentMode: boolean;
  }) => {
    const now = Date.now();

    if (now < prankCooldownUntilRef.current) {
      const leftSec = Math.ceil((prankCooldownUntilRef.current - now) / 1000);
      setStatusMessage(
        `Prank Guard: signal detected, but a false-alarm cooldown is active (${leftSec}s left). Still watching - the SOS button always sends.`,
      );
      return;
    }

    if (latestRef.current.phaseState === 'checking') {
      escalatePendingCheck('another strong signal');
      return;
    }
    if (latestRef.current.phaseState !== 'idle') return;

    clearScheduledTimers();

    if (latestRef.current.autoRecordAudio && !latestRef.current.draftAudioClip) {
      setIsRecordingNow(true);
      const recorder = startAudioCapture(VOICE_RECORDING_MAX_MS);
      scenarioRecorderRef.current = recorder;
      void recorder.promise.then((clip) => {
        setIsRecordingNow(false);
        if (clip) setDraftAudioClip(clip);
      });
    }
    pendingCheckRef.current = payload;
    setActiveScenarioId(payload.scenarioId);
    setCurrentStep(3);
    setPhaseState('checking');
    setRemainingSeconds(SILENT_CHECK_SECONDS);
    setStatusMessage(
      `Listening for your voice - say "help" or wait ${SILENT_CHECK_SECONDS}s. The alert auto-sends unless you press "I'm OK".`,
    );

    const deadline = now + SILENT_CHECK_SECONDS * 1000;
    silentCheckClockRef.current = window.setInterval(() => {
      const leftMs = deadline - Date.now();
      setRemainingSeconds(Math.max(0, Math.ceil(leftMs / 1000)));
      if (leftMs <= 0) {
        escalatePendingCheck('no response');
      }
    }, 250);
  };

  const startVoiceGuard = useCallback(() => {
    if (isSoundMonitorActive()) return;
    startLiveSoundMonitor(
      (pct) => {
        setLiveSensors((prev) => ({
          ...prev,
          ambientSoundPct: pct,
          lastSensorUpdate: new Date().toISOString(),
        }));
      },
      (active) => {
        setLiveSensors((prev) => ({ ...prev, micActive: active }));
        if (active) setMicNote('');
      },
      () => voiceDangerRef.current(),
      (reason) => setMicNote(reason),
    );
    startLiveVoiceKeywordMonitor((phrase) => voiceKeywordRef.current(phrase));
  }, []);

  // Voice guard starts on load, before any button press or motion permission.
  useEffect(() => {
    if (!autoRecordAudio) return;
    startVoiceGuard();
  }, [autoRecordAudio, startVoiceGuard]);

  // Any first gesture unlocks Web Audio so the emergency siren can play.
  useEffect(() => {
    const unlock = () => {
      unlockAlarmAudio();
      unlockRingtoneAudio();
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    window.addEventListener('touchstart', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      window.removeEventListener('touchstart', unlock);
    };
  }, []);

  const handleRequestMicrophone = async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setStatusMessage('Microphone is not supported by this browser.');
      return;
    }
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setStatusMessage('Microphone needs secure HTTPS. Reopen the app with https://, not http://.');
      return;
    }

    let permissionState = 'prompt';
    try {
      const permission = await navigator.permissions?.query({ name: 'microphone' });
      permissionState = permission?.state ?? permissionState;
    } catch {
      // Permissions API isn't available everywhere; getUserMedia can request.
    }

    if (permissionState === 'denied') {
      setStatusMessage(
        'Microphone blocked. Chrome Site info → Permissions → Microphone = Allow; Android Settings → Chrome → Microphone = Allow. Then reload.',
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      startVoiceGuard();
      setStatusMessage('Microphone ready. Auto Mic can capture voice on SOS/shake.');
    } catch {
      setStatusMessage(
        'Microphone permission blocked. Check Chrome Site info → Microphone = Allow + Android Mic permission + no other app using mic; then reload.',
      );
    }
  };

  const handleRequestLocation = async () => {
    clearScheduledTimers();

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatusMessage('Location is not supported by this browser.');
      return;
    }
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setStatusMessage('Location needs secure HTTPS. Reopen the app with https://, not http://.');
      return;
    }

    let permissionState = 'prompt';
    try {
      const permission = await navigator.permissions?.query({ name: 'geolocation' });
      permissionState = permission?.state ?? permissionState;
    } catch {
      // Some browsers don't expose Permissions API; getCurrentPosition can ask.
    }

    if (permissionState === 'denied') {
      setStatusMessage(
        'Location blocked. Chrome Site info → Permissions → Location = Allow; Android Settings → Chrome → Location = Allow + Precise. Then reload.',
      );
      return;
    }

    setStatusMessage('Requesting real-time location permission...');
    const realLocation = await captureLiveLocation(activeProfile.shortName);
    if (realLocation) {
      setLiveLocation(realLocation);
      setStatusMessage(
        `Live GPS ready${
          realLocation.accuracyM !== undefined ? ` (±${realLocation.accuracyM}m)` : ''
        }.`,
      );
    } else {
      setStatusMessage(
        'Location permission blocked or GPS unavailable. Check Chrome Site info → Location = Allow + Precise, Android Location ON, VPN off; then reload.',
      );
    }
  };

  const handleShareGpsToContact = async (targetContact?: EmergencyContact) => {
    clearScheduledTimers();
    stopScenarioRecorder();
    pendingCheckRef.current = null;

    setIsFetchingGps(true);
    const freshLoc =
      liveLocation?.source === 'live_gps'
        ? liveLocation
        : await captureLiveLocation(activeProfile.shortName);
    setIsFetchingGps(false);

    if (!freshLoc) {
      setStatusMessage(
        'Real-time location unavailable. Turn on phone GPS and allow Location permission, then try again.',
      );
      return;
    }

    setLiveLocation(freshLoc);

    const contactsToSend = targetContact ? [targetContact] : activeContacts;
    const contactLabel = targetContact
      ? targetContact.name
      : `${contactsToSend.length} contact(s)`;

    const onlineNow = latestRef.current.isConnected;
    const now = new Date().toISOString();
    const id = createAlertId();

    const record: SavedAlertRecord = {
      id,
      createdAt: now,
      deliveredAt: onlineNow ? now : undefined,
      profileId: activeProfile.id,
      profileName: activeProfile.displayName,
      emergencyContact: contactsToSend
        .map((c) =>
          [c.name, c.relation ? `(${c.relation})` : '', c.phone]
            .filter(Boolean)
            .join(' '),
        )
        .join(', '),
      contactsNotified: contactsToSend,
      liveLocation: freshLoc,
      audioClip: latestRef.current.draftAudioClip ?? undefined,
      helpfulNote: activeProfile.helpfulNote,
      scenarioId: 'live_sos',
      scenarioTitle: `Live GPS Shared with ${contactLabel}`,
      silentMode,
      telemetry: {
        ...activeProfile.defaultTelemetry,
        locationLabel: freshLoc.label,
        areaNote: freshLoc.statusNote ?? '',
      },
      plainRiskReason: `${activeProfile.shortName} shared live GPS location with ${contactLabel}.`,
      deliveryStatus: onlineNow ? 'DELIVERED' : 'SAVED_OFFLINE',
      hopIndex: onlineNow ? 3 : 0,
      hopPath: onlineNow
        ? ['Your Device', 'Peer-Node-A', 'Peer-Node-B', 'Rescue Desk']
        : ['Your Device'],
      isSummarizing: onlineNow,
    };

    const localSummary = buildLocalIncidentSummary(record, activeProfile);
    const initial: SavedAlertRecord = {
      ...record,
      summary: onlineNow ? undefined : localSummary,
    };

    setAlerts((prev) => [initial, ...prev]);
    setSelectedAlertId(id);
    setCurrentStep(4);
    setPhaseState('alert_sent');
    setStatusMessage(
      `Live GPS ready for ${contactLabel} — use SMS or WhatsApp on the right to send directly to their phone.`,
    );

    meshRef.current?.send({ type: 'alert:upsert', payload: initial });

    const finalSummary = await generateIncidentSummary(
      initial,
      activeProfile,
      undefined,
      { isOnline: onlineNow },
    );

    const completed: SavedAlertRecord = {
      ...initial,
      summary: finalSummary,
      isSummarizing: false,
    };

    setAlerts((prev) => prev.map((a) => (a.id === id ? completed : a)));
    meshRef.current?.send({ type: 'alert:upsert', payload: completed });
    if (onlineNow) {
      if (latestRef.current.currentUser?.emailVerified) {
        saveAlertToCloud(latestRef.current.currentUser.uid, completed).catch((err) =>
          console.warn('Cloud GPS alert sync deferred:', err),
        );
      }
    }
  };

  shareGpsActionRef.current = () => {
    void handleShareGpsToContact();
  };

  const handleShakeDetected = (event: ShakeEvent) => {
    console.info(
      `SEDS shake: intensity=${event.intensity} score=${event.score} peaks=${event.motionPeaks} accel=${event.peakAccelerationG}G gyro=${event.peakRotationDegPerSec}deg/s`,
    );
    setLiveSensors((prev) => ({
      ...prev,
      lastShakeIntensity: event.intensity,
      lastShakeScore: event.score,
      lastSensorUpdate: new Date().toISOString(),
    }));

    const action = shakeSettingsRef.current.actions[event.intensity];
    if (action === 'ignore') return;

    if (action === 'status') {
      if (latestRef.current.phaseState === 'idle') {
        setStatusMessage(
          `${event.intensity.charAt(0).toUpperCase()}${event.intensity.slice(1)} shake detected — monitoring only, no alert sent.`,
        );
      }
      return;
    }

    if (!consumeMotionActionSlot()) return;

    if (action === 'share_gps') {
      setStatusMessage(
        `${event.intensity.toUpperCase()} shake detected - sharing live GPS with contacts...`,
      );
      shareGpsActionRef.current();
      return;
    }

    const prof = latestRef.current.activeProfile;
    beginAutoDetectionPipeline({
      profileId: prof.id,
      scenarioId: 'live_sos',
      scenarioTitle: `Shake Detected - ${event.intensity.toUpperCase()} Motion`,
      telemetry: {
        ...prof.defaultTelemetry,
        impactG: Number(Math.max(event.peakImpactG, 3.2).toFixed(2)),
        tiltAngleDeg: event.tiltDeg ?? prof.defaultTelemetry.tiltAngleDeg,
      },
      plainRiskReason: `Device motion sensors confirmed a ${event.intensity} shake (${event.peakAccelerationG.toFixed(2)}G linear, ${event.peakRotationDegPerSec}°/s rotation).`,
      silentMode: latestRef.current.silentMode,
    });
  };

  const handleVoiceDangerDetected = () => {
    // Loudness alone should not instantly escalate a just-started shake check
    // (the phone shake itself can be noisy). Keywords/timeout still escalate.
    if (latestRef.current.phaseState === 'checking') return;
    if (latestRef.current.phaseState !== 'idle') return;
    const now = Date.now();
    if (now < motionTriggerCooldownRef.current) return;
    if (now < prankCooldownUntilRef.current) return;
    motionTriggerCooldownRef.current = now + 4000;

    const prof = latestRef.current.activeProfile;
    // Use the 20s check (same as shake) so background/handling noise doesn't
    // fire an instant siren. If this is a real scream, loudness/keywords will
    // escalate during the check; otherwise the user can cancel.
    setStatusMessage('Loud distress sound detected - checking before sending...');
    beginAutoDetectionPipeline({
      profileId: prof.id,
      scenarioId: 'live_sos',
      scenarioTitle: 'Scream / Loud Distress Detected',
      telemetry: {
        ...prof.defaultTelemetry,
        impactG: liveSensors.liveImpactG ?? 0,
        tiltAngleDeg: liveSensors.liveTiltDeg ?? 0,
        locationLabel: liveLocation?.label ?? '',
        areaNote:
          liveLocation?.accuracyM !== undefined
            ? `Real-time GPS accuracy ~${liveLocation.accuracyM}m`
            : '',
      },
      plainRiskReason:
        'Real-time microphone detected sustained loud or screaming voice; no button press was required.',
      silentMode: latestRef.current.silentMode,
    });
  };

  voiceDangerRef.current = handleVoiceDangerDetected;

  const handleVoiceKeywordDetected = (phrase: string) => {
    if (latestRef.current.phaseState === 'checking') {
      // Real spoken distress words during the countdown escalate at once.
      setStatusMessage(`Voice phrase "${phrase}" detected - sending alert now.`);
      escalatePendingCheckRef.current?.('voice distress phrase');
      return;
    }
    if (latestRef.current.phaseState !== 'idle') return;
    if (!consumeMotionActionSlot()) return;

    const prof = latestRef.current.activeProfile;
    setStatusMessage(
      `Voice phrase "${phrase}" detected - sending alert now...`,
    );
    beginLiveDetectionPipeline({
      profileId: prof.id,
      scenarioId: 'live_sos',
      scenarioTitle: `Voice Distress Phrase - ${phrase}`,
      telemetry: {
        ...prof.defaultTelemetry,
        impactG: liveSensors.liveImpactG ?? 0,
        tiltAngleDeg: liveSensors.liveTiltDeg ?? 0,
        locationLabel: liveLocation?.label ?? '',
      },
      plainRiskReason: `Real-time microphone recognised the emergency phrase "${phrase}". No button press was required.`,
      silentMode: latestRef.current.silentMode,
    });
  };
  voiceKeywordRef.current = handleVoiceKeywordDetected;

  const startLiveGuard = async ({ userGesture }: { userGesture: boolean }) => {
    if (guardStartingRef.current) return;
    if (liveSensors.isArmed) return;

    if (!userGesture && requiresMotionPermission()) {
      setStatusMessage(
        'Tap anywhere once to allow motion sensors and enable automatic shake protection.',
      );
      return;
    }

    guardStartingRef.current = true;
    try {
      const permission = await requestMotionPermission();
      const settings = shakeSettingsRef.current;
      const profile = latestRef.current.activeProfile;

      const cleanups: Array<() => void> = [];
      setLiveSensors({
        ...DEFAULT_SENSOR_FEED,
        isArmed: true,
        gpsActive: true,
        shakeEnabled: settings.enabled,
        shakePermission: permission.status,
        motionSupported: permission.granted,
        motionFallbackNote: permission.granted ? undefined : permission.reason,
      });
      setStatusMessage(
        permission.granted
          ? `Live Guard protecting ${profile.shortName} in real time.`
          : `Live Guard protecting ${profile.shortName}. ${permission.reason ?? ''}`.trim(),
      );

      const stopGps = watchLiveLocation(
        profile.shortName,
        (loc) => {
          setLiveLocation(loc);
          setLiveSensors((prev) => ({
            ...prev,
            gpsActive: true,
            lastSensorUpdate: new Date().toISOString(),
          }));
        },
        () => {
          setLiveSensors((prev) => ({ ...prev, gpsActive: false }));
        },
      );
      cleanups.push(stopGps);

      const stopSound = startLiveSoundMonitor(
        (pct) => {
          setLiveSensors((prev) => ({
            ...prev,
            ambientSoundPct: pct,
            lastSensorUpdate: new Date().toISOString(),
          }));
        },
        (active) => {
          setLiveSensors((prev) => ({ ...prev, micActive: active }));
        },
        handleVoiceDangerDetected,
      );
      cleanups.push(stopSound);

      if (permission.granted) {
        const stopMotion = startLiveMotionMonitor({
          onMotion: (impactG) => {
            setLiveSensors((prev) => ({
              ...prev,
              liveImpactG: impactG,
              lastSensorUpdate: new Date().toISOString(),
            }));
            if (impactG >= 3.2 && consumeMotionActionSlot()) {
              const prof = latestRef.current.activeProfile;
              beginAutoDetectionPipeline({
                profileId: prof.id,
                scenarioId: 'live_sos',
                scenarioTitle: 'Sudden Movement / Impact Detected',
                telemetry: {
                  ...prof.defaultTelemetry,
                  impactG,
                },
                plainRiskReason: `Real-time motion sensor detected a sudden ${impactG.toFixed(1)}G impact.`,
                silentMode: latestRef.current.silentMode,
              });
            }
          },
          onShakeSample: (sample) => {
            setLiveSensors((prev) => ({
              ...prev,
              liveRotationDegPerSec: sample.rotationDegPerSec,
            }));
          },
          onOrientation: (tiltDeg) => {
            setLiveSensors((prev) => ({ ...prev, liveTiltDeg: tiltDeg }));
          },
          onSupportChange: (supported) => {
            setLiveSensors((prev) => ({
              ...prev,
              motionSupported: supported,
              motionFallbackNote: supported
                ? undefined
                : 'Motion sensors did not report any samples.',
            }));
          },
          onShake: handleShakeDetected,
          onUnavailable: (reason) => {
            setLiveSensors((prev) => ({
              ...prev,
              motionSupported: false,
              motionFallbackNote: reason,
            }));
            if (latestRef.current.phaseState === 'idle') {
              setStatusMessage(`Shake detection unavailable — ${reason}`);
            }
          },
          settings: () => shakeSettingsRef.current,
        });
        cleanups.push(stopMotion);
      }

      guardCleanupRef.current = cleanups;
    } finally {
      guardStartingRef.current = false;
    }
  };


  const handleTriggerRealSosNow = () => {
    clearScheduledTimers();
    stopScenarioRecorder();
    pendingCheckRef.current = null;

    if (autoRecordAudio && !draftAudioClip) {
      setIsRecordingNow(true);
      scenarioRecorderRef.current = startAudioCapture(VOICE_RECORDING_MAX_MS);
    }

    setActiveScenarioId('live_sos');
    setCurrentStep(3);
    setPhaseState('checking');
    setStatusMessage(
      silentMode
        ? `Sending silent real-time SOS with live GPS & audio for ${activeProfile.shortName}...`
        : `Sending real-time SOS with live GPS & audio for ${activeProfile.shortName}...`,
    );

    const sosTelemetry: SensorTelemetry = {
      ...activeProfile.defaultTelemetry,
      impactG: liveSensors.liveImpactG ?? 0,
      tiltAngleDeg: liveSensors.liveTiltDeg ?? 0,
      locationLabel: liveLocation?.label ?? '',
      areaNote:
        liveLocation?.accuracyM !== undefined
          ? `Real-time GPS accuracy ±${liveLocation.accuracyM}m`
          : '',
    };

    const t = window.setTimeout(() => {
      scenarioRecorderRef.current?.stop();
      void finalizeAlert({
        profileId: activeProfile.id,
        scenarioId: 'live_sos',
        scenarioTitle: silentMode ? 'Live Silent SOS' : 'Live SOS Alert',
        telemetry: sosTelemetry,
        plainRiskReason: silentMode
          ? `${activeProfile.shortName} triggered an immediate Silent SOS with live GPS and audio.`
          : `${activeProfile.shortName} triggered an immediate SOS alert with live GPS and audio.`,
        silentMode,
      });
    }, 3000);

    timersRef.current = [t];
  };

  const handleSelectProfile = (profileId: PersonProfileId) => {
    clearScheduledTimers();
    stopScenarioRecorder();
    silenceAlarm();
    pendingCheckRef.current = null;
    setSelectedProfileId(profileId);
    const next = resolveProfileFromList(profiles, profileId);
    setSilentMode(next.defaultSilentMode);
    setActiveScenarioId(null);
    setCurrentStep(1);
    setPhaseState('idle');
    setStatusMessage(`Protecting ${next.displayName}.`);
  };

  const handleSelectScenario = (scenario: RealLifeScenario) => {
    clearScheduledTimers();
    stopScenarioRecorder();
    const targetProfile = resolveProfileFromList(profiles, scenario.targetProfileId);
    const nextSilent =
      scenario.forceSilentMode !== undefined
        ? scenario.forceSilentMode
        : latestRef.current.silentMode;

    setSelectedProfileId(targetProfile.id);
    setActiveScenarioId(scenario.id);
    if (scenario.forceSilentMode !== undefined) {
      setSilentMode(scenario.forceSilentMode);
    }

    if (scenario.isFalseAlarm) {
      setCurrentStep(2);
      setPhaseState('checking');
      setStatusMessage('Checking if normal movement continues...');
      const t = window.setTimeout(() => {
        setPhaseState('false_alarm_cleared');
        setFalseAlarmClearedCount((c) => c + 1);
        setStatusMessage('Just a harmless bump — no alert sent.');
      }, 1000);
      timersRef.current = [t];
      return;
    }

    if (latestRef.current.autoRecordAudio && !latestRef.current.draftAudioClip) {
      setIsRecordingNow(true);
      scenarioRecorderRef.current = startAudioCapture(VOICE_RECORDING_MAX_MS);
    }

    setCurrentStep(4);
    setPhaseState('alert_sent');
    setStatusMessage(
      nextSilent
        ? `Danger detected for ${targetProfile.shortName} — automatically sending silent GPS & audio...`
        : `Danger detected for ${targetProfile.shortName} — automatically sending live GPS & audio...`,
    );

    void finalizeAlert({
      profileId: targetProfile.id,
      scenarioId: scenario.id,
      scenarioTitle: scenario.title,
      telemetry: scenario.telemetry,
      plainRiskReason: scenario.plainRiskReason,
      silentMode: nextSilent,
    });
  };

  const handleImOkayCancel = () => {
    if (!pendingCheckRef.current) return;
    if (latestRef.current.phaseState !== 'checking') return;

    clearScheduledTimers();
    stopScenarioRecorder();
    pendingCheckRef.current = null;
    silenceAlarm();
    prankCooldownUntilRef.current = Date.now() + PRANK_COOLDOWN_MS;
    motionTriggerCooldownRef.current = Math.max(
      motionTriggerCooldownRef.current,
      prankCooldownUntilRef.current,
    );
    setRemainingSeconds(0);
    setPhaseState('false_alarm_cleared');
    setFalseAlarmClearedCount((c) => c + 1);
    setCurrentStep(2);
    setStatusMessage(
      'False alarm cancelled by deliberate hold - no alert sent. Prank Guard is watch-only for 60s; the SOS button still sends instantly.',
    );
  };

  const handleSendHelpNow = () => {
    if (pendingCheckRef.current) {
      escalatePendingCheck('user pressed Send help now');
      return;
    }
    handleTriggerRealSosNow();
  };

  const handleToggleInternet = (connected: boolean) => {
    setIsConnected(connected);

    if (connected) {
      const waitingAlerts = alerts.filter((a) => a.deliveryStatus !== 'DELIVERED');
      if (waitingAlerts.length === 0) return;

      setAlerts((prev) =>
        prev.map((a) =>
          a.deliveryStatus !== 'DELIVERED'
            ? { ...markAlertDelivered(a), isSummarizing: true }
            : a,
        ),
      );

      waitingAlerts.forEach(async (item) => {
        const delivered = markAlertDelivered(item);
        const profile = resolveProfileFromList(profiles, delivered.profileId);
        const summary = await generateIncidentSummary(delivered, profile, undefined, {
          isOnline: true,
        });
        const syncedAlert: SavedAlertRecord = {
          ...delivered,
          summary,
          isSummarizing: false,
        };
        setAlerts((prev) =>
          prev.map((entry) => (entry.id === delivered.id ? syncedAlert : entry)),
        );
        meshRef.current?.send({ type: 'alert:upsert', payload: syncedAlert });
        if (latestRef.current.currentUser?.emailVerified) {
          saveAlertToCloud(latestRef.current.currentUser.uid, syncedAlert).catch(
            (err) => console.warn('Cloud offline alert sync deferred:', err),
          );
        }

        const emailResult = await sendSosEmailAlert(syncedAlert);
        if (
          (emailResult.status === 'failed' ||
            emailResult.status === 'not_configured') &&
          syncedAlert.contactsNotified.some((c) => Boolean(c.email?.trim()))
        ) {
          console.warn('Automatic SOS email deferred/failed:', emailResult.message);
        }
      });
    }
  };

  const handlePassToNextNode = (id: string) => {
    setAlerts((prev) =>
      prev.map((a) => {
        if (a.id !== id) return a;
        const next = stepAlertRelay(a, isConnected);
        meshRef.current?.send({ type: 'alert:upsert', payload: next });
        return next;
      }),
    );
  };

  const handlePassAllOffline = () => {
    setAlerts((prev) =>
      prev.map((a) => {
        if (a.deliveryStatus === 'DELIVERED') return a;
        const next = stepAlertRelay(a, isConnected);
        meshRef.current?.send({ type: 'alert:upsert', payload: next });
        return next;
      }),
    );
  };

  const handleAutoReplayP2P = () => {
    clearReplayTimers();
    setIsAutoReplaying(true);

    const stepTick = () => {
      setAlerts((prev) =>
        prev.map((a) => {
          if (a.deliveryStatus === 'DELIVERED') return a;
          const next = stepAlertRelay(a, latestRef.current.isConnected);
          meshRef.current?.send({ type: 'alert:upsert', payload: next });
          return next;
        }),
      );
    };

    stepTick();
    const r1 = window.setTimeout(stepTick, 600);
    const r2 = window.setTimeout(stepTick, 1200);
    const r3 = window.setTimeout(() => {
      setIsAutoReplaying(false);
    }, 1500);

    replayTimersRef.current = [r1, r2, r3];
  };

  const handleRefreshSummary = async (alertId: string) => {
    const target = alerts.find((a) => a.id === alertId);
    if (!target) return;

    setAlerts((prev) =>
      prev.map((a) => (a.id === alertId ? { ...a, isSummarizing: true } : a)),
    );

    const profile = resolveProfileFromList(profiles, target.profileId);
    const summary = await generateIncidentSummary(target, profile, undefined, {
      isOnline: isConnected,
    });

    const refreshed: SavedAlertRecord = {
      ...target,
      summary,
      isSummarizing: false,
    };

    setAlerts((prev) =>
      prev.map((a) => (a.id === alertId ? refreshed : a)),
    );
    meshRef.current?.send({ type: 'alert:upsert', payload: refreshed });
    if (isConnected) {
      if (currentUser?.emailVerified) {
        saveAlertToCloud(currentUser.uid, refreshed).catch((err) =>
          console.warn('Cloud summary refresh deferred:', err),
        );
      }
    }
  };

  const handleResetDemo = () => {
    clearScheduledTimers();
    clearReplayTimers();
    stopScenarioRecorder();
    silenceAlarm();
    stopWalkHome();
    setFakeCallOpen(false);
    setGuardianUrl(null);
    guardianTokenRef.current = null;
    pendingCheckRef.current = null;
    prankCooldownUntilRef.current = 0;
    motionTriggerCooldownRef.current = 0;
    setRemainingSeconds(0);
    setAlerts([]);
    setSelectedAlertId(null);
    clearAlertsFromStorage();
    setDraftAudioClip(null);
    setActiveScenarioId(null);
    setCurrentStep(1);
    setPhaseState('idle');
    setFalseAlarmClearedCount(0);
    setStatusMessage('Start Live Guard or send a real-time SOS.');
    meshRef.current?.send({ type: 'alerts:reset' });
    if (isConnected) {
      if (currentUser?.emailVerified) {
        clearAlertsInCloud(currentUser.uid).catch((err) =>
          console.warn('Cloud alert reset deferred:', err),
        );
      }
    }
  };

  const latestAlert = alerts[0] ?? null;
  const hasWaitingOffline = alerts.some((a) => a.deliveryStatus !== 'DELIVERED');

  let bannerTitle = liveSensors.isArmed ? 'Live Guard Active' : 'All Safe & Quiet';
  let bannerTone: 'safe' | 'checking' | 'silent' | 'offline' | 'delivered' = 'safe';

  if (phaseState === 'checking') {
    bannerTitle = 'Checking Possible Accident...';
    bannerTone = 'checking';
  } else if (
    (phaseState === 'alert_sent' && silentMode) ||
    (latestAlert?.silentMode && alerts.length > 0 && phaseState !== 'false_alarm_cleared')
  ) {
    bannerTitle = hasWaitingOffline
      ? 'Silent Alert Active (Discreet) · Saved Offline'
      : 'Silent Alert Active (Discreet)';
    bannerTone = 'silent';
  } else if (hasWaitingOffline) {
    bannerTitle = 'Saved Offline — Will Send When Connected';
    bannerTone = 'offline';
  } else if (phaseState === 'alert_sent' && latestAlert) {
    bannerTitle = 'Delivered to Responders';
    bannerTone = 'delivered';
  }



  return (
    <div className="min-h-screen bg-[linear-gradient(165deg,#0b3b3a_0%,#0f5f5a_14%,#2f8f86_32%,#8fd8ce_52%,#d9f2ec_72%,#f0f8f6_100%)] text-slate-900">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-0"
        style={{
          background:
            'radial-gradient(ellipse 60% 40% at 12% 0%, rgba(15,118,110, 0.55) 0%, rgba(15,118,110, 0) 68%), radial-gradient(ellipse 45% 35% at 88% 6%, rgba(20,184,166, 0.45) 0%, rgba(20,184,166, 0) 68%), radial-gradient(ellipse 40% 30% at 50% 100%, rgba(244, 63, 94, 0.14) 0%, rgba(14, 116, 144, 0) 75%)',
        }}
      />

      <div className="relative z-10 min-h-screen md:flex">
        {/* Sidebar */}
        <aside className="md:w-64 md:shrink-0 bg-[#062f2f]/95 backdrop-blur-2xl border-b md:border-b-0 md:border-r border-white/10 text-white md:sticky md:top-0 md:h-screen">
          <div className="px-4 py-4 flex items-center justify-between gap-3 border-b border-white/10">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white p-1 flex items-center justify-center shrink-0 shadow-[0_0_0_1px_rgba(103,232,249,0.35),0_10px_24px_-8px_rgba(20,184,166,0.75)]">
                <img
                  src="/assets/aistudio/WhatsApp_Image_2026-12-09_at_3.11.18_PM_b60b2e40.jpeg"
                  alt="SEDS Logo"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="min-w-0">
                <div className="text-lg font-bold tracking-wider leading-none">
                  <span className="text-white">SE</span><span className="text-teal-200">DS</span>
                </div>
                <div className="text-[10px] text-teal-100/70 mt-1">Silent Emergency Detection</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg bg-white/10 border border-white/15 text-white cursor-pointer"
              aria-label="Open menu"
              aria-expanded={menuOpen}
            >
              {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>

          <div className={`${menuOpen ? 'block' : 'hidden'} md:block px-3 py-3`}>
            <div className="px-2 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-teal-100/50">Workspace</div>
            <nav className="space-y-1" aria-label="Main navigation">
              {([
                { id: 'protect' as const, label: 'Protect', desc: 'SOS & live guard', icon: Shield },
                { id: 'people' as const, label: 'People', desc: 'Contacts & setup', icon: Users },
                { id: 'alerts' as const, label: 'Alerts', desc: 'Evidence & messages', icon: Bell },
              ]).map((item) => {
                const Icon = item.icon;
                const active = view === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => { setView(item.id); setMenuOpen(false); }}
                    className={`w-full flex items-center gap-3 px-3 py-3 rounded-xl text-left transition-colors cursor-pointer ${active ? 'bg-teal-400/18 border border-teal-300/25 text-white' : 'text-slate-200/85 hover:bg-white/8 hover:text-white border border-transparent'}`}
                  >
                    <span className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${active ? 'bg-teal-400/20 text-teal-100' : 'bg-white/8 text-slate-300'}`}>
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold">{item.label}</span>
                      <span className="block text-[11px] text-slate-300/70">{item.desc}</span>
                    </span>
                    {item.id === 'alerts' && alerts.length > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/90 text-white">{alerts.length}</span>
                    )}
                    {active && <span className="w-1.5 h-1.5 rounded-full bg-teal-300" aria-hidden="true" />}
                  </button>
                );
              })}

              <a
                href="/dashboard"
                target="_blank"
                rel="noopener noreferrer"
                className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-left transition-colors text-slate-200/85 hover:bg-white/8 hover:text-white border border-transparent"
              >
                <span className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 bg-white/8 text-slate-300">
                  <LayoutDashboard className="w-4 h-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">Dashboard</span>
                  <span className="block text-[11px] text-slate-300/70">Responder view</span>
                </span>
              </a>
            </nav>

            <div className="mt-4 mx-1 rounded-xl bg-white/6 border border-white/10 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-teal-100/55">Protected person</div>
              <div className="mt-1 text-sm font-semibold text-white truncate">{activeProfile.displayName}</div>
              <div className="mt-1 text-[11px] text-slate-300/75">{activeContacts.length} contact(s) · {isConnected ? 'Internet on' : 'Offline mesh'}</div>
              <button
                type="button"
                onClick={() => { setView('people'); setMenuOpen(false); }}
                className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-teal-200 hover:text-white cursor-pointer"
              >
                Manage people <ChevronDown className="w-3 h-3 -rotate-90" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 px-1 space-y-2">
              {currentUser?.emailVerified && (
                <div className="text-[11px] text-teal-100/70 truncate">Cloud: {currentUser.displayName || currentUser.email}</div>
              )}
              <button
                type="button"
                onClick={handleResetDemo}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white/85 border border-white/70 rounded-lg hover:bg-white transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Reset Alerts
              </button>
            </div>
          </div>
        </aside>

        {/* Main */}
        <div className="flex-1 min-w-0">
          <header className="sticky top-0 z-20 bg-[#0a3f3d]/70 backdrop-blur-xl border-b border-white/10">
            <div className="px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-teal-100/60">SEDS workspace</div>
                <h1 className="text-lg sm:text-xl font-bold text-white">
                  {view === 'protect' ? 'Protection' : view === 'people' ? 'People & Setup' : 'Alerts & Evidence'}
                </h1>
              </div>
              <div className="flex items-center gap-2">
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${isConnected ? 'bg-emerald-400/15 text-emerald-50 border-emerald-300/25' : 'bg-amber-400/15 text-amber-50 border-amber-300/25'}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${isConnected ? 'bg-emerald-300' : 'bg-amber-300'}`} />
                  {isConnected ? 'Online' : 'Offline mesh'}
                </span>
              </div>
            </div>
          </header>

          <main id="top" className="px-4 sm:px-6 py-5 max-w-[1400px]">
            <div className="mb-4 flex items-center justify-end">
              <button
                type="button"
                onClick={() => setShowStatusBar((v) => !v)}
                className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg bg-white/75 border border-white/70 text-slate-800 hover:border-teal-400 cursor-pointer"
                aria-expanded={showStatusBar}
              >
                {showStatusBar ? 'Hide system status' : 'Show system status'}
                <span className={`transition-transform ${showStatusBar ? 'rotate-180' : ''}`}>▾</span>
              </button>
            </div>
            {showStatusBar && (
              <div className="mb-4">
                <CapabilityBar
                  liveSensors={liveSensors}
                  liveLocation={liveLocation}
                  isFetchingGps={isFetchingGps}
                  isConnected={isConnected}
                  connectedDevices={connectedDevices}
                  onRequestMicrophone={() => void handleRequestMicrophone()}
                  onRequestLocation={() => void handleRequestLocation()}
                  cameraReady={cameraReady}
                  cameraBusy={cameraBusy}
                  onEnableCamera={() => void handleEnableCamera()}
                  guardianUrl={guardianUrl}
                  guardianBusy={guardianBusy}
                  onCreateGuardianLink={() => void handleCreateGuardianLink()}
                  walkHomeActive={walkHomeDeadline !== null}
                  walkHomeRemaining={walkHomeRemaining}
                  onStartWalkHome={startWalkHome}
                  onFakeCall={() => setFakeCallOpen(true)}
                  alarmRinging={alarmRinging}
                />
              </div>
            )}


            {view === 'protect' && (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                <div className="xl:col-span-7">
                  <CenterActionStage
                    activeProfile={activeProfile}
                    bannerTitle={bannerTitle}
                    bannerTone={bannerTone}
                    liveSensors={liveSensors}
                    liveLocation={liveLocation}
                    onTriggerRealSosNow={handleTriggerRealSosNow}
                    activeScenarioId={activeScenarioId}
                    onSelectScenario={handleSelectScenario}
                    shakeSettings={shakeSettings}
                    onChangeShakeSettings={setShakeSettings}
                    currentStep={currentStep}
                    phaseState={phaseState}
                    statusMessage={statusMessage}
                    silentMode={silentMode}
                    isConnected={isConnected}
                    remainingSeconds={remainingSeconds}
                    isPrankGuardCheck={pendingCheckRef.current !== null}
                    micNote={micNote}
                    falseAlarmClearedCount={falseAlarmClearedCount}
                    onImOkayCancel={handleImOkayCancel}
                    onSendHelpNow={handleSendHelpNow}
                  />
                </div>
                <div className="xl:col-span-5 space-y-4">
                  <SafetyToolsPanel
                    walkHomeActive={walkHomeDeadline !== null}
                    walkHomeRemaining={walkHomeRemaining}
                    onStartWalkHome={startWalkHome}
                    onWalkHomeSafe={handleWalkHomeSafe}
                    onFakeCall={() => setFakeCallOpen(true)}
                    cameraReady={cameraReady}
                    cameraBusy={cameraBusy}
                    onEnableCamera={() => void handleEnableCamera()}
                    guardianUrl={guardianUrl}
                    guardianBusy={guardianBusy}
                    onCreateGuardianLink={() => void handleCreateGuardianLink()}
                  />
                  <div className="glass-panel rounded-2xl border border-white/60 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold text-slate-800">Protecting</p>
                        <p className="text-sm font-bold text-slate-900">{activeProfile.displayName}</p>
                        <p className="text-[11px] text-slate-600 mt-0.5">
                          {activeContacts.length} contact(s) · {isConnected ? 'Internet on' : 'Offline mesh'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setView('people')}
                        className="px-3 py-2 text-xs font-semibold rounded-lg bg-white/75 border border-white/70 text-slate-800 hover:border-teal-400 cursor-pointer"
                      >
                        Manage people
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {view === 'people' && (
              <div className="max-w-3xl">
                <LeftControlRail
                  profiles={profiles}
                  selectedProfileId={activeProfile.id}
                  onSelectProfile={handleSelectProfile}
                  onAddProfile={handleAddProfile}
                  onDeleteProfile={handleDeleteProfile}
                  activeProfile={activeProfile}
                  contactsByProfile={contactsByProfile}
                  contacts={activeContacts}
                  onAddContact={handleAddContact}
                  onRemoveContact={handleRemoveContact}
                  isConnected={isConnected}
                  onToggleInternet={handleToggleInternet}
                  silentMode={silentMode}
                  onToggleSilentMode={() => setSilentMode((prev) => !prev)}
                  liveLocation={liveLocation}
                  isFetchingGps={isFetchingGps}
                  onRequestLocation={() => void handleRequestLocation()}
                  onRequestMicrophone={() => void handleRequestMicrophone()}
                  onRefreshGps={() => void handleShareGpsToContact()}
                  onShareGpsToContact={(contact) => void handleShareGpsToContact(contact)}
                  autoRecordAudio={autoRecordAudio}
                  onToggleAutoRecordAudio={setAutoRecordAudio}
                  isRecordingNow={isRecordingNow}
                  draftAudioClip={draftAudioClip}
                />
              </div>
            )}

            {view === 'alerts' && (
              <div className="max-w-4xl">
                <RightOutputFeed
                  profiles={profiles}
                  alerts={alerts}
                  selectedAlertId={selectedAlertId}
                  onSelectAlert={setSelectedAlertId}
                  isConnected={isConnected}
                  wsSynced={wsSynced}
                  connectedDevices={connectedDevices}
                  isAutoReplaying={isAutoReplaying}
                  onPassToNextNode={handlePassToNextNode}
                  onPassAllOffline={handlePassAllOffline}
                  onAutoReplayP2P={handleAutoReplayP2P}
                  onRefreshSummary={handleRefreshSummary}
                />
              </div>
            )}
          </main>
        </div>
      </div>

{phaseState === 'checking' && pendingCheckRef.current !== null && (
        <div className="fixed inset-x-0 bottom-4 z-50 flex justify-center px-4 pointer-events-none">
          <div className="pointer-events-auto w-full max-w-md rounded-2xl glass-panel border border-amber-300/70 p-4">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-100">
                <ShieldAlert className="h-5 w-5 text-red-600" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900">
                  Listening for your voice - SOS in {remainingSeconds}s
                </p>
                <p className="mt-0.5 text-xs leading-snug text-slate-600">
                  Mic is recording now. Say &quot;help&quot; or scream and the alert
                  sends instantly. Stay silent and GPS + voice auto-send to
                  contacts and 112 (demo). The alarm rings when the alert fires.
                </p>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full bg-red-500 transition-[width] duration-200"
                    style={{
                      width: `${(remainingSeconds / SILENT_CHECK_SECONDS) * 100}%`,
                    }}
                  />
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <HoldToCancelButton onCancel={handleImOkayCancel} />
                  <button
                    type="button"
                    onClick={handleSendHelpNow}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 cursor-pointer"
                  >
                    Send now
                  </button>
                  <a
                    href="tel:112"
                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white/75 border border-white/70 rounded-lg hover:bg-slate-50"
                  >
                    Call 112
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {alarmRinging && !(phaseState === 'checking' && pendingCheckRef.current !== null) && (
        <div className="fixed inset-x-0 bottom-4 z-50 flex justify-center px-4 pointer-events-none">
          <button
            type="button"
            onClick={handleAlarmStopTap}
            className="pointer-events-auto inline-flex items-center gap-2 rounded-full bg-red-600 px-5 py-3 text-sm font-semibold text-white shadow-[0_18px_40px_-12px_rgba(185,28,28,0.7)] animate-pulse"
          >
            <BellRing className="h-4 w-4" aria-hidden="true" />
            Alarm ringing - tap to turn off
          </button>
        </div>
      )}

      <FakeCallOverlay
        open={fakeCallOpen}
        callerName="Mom"
        onClose={() => setFakeCallOpen(false)}
      />
    </div>
  );
}




