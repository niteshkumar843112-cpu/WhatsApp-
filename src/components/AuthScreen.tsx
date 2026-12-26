import React, { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Camera, Check, MessageCircle, Moon, Phone, ShieldCheck, Sun } from 'lucide-react';
import type { UserProfile } from '../types';
import { PRESET_AVATARS, apiRequest, formatPhoneDisplay, uploadFile } from '../utils/api';
import { Avatar } from './Avatar';

interface AuthScreenProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onAuthenticated: (token: string, user: UserProfile) => void;
}

type Step = 'phone' | 'otp' | 'profile';

const QUICK_ACCOUNTS = [
  { name: 'Aarav Sharma', phone: '9820111223', avatar: PRESET_AVATARS[0].url },
  { name: 'Priya Nair', phone: '9876544332', avatar: PRESET_AVATARS[1].url },
  { name: 'Rohan Kulkarni', phone: '9811177889', avatar: PRESET_AVATARS[2].url },
];

export const AuthScreen: React.FC<AuthScreenProps> = ({ theme, onToggleTheme, onAuthenticated }) => {
  const [step, setStep] = useState<Step>('phone');
  const [phoneInput, setPhoneInput] = useState('');
  const [normalizedPhone, setNormalizedPhone] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [previewOtp, setPreviewOtp] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Temporary session held in memory for profile onboarding
  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [pendingUser, setPendingUser] = useState<UserProfile | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [aboutText, setAboutText] = useState('Available on WhatsApp 0.2 Indian');
  const [avatarUrl, setAvatarUrl] = useState(PRESET_AVATARS[0].url);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleRequestOtp = async (overridePhone?: string) => {
    const raw = (overridePhone ?? phoneInput).replace(/\D/g, '');
    if (raw.length !== 10) {
      setError('Please enter a valid 10-digit Indian mobile number.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ phone: string; previewOtp: string }>('/api/auth/request-otp', {
        method: 'POST',
        body: { phone: raw },
      });
      setPhoneInput(raw);
      setNormalizedPhone(res.phone);
      setPreviewOtp(res.previewOtp);
      setOtpInput('');
      setStep('otp');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = otpInput.replace(/\D/g, '');
    if (cleaned.length !== 6) {
      setError('Enter the 6-digit OTP code.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{
        token: string;
        needsProfileSetup: boolean;
        user: UserProfile;
      }>('/api/auth/verify-otp', {
        method: 'POST',
        body: { phone: normalizedPhone || phoneInput, otp: cleaned },
      });

      if (res.needsProfileSetup) {
        setPendingToken(res.token);
        setPendingUser(res.user);
        setDisplayName('');
        setStep('profile');
      } else {
        onAuthenticated(res.token, res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !pendingToken) return;
    setUploadingAvatar(true);
    setError('');
    try {
      const uploaded = await uploadFile(file, file.name, pendingToken);
      setAvatarUrl(uploaded.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload photo.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingToken || !pendingUser) return;
    if (!displayName.trim()) {
      setError('Please enter your name to continue.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ me: UserProfile }>('/api/me/profile', {
        method: 'PATCH',
        token: pendingToken,
        body: {
          name: displayName.trim(),
          about: aboutText.trim() || 'Available on WhatsApp 0.2 Indian',
          avatarUrl,
        },
      });
      onAuthenticated(pendingToken, res.me);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#F2F5F3] dark:bg-[#0B141A] text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Subtle Top Strip */}
      <header className="w-full max-w-6xl mx-auto px-6 py-5 flex items-center justify-between gap-8">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <div className="h-9 w-9 rounded-xl bg-[#0B6E4F] dark:bg-[#00A884] text-white dark:text-[#0B141A] flex items-center justify-center">
            <MessageCircle className="h-5 w-5" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight">WhatsApp 0.2 Indian</span>
        </div>

        <button
          onClick={onToggleTheme}
          className="min-h-[40px] min-w-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B21] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#202C33] transition-colors flex items-center gap-2 text-sm font-medium whitespace-nowrap shrink-0"
          aria-label="Toggle theme"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          <span className="hidden sm:inline">{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
        </button>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-6 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-center">
        {/* Left Editorial Hero */}
        <div className="lg:col-span-6 space-y-6">
          <p className="text-sm font-medium text-[#0B6E4F] dark:text-[#00A884]">
            Chat · Video Call · Voice Call · Status
          </p>
          <h1
            className="font-display text-4xl sm:text-5xl font-bold tracking-tight leading-[1.1] text-slate-900 dark:text-white"
            style={{ textWrap: 'balance' }}
          >
            Private conversations built for everyday India.
          </h1>
          <p className="text-base leading-relaxed text-slate-600 dark:text-slate-300 max-w-xl">
            Sign in with your +91 mobile number and OTP to start personal chats, manage groups with admin controls, post 24-hour status stories, share photos, documents, voice notes, and place live voice or video calls.
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-4 pt-4 border-t border-slate-200 dark:border-slate-800">
            <div>
              <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">Real-Time Sync</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Chats, ticks & live presence</p>
            </div>
            <div>
              <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">Full Privacy</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Last seen, block & report</p>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">Chat Backup</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Snapshots & JSON export</p>
            </div>
          </div>

          <div className="pt-2">
            <img
              src="/src/assets/images/status_varanasi_1798308977133.jpg"
              alt="Golden sunrise at Varanasi ghats"
              referrerPolicy="no-referrer"
              className="hidden lg:block w-full h-56 object-cover rounded-2xl shadow-sm"
            />
          </div>
        </div>

        {/* Right Sign-In Card */}
        <div className="lg:col-span-6 w-full max-w-md lg:ml-auto">
          <div className="bg-white dark:bg-[#111B21] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-6 sm:p-8">
            {step === 'phone' && (
              <div className="space-y-6">
                <div>
                  <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                    Login with Mobile Number
                  </h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                    Enter your 10-digit Indian phone number to receive a 6-digit OTP.
                  </p>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleRequestOtp();
                  }}
                  className="space-y-4"
                >
                  <div>
                    <label htmlFor="phone-input" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Mobile Number
                    </label>
                    <div className="flex items-center rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] overflow-hidden focus-within:ring-2 focus-within:ring-[#0B6E4F] dark:focus-within:ring-[#00A884] focus-within:border-transparent">
                      <span className="px-3.5 py-3 text-sm font-mono font-medium text-slate-600 dark:text-slate-300 border-r border-slate-200 dark:border-slate-700 select-none">
                        IN +91
                      </span>
                      <input
                        id="phone-input"
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        placeholder="98201 11223"
                        value={phoneInput}
                        onChange={(e) => setPhoneInput(e.target.value.replace(/\D/g, '').slice(0, 10))}
                        className="w-full px-3.5 py-3 bg-transparent text-slate-900 dark:text-white font-mono text-base tracking-wide outline-none placeholder:text-slate-400"
                        autoFocus
                      />
                    </div>
                  </div>

                  {error && (
                    <p className="text-sm text-rose-600 dark:text-rose-400" role="alert">
                      {error}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#0B6E4F] hover:bg-[#085A40] dark:bg-[#00A884] dark:hover:bg-[#029676] text-white dark:text-[#0B141A] font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                  >
                    <Phone className="h-4 w-4" />
                    <span>{loading ? 'Sending OTP...' : 'Send OTP'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>

                <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Or try a contact account (great for testing live chat in 2 tabs):
                  </p>
                  <div className="grid grid-cols-1 gap-2">
                    {QUICK_ACCOUNTS.map((acct) => (
                      <button
                        key={acct.phone}
                        type="button"
                        onClick={() => handleRequestOtp(acct.phone)}
                        className="w-full flex items-center justify-between gap-3 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-[#202C33] transition-colors text-left"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar src={acct.avatar} name={acct.name} size="sm" />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{acct.name}</p>
                            <p className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                              {formatPhoneDisplay(acct.phone)}
                            </p>
                          </div>
                        </div>
                        <ArrowRight className="h-4 w-4 text-slate-400 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {step === 'otp' && (
              <div className="space-y-6">
                <button
                  type="button"
                  onClick={() => {
                    setStep('phone');
                    setError('');
                  }}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Change number</span>
                </button>

                <div>
                  <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                    Verify OTP Code
                  </h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                    Enter the 6-digit code for{' '}
                    <span className="font-mono font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                      {formatPhoneDisplay(normalizedPhone)}
                    </span>
                  </p>
                </div>

                {previewOtp && (
                  <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs text-emerald-800 dark:text-emerald-300 font-medium">
                        Verification code preview (SMS gateway not connected)
                      </p>
                      <p className="font-mono text-xl font-semibold tracking-[0.2em] text-emerald-900 dark:text-emerald-200 tabular-nums mt-0.5">
                        {previewOtp}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setOtpInput(previewOtp)}
                      className="px-3 py-1.5 rounded-lg bg-[#0B6E4F] dark:bg-[#00A884] text-white dark:text-[#0B141A] text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      Auto-fill
                    </button>
                  </div>
                )}

                <form onSubmit={handleVerifyOtp} className="space-y-4">
                  <div>
                    <label htmlFor="otp-input" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      6-Digit OTP
                    </label>
                    <input
                      id="otp-input"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="••••••"
                      value={otpInput}
                      onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      className="w-full px-4 py-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-center font-mono text-2xl tracking-[0.45em] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#0B6E4F] dark:focus:ring-[#00A884] tabular-nums"
                      autoFocus
                    />
                  </div>

                  {error && (
                    <p className="text-sm text-rose-600 dark:text-rose-400" role="alert">
                      {error}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#0B6E4F] hover:bg-[#085A40] dark:bg-[#00A884] dark:hover:bg-[#029676] text-white dark:text-[#0B141A] font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    <span>{loading ? 'Verifying...' : 'Verify & Continue'}</span>
                  </button>
                </form>

                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => handleRequestOtp(phoneInput)}
                    className="text-sm font-medium text-[#0B6E4F] dark:text-[#00A884] hover:underline"
                  >
                    Resend OTP
                  </button>
                </div>
              </div>
            )}

            {step === 'profile' && (
              <form onSubmit={handleSaveProfile} className="space-y-6">
                <div>
                  <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                    Set Up Your Profile
                  </h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                    Add your profile photo and display name so contacts recognize you.
                  </p>
                </div>

                <div className="flex flex-col items-center gap-4">
                  <div className="relative">
                    <Avatar src={avatarUrl} name={displayName || 'You'} size="xl" />
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      disabled={uploadingAvatar}
                      className="absolute bottom-0 right-0 h-9 w-9 rounded-full bg-[#0B6E4F] dark:bg-[#00A884] text-white dark:text-[#0B141A] flex items-center justify-center shadow-sm hover:opacity-90"
                      aria-label="Upload profile photo"
                    >
                      <Camera className="h-4 w-4" />
                    </button>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleAvatarUpload}
                      className="hidden"
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    {PRESET_AVATARS.map((preset) => (
                      <button
                        key={preset.url}
                        type="button"
                        onClick={() => setAvatarUrl(preset.url)}
                        className={`rounded-full p-0.5 transition-all ${
                          avatarUrl === preset.url ? 'ring-2 ring-[#0B6E4F] dark:ring-[#00A884]' : 'opacity-70 hover:opacity-100'
                        }`}
                        title={`Use ${preset.label} style portrait`}
                      >
                        <Avatar src={preset.url} name={preset.label} size="sm" />
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setAvatarUrl('')}
                      className={`h-10 px-3 rounded-full text-xs font-medium border ${
                        avatarUrl === ''
                          ? 'border-[#0B6E4F] text-[#0B6E4F] dark:border-[#00A884] dark:text-[#00A884]'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Initials
                    </button>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <label htmlFor="profile-name" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Display Name
                    </label>
                    <input
                      id="profile-name"
                      type="text"
                      maxLength={60}
                      placeholder="e.g. Ananya Verma"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full px-3.5 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#0B6E4F] dark:focus:ring-[#00A884]"
                      autoFocus
                    />
                  </div>
                  <div>
                    <label htmlFor="profile-about" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      About
                    </label>
                    <input
                      id="profile-about"
                      type="text"
                      maxLength={160}
                      value={aboutText}
                      onChange={(e) => setAboutText(e.target.value)}
                      className="w-full px-3.5 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#202C33] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#0B6E4F] dark:focus:ring-[#00A884]"
                    />
                  </div>
                </div>

                {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}

                <button
                  type="submit"
                  disabled={loading || uploadingAvatar}
                  className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#0B6E4F] hover:bg-[#085A40] dark:bg-[#00A884] dark:hover:bg-[#029676] text-white dark:text-[#0B141A] font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                >
                  <Check className="h-4 w-4" />
                  <span>{loading ? 'Saving...' : 'Start Messaging'}</span>
                </button>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
