import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
  Play,
  User as UserIcon,
} from 'lucide-react';
import { auth, googleProvider } from '../firebase';

const LOGO_URL =
  '/assets/aistudio/WhatsApp_Image_2026-12-09_at_3.11.18_PM_b60b2e40.jpeg';

interface LoginViewProps {
  silentMode: boolean;
  onToggleSilentMode: () => void;
  onContinueOffline: () => void;
}

function mapFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';

  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password. Try again or reset your password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Switch to Sign In.';
    case 'auth/weak-password':
      return 'Use a password with at least 6 characters.';
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is not enabled on this project yet — use Google Sign-In or Offline Demo below.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed. Try again or use Offline Demo.';
    case 'auth/network-request-failed':
      return 'No internet connection detected. Use Offline Demo below.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    default:
      return 'Sign-in could not be completed. Try Google Sign-In or Offline Demo below.';
  }
}

export const LoginView: React.FC<LoginViewProps> = ({
  silentMode,
  onToggleSilentMode,
  onContinueOffline,
}) => {
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'error' | 'info';
    text: string;
  } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setFeedback({
        tone: 'error',
        text: 'Enter both your email and password to continue.',
      });
      return;
    }

    setFeedback(null);
    setIsSubmitting(true);
    try {
      if (authMode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        const cleanName = fullName.trim();
        if (cleanName) {
          await updateProfile(cred.user, { displayName: cleanName });
        }
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Non-blocking verification send
        }
      } else {
        await signInWithEmailAndPassword(auth, cleanEmail, password);
      }
    } catch (error) {
      setFeedback({ tone: 'error', text: mapFirebaseAuthError(error) });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setFeedback({
        tone: 'error',
        text: 'Enter your email address above first so we can send a reset link.',
      });
      return;
    }
    setFeedback(null);
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      setFeedback({
        tone: 'info',
        text: `Password reset link sent to ${cleanEmail}. Check your inbox.`,
      });
    } catch (error) {
      setFeedback({ tone: 'error', text: mapFirebaseAuthError(error) });
    }
  };

  const handleGoogleLogin = async () => {
    setFeedback(null);
    setIsGoogleLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      setFeedback({ tone: 'error', text: mapFirebaseAuthError(error) });
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const busy = isSubmitting || isGoogleLoading;

  return (
    <div className="min-h-screen relative overflow-hidden bg-[#0A1322] text-white flex items-center justify-center p-5 sm:p-8">
      {/* Atmospheric Radial Slate Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 68% 68% at 50% 50%, rgba(15,118,110, 0.28) 0%, rgba(15, 29, 52, 0.55) 45%, rgba(9, 17, 30, 0.98) 100%)',
        }}
      />

      {/* Subtle Geometric P2P Mesh Network Lines (Bottom-Left) */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-0 w-[440px] h-[340px] text-teal-400/20"
        viewBox="0 0 440 340"
        fill="none"
      >
        <g stroke="currentColor" strokeWidth="1">
          <line x1="28" y1="290" x2="115" y2="215" />
          <line x1="115" y1="215" x2="210" y2="265" />
          <line x1="115" y1="215" x2="155" y2="128" />
          <line x1="155" y1="128" x2="265" y2="175" />
          <line x1="210" y1="265" x2="265" y2="175" />
          <line x1="265" y1="175" x2="355" y2="245" />
          <line x1="210" y1="265" x2="355" y2="245" />
          <line x1="28" y1="290" x2="210" y2="265" />
          <line x1="58" y1="178" x2="155" y2="128" />
          <line x1="58" y1="178" x2="115" y2="215" />
          <line x1="58" y1="178" x2="28" y2="290" />
          <line x1="155" y1="128" x2="238" y2="85" />
          <line x1="238" y1="85" x2="265" y2="175" />
        </g>
        <g fill="#38BDF8" fillOpacity="0.45">
          <circle cx="28" cy="290" r="3" />
          <circle cx="58" cy="178" r="2.5" />
          <circle cx="115" cy="215" r="3.5" />
          <circle cx="155" cy="128" r="3" />
          <circle cx="210" cy="265" r="3" />
          <circle cx="265" cy="175" r="3.5" />
          <circle cx="355" cy="245" r="2.5" />
          <circle cx="238" cy="85" r="2.5" />
        </g>
      </svg>

      {/* Subtle Geometric P2P Mesh Network Lines (Top-Right) */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute top-0 right-0 w-[460px] h-[360px] text-teal-400/20"
        viewBox="0 0 460 360"
        fill="none"
      >
        <g stroke="currentColor" strokeWidth="1">
          <line x1="190" y1="45" x2="295" y2="95" />
          <line x1="295" y1="95" x2="395" y2="48" />
          <line x1="295" y1="95" x2="335" y2="195" />
          <line x1="335" y1="195" x2="430" y2="140" />
          <line x1="395" y1="48" x2="430" y2="140" />
          <line x1="335" y1="195" x2="412" y2="265" />
          <line x1="215" y1="155" x2="295" y2="95" />
          <line x1="215" y1="155" x2="335" y2="195" />
          <line x1="125" y1="98" x2="190" y2="45" />
          <line x1="125" y1="98" x2="215" y2="155" />
        </g>
        <g fill="#38BDF8" fillOpacity="0.45">
          <circle cx="190" cy="45" r="2.5" />
          <circle cx="295" cy="95" r="3.5" />
          <circle cx="395" cy="48" r="2.5" />
          <circle cx="335" cy="195" r="3" />
          <circle cx="430" cy="140" r="3" />
          <circle cx="412" cy="265" r="2.5" />
          <circle cx="215" cy="155" r="3" />
          <circle cx="125" cy="98" r="2.5" />
        </g>
      </svg>

      {/* Centered Frosted Dark-Glass Sign-In Card */}
      <div className="relative z-10 w-full flex justify-center">
        <div className="relative w-full max-w-[430px]">
          {/* Ambient Card Edge Glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-0.5 rounded-2xl bg-gradient-to-b from-teal-400/30 via-teal-500/15 to-teal-400/25 blur-sm opacity-75"
          />

            <div className="relative rounded-2xl bg-[#162235]/88 backdrop-blur-xl border border-slate-700/80 shadow-[0_28px_70px_-15px_rgba(2,6,23,0.9)] p-7 sm:p-8 space-y-5">
              {/* Centered Brand Crest */}
              <div className="text-center space-y-3">
                <div className="w-28 h-28 mx-auto rounded-3xl bg-white p-2 shadow-lg ring-1 ring-white/40 flex items-center justify-center overflow-hidden">
                  <img
                    src={LOGO_URL}
                    alt="SEDS Shield Logo"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div>
                  <div className="text-2xl font-bold tracking-[0.14em] leading-none">
                    <span className="text-white">SE</span>
                    <span className="text-[#38BDF8]">DS</span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1.5 font-medium">
                    Silent Emergency Detection System
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                <h2 className="text-lg font-semibold text-white tracking-tight">
                  {authMode === 'signin' ? 'Sign In' : 'Create Account'}
                </h2>

                {feedback && (
                  <div
                    role="alert"
                    className={`px-3 py-2.5 rounded-lg text-xs border ${
                      feedback.tone === 'error'
                        ? 'bg-amber-950/60 border-amber-500/40 text-amber-200'
                        : 'bg-teal-950/60 border-teal-500/40 text-teal-200'
                    }`}
                  >
                    {feedback.text}
                  </div>
                )}

                <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
                  {authMode === 'signup' && (
                    <div className="space-y-1.5">
                      <label
                        htmlFor="seds-name"
                        className="block text-xs font-medium text-slate-200"
                      >
                        Full Name
                      </label>
                      <div className="relative">
                        <UserIcon
                          className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          id="seds-name"
                          type="text"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Enter your name"
                          autoComplete="name"
                          className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-slate-900/65 border border-slate-600/75 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-teal-400 focus:ring-1 focus:ring-teal-400/50 transition-colors"
                        />
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label
                      htmlFor="seds-email"
                      className="block text-xs font-medium text-slate-200"
                    >
                      Email
                    </label>
                    <div className="relative">
                      <Mail
                        className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="seds-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Enter your email"
                        autoComplete="email"
                        required
                        className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-slate-900/65 border border-slate-600/75 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-teal-400 focus:ring-1 focus:ring-teal-400/50 transition-colors"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="seds-password"
                        className="block text-xs font-medium text-slate-200"
                      >
                        Password
                      </label>
                      {authMode === 'signin' && (
                        <button
                          type="button"
                          onClick={() => void handleForgotPassword()}
                          className="text-xs font-medium text-teal-400 hover:text-teal-300 transition-colors cursor-pointer"
                        >
                          Forgot Password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock
                        className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="seds-password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        autoComplete={
                          authMode === 'signin' ? 'current-password' : 'new-password'
                        }
                        required
                        minLength={6}
                        className="w-full pl-9 pr-10 py-2.5 rounded-lg bg-slate-900/65 border border-slate-600/75 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-teal-400 focus:ring-1 focus:ring-teal-400/50 transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Silent Mode Switch */}
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <div>
                      <div className="text-xs font-semibold text-white">Silent Mode</div>
                      <div className="text-[11px] text-slate-400">
                        Discreet login without sound or alerts
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={silentMode}
                      aria-label="Toggle Silent Mode"
                      onClick={onToggleSilentMode}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                        silentMode
                          ? 'bg-teal-500 border-teal-400'
                          : 'bg-slate-700 border-slate-600'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                          silentMode ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 px-4 rounded-lg bg-gradient-to-r from-[#0F766E] to-[#5EEAD4] hover:from-[#115E59] hover:to-[#0F766E] disabled:opacity-60 text-white text-sm font-semibold shadow-[0_10px_28px_-6px_rgba(20,184,166,0.5)] transition-all cursor-pointer"
                  >
                    {isSubmitting
                      ? authMode === 'signin'
                        ? 'Signing In...'
                        : 'Creating Account...'
                      : authMode === 'signin'
                        ? 'Sign In'
                        : 'Create Account'}
                  </button>
                </form>

                {/* Quick Google Sign-In & Offline Demo Row */}
                <div className="space-y-2.5 pt-1">
                  <div className="relative flex items-center justify-center">
                    <div className="border-t border-slate-700/80 w-full" />
                    <span className="px-2.5 bg-[#162235] text-[11px] font-medium text-slate-400">
                      or continue with
                    </span>
                    <div className="border-t border-slate-700/80 w-full" />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleGoogleLogin()}
                      className="py-2 px-3 rounded-lg bg-slate-900/75 border border-slate-700 hover:border-slate-500 text-xs font-medium text-slate-100 flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                    >
                      <svg
                        className="w-3.5 h-3.5 shrink-0"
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
                      <span>{isGoogleLoading ? 'Opening...' : 'Google'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={onContinueOffline}
                      className="py-2 px-3 rounded-lg bg-slate-900/75 border border-slate-700 hover:border-teal-500/50 text-xs font-medium text-teal-200 flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                    >
                      <Play className="w-3.5 h-3.5 text-teal-400 shrink-0" aria-hidden="true" />
                      <span>Offline Demo</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="pt-1 text-center text-xs text-slate-400">
                {authMode === 'signin' ? (
                  <>
                    New to SEDS?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('signup');
                        setFeedback(null);
                      }}
                      className="text-teal-400 hover:text-teal-300 font-medium cursor-pointer"
                    >
                      Create an account
                    </button>
                  </>
                ) : (
                  <>
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('signin');
                        setFeedback(null);
                      }}
                      className="text-teal-400 hover:text-teal-300 font-medium cursor-pointer"
                    >
                      Sign in
                    </button>
                  </>
                )}
              </div>
          </div>
        </div>
      </div>
    </div>
  );
};
