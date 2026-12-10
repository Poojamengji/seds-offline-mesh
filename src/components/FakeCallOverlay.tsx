import React, { useEffect, useState } from 'react';
import { Phone, PhoneOff, Mic, Volume2 } from 'lucide-react';
import { startRingtone, stopRingtone } from '../utils/ringTone';

interface FakeCallOverlayProps {
  open: boolean;
  callerName: string;
  onClose: () => void;
}

/**
 * Decoy incoming call. A real, ringing full-screen call the user can answer
 * to exit an uncomfortable situation without raising suspicion.
 */
export const FakeCallOverlay: React.FC<FakeCallOverlayProps> = ({
  open,
  callerName,
  onClose,
}) => {
  const [answered, setAnswered] = useState(false);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!open) {
      setAnswered(false);
      setSeconds(0);
      stopRingtone();
      return;
    }
    if (answered) {
      stopRingtone();
      const timer = window.setInterval(() => setSeconds((s) => s + 1), 1000);
      return () => window.clearInterval(timer);
    }
    startRingtone();
    return () => stopRingtone();
  }, [open, answered]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        stopRingtone();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');

  return (
    <div
      className="fixed inset-0 z-[80] flex flex-col items-center justify-between text-white px-6 py-14"
      style={{
        background:
          'radial-gradient(circle at 50% 18%, #1f4d47 0%, #0b201e 45%, #050f0e 100%)',
      }}
      role="dialog"
      aria-label="Incoming call"
    >
      <div className="text-center space-y-2">
        <p className="text-[11px] uppercase tracking-[0.3em] text-white/60">
          {answered ? 'Ongoing call' : 'Incoming call'}
        </p>
        <h2 className="text-3xl font-semibold">{callerName}</h2>
        <p className="text-sm text-white/60">
          {answered ? `${mm}:${ss}` : 'Mobile · Secure line'}
        </p>
      </div>

      <div className="flex flex-col items-center gap-8">
        <div className="relative">
          <div className="absolute inset-0 rounded-full bg-teal-400/25 blur-2xl animate-pulse" />
          <div className="relative h-36 w-36 rounded-full bg-gradient-to-br from-teal-300/30 to-teal-700/40 border border-white/20 flex items-center justify-center text-5xl font-semibold">
            {callerName.slice(0, 1).toUpperCase()}
          </div>
        </div>

        {answered ? (
          <div className="flex items-center gap-10 text-white/70">
            <span className="flex flex-col items-center gap-2 text-xs">
              <Mic className="h-6 w-6" aria-hidden="true" />
              Mute
            </span>
            <span className="flex flex-col items-center gap-2 text-xs">
              <Volume2 className="h-6 w-6" aria-hidden="true" />
              Speaker
            </span>
          </div>
        ) : (
          <p className="text-sm text-white/50 animate-pulse">
            Ringing…
          </p>
        )}
      </div>

      <div className="flex items-end gap-16">
        {!answered && (
          <button
            type="button"
            onClick={() => {
              stopRingtone();
              onClose();
            }}
            className="flex flex-col items-center gap-2 cursor-pointer"
            aria-label="Decline call"
          >
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-red-600 shadow-lg hover:bg-red-700 transition-colors">
              <PhoneOff className="h-7 w-7" aria-hidden="true" />
            </span>
            <span className="text-xs text-white/70">Decline</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            if (!answered) {
              stopRingtone();
              setAnswered(true);
            } else {
              stopRingtone();
              onClose();
            }
          }}
          className="flex flex-col items-center gap-2 cursor-pointer"
          aria-label={answered ? 'End call' : 'Answer call'}
        >
          <span
            className={`flex h-16 w-16 items-center justify-center rounded-full shadow-lg transition-colors ${
              answered
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-emerald-500 hover:bg-emerald-600 animate-bounce'
            }`}
          >
            {answered ? (
              <PhoneOff className="h-7 w-7" aria-hidden="true" />
            ) : (
              <Phone className="h-7 w-7" aria-hidden="true" />
            )}
          </span>
          <span className="text-xs text-white/70">
            {answered ? 'End' : 'Answer'}
          </span>
        </button>
      </div>
    </div>
  );
};
