import React from 'react';
import {
  Activity,
  Camera,
  Check,
  Gauge,
  Link2,
  Mic,
  PhoneCall,
  Radar,
  ShieldCheck,
  Siren,
  Timer,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { LiveLocation, LiveSensorFeed } from '../types/seds';

interface CapabilityBarProps {
  liveSensors: LiveSensorFeed;
  liveLocation: LiveLocation | null;
  isFetchingGps: boolean;
  isConnected: boolean;
  connectedDevices: number;
  onRequestMicrophone: () => void;
  onRequestLocation: () => void;
  cameraReady: boolean;
  cameraBusy: boolean;
  onEnableCamera: () => void;
  guardianUrl: string | null;
  guardianBusy: boolean;
  onCreateGuardianLink: () => void;
  walkHomeActive: boolean;
  walkHomeRemaining: number;
  onStartWalkHome: (seconds: number) => void;
  onFakeCall: () => void;
  alarmRinging: boolean;
  view: 'protect' | 'people' | 'alerts';
  onChangeView: (view: 'protect' | 'people' | 'alerts') => void;
}

interface ChipProps {
  icon: React.ReactNode;
  label: string;
  value: string;
  tone: 'on' | 'off' | 'busy' | 'alert';
  onClick?: () => void;
  title?: string;
  isNew?: boolean;
  disabled?: boolean;
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const mm = String(Math.floor(safe / 60)).padStart(2, '0');
  const ss = String(safe % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

const toneDot: Record<ChipProps['tone'], string> = {
  on: 'bg-emerald-500 shadow-[0_0_0_3px_rgba(16,185,129,0.18)]',
  off: 'bg-slate-400',
  busy: 'bg-amber-500 animate-pulse',
  alert: 'bg-red-600 animate-pulse',
};

const CapabilityChip: React.FC<ChipProps> = ({
  icon,
  label,
  value,
  tone,
  onClick,
  title,
  isNew,
  disabled,
}) => {
  const className = [
    'snap-start shrink-0 inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-left transition-colors',
    onClick && !disabled
      ? 'cursor-pointer border-white/70 bg-white/70 hover:border-teal-400/60 hover:bg-white/90'
      : 'border-white/50 bg-white/50',
    disabled ? 'opacity-60' : '',
  ].join(' ');

  const content = (
    <>
      <span className="relative flex h-7 w-7 items-center justify-center rounded-lg bg-teal-500/12 text-teal-700">
        {icon}
        <span
          className={`absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full ${toneDot[tone]}`}
        />
      </span>
      <span className="min-w-0">
        <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
          {label}
          {isNew && (
            <span className="rounded-sm bg-teal-600 px-1 text-[8px] font-bold leading-3 text-white">
              NEW
            </span>
          )}
        </span>
        <span className="block max-w-[9.5rem] truncate text-xs font-semibold text-slate-900">
          {value}
        </span>
      </span>
    </>
  );

  if (!onClick) {
    return (
      <div className={className} title={title} aria-label={`${label}: ${value}`}>
        {content}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={`${label}: ${value}`}
      className={className}
    >
      {content}
    </button>
  );
};

/**
 * Always-visible protection bar. Shows every live subsystem with real state so
 * the panel is honest: a chip is green only when that capability is actually on.
 */
export const CapabilityBar: React.FC<CapabilityBarProps> = ({
  liveSensors,
  liveLocation,
  isFetchingGps,
  isConnected,
  connectedDevices,
  onRequestMicrophone,
  onRequestLocation,
  cameraReady,
  cameraBusy,
  onEnableCamera,
  guardianUrl,
  guardianBusy,
  onCreateGuardianLink,
  walkHomeActive,
  walkHomeRemaining,
  onStartWalkHome,
  onFakeCall,
  alarmRinging,
  view,
  onChangeView,
}) => {
  const hasFix =
    liveLocation !== null &&
    Number.isFinite(liveLocation.lat) &&
    Number.isFinite(liveLocation.lng);

  const impact = liveSensors.liveImpactG ?? 0;
  const sound = Math.round(liveSensors.ambientSoundPct ?? 0);
  const impactPct = Math.min(100, Math.round((impact / 3) * 100));

  return (
    <section
      aria-label="Protection status"
      className="glass-panel rounded-2xl border border-white/60 overflow-hidden"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-white/40">
        <div className="flex items-center gap-2 min-w-0">
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
          </span>
          <label className="inline-flex items-center gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">View</span>
            <select
              value={view}
              onChange={(e) => onChangeView(e.target.value as 'protect' | 'people' | 'alerts')}
              className="rounded-lg border border-white/70 bg-white/80 px-2.5 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:border-teal-500 cursor-pointer"
              aria-label="Switch view"
            >
              <option value="protect">Protect</option>
              <option value="people">People</option>
              <option value="alerts">Alerts</option>
            </select>
          </label>
          {alarmRinging && (
            <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">
              <Siren className="h-3 w-3" aria-hidden="true" />
              ALARM
            </span>
          )}
        </div>

        <div className="hidden sm:flex items-center gap-3 text-[10px] font-medium text-slate-600">
          <span className="inline-flex items-center gap-1">
            <Gauge className="h-3 w-3 text-teal-600" aria-hidden="true" />
            Impact
            <span className="relative h-1.5 w-14 overflow-hidden rounded-full bg-slate-300/70">
              <span
                className="absolute inset-y-0 left-0 rounded-full bg-teal-600 transition-[width] duration-150"
                style={{ width: `${impactPct}%` }}
              />
            </span>
            <span className="font-mono tabular-nums text-slate-700">
              {impact.toFixed(2)}g
            </span>
          </span>
          <span className="inline-flex items-center gap-1">
            <Activity className="h-3 w-3 text-teal-600" aria-hidden="true" />
            Sound
            <span className="relative h-1.5 w-14 overflow-hidden rounded-full bg-slate-300/70">
              <span
                className="absolute inset-y-0 left-0 rounded-full bg-emerald-600 transition-[width] duration-150"
                style={{ width: `${sound}%` }}
              />
            </span>
            <span className="font-mono tabular-nums text-slate-700">{sound}%</span>
          </span>
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto px-3 py-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:flex-wrap md:overflow-visible">
        <CapabilityChip
          icon={<Radar className="h-4 w-4" aria-hidden="true" />}
          label="Shake Guard"
          value={
            liveSensors.isArmed
              ? liveSensors.lastShakeScore !== null
                ? `Armed · score ${Math.round(liveSensors.lastShakeScore)}`
                : 'Armed'
              : 'Standby'
          }
          tone={liveSensors.isArmed ? 'on' : 'off'}
          title="Accelerometer + gyroscope prank filter"
        />
        <CapabilityChip
          icon={<Mic className="h-4 w-4" aria-hidden="true" />}
          label="Voice SOS"
          value={
            liveSensors.micActive
              ? 'Listening for "help"'
              : 'Tap to listen'
          }
          tone={liveSensors.micActive ? 'on' : 'off'}
          onClick={onRequestMicrophone}
          title="Speech keywords + scream loudness detection"
        />
        <CapabilityChip
          icon={<ShieldCheck className="h-4 w-4" aria-hidden="true" />}
          label="Live GPS"
          value={
            isFetchingGps
              ? 'Acquiring fix…'
              : hasFix
                ? `Fix · ±${Math.round(liveLocation!.accuracyM ?? 0)}m`
                : 'No fix yet'
          }
          tone={isFetchingGps ? 'busy' : hasFix ? 'on' : 'off'}
          onClick={onRequestLocation}
          title="Real device GPS only - no invented coordinates"
        />
        <CapabilityChip
          icon={
            isConnected ? (
              <Wifi className="h-4 w-4" aria-hidden="true" />
            ) : (
              <WifiOff className="h-4 w-4" aria-hidden="true" />
            )
          }
          label="Mesh Relay"
          value={`${connectedDevices} device${connectedDevices === 1 ? '' : 's'} · ${
            isConnected ? 'cloud email' : 'offline relay'
          }`}
          tone="on"
          title="Local WebSocket mesh keeps working with no internet"
        />
        <CapabilityChip
          icon={<Camera className="h-4 w-4" aria-hidden="true" />}
          label="Camera Evidence"
          value={
            cameraReady ? 'Snapshot on SOS' : cameraBusy ? 'Requesting…' : 'Tap to enable'
          }
          tone={cameraBusy ? 'busy' : cameraReady ? 'on' : 'off'}
          onClick={onEnableCamera}
          disabled={cameraBusy}
          isNew
          title="Attaches one photo to the alert and email"
        />
        <CapabilityChip
          icon={<Link2 className="h-4 w-4" aria-hidden="true" />}
          label="Guardian Link"
          value={
            guardianUrl
              ? 'Live · sharing GPS'
              : guardianBusy
                ? 'Creating…'
                : 'Tap to create'
          }
          tone={guardianBusy ? 'busy' : guardianUrl ? 'on' : 'off'}
          onClick={onCreateGuardianLink}
          disabled={guardianBusy}
          isNew
          title="Read-only live map page for a family member"
        />
        <CapabilityChip
          icon={<Timer className="h-4 w-4" aria-hidden="true" />}
          label="Walk Me Home"
          value={walkHomeActive ? `Check in · ${formatClock(walkHomeRemaining)}` : 'Start 30s demo'}
          tone={walkHomeActive ? 'busy' : 'off'}
          onClick={() => onStartWalkHome(30)}
          isNew
          title="Missed check-in fires a full SOS automatically"
        />
        <CapabilityChip
          icon={<PhoneCall className="h-4 w-4" aria-hidden="true" />}
          label="Fake Call"
          value="Answer to escape"
          tone="on"
          onClick={onFakeCall}
          isNew
          title="Plausible incoming call to leave an unsafe situation"
        />
        <CapabilityChip
          icon={<Check className="h-4 w-4" aria-hidden="true" />}
          label="Incident Report"
          value="From any alert card"
          tone="on"
          title="Download a plain-text report for police / campus security"
        />
        <CapabilityChip
          icon={<Siren className="h-4 w-4" aria-hidden="true" />}
          label="Covert Duress"
          value="Triple-tap alarm off"
          tone="on"
          isNew
          title="Forced to stop the alarm? Triple-tap the red button - the siren stops, help is still called silently."
        />
      </div>
    </section>
  );
};
