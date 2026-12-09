import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { AlertSummaryCards } from './components/AlertSummaryCards';
import { ContactsAndLivePanel } from './components/ContactsAndLivePanel';
import { OfflineSafetyNet } from './components/OfflineSafetyNet';
import { SafeImage } from './components/SafeImage';
import { ScenarioPicker } from './components/ScenarioPicker';
import { StepGuide } from './components/StepGuide';
import {
  evaluatePlainRisk,
  PERSON_PROFILE_LIST,
  PERSON_PROFILES,
} from './data/beneficiaryProfiles';
import {
  buildLocalIncidentSummary,
  generateIncidentSummary,
} from './services/incidentSummary';
import {
  AudioClip,
  EmergencyContact,
  LiveLocation,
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
} from './utils/liveCapture';
import {
  clearAlertsFromStorage,
  ContactsByProfile,
  INTERNET_STATE_STORAGE_KEY,
  loadBooleanPref,
  loadContactsByProfile,
  loadSavedAlerts,
  markAlertDelivered,
  saveAlertsToStorage,
  saveBooleanPref,
  saveContactsByProfile,
  SILENT_MODE_STORAGE_KEY,
  stepAlertRelay,
} from './utils/meshStorage';

const HERO_IMAGE_URL = '/src/assets/images/hero_seds_safety_1796807471730.jpg';

function createAlertId(): string {
  return `ALERT-${Math.floor(1000 + Math.random() * 9000)}`;
}

