import React, { useState } from 'react';
import {
  Activity,
  AlertOctagon,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  EyeOff,
  HardHat,
  HeartPulse,
  Home,
  MapPin,
  Mic,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { REAL_LIFE_SCENARIOS } from '../data/beneficiaryProfiles';
import {
  LiveLocation,
  LiveSensorFeed,
  PersonProfile,
  RealLifeScenario,
  SafetyStep,
  ScenarioId,
  SensorTelemetry,
  ShakeAction,
  ShakeSettings,
} from '../types/seds';
import { SafeImage } from './SafeImage';

const HERO_IMAGE_URL = '/src/assets/images/hero_seds_safety_1796807471730.jpg';

interface CenterActionStageProps {
  activeProfile: PersonProfile;
  bannerTitle: string;
  bannerTone: 'safe' | 'checking' | 'silent' | 'offline' | 'delivered';
  liveSensors: LiveSensorFeed;
  liveLocation: LiveLocation | null;
  onToggleLiveGuard: () => void;
  onTriggerRealSosNow: () => void;
  activeScenarioId: ScenarioId | 'custom_check' | 'live_sos' | null;
  onSelectScenario: (scenario: RealLifeScenario) => void;
  telemetry: SensorTelemetry;
  onChangeTelemetry: (next: SensorTelemetry) => void;
  onRunCustomSignal: () => void;
  onSimulateShake: (intensity: 'light' | 'medium' | 'strong') => void;
  shakeSettings: ShakeSettings;
  onChangeShakeSettings: (next: ShakeSettings) => void;
  currentStep: SafetyStep;
  phaseState: 'idle' | 'checking' | 'false_alarm_cleared' | 'alert_sent';
  statusMessage: string;
  silentMode: boolean;
  isConnected: boolean;
  remainingSeconds: number;
  falseAlarmClearedCount: number;
  onImOkayCancel: () => void;
  onSendHelpNow: () => void;
}

const SCENARIO_META: Record<
  ScenarioId,
  { icon: React.ReactNode; iconBg: string; hint: string }
> = {
  dropped_phone: {
    icon: <Smartphone className="w-4 h-4 text-emerald-400" aria-hidden="true" />,
    iconBg: 'bg-emerald-500/15 border border-emerald-500/30',
    hint: 'False alarm skipped',
  },
  grandpa_slip: {
    icon: <Home className="w-4 h-4 text-amber-400" aria-hidden="true" />,
    iconBg: 'bg-amber-500/15 border border-amber-500/30',
    hint: 'Home fall alert',
  },
  feeling_unsafe: {
    icon: <EyeOff className="w-4 h-4 text-teal-600" aria-hidden="true" />,
    iconBg: 'bg-teal-500/15 border border-teal-500/30',
    hint: 'Silent discreet alert',
  },
  workplace_hazard: {
    icon: <HardHat className="w-4 h-4 text-amber-400" aria-hidden="true" />,
    iconBg: 'bg-amber-500/15 border border-amber-500/30',
    hint: 'Warehouse bay fall',
  },
  health_trouble: {
    icon: <HeartPulse className="w-4 h-4 text-red-400" aria-hidden="true" />,
    iconBg: 'bg-red-500/15 border border-red-500/30',
    hint: 'Sudden pulse spike',
  },
};

const HUMAN_STEPS: Array<{ step: SafetyStep; title: string }> = [
  { step: 1, title: '1. Sensors' },
  { step: 2, title: '2. AI Filter' },
  { step: 3, title: '3. Silent Check' },
  { step: 4, title: '4. Mesh Relay' },
];

export const CenterActionStage: React.FC<CenterActionStageProps> = ({
  activeProfile,
  bannerTitle,
  bannerTone,
  liveSensors,
  liveLocation,
  onToggleLiveGuard,
  onTriggerRealSosNow,
  activeScenarioId,
  onSelectScenario,
  telemetry,
  onChangeTelemetry,
  onRunCustomSignal,
  onSimulateShake,
  shakeSettings,
  onChangeShakeSettings,
  currentStep,
  phaseState,
  statusMessage,
  silentMode,
  isConnected,
  remainingSeconds,
  falseAlarmClearedCount,
  onImOkayCancel,
  onSendHelpNow,
}) => {
  const [advancedOpen, setAdvancedOpen] = useState(false);

  return (
    <div id="scenarios" className="space-y-5 flex flex-col">
      {/* Top Command Hero + Real-Time Guard & Live SOS */}
      <section
        aria-live="polite"
        className="relative rounded-2xl overflow-hidden border border-teal-400/45 bg-teal-950 min-h-[210px] flex flex-col justify-between shadow-[0_18px_44px_-22px_rgba(15,118,110,0.38)]"
      >
        <SafeImage
          src={HERO_IMAGE_URL}
          alt="Calm sunlit living room table with smartwatch and phone"
          fallbackLabel="SEDS Safety Shield"
          className="absolute inset-0 w-full h-full object-cover opacity-25"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-teal-950/95 via-teal-950/82 to-slate-950/68"
          aria-hidden="true"
        />

        <div className="relative z-10 p-5 sm:p-6 flex flex-col justify-between gap-4 flex-1 text-white">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-teal-50">
              {bannerTone === 'safe' ? (
                <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
              ) : bannerTone === 'silent' ? (
                <EyeOff className="w-4 h-4 text-teal-300 shrink-0" aria-hidden="true" />
              ) : bannerTone === 'delivered' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
              )}
              <span>{bannerTitle}</span>
            </div>

            <span className="text-xs text-teal-100">
              Watching <strong className="text-white">{activeProfile.shortName}</strong>
            </span>
          </div>

          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-balance text-white">
              Silent Protection Console
            </h1>
            <p className="text-xs sm:text-sm text-teal-50 mt-1.5 leading-relaxed max-w-lg">
              Live browser GPS, ambient voice capture, and automatic false-alarm filtering synced across devices - even offline.
            </p>
          </div>

          {/* Primary Real-Time Actions */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onToggleLiveGuard}
              aria-pressed={liveSensors.isArmed}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border transition-all cursor-pointer ${
                liveSensors.isArmed
                  ? 'bg-emerald-600 border-emerald-500 text-white hover:bg-emerald-700 shadow-[0_6px_20px_-4px_rgba(16,185,129,0.5)]'
                  : 'bg-gradient-to-r from-[#0F766E] via-[#14B8A6] to-[#5EEAD4] border-teal-300/60 text-white hover:brightness-105 shadow-[0_10px_24px_-10px_rgba(15,118,110,0.55)]'
              }`}
            >
              <Radio className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>
                {liveSensors.isArmed ? 'Live Guard Active' : 'Start Real-Time Guard'}
              </span>
            </button>

            <button
              type="button"
              onClick={onTriggerRealSosNow}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-red-600/90 border border-red-500/70 rounded-lg hover:bg-red-600 transition-colors cursor-pointer"
            >
              <AlertOctagon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>
                {silentMode ? 'Send Silent Real SOS' : 'Send Real SOS Now'}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Live Real-Time Hardware Sensor Strip (visible when armed) */}
      {liveSensors.isArmed && (
        <section
          aria-label="Live sensor streams"
          className="bg-emerald-50/90 border border-emerald-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 shadow-[0_10px_24px_-18px_rgba(16,185,129,0.3)]"
        >
          <div className="flex items-center gap-2.5 text-xs">
            <MapPin className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <div className="font-semibold text-slate-900">Live GPS Watch</div>
              <div className="font-mono text-[11px] text-slate-700 tabular-nums truncate">
                {liveLocation && liveLocation.source === 'live_gps'
                  ? `${liveLocation.lat.toFixed(4)}, ${liveLocation.lng.toFixed(4)}`
                  : 'Tracking spot...'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-xs">
            <Mic className="w-4 h-4 text-teal-600 shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between font-semibold text-slate-900">
                <span>Live Mic</span>
                <span className="font-mono text-[11px] text-slate-700 tabular-nums">
                  {liveSensors.micActive ? `${liveSensors.ambientSoundPct}%` : 'Blocked'}
                </span>
              </div>
              <div className="w-full h-1.5 bg-slate-800 rounded-sm overflow-hidden mt-1.5">
                <div
                  className="h-full bg-teal-400 transition-all duration-100"
                  style={{ width: `${liveSensors.ambientSoundPct}%` }}
                />
              </div>
            </div>
          </div>

          <div
            className="flex items-center gap-2.5 text-xs"
            title={liveSensors.motionFallbackNote}
          >
            <Activity className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <div className="font-semibold text-slate-900">
                Motion &amp; Shake
              </div>
              <div className="font-mono text-[11px] text-slate-700 tabular-nums truncate">
                {liveSensors.motionSupported && liveSensors.liveImpactG !== null
                  ? `${liveSensors.liveImpactG.toFixed(2)}G${
                      liveSensors.lastShakeIntensity
                        ? ` · ${liveSensors.lastShakeIntensity} shake`
                        : ' live'
                    }`
                  : liveSensors.shakePermission === 'denied'
                    ? 'Motion permission blocked'
                    : liveSensors.shakePermission === 'unsupported'
                      ? 'Sensors unavailable — use SOS'
                      : 'Ready (SOS / Scenarios)'}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Main Situation Launcher & 4-Step Verification */}
      <section className="bg-[#e6fffb]/96 backdrop-blur-md border border-teal-300/70 rounded-2xl overflow-hidden shadow-[0_18px_40px_-20px_rgba(17,94,89,0.28)] flex-1 flex flex-col justify-between">
        <div>
          <div className="px-5 py-4 border-b border-teal-100 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 tracking-tight">
                Try a Real-Life Situation
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Test how SEDS protects {activeProfile.shortName} automatically
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAdvancedOpen((prev) => !prev)}
              aria-expanded={advancedOpen}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:border-slate-500 cursor-pointer"
            >
              <span>Sensors</span>
              {advancedOpen ? (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* 5 Situation Tiles */}
          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {REAL_LIFE_SCENARIOS.map((scenario, idx) => {
              const isSelected = activeScenarioId === scenario.id;
              const meta = SCENARIO_META[scenario.id];
              const isFullRow = idx === REAL_LIFE_SCENARIOS.length - 1;
              return (
                <button
                  key={scenario.id}
                  type="button"
                  onClick={() => onSelectScenario(scenario)}
                  className={`group text-left p-3.5 rounded-xl border transition-all duration-150 flex items-center gap-3 cursor-pointer ${
                    isFullRow ? 'sm:col-span-2' : ''
                  } ${
                    isSelected
                      ? 'bg-teal-500/15 border-teal-400/70 ring-1 ring-teal-400/40'
                      : 'bg-slate-100 border-slate-800 hover:bg-teal-50 hover:border-slate-300'
                  }`}
                >
                  <span
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${meta.iconBg}`}
                  >
                    {meta.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-slate-900 group-hover:text-teal-700 transition-colors truncate">
                      {scenario.title}
                    </div>
                    <div className="text-xs text-slate-500 truncate">{meta.hint}</div>
                  </div>
                </button>
              );
            })}
          </div>

          {advancedOpen && (
            <div className="px-5 py-4 border-t border-teal-100 bg-[#f0fdfa] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  Manual Sensor Controls
                </span>
                <button
                  type="button"
                  onClick={onRunCustomSignal}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-gradient-to-r from-[#0F766E] via-[#14B8A6] to-[#5EEAD4] rounded-lg hover:opacity-95 cursor-pointer"
                >
                  Test Custom Signal
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block p-3 bg-[#f0fdfa] border border-teal-200 rounded-xl text-xs text-slate-700">
                  <div className="flex justify-between font-medium text-slate-900 mb-1.5">
                    <span>Impact</span>
                    <span className="font-mono tabular-nums text-teal-700">
                      {telemetry.impactG.toFixed(1)}G
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={7.5}
                    step={0.1}
                    value={telemetry.impactG}
                    onChange={(e) =>
                      onChangeTelemetry({ ...telemetry, impactG: Number(e.target.value) })
                    }
                    className="w-full accent-teal-500 cursor-pointer"
                  />
                </label>
                <label className="block p-3 bg-[#f0fdfa] border border-teal-200 rounded-xl text-xs text-slate-700">
                  <div className="flex justify-between font-medium text-slate-900 mb-1.5">
                    <span>Heart Rate</span>
                    <span className="font-mono tabular-nums text-teal-700">
                      {telemetry.heartRateBpm} BPM
                    </span>
                  </div>
                  <input
                    type="range"
                    min={45}
                    max={175}
                    step={1}
                    value={telemetry.heartRateBpm}
                    onChange={(e) =>
                      onChangeTelemetry({
                        ...telemetry,
                        heartRateBpm: Number(e.target.value),
                      })
                    }
                    className="w-full accent-teal-500 cursor-pointer"
                  />
                </label>
                <label className="block p-3 bg-[#f0fdfa] border border-teal-200 rounded-xl text-xs text-slate-700">
                  <div className="flex justify-between font-medium text-slate-900 mb-1.5">
                    <span>Stillness</span>
                    <span className="font-mono tabular-nums text-teal-700">
                      {telemetry.inactivitySeconds}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={180}
                    step={1}
                    value={telemetry.inactivitySeconds}
                    onChange={(e) =>
                      onChangeTelemetry({
                        ...telemetry,
                        inactivitySeconds: Number(e.target.value),
                      })
                    }
                    className="w-full accent-teal-500 cursor-pointer"
                  />
                </label>
                <label className="block p-3 bg-[#f0fdfa] border border-teal-200 rounded-xl text-xs text-slate-700">
                  <div className="flex justify-between font-medium text-slate-900 mb-1.5">
                    <span>Tilt</span>
                    <span className="font-mono tabular-nums text-teal-700">
                      {telemetry.tiltAngleDeg}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={90}
                    step={1}
                    value={telemetry.tiltAngleDeg}
                    onChange={(e) =>
                      onChangeTelemetry({
                        ...telemetry,
                        tiltAngleDeg: Number(e.target.value),
                      })
                    }
                    className="w-full accent-teal-500 cursor-pointer"
                  />
                </label>
              </div>

              <div className="p-3 bg-[#f0fdfa] border border-teal-200 rounded-xl text-xs text-slate-700 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-900">Shake Detection</div>
                    <div className="text-[10px] text-slate-500">
                      Accelerometer + gyroscope
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={shakeSettings.enabled}
                      onChange={(e) =>
                        onChangeShakeSettings({
                          ...shakeSettings,
                          enabled: e.target.checked,
                        })
                      }
                      className="accent-teal-500 rounded"
                    />
                    <span>{shakeSettings.enabled ? 'ON' : 'OFF'}</span>
                  </label>
                </div>

                <div className="rounded-lg border border-teal-200 bg-teal-50/80 p-2.5">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div>
                      <div className="font-semibold text-slate-900">iPhone Demo Mode</div>
                      <div className="text-[10px] text-slate-600">Use if motion sensors are unavailable on iOS browser.</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <button type="button" onClick={() => onSimulateShake('light')} className="px-2 py-1.5 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-teal-50 font-semibold cursor-pointer">Sim Light</button>
                    <button type="button" onClick={() => onSimulateShake('medium')} className="px-2 py-1.5 rounded-md border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 font-semibold cursor-pointer">Sim Medium</button>
                    <button type="button" onClick={() => onSimulateShake('strong')} className="px-2 py-1.5 rounded-md border border-red-300 bg-red-50 text-red-700 hover:bg-red-100 font-semibold cursor-pointer">Sim Strong</button>
                  </div>
                </div>

                <label className="block">
                  <div className="flex justify-between font-medium text-slate-900 mb-1.5">
                    <span>Sensitivity</span>
                    <span className="font-mono tabular-nums text-teal-700">
                      {shakeSettings.sensitivity}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={shakeSettings.sensitivity}
                    onChange={(e) =>
                      onChangeShakeSettings({
                        ...shakeSettings,
                        sensitivity: Number(e.target.value),
                      })
                    }
                    className="w-full accent-teal-500 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-slate-500">
                    <span>Firm</span>
                    <span>Easier</span>
                  </div>
                </label>

                <label className="block">
                  <div className="flex justify-between font-medium text-slate-900 mb-1.5">
                    <span>Cooldown</span>
                    <span className="font-mono tabular-nums text-teal-700">
                      {(shakeSettings.cooldownMs / 1000).toFixed(1)}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={500}
                    max={5000}
                    step={100}
                    value={shakeSettings.cooldownMs}
                    onChange={(e) =>
                      onChangeShakeSettings({
                        ...shakeSettings,
                        cooldownMs: Number(e.target.value),
                      })
                    }
                    className="w-full accent-teal-500 cursor-pointer"
                  />
                </label>

                <div className="grid grid-cols-3 gap-2">
                  {(['light', 'medium', 'strong'] as const).map((intensity) => (
                    <label key={intensity} className="block">
                      <span className="block font-medium text-slate-900 capitalize mb-1">
                        {intensity}
                      </span>
                      <select
                        aria-label={`${intensity} shake action`}
                        value={shakeSettings.actions[intensity]}
                        onChange={(e) =>
                          onChangeShakeSettings({
                            ...shakeSettings,
                            actions: {
                              ...shakeSettings.actions,
                              [intensity]: e.target.value as ShakeAction,
                            },
                          })
                        }
                        className="w-full px-1.5 py-1 text-[11px] bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:border-teal-400 cursor-pointer"
                      >
                        <option value="ignore">Ignore</option>
                        <option value="status">Notify only</option>
                        <option value="share_gps">Share GPS</option>
                        <option value="sos">Send SOS</option>
                      </select>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom: 4-Step Live Verification Strip */}
        <div className="border-t border-teal-100">
          <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-teal-100 bg-teal-100/70 border-b border-teal-200">
            {HUMAN_STEPS.map((item) => {
              const isCompleted =
                phaseState === 'alert_sent'
                  ? true
                  : phaseState === 'false_alarm_cleared'
                    ? item.step <= 2
                    : currentStep > item.step;
              const isActive =
                phaseState !== 'alert_sent' &&
                phaseState !== 'false_alarm_cleared' &&
                currentStep === item.step;

              return (
                <div
                  key={item.step}
                  className={`px-3.5 py-2.5 flex items-center justify-between gap-1 ${
                    isActive ? 'bg-teal-500/10 border-b-2 border-b-teal-400' : ''
                  }`}
                >
                  <span
                    className={`text-[11px] font-semibold truncate ${
                      isActive
                        ? 'text-teal-700'
                        : isCompleted
                          ? 'text-emerald-400'
                          : 'text-slate-500'
                    }`}
                  >
                    {item.title}
                  </span>
                  {isCompleted && (
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                  )}
                </div>
              );
            })}
          </div>

          <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-medium text-slate-700">
              {phaseState === 'checking' && currentStep === 3
                ? `Silent verification (${remainingSeconds}s) — alerting contacts automatically`
                : phaseState === 'alert_sent' && !isConnected
                  ? 'Saved offline with GPS & audio.'
                  : statusMessage}
            </div>

            <div className="flex items-center gap-2">
              {phaseState === 'checking' && currentStep === 3 ? (
                <>
                  <button
                    type="button"
                    onClick={onImOkayCancel}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-900 border border-slate-300 rounded-lg hover:bg-teal-50 cursor-pointer"
                  >
                    I&apos;m Okay
                  </button>
                  <button
                    type="button"
                    onClick={onSendHelpNow}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 cursor-pointer"
                  >
                    Send Now
                  </button>
                </>
              ) : (
                <span className="text-[11px] text-slate-500 tabular-nums">
                  {silentMode ? 'Silent' : 'Standard'} · Blocked: {falseAlarmClearedCount}
                </span>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
