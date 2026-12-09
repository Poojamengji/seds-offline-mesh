import React, { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  EyeOff,
  Lock,
  MapPin,
  Mic,
  Play,
  Radio,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { auth, googleProvider } from '../firebase';

const LOGO_URL = '/assets/aistudio/WhatsApp_Image_2026-12-09_at_3.11.18_PM_b60b2e40.jpeg';

interface LoginViewProps {
  onContinueOffline: () => void;
}

const PIPELINE_STAGES = [
  { num: '01', title: 'Sensors', sub: 'Motion · Sound · GPS' },
  { num: '02', title: 'AI Filter', sub: 'Drops false alarms' },
  { num: '03', title: 'Silent Check', sub: 'No ring or flash' },
  { num: '04', title: 'P2P Mesh', sub: 'Relays offline' },
];

const MESH_NODES = ['Device', 'Peer-A', 'Peer-B', 'Rescue'];

export const LoginView: React.FC<LoginViewProps> = ({ onContinueOffline }) => {
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleGoogleLogin = async () => {
    setErrorMessage(null);
    setIsSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user') {
        setErrorMessage('Sign-in was closed. Try again or launch offline demo.');
      } else if (code === 'auth/network-request-failed') {
        setErrorMessage('No internet detected. Use Launch Offline Demo below.');
      } else {
        setErrorMessage('Could not sign in with Google. Allow popups or launch offline demo.');
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B1120] flex items-center justify-center p-4 sm:p-6">
      <div className="max-w-5xl w-full rounded-2xl overflow-hidden border border-slate-800 shadow-2xl grid grid-cols-1 lg:grid-cols-12 bg-white">
        {/* Left Obsidian Architecture & Innovation Showcase */}
        <div className="lg:col-span-7 bg-gradient-to-br from-[#0F172A] via-[#0F172A] to-[#132347] text-white p-6 sm:p-8 flex flex-col justify-between gap-6 border-b lg:border-b-0 lg:border-r border-slate-800">
          {/* Brand Header */}
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-white p-1 flex items-center justify-center shrink-0 shadow-sm">
                <img
                  src={LOGO_URL}
                  alt="SEDS Logo"
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight leading-none">
                  SEDS
                </h1>
                <p className="text-xs text-blue-300 mt-1 font-medium">
                  Silent Emergency Detection &amp; Offline Mesh
                </p>
              </div>
            </div>

            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-900/90 border border-slate-700 text-[11px] font-medium text-emerald-300">
              <Radio className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Offline-Ready</span>
            </div>
          </div>

          {/* Punchy Headline */}
          <div className="space-y-2">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-balance">
              Zero-touch protection that works quietly—even with zero signal.
            </h2>
            <p className="text-sm text-slate-300 max-w-xl">
              Built for commuters, seniors at home, lone workers, and sudden medical trouble.
            </p>
          </div>

          {/* 4-Stage Architecture Strip */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              4-Stage Autonomous Safety Pipeline
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {PIPELINE_STAGES.map((stage) => (
                <div
                  key={stage.num}
                  className="p-3 rounded-xl bg-slate-900/75 border border-slate-700/80"
                >
                  <div className="font-mono text-[11px] font-bold text-blue-400 tabular-nums">
                    {stage.num}
                  </div>
                  <div className="text-xs font-semibold text-white mt-0.5">
                    {stage.title}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5 leading-tight">
                    {stage.sub}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Live Mesh & Capabilities Visual Bar */}
          <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-slate-300">
                Multi-Hop Offline Relay Path
              </span>
              <span className="font-mono text-emerald-400">
                QUEUED → RELAYED → SYNCED
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1.5 items-center">
              {MESH_NODES.map((node, idx) => (
                <div
                  key={node}
                  className={`px-2 py-1.5 rounded-lg border text-center text-[11px] font-semibold flex items-center justify-center gap-1 ${
                    idx === MESH_NODES.length - 1
                      ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-300'
                      : 'bg-slate-900 border-slate-700 text-slate-200'
                  }`}
                >
                  <span className="truncate">{node}</span>
                  {idx < MESH_NODES.length - 1 ? (
                    <ArrowRight className="w-3 h-3 text-blue-400 shrink-0" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" aria-hidden="true" />
                  )}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] text-slate-300">
              <div className="flex items-center gap-1.5">
                <EyeOff className="w-3.5 h-3.5 text-blue-400 shrink-0" aria-hidden="true" />
                <span className="truncate">Silent Stealth Mode</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                <span className="truncate">Drop-Noise Filter</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                <span className="truncate">AI + Local Briefs</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Daylight Sign-In Panel */}
        <div className="lg:col-span-5 bg-white p-6 sm:p-8 flex flex-col justify-center">
          <div className="max-w-sm w-full mx-auto space-y-6">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span>Protected Console Access</span>
              </div>
              <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
                Sign in to SEDS
              </h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                Sync protected people, contacts, and emergency history securely across devices.
              </p>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900"
              >
                {errorMessage}
              </div>
            )}

            <div className="space-y-3">
              <button
                type="button"
                onClick={() => void handleGoogleLogin()}
                disabled={isSigningIn}
                className="w-full py-3 px-4 rounded-xl bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-60 transition-colors flex items-center justify-center gap-3 text-sm font-semibold shadow-xs cursor-pointer"
              >
                <svg
                  className="w-4 h-4 shrink-0"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>
                  {isSigningIn ? 'Signing in...' : 'Continue with Google'}
                </span>
                <ArrowRight className="w-4 h-4 ml-auto opacity-80" aria-hidden="true" />
              </button>

              <div className="relative flex items-center justify-center py-0.5">
                <div className="border-t border-slate-200 w-full" />
                <span className="px-3 bg-white text-[11px] font-medium text-slate-400">
                  or
                </span>
                <div className="border-t border-slate-200 w-full" />
              </div>

              <button
                type="button"
                onClick={onContinueOffline}
                className="w-full py-2.5 px-4 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 hover:bg-blue-100 transition-colors flex items-center justify-center gap-2 text-xs font-semibold cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                <span>Launch Instant Demo (Works Offline)</span>
              </button>
            </div>

            {/* Scannable Technical & Feasibility Highlights */}
            <div className="pt-4 border-t border-slate-200 space-y-2 text-xs text-slate-600">
              <div className="flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0" aria-hidden="true" />
                <span>Real browser GPS + direct SMS &amp; WhatsApp links</span>
              </div>
              <div className="flex items-center gap-2">
                <Mic className="w-3.5 h-3.5 text-red-600 shrink-0" aria-hidden="true" />
                <span>Live ambient microphone capture &amp; voice clip playback</span>
              </div>
              <div className="flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                <span>Private owner-scoped cloud vault + localStorage fallback</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