export default function App() {
  const [selectedProfileId, setSelectedProfileId] =
    useState<PersonProfileId>('mom_commuter');
  const activeProfile = PERSON_PROFILES[selectedProfileId];

  const [contactsByProfile, setContactsByProfile] = useState<ContactsByProfile>(() =>
    loadContactsByProfile(),
  );
  const activeContacts = contactsByProfile[selectedProfileId];

  const [isConnected, setIsConnected] = useState<boolean>(() =>
    loadBooleanPref(INTERNET_STATE_STORAGE_KEY, true),
  );
  const [silentMode, setSilentMode] = useState<boolean>(() =>
    loadBooleanPref(SILENT_MODE_STORAGE_KEY, true),
  );

  const [liveLocation, setLiveLocation] = useState<LiveLocation | null>(null);
  const [isFetchingGps, setIsFetchingGps] = useState<boolean>(false);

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
    () => PERSON_PROFILES.mom_commuter.defaultTelemetry,
  );
  const [activeScenarioId, setActiveScenarioId] = useState<
    ScenarioId | 'custom_check' | null
  >(null);

  const [currentStep, setCurrentStep] = useState<SafetyStep>(1);
  const [phaseState, setPhaseState] = useState<
    'idle' | 'checking' | 'false_alarm_cleared' | 'alert_sent'
  >('idle');
  const [statusMessage, setStatusMessage] = useState<string>(
    'Click any situation below to test SEDS.',
  );
  const [remainingSeconds, setRemainingSeconds] = useState<number>(2);
  const [falseAlarmClearedCount, setFalseAlarmClearedCount] = useState<number>(0);

  const timersRef = useRef<number[]>([]);

  const clearScheduledTimers = useCallback(() => {
    timersRef.current.forEach((t) => window.clearTimeout(t));
    timersRef.current = [];
  }, []);

  useEffect(() => clearScheduledTimers, [clearScheduledTimers]);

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
    isConnected,
    silentMode,
    contactsByProfile,
    liveLocation,
    draftAudioClip,
    autoRecordAudio,
  });
  latestRef.current = {
    isConnected,
    silentMode,
    contactsByProfile,
    liveLocation,
    draftAudioClip,
    autoRecordAudio,
  };

  const handleRefreshGps = useCallback(async () => {
    setIsFetchingGps(true);
    const loc = await captureLiveLocation(
      activeProfile.defaultTelemetry.locationLabel,
      activeProfile.defaultCoordinates,
    );
    setLiveLocation(loc);
    setIsFetchingGps(false);
  }, [activeProfile]);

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

  const handleAddContact = (contact: Omit<EmergencyContact, 'id'>) => {
    const newContact: EmergencyContact = {
      ...contact,
      id: `contact-${Date.now()}`,
    };
    setContactsByProfile((prev) => ({
      ...prev,
      [selectedProfileId]: [...prev[selectedProfileId], newContact],
    }));
  };

  const handleRemoveContact = (contactId: string) => {
    setContactsByProfile((prev) => ({
      ...prev,
      [selectedProfileId]: prev[selectedProfileId].filter((c) => c.id !== contactId),
    }));
  };

  const finalizeAlert = useCallback(
    async (params: {
      profileId: PersonProfileId;
      scenarioId: ScenarioId | 'custom_check';
      scenarioTitle: string;
      telemetry: SensorTelemetry;
      plainRiskReason: string;
      silentMode: boolean;
    }) => {
      const profile = PERSON_PROFILES[params.profileId];
      const onlineNow = latestRef.current.isConnected;
      const contacts = latestRef.current.contactsByProfile[params.profileId];
      const now = new Date().toISOString();
      const id = createAlertId();

      // Stop any running scenario audio capture and wait briefly for its clip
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

      // Grab real-time GPS (or reuse cached live GPS / fallback coordinates)
      const resolvedLocation =
        latestRef.current.liveLocation?.source === 'live_gps'
          ? {
              ...latestRef.current.liveLocation,
              label: params.telemetry.locationLabel,
            }
          : await captureLiveLocation(
              params.telemetry.locationLabel,
              profile.defaultCoordinates,
            );
      setLiveLocation(resolvedLocation);

      const primaryContactSummary = contacts
        .map((c) => `${c.name} (${c.relation}) · ${c.phone}`)
        .join(', ');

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
        hopIndex: onlineNow ? 2 : 0,
        hopPath: onlineNow
          ? ['Your Device', 'Nearby Node', 'Rescue Desk']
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

      const finalSummary = await generateIncidentSummary(
        initialRecord,
        profile,
        undefined,
        { isOnline: onlineNow },
      );

      setAlerts((prev) =>
        prev.map((item) =>
          item.id === id
            ? { ...item, summary: finalSummary, isSummarizing: false }
            : item,
        ),
      );
    },
    [],
  );

  const pendingCheckRef = useRef<{
    profileId: PersonProfileId;
    scenarioId: ScenarioId | 'custom_check';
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

  const handleSelectProfile = (profileId: PersonProfileId) => {
    clearScheduledTimers();
    stopScenarioRecorder();
    pendingCheckRef.current = null;
    setSelectedProfileId(profileId);
    const next = PERSON_PROFILES[profileId];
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
    const targetProfile = PERSON_PROFILES[scenario.targetProfileId];
    const nextSilent =
      scenario.forceSilentMode !== undefined
        ? scenario.forceSilentMode
        : latestRef.current.silentMode;

    setSelectedProfileId(scenario.targetProfileId);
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

    // Start short live audio recording if enabled and no manual clip already attached
    if (latestRef.current.autoRecordAudio && !latestRef.current.draftAudioClip) {
      setIsRecordingNow(true);
      scenarioRecorderRef.current = startAudioCapture(3500);
    }

    const pendingPayload = {
      profileId: scenario.targetProfileId,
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
      profileId: selectedProfileId,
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
        const profile = PERSON_PROFILES[delivered.profileId];
        const summary = await generateIncidentSummary(delivered, profile, undefined, {
          isOnline: true,
        });
        setAlerts((prev) =>
          prev.map((entry) =>
            entry.id === delivered.id
              ? { ...entry, summary, isSummarizing: false }
              : entry,
          ),
        );
      });
    }
  };

  const handlePassToNextNode = (id: string) => {
    setAlerts((prev) =>
      prev.map((a) => (a.id === id ? stepAlertRelay(a, isConnected) : a)),
    );
  };

  const handlePassAllOffline = () => {
    setAlerts((prev) =>
      prev.map((a) =>
        a.deliveryStatus !== 'DELIVERED' ? stepAlertRelay(a, isConnected) : a,
      ),
    );
  };

  const handleRefreshSummary = async (alertId: string) => {
    const target = alerts.find((a) => a.id === alertId);
    if (!target) return;

    setAlerts((prev) =>
      prev.map((a) => (a.id === alertId ? { ...a, isSummarizing: true } : a)),
    );

    const profile = PERSON_PROFILES[target.profileId];
    const summary = await generateIncidentSummary(target, profile, undefined, {
      isOnline: isConnected,
    });

    setAlerts((prev) =>
      prev.map((a) =>
        a.id === alertId ? { ...a, summary, isSummarizing: false } : a,
      ),
    );
  };

  const handleResetDemo = () => {
    clearScheduledTimers();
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
    setStatusMessage('Click any situation below to test SEDS.');
  };

  const latestAlert = alerts[0] ?? null;
  const hasWaitingOffline = alerts.some((a) => a.deliveryStatus !== 'DELIVERED');

  let bannerTitle = 'All Safe & Quiet';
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
    <div className="min-h-screen bg-[#F4F7FA] text-slate-900 flex flex-col">
      {/* Clean 3-Zone Top Bar */}
      <header className="bg-white/95 backdrop-blur-sm border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1220px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            SEDS
          </a>

          <nav
            aria-label="Sections"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
          >
            <a
              href="#contacts"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Contacts &amp; GPS
            </a>
            <a
              href="#scenarios"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Try Situations
            </a>
            <a
              href="#offline-safety"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Offline Mesh
            </a>
            <a
              href="#alert-cards"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Alert Card
            </a>
          </nav>

          <button
            type="button"
            onClick={handleResetDemo}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset Demo
          </button>
        </div>
      </header>

      <main
        id="top"
        className="flex-1 max-w-[1220px] w-full mx-auto px-4 sm:px-6 py-5 space-y-5"
      >
        {/* Punchy Hero Split: Status + People + Controls | Visual Card */}
        <section
          aria-label="Safety status and quick controls"
          className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch"
        >
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-4 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight text-balance">
                  Silent Emergency Detection System
                </h1>
                <p className="text-sm text-slate-500 mt-0.5">
                  Detects real emergencies, shares live GPS &amp; audio, and works offline.
                </p>
              </div>

              <div
                aria-live="polite"
                className={`px-3.5 py-2 rounded-lg border flex items-center gap-2 text-sm font-semibold ${
                  bannerTone === 'safe'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : bannerTone === 'checking'
                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                      : bannerTone === 'silent'
                        ? 'bg-blue-50 border-blue-200 text-blue-900'
                        : bannerTone === 'offline'
                          ? 'bg-amber-50 border-amber-200 text-amber-900'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}
              >
                {bannerTone === 'safe' ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                ) : bannerTone === 'silent' ? (
                  <EyeOff className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
                ) : bannerTone === 'delivered' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                ) : (
                  <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                )}
                <span>{bannerTitle}</span>
              </div>
            </div>

            {/* 3 Protected People Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {PERSON_PROFILE_LIST.map((profile) => {
                const isSelected = profile.id === selectedProfileId;
                return (
                  <button
                    key={profile.id}
                    type="button"
                    onClick={() => handleSelectProfile(profile.id)}
                    aria-pressed={isSelected}
                    className={`text-left p-3 rounded-lg border transition-all flex items-center gap-3 cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50/50 border-blue-600 ring-1 ring-blue-600'
                        : 'bg-slate-50/60 border-slate-200 hover:bg-white hover:border-slate-300'
                    }`}
                  >
                    <SafeImage
                      src={profile.avatarUrl}
                      alt={profile.displayName}
                      fallbackLabel={profile.shortName}
                      className="w-11 h-11 rounded-lg object-cover shrink-0 border border-slate-200"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {profile.displayName}
                      </div>
                      <div className="text-xs text-slate-500 truncate mt-0.5">
                        {contactsByProfile[profile.id].length} contact(s)
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Internet + Silent Mode Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                <span className="text-xs font-semibold text-slate-800">
                  Internet
                </span>
                <div
                  role="group"
                  aria-label="Internet switch"
                  className="inline-flex p-0.5 bg-white rounded-md border border-slate-200"
                >
                  <button
                    type="button"
                    onClick={() => handleToggleInternet(true)}
                    aria-pressed={isConnected}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded transition-colors cursor-pointer ${
                      isConnected
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Wifi className="w-3.5 h-3.5" aria-hidden="true" />
                    Connected
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleInternet(false)}
                    aria-pressed={!isConnected}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded transition-colors cursor-pointer ${
                      !isConnected
                        ? 'bg-amber-600 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
                    Offline
                  </button>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={silentMode}
                onClick={() => setSilentMode((prev) => !prev)}
                className={`p-3 rounded-lg border flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                  silentMode
                    ? 'bg-blue-600 text-white border-blue-600 hover:bg-blue-700'
                    : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold flex items-center gap-1.5">
                    {silentMode ? (
                      <EyeOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>Silent Mode (No Sound or Flash)</span>
                  </div>
                  <div
                    className={`text-[11px] truncate mt-0.5 ${
                      silentMode ? 'text-blue-100' : 'text-slate-500'
                    }`}
                  >
                    Keeps alerts quiet and discreet so you don&apos;t draw attention
                  </div>
                </div>
                <span className="text-xs font-bold shrink-0">
                  {silentMode ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>
          </div>

          {/* Right Visual Card */}
          <div className="lg:col-span-4 relative rounded-xl overflow-hidden border border-slate-200 min-h-[220px] bg-slate-900 shadow-xs">
            <SafeImage
              src={HERO_IMAGE_URL}
              alt="Smartwatch and smartphone resting peacefully on a sunlit wooden table"
              fallbackLabel="SEDS Quiet Protection"
              className="w-full h-full lg:h-full object-cover"
            />
            <div
              className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-900/25 to-transparent"
              aria-hidden="true"
            />
            <div className="absolute inset-x-0 bottom-0 p-4 text-white flex items-center gap-3">
              <SafeImage
                src={activeProfile.avatarUrl}
                alt={activeProfile.displayName}
                fallbackLabel={activeProfile.shortName}
                className="w-11 h-11 rounded-lg object-cover border border-white/40 shrink-0"
              />
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">
                  {activeProfile.displayName}
                </div>
                <div className="text-xs text-slate-200 truncate">
                  Notifying: {activeContacts.map((c) => c.name).join(', ')}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Emergency Contacts + Live GPS & Audio Recording */}
        <ContactsAndLivePanel
          personName={activeProfile.shortName}
          contacts={activeContacts}
          onAddContact={handleAddContact}
          onRemoveContact={handleRemoveContact}
          liveLocation={liveLocation}
          isFetchingGps={isFetchingGps}
          onRefreshGps={() => void handleRefreshGps()}
          autoRecordAudio={autoRecordAudio}
          onToggleAutoRecordAudio={setAutoRecordAudio}
          isRecordingNow={isRecordingNow}
          onStartManualRecord={handleStartManualRecord}
          onStopManualRecord={handleStopManualRecord}
          draftAudioClip={draftAudioClip}
        />

        {/* 5 Friendly 1-Click Situations */}
        <ScenarioPicker
          activeScenarioId={activeScenarioId}
          onSelectScenario={handleSelectScenario}
          telemetry={telemetry}
          onChangeTelemetry={setTelemetry}
          onRunCustomSignal={handleRunCustomSignal}
        />

        {/* 4 Simple Steps */}
        <StepGuide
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

        {/* Side-by-Side: Offline Safety Net + Message Sent to Family & Responders */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-6">
            <OfflineSafetyNet
              alerts={alerts}
              selectedAlertId={selectedAlertId}
              onSelectAlert={setSelectedAlertId}
              isConnected={isConnected}
              onPassToNextNode={handlePassToNextNode}
              onPassAllOffline={handlePassAllOffline}
              onResetDemo={handleResetDemo}
            />
          </div>

          <div className="lg:col-span-6">
            <AlertSummaryCards
              alerts={alerts}
              isConnected={isConnected}
              onRefreshSummary={handleRefreshSummary}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
