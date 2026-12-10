import React, { useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Link2,
  PhoneCall,
  ShieldCheck,
  Siren,
  Timer,
} from 'lucide-react';

interface SafetyToolsPanelProps {
  walkHomeActive: boolean;
  walkHomeRemaining: number;
  onStartWalkHome: (seconds: number) => void;
  onWalkHomeSafe: () => void;
  onFakeCall: () => void;
  cameraReady: boolean;
  cameraBusy: boolean;
  onEnableCamera: () => void;
  guardianUrl: string | null;
  guardianBusy: boolean;
  onCreateGuardianLink: () => void;
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const mm = String(Math.floor(safe / 60)).padStart(2, '0');
  const ss = String(safe % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export const SafetyToolsPanel: React.FC<SafetyToolsPanelProps> = ({
  walkHomeActive,
  walkHomeRemaining,
  onStartWalkHome,
  onWalkHomeSafe,
  onFakeCall,
  cameraReady,
  cameraBusy,
  onEnableCamera,
  guardianUrl,
  guardianBusy,
  onCreateGuardianLink,
}) => {
  const [copied, setCopied] = useState(false);

  const copyGuardianLink = async () => {
    if (!guardianUrl) return;
    try {
      await navigator.clipboard.writeText(guardianUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="glass-panel rounded-2xl border border-white/60 mt-4 divide-y divide-white/40">
      <div className="p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-700 inline-flex items-center gap-1.5">
            <Timer className="w-3.5 h-3.5 text-teal-600" aria-hidden="true" />
            Walk Me Home
          </span>
          <span className="text-[11px] text-slate-500">
            Missed check-in = automatic SOS
          </span>
        </div>

        {walkHomeActive ? (
          <div className="rounded-xl bg-teal-50/80 border border-teal-200 p-3 space-y-2">
            <div className="flex items-end justify-between">
              <div>
                <div className="text-[11px] uppercase tracking-wide text-teal-700 font-semibold">
                  Check in before
                </div>
                <div className="font-mono text-3xl font-semibold text-teal-800 tabular-nums">
                  {formatClock(walkHomeRemaining)}
                </div>
              </div>
              <button
                type="button"
                onClick={onWalkHomeSafe}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-teal-600 rounded-lg hover:bg-teal-700 transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                I&apos;m safe
              </button>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-teal-200/70">
              <div
                className="h-full bg-teal-600 transition-[width] duration-500"
                style={{
                  width: `${Math.min(100, (walkHomeRemaining / 600) * 100)}%`,
                }}
              />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => onStartWalkHome(30)}
              className="px-2 py-2 text-[11px] font-semibold text-amber-800 bg-amber-100/80 border border-amber-300 rounded-lg hover:bg-amber-100 transition-colors cursor-pointer"
            >
              30s demo
            </button>
            <button
              type="button"
              onClick={() => onStartWalkHome(300)}
              className="px-2 py-2 text-[11px] font-semibold text-teal-800 bg-teal-100/70 border border-teal-300 rounded-lg hover:bg-teal-100 transition-colors cursor-pointer"
            >
              5 min
            </button>
            <button
              type="button"
              onClick={() => onStartWalkHome(600)}
              className="px-2 py-2 text-[11px] font-semibold text-teal-800 bg-teal-100/70 border border-teal-300 rounded-lg hover:bg-teal-100 transition-colors cursor-pointer"
            >
              10 min
            </button>
          </div>
        )}
        <p className="text-[10px] leading-snug text-slate-500">
          Walking alone? Start the timer. If you don&apos;t tap
          &quot;I&apos;m safe&quot; in time, your live GPS and voice go to contacts
          automatically.
        </p>
      </div>

      <div className="p-4 sm:p-5 space-y-2.5">
        <span className="text-xs font-semibold text-slate-700">Safety Tools</span>

        <button
          type="button"
          onClick={onFakeCall}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-900 bg-white/75 border border-white/70 rounded-lg hover:border-teal-400 transition-colors cursor-pointer"
        >
          <PhoneCall className="w-3.5 h-3.5 text-teal-600" aria-hidden="true" />
          Start Fake Call
        </button>

        <button
          type="button"
          onClick={onEnableCamera}
          disabled={cameraBusy || cameraReady}
          className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
            cameraReady
              ? 'text-emerald-800 bg-emerald-100/70 border-emerald-300'
              : 'text-slate-900 bg-white/75 border-white/70 hover:border-teal-400 disabled:opacity-60'
          }`}
        >
          <Camera
            className={`w-3.5 h-3.5 ${cameraReady ? 'text-emerald-600' : 'text-teal-600'}`}
            aria-hidden="true"
          />
          {cameraReady
            ? 'Camera evidence ready'
            : cameraBusy
              ? 'Requesting camera…'
              : 'Enable Camera Evidence'}
        </button>

        {guardianUrl ? (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <input
                readOnly
                value={guardianUrl}
                aria-label="Live guardian link"
                onFocus={(event) => event.currentTarget.select()}
                className="min-w-0 flex-1 px-2 py-1.5 text-[10px] font-mono bg-white/80 border border-white/70 rounded-md text-slate-700"
              />
              <button
                type="button"
                onClick={() => void copyGuardianLink()}
                className="inline-flex items-center gap-1 px-2 py-1.5 text-[10px] font-semibold text-teal-800 bg-teal-100/80 border border-teal-300 rounded-md hover:bg-teal-100 cursor-pointer"
              >
                {copied ? (
                  <Check className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <Copy className="w-3 h-3" aria-hidden="true" />
                )}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <p className="text-[10px] leading-snug text-slate-500">
              Open this link on any device to watch the live location. It updates
              by itself.
            </p>
          </div>
        ) : (
          <button
            type="button"
            onClick={onCreateGuardianLink}
            disabled={guardianBusy}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-900 bg-white/75 border border-white/70 rounded-lg hover:border-teal-400 transition-colors cursor-pointer disabled:opacity-60"
          >
            <Link2 className="w-3.5 h-3.5 text-teal-600" aria-hidden="true" />
            {guardianBusy ? 'Creating link…' : 'Create Live Guardian Link'}
          </button>
        )}

        <div className="rounded-xl bg-red-50/70 border border-red-200/80 px-3 py-2.5 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-red-800">
            <Siren className="w-3.5 h-3.5" aria-hidden="true" />
            Covert duress
            <span className="rounded-sm bg-red-600 px-1 py-0.5 text-[8px] leading-none text-white">
              NEW
            </span>
          </div>
          <p className="text-[10px] leading-snug text-red-900/80">
            If someone forces you to stop the alarm, tap the red siren button
            <strong> three times quickly</strong>. The siren stops — and a silent
            duress alert with your live GPS and evidence chain goes to your
            contacts, so the cancel never really stops help.
          </p>
        </div>
      </div>
    </div>
  );
};
