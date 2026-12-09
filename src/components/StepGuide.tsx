import React from 'react';
import { Check, CheckCircle2, EyeOff, ShieldCheck } from 'lucide-react';
import { SafetyStep } from '../types/seds';

interface StepGuideProps {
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

const HUMAN_STEPS: Array<{
  step: SafetyStep;
  title: string;
  caption: string;
}> = [
  { step: 1, title: '1. Listening & Sensing', caption: 'Watching for trouble' },
  { step: 2, title: '2. Double-Checking', caption: 'Filtering false alarms' },
  { step: 3, title: '3. Silent / Standard Check', caption: 'Discreet countdown' },
  { step: 4, title: '4. Reaching Help', caption: 'Online or offline relay' },
];

export const StepGuide: React.FC<StepGuideProps> = ({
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
  return (
    <section
      id="steps"
      aria-labelledby="steps-heading"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs"
    >
      <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <h2
          id="steps-heading"
          className="text-base font-semibold text-slate-900 tracking-tight"
        >
          What&apos;s Happening Right Now
        </h2>
        <span className="text-xs text-slate-500 tabular-nums">
          False alarms skipped: <strong className="text-slate-800">{falseAlarmClearedCount}</strong>
        </span>
      </div>

      {/* 4 Compact Visual Steps */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-slate-200 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-slate-50/50">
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
              className={`px-4 py-3 transition-colors ${
                isActive ? 'bg-white border-b-2 border-b-blue-600' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-xs sm:text-sm font-semibold ${
                    isActive
                      ? 'text-blue-700'
                      : isCompleted
                        ? 'text-emerald-700'
                        : 'text-slate-700'
                  }`}
                >
                  {item.title}
                </span>
                {isCompleted && (
                  <Check className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-500">{item.caption}</p>
            </div>
          );
        })}
      </div>

      {/* Live Action Strip */}
      <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 text-sm">
          {phaseState === 'false_alarm_cleared' ? (
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
          ) : phaseState === 'alert_sent' ? (
            silentMode ? (
              <EyeOff className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
            )
          ) : null}
          <span className="font-medium text-slate-800">
            {phaseState === 'checking' && currentStep === 3
              ? `Checking in — sending help in ${remainingSeconds}s`
              : phaseState === 'alert_sent' && !isConnected
                ? 'Saved safely offline — ready to pass along below.'
                : statusMessage}
          </span>
        </div>

        {phaseState === 'checking' && currentStep === 3 && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onImOkayCancel}
              className="px-3.5 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
            >
              I&apos;m Okay — Cancel
            </button>
            <button
              type="button"
              onClick={onSendHelpNow}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-red-600 rounded-md hover:bg-red-700 transition-colors cursor-pointer"
            >
              Send Help Now
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
