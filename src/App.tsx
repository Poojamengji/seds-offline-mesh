import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { LogIn, LogOut, RotateCcw } from 'lucide-react';
import { CenterActionStage } from './components/CenterActionStage';
import { AddPersonInput, LeftControlRail } from './components/LeftControlRail';
import { LoginView } from './components/LoginView';
import { RightOutputFeed } from './components/RightOutputFeed';
import {
  createCustomPersonProfile,
  evaluatePlainRisk,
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
  LiveLocation,
  LiveSensorFeed,
  PersonProfile,
  PersonProfileId,
  RealLifeScenario,
  SafetyStep,
  SavedAlertRecord,
  ScenarioId,
  SensorTelemetry,
} from './types/seds';
import {
  ActiveAudioRecorder,
  captureLiveLocation,
  startAudioCapture,
  startLiveMotionMonitor,
  startLiveSoundMonitor,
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

function createAlertId(): string {
  return `ALERT-${Math.floor(1000 + Math.random() * 9000)}-${Date.now().toString(36).slice(-4)}`;
}

const DEFAULT_SENSOR_FEED: LiveSensorFeed = {
  isArmed: false,
  gpsActive: false,
  micActive: false,
  motionSupported: false,
  ambientSoundPct: 0,
  liveImpactG: null,
  liveTiltDeg: null,
  lastSensorUpdate: null,
};

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [localGuestMode, setLocalGuestMode] = useState(false);

  const [profiles, setProfiles] = useState<PersonProfile[]>(() =>
    loadProtectedProfiles(),
  );
  const [selectedProfileId, setSelectedProfileId] = useState<PersonProfileId>(
    () => loadProtectedProfiles()[0]?.id ?? 'mom_commuter',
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

  const [autoRecordAudio, setAutoRecordAudio] = useState<boolean>(true);
  const [isRecordingNow, setIsRecordingNow] = useState<boolean>(false);
  const [draftAudioClip, setDraftAudioClip] = useState<AudioClip | null>(null);
  const manualRecorderRef = useRef<ActiveAudioRecorder | null>(null);
  const scenarioRecorderRef = useRef<ActiveAudioRecorder | null>(null);

  const [alerts, setAlerts] = useState<SavedAlertRecord[]>(() => loadSavedAlerts());
  const [selectedAlertId, setSelectedAlertId] = useState<string | null>(
    () => loadSavedAlerts()[0]?.id ?? null,
  );

  const [telemetry, setTelemetry] = useState<SensorTelemetry>(
    () => resolveProfileFromList(loadProtectedProfiles(), 'mom_commuter').defaultTelemetry,
  );
  const [activeScenarioId, setActiveScenarioId] = useState<
    ScenarioId | 'custom_check' | 'live_sos' | null
  >(null);

  const [currentStep, setCurrentStep] = useState<SafetyStep>(1);
  const [phaseState, setPhaseState] = useState<
    'idle' | 'checking' | 'false_alarm_cleared' | 'alert_sent'
  >('idle');
  const [statusMessage, setStatusMessage] = useState<string>(
    'Start Live Guard, send a real SOS, or test any situation below.',
  );
  const [remainingSeconds, setRemainingSeconds] = useState<number>(2);
  const [falseAlarmClearedCount, setFalseAlarmClearedCount] = useState<number>(0);
  const [isAutoReplaying, setIsAutoReplaying] = useState<boolean>(false);

  const timersRef = useRef<number[]>([]);
  const replayTimersRef = useRef<number[]>([]);
  const guardCleanupRef = useRef<Array<() => void>>([]);

  const clearScheduledTimers = useCallback(() => {
    timersRef.current.forEach((t) => window.clearTimeout(t));
    timersRef.current = [];
  }, []);

  const clearReplayTimers = useCallback(() => {
    replayTimersRef.current.forEach((t) => window.clearTimeout(t));
    replayTimersRef.current = [];
    setIsAutoReplaying(false);
  }, []);

  const stopLiveGuardSensors = useCallback(() => {
    guardCleanupRef.current.forEach((fn) => fn());
    guardCleanupRef.current = [];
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

  // Firebase Auth Readiness Gate + Initial Cloud Profile Load
  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      setAuthReady(true);

      if (user) {
        setLocalGuestMode(false);
        if (user.emailVerified) {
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
      }
    });

    return unsubscribeAuth;
  }, []);

  // Firestore Live Alerts Subscription (gated on authReady + verified currentUser)
  useEffect(() => {
    if (!authReady || !currentUser?.uid || !currentUser.emailVerified) return;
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
  }, [authReady, currentUser?.uid]);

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

    if (isConnected) {
      client.connect();
    }

    return () => {
      client.disconnect();
      meshRef.current = null;
    };
    // Connect/disconnect handled below when isConnected toggles
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!meshRef.current) return;
    if (isConnected) {
      meshRef.current.connect();
    } else {
      meshRef.current.disconnect();
    }
  }, [isConnected]);


  const handleStartManualRecord = () => {
    if (isRecordingNow) return;
    setIsRecordingNow(true);
    const recorder = startAudioCapture(5000);
    manualRecorderRef.current = recorder;
    void recorder.promise.then((clip) => {
      setIsRecordingNow(false);
      manualRecorderRef.current = null;
      if (clip) {
        setDraftAudioClip(clip);
      }
    });
  };

  const handleStopManualRecord = () => {
    manualRecorderRef.current?.stop();
  };

  const handleAddProfile = (input: AddPersonInput) => {
    const coords =
      liveLocation?.source === 'live_gps'
        ? { lat: liveLocation.lat, lng: liveLocation.lng }
        : activeProfile.defaultCoordinates;
    const newProfile = createCustomPersonProfile({
      ...input,
      coordinates: coords,
    });
    setProfiles((prev) => [...prev, newProfile]);
    setContactsByProfile((prev) => ({
      ...prev,
      [newProfile.id]: newProfile.defaultContacts,
    }));
    setSelectedProfileId(newProfile.id);
    setTelemetry(newProfile.defaultTelemetry);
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
      setTelemetry(remaining[0].defaultTelemetry);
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
        scenarioRecorderRef.current.stop();
        const recorded = await scenarioRecorderRef.current.promise;
        scenarioRecorderRef.current = null;
        setIsRecordingNow(false);
        if (recorded) {
          capturedAudio = recorded;
        }
      }

      const resolvedLocation =
        latestRef.current.liveLocation?.source === 'live_gps'
          ? {
              ...latestRef.current.liveLocation,
              label:
                params.scenarioId === 'live_sos'
                  ? `${profile.shortName}'s Live GPS Spot`
                  : params.telemetry.locationLabel,
            }
          : await captureLiveLocation(
              params.telemetry.locationLabel,
              profile.defaultCoordinates,
            );
      setLiveLocation(resolvedLocation);

      const primaryContactSummary =
        contacts.length > 0
          ? contacts.map((c) => `${c.name} (${c.relation}) · ${c.phone}`).join(', ')
          : profile.emergencyContact;

      const draftAlert: SavedAlertRecord = {
        id,
        createdAt: now,
        deliveredAt: onlineNow ? now : undefined,
        profileId: profile.id,
        profileName: profile.displayName,
        emergencyContact: primaryContactSummary,
        contactsNotified: contacts,
        liveLocation: resolvedLocation,
        audioClip: capturedAudio,
        helpfulNote: profile.helpfulNote,
        scenarioId: params.scenarioId,
        scenarioTitle: params.scenarioTitle,
        silentMode: params.silentMode,
        telemetry: params.telemetry,
        plainRiskReason: params.plainRiskReason,
        deliveryStatus: onlineNow ? 'DELIVERED' : 'SAVED_OFFLINE',
        hopIndex: onlineNow ? 3 : 0,
        hopPath: onlineNow
          ? ['Your Device', 'Peer-Node-A', 'Peer-Node-B', 'Rescue Desk']
          : ['Your Device'],
        isSummarizing: onlineNow,
      };

      const localSummary = buildLocalIncidentSummary(draftAlert, profile);
      const initialRecord: SavedAlertRecord = {
        ...draftAlert,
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

      if (onlineNow) {
        meshRef.current?.send({ type: 'alert:upsert', payload: initialRecord });
      }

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

      if (onlineNow) {
        meshRef.current?.send({ type: 'alert:upsert', payload: completedRecord });
        if (latestRef.current.currentUser?.emailVerified) {
          saveAlertToCloud(latestRef.current.currentUser.uid, completedRecord).catch(
            (err) => console.warn('Cloud alert sync deferred:', err),
          );
        }
      }
    },
    [],
  );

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
      stopScenarioRecorder();

      if (latestRef.current.autoRecordAudio && !latestRef.current.draftAudioClip) {
        setIsRecordingNow(true);
        scenarioRecorderRef.current = startAudioCapture(3500);
      }

      pendingCheckRef.current = payload;
      setActiveScenarioId(payload.scenarioId);
      setCurrentStep(3);
      setRemainingSeconds(2);
      setPhaseState('checking');
      setStatusMessage(
        payload.silentMode
          ? 'Silent verification + capturing live GPS & voice audio...'
          : 'Waiting briefly + capturing live GPS & voice audio...',
      );

      const t1 = window.setTimeout(() => setRemainingSeconds(1), 900);
      const t2 = window.setTimeout(() => {
        if (pendingCheckRef.current) {
          const item = pendingCheckRef.current;
          pendingCheckRef.current = null;
          void finalizeAlert(item);
        }
      }, 1800);
      timersRef.current = [t1, t2];
    },
    [clearScheduledTimers, finalizeAlert],
  );

  const handleToggleLiveGuard = () => {
    if (liveSensors.isArmed) {
      stopLiveGuardSensors();
      setStatusMessage('Real-time Live Guard paused.');
      return;
    }

    const cleanups: Array<() => void> = [];
    setLiveSensors({
      ...DEFAULT_SENSOR_FEED,
      isArmed: true,
      gpsActive: true,
    });
    setStatusMessage(`Live Guard protecting ${activeProfile.shortName} in real time.`);

    const stopGps = watchLiveLocation(
      activeProfile.defaultTelemetry.locationLabel,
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
    );
    cleanups.push(stopSound);

    const stopMotion = startLiveMotionMonitor({
      onMotion: (impactG) => {
        setLiveSensors((prev) => ({
          ...prev,
          liveImpactG: impactG,
          lastSensorUpdate: new Date().toISOString(),
        }));
        if (impactG >= 3.2 && latestRef.current.phaseState === 'idle') {
          const prof = latestRef.current.activeProfile;
          beginLiveDetectionPipeline({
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
      onOrientation: (tiltDeg) => {
        setLiveSensors((prev) => ({ ...prev, liveTiltDeg: tiltDeg }));
      },
      onSupportChange: (supported) => {
        setLiveSensors((prev) => ({ ...prev, motionSupported: supported }));
      },
    });
    cleanups.push(stopMotion);

    guardCleanupRef.current = cleanups;
  };

  const handleShareGpsToContact = async (targetContact?: EmergencyContact) => {
    clearScheduledTimers();
    stopScenarioRecorder();
    pendingCheckRef.current = null;

    setIsFetchingGps(true);
    const freshLoc = await captureLiveLocation(
      activeProfile.defaultTelemetry.locationLabel,
      activeProfile.defaultCoordinates,
    );
    setLiveLocation(freshLoc);
    setIsFetchingGps(false);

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
        .map((c) => `${c.name} (${c.relation}) · ${c.phone}`)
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
        areaNote: freshLoc.statusNote ?? activeProfile.defaultTelemetry.areaNote,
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

    if (onlineNow) {
      meshRef.current?.send({ type: 'alert:upsert', payload: initial });
    }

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
    if (onlineNow) {
      meshRef.current?.send({ type: 'alert:upsert', payload: completed });
      if (latestRef.current.currentUser?.emailVerified) {
        saveAlertToCloud(latestRef.current.currentUser.uid, completed).catch((err) =>
          console.warn('Cloud GPS alert sync deferred:', err),
        );
      }
    }
  };

  const handleTriggerRealSosNow = () => {
    clearScheduledTimers();
    stopScenarioRecorder();
    pendingCheckRef.current = null;

    if (autoRecordAudio && !draftAudioClip) {
      setIsRecordingNow(true);
      scenarioRecorderRef.current = startAudioCapture(3200);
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
      impactG: liveSensors.liveImpactG ?? 3.6,
      tiltAngleDeg: liveSensors.liveTiltDeg ?? 45,
      locationLabel:
        liveLocation?.source === 'live_gps'
          ? `Live GPS (${liveLocation.lat.toFixed(4)}, ${liveLocation.lng.toFixed(4)})`
          : activeProfile.defaultTelemetry.locationLabel,
      areaNote:
        liveLocation?.accuracyM !== undefined
          ? `Real-time browser GPS fix (±${liveLocation.accuracyM}m)`
          : activeProfile.defaultTelemetry.areaNote,
    };

    const t = window.setTimeout(() => {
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
    }, 1100);

    timersRef.current = [t];
  };

  const handleSelectProfile = (profileId: PersonProfileId) => {
    clearScheduledTimers();
    stopScenarioRecorder();
    pendingCheckRef.current = null;
    setSelectedProfileId(profileId);
    const next = resolveProfileFromList(profiles, profileId);
    setTelemetry(next.defaultTelemetry);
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
    setTelemetry(scenario.telemetry);
    setActiveScenarioId(scenario.id);
    if (scenario.forceSilentMode !== undefined) {
      setSilentMode(scenario.forceSilentMode);
    }

    setCurrentStep(1);
    setPhaseState('checking');
    setStatusMessage(`Sensing activity for ${targetProfile.shortName}...`);

    const t1 = window.setTimeout(() => {
      setCurrentStep(2);
      setStatusMessage(
        scenario.isFalseAlarm
          ? 'Checking if normal movement continues...'
          : scenario.plainRiskReason,
      );
    }, 500);

    if (scenario.isFalseAlarm) {
      const t2 = window.setTimeout(() => {
        setPhaseState('false_alarm_cleared');
        setFalseAlarmClearedCount((c) => c + 1);
        setStatusMessage('Just a harmless bump — no alert sent.');
      }, 1250);
      timersRef.current = [t1, t2];
      return;
    }

    if (latestRef.current.autoRecordAudio && !latestRef.current.draftAudioClip) {
      setIsRecordingNow(true);
      scenarioRecorderRef.current = startAudioCapture(3500);
    }

    const pendingPayload = {
      profileId: targetProfile.id,
      scenarioId: scenario.id,
      scenarioTitle: scenario.title,
      telemetry: scenario.telemetry,
      plainRiskReason: scenario.plainRiskReason,
      silentMode: nextSilent,
    };
    pendingCheckRef.current = pendingPayload;

    const t2 = window.setTimeout(() => {
      setCurrentStep(3);
      setRemainingSeconds(2);
      setStatusMessage(
        nextSilent
          ? 'Discreet silent check + capturing location & audio...'
          : 'Waiting briefly + capturing location & audio...',
      );
    }, 1050);

    const t3 = window.setTimeout(() => setRemainingSeconds(1), 1850);
    const t4 = window.setTimeout(() => {
      if (pendingCheckRef.current) {
        const payload = pendingCheckRef.current;
        pendingCheckRef.current = null;
        void finalizeAlert(payload);
      }
    }, 2650);

    timersRef.current = [t1, t2, t3, t4];
  };

  const handleRunCustomSignal = () => {
    clearScheduledTimers();
    stopScenarioRecorder();
    const risk = evaluatePlainRisk(telemetry);
    setActiveScenarioId('custom_check');
    setCurrentStep(1);
    setPhaseState('checking');
    setStatusMessage(`Checking custom signal for ${activeProfile.shortName}...`);

    const t1 = window.setTimeout(() => {
      setCurrentStep(2);
      setStatusMessage(risk.reason);
    }, 500);

    if (risk.isLikelyHarmless) {
      const t2 = window.setTimeout(() => {
        setPhaseState('false_alarm_cleared');
        setFalseAlarmClearedCount((c) => c + 1);
        setStatusMessage('Harmless bump — no alert sent.');
      }, 1250);
      timersRef.current = [t1, t2];
      return;
    }

    if (latestRef.current.autoRecordAudio && !latestRef.current.draftAudioClip) {
      setIsRecordingNow(true);
      scenarioRecorderRef.current = startAudioCapture(3500);
    }

    const payload = {
      profileId: activeProfile.id,
      scenarioId: 'custom_check' as const,
      scenarioTitle: 'Custom Safety Check',
      telemetry,
      plainRiskReason: risk.reason,
      silentMode,
    };
    pendingCheckRef.current = payload;

    const t2 = window.setTimeout(() => {
      setCurrentStep(3);
      setRemainingSeconds(2);
    }, 1050);
    const t3 = window.setTimeout(() => setRemainingSeconds(1), 1850);
    const t4 = window.setTimeout(() => {
      if (pendingCheckRef.current) {
        const item = pendingCheckRef.current;
        pendingCheckRef.current = null;
        void finalizeAlert(item);
      }
    }, 2650);

    timersRef.current = [t1, t2, t3, t4];
  };

  const handleImOkayCancel = () => {
    clearScheduledTimers();
    stopScenarioRecorder();
    pendingCheckRef.current = null;
    setPhaseState('false_alarm_cleared');
    setFalseAlarmClearedCount((c) => c + 1);
    setStatusMessage('Cancelled — no alert sent.');
  };

  const handleSendHelpNow = () => {
    clearScheduledTimers();
    if (pendingCheckRef.current) {
      const payload = pendingCheckRef.current;
      pendingCheckRef.current = null;
      void finalizeAlert(payload);
    }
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
      });
    }
  };

  const handlePassToNextNode = (id: string) => {
    setAlerts((prev) =>
      prev.map((a) => {
        if (a.id !== id) return a;
        const next = stepAlertRelay(a, isConnected);
        if (isConnected) {
          meshRef.current?.send({ type: 'alert:upsert', payload: next });
        }
        return next;
      }),
    );
  };

  const handlePassAllOffline = () => {
    setAlerts((prev) =>
      prev.map((a) =>
        a.deliveryStatus !== 'DELIVERED' ? stepAlertRelay(a, isConnected) : a,
      ),
    );
  };

  const handleAutoReplayP2P = () => {
    clearReplayTimers();
    setIsAutoReplaying(true);

    const stepTick = () => {
      setAlerts((prev) =>
        prev.map((a) =>
          a.deliveryStatus !== 'DELIVERED'
            ? stepAlertRelay(a, latestRef.current.isConnected)
            : a,
        ),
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
    if (isConnected) {
      meshRef.current?.send({ type: 'alert:upsert', payload: refreshed });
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
    pendingCheckRef.current = null;
    setAlerts([]);
    setSelectedAlertId(null);
    clearAlertsFromStorage();
    setDraftAudioClip(null);
    setActiveScenarioId(null);
    setTelemetry(activeProfile.defaultTelemetry);
    setCurrentStep(1);
    setPhaseState('idle');
    setFalseAlarmClearedCount(0);
    setStatusMessage('Start Live Guard, send a real SOS, or test any situation below.');
    if (isConnected) {
      meshRef.current?.send({ type: 'alerts:reset' });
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

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#0A1322] flex items-center justify-center p-6">
        <div className="bg-[#111D30] border border-slate-800 rounded-2xl px-6 py-5 flex items-center gap-3.5 shadow-xl">
          <div className="w-8 h-8 rounded-lg bg-white p-1 flex items-center justify-center shrink-0">
            <img
              src="/assets/aistudio/WhatsApp_Image_2026-12-09_at_3.11.18_PM_b60b2e40.jpeg"
              alt="SEDS Logo"
              className="w-full h-full object-contain"
            />
          </div>
          <span className="text-sm font-medium text-slate-200">
            Checking your safety console session...
          </span>
        </div>
      </div>
    );
  }

  if (!currentUser && !localGuestMode) {
    return (
      <LoginView
        silentMode={silentMode}
        onToggleSilentMode={() => setSilentMode((prev) => !prev)}
        onContinueOffline={() => setLocalGuestMode(true)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#0A1322] text-slate-100 flex flex-col relative">
      {/* Subtle Top Atmospheric Ambient Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-80 opacity-60"
        style={{
          background:
            'radial-gradient(ellipse 75% 80% at 50% 0%, rgba(29, 98, 155, 0.22) 0%, rgba(10, 19, 34, 0) 100%)',
        }}
      />

      {/* Clean 3-Zone Top Bar */}
      <header className="bg-[#0D1729]/90 backdrop-blur-md border-b border-slate-800/90 sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-15 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="inline-flex items-center gap-2.5 text-lg font-bold tracking-wider whitespace-nowrap shrink-0"
          >
            <div className="w-8 h-8 rounded-lg bg-white p-0.5 flex items-center justify-center shrink-0 shadow-xs">
              <img
                src="/assets/aistudio/WhatsApp_Image_2026-12-09_at_3.11.18_PM_b60b2e40.jpeg"
                alt="SEDS Logo"
                className="w-full h-full object-contain"
              />
            </div>
            <span>
              <span className="text-white">SE</span>
              <span className="text-[#38BDF8]">DS</span>
            </span>
          </a>

          <nav
            aria-label="Workspace sections"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-400"
          >
            <a
              href="#setup"
              className="hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              People &amp; Setup
            </a>
            <a
              href="#scenarios"
              className="hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Live Protection
            </a>
            <a
              href="#alert-cards"
              className="hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Alert Message
            </a>
            <a
              href="#offline-safety"
              className="hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Real-Time Mesh
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            {currentUser ? (
              <div className="flex items-center gap-2.5">
                <span className="hidden sm:inline text-xs font-medium text-slate-300 max-w-[160px] truncate">
                  {currentUser.displayName || currentUser.email}
                </span>
                <button
                  type="button"
                  onClick={() => void signOut(auth)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-200 bg-slate-900/80 border border-slate-700 rounded-lg hover:bg-slate-800 hover:border-slate-600 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  Sign Out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setLocalGuestMode(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-gradient-to-r from-[#2563EB] to-[#06B6D4] rounded-lg hover:opacity-95 transition-opacity whitespace-nowrap cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                Sign In
              </button>
            )}

            <button
              type="button"
              onClick={handleResetDemo}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-200 bg-slate-900/80 border border-slate-700 rounded-lg hover:bg-slate-800 hover:border-slate-600 transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              Reset Alerts
            </button>
          </div>
        </div>
      </header>

      <main
        id="top"
        className="relative z-10 flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Obsidian Control Rail */}
          <div className="lg:col-span-3">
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
              onRefreshGps={() => void handleShareGpsToContact()}
              onShareGpsToContact={(contact) => void handleShareGpsToContact(contact)}
              autoRecordAudio={autoRecordAudio}
              onToggleAutoRecordAudio={setAutoRecordAudio}
              isRecordingNow={isRecordingNow}
              onStartManualRecord={handleStartManualRecord}
              onStopManualRecord={handleStopManualRecord}
              draftAudioClip={draftAudioClip}
            />
          </div>

          {/* Center Real-Time Guard + Situations + 4-Step Pipeline */}
          <div className="lg:col-span-5">
            <CenterActionStage
              activeProfile={activeProfile}
              bannerTitle={bannerTitle}
              bannerTone={bannerTone}
              liveSensors={liveSensors}
              liveLocation={liveLocation}
              onToggleLiveGuard={handleToggleLiveGuard}
              onTriggerRealSosNow={handleTriggerRealSosNow}
              activeScenarioId={activeScenarioId}
              onSelectScenario={handleSelectScenario}
              telemetry={telemetry}
              onChangeTelemetry={setTelemetry}
              onRunCustomSignal={handleRunCustomSignal}
              currentStep={currentStep}
              phaseState={phaseState}
              statusMessage={statusMessage}
              silentMode={silentMode}
              isConnected={isConnected}
              remainingSeconds={remainingSeconds}
              falseAlarmClearedCount={falseAlarmClearedCount}
              onImOkayCancel={handleImOkayCancel}
              onSendHelpNow={handleSendHelpNow}
            />
          </div>

          {/* Right Live Alert Message & Real-Time/Offline Mesh */}
          <div className="lg:col-span-4">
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
        </div>
      </main>
    </div>
  );
}
