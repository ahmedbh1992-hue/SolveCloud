import React, { useEffect, useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  User,
  AtSign,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Smartphone,
  Tablet,
  Monitor,
  KeyRound,
} from 'lucide-react';
import type { Language, UserProfile } from '../types';
import { detectDevice } from '../lib/device';
import {
  checkUsernameAvailabilityRemote,
  loginUser,
  normalizeUsername,
  recoverAccountWithCode,
  registerUser,
  type UsernameAvailabilityResult,
} from '../services/authService';

interface PasswordAuthFormProps {
  lang: Language;
  onSuccess: (message: string, user: UserProfile) => void;
}

export function PasswordAuthForm({ lang, onSuccess }: PasswordAuthFormProps) {
  const device = useMemo(() => detectDevice(lang), [lang]);
  const [mode, setMode] = useState<'signin' | 'signup' | 'recover'>('signin');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [needsRecovery, setNeedsRecovery] = useState(false);
  const [availability, setAvailability] = useState<{
    state: 'idle' | 'checking' | 'available' | 'taken';
    reason?: UsernameAvailabilityResult['reason'];
  }>({ state: 'idle' });

  const DeviceIcon =
    device.deviceType === 'mobile'
      ? Smartphone
      : device.deviceType === 'tablet'
      ? Tablet
      : Monitor;

  const deviceTypeLabel =
    device.deviceType === 'mobile'
      ? lang === 'ar'
        ? 'جوال'
        : 'Mobile'
      : device.deviceType === 'tablet'
      ? lang === 'ar'
        ? 'جهاز لوحي'
        : 'Tablet'
      : lang === 'ar'
      ? 'حاسوب'
      : 'Desktop';

  const normalized = normalizeUsername(username);
  const showAvailability = mode === 'signup' && normalized.length >= 3;

  useEffect(() => {
    if (!showAvailability) {
      setAvailability({ state: 'idle' });
      return;
    }
    let cancelled = false;
    setAvailability({ state: 'checking' });
    const timer = window.setTimeout(async () => {
      const res = await checkUsernameAvailabilityRemote(normalized);
      if (cancelled) return;
      setAvailability({
        state: res.available ? 'available' : 'taken',
        reason: res.reason,
      });
    }, 280);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [showAvailability, normalized]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText('');
    setNeedsRecovery(false);
    setSubmitting(true);

    try {
      const result =
        mode === 'signin'
          ? await loginUser({ username, password, lang })
          : mode === 'signup'
          ? await registerUser({ username, password, displayName, lang })
          : await recoverAccountWithCode({
              username,
              recoveryCode,
              newPassword: password,
              lang,
            });

      if (!result.ok || !result.user) {
        setErrorText(
          result.error || (lang === 'ar' ? 'حدث خطأ، حاول مجدداً.' : 'Something went wrong.')
        );
        if (result.errorCode === 'LEGACY_CREDENTIAL_NOT_SYNCED') {
          setNeedsRecovery(true);
        }
        return;
      }

      setPassword('');
      setRecoveryCode('');
      onSuccess(
        mode === 'signin'
          ? lang === 'ar'
            ? `مرحباً بعودتك، ${result.user.displayName}`
            : `Welcome back, ${result.user.displayName}`
          : mode === 'recover'
          ? lang === 'ar'
            ? `تم تفعيل ومزامنة حسابك (@${result.user.username}) مع الحفاظ على جميع منشوراتك`
            : `Account @${result.user.username} recovered and synced with all existing posts`
          : lang === 'ar'
          ? `تم إنشاء حسابك (@${result.user.username}) وتسجيل الدخول تلقائياً`
          : `Account @${result.user.username} created and signed in`,
        result.user
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 text-start" autoComplete="on">
      {/* Detected Device Indicator */}
      <div className="flex items-center gap-3 p-3 rounded-2xl bg-white/[0.03] border border-white/10">
        <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
          <DeviceIcon className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-zinc-100 truncate">{device.model}</span>
            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 shrink-0">
              {deviceTypeLabel}
            </span>
          </div>
          <p className="text-[11px] text-zinc-400 truncate font-mono" dir="ltr">
            {device.os} • {device.browser}
          </p>
        </div>
      </div>

      {/* Mode Switch */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-white/[0.03] border border-white/10">
        <button
          type="button"
          onClick={() => {
            setMode('signin');
            setErrorText('');
            setNeedsRecovery(false);
          }}
          className={`min-h-[40px] rounded-xl text-xs font-semibold transition-all ${
            mode === 'signin' || mode === 'recover'
              ? 'bg-gradient-to-b from-rose-500 to-rose-600 text-white shadow-md shadow-rose-500/20'
              : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
          }`}
        >
          {lang === 'ar' ? 'تسجيل الدخول' : 'Sign In'}
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('signup');
            setErrorText('');
            setNeedsRecovery(false);
          }}
          className={`min-h-[40px] rounded-xl text-xs font-semibold transition-all ${
            mode === 'signup'
              ? 'bg-gradient-to-b from-rose-500 to-rose-600 text-white shadow-md shadow-rose-500/20'
              : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
          }`}
        >
          {lang === 'ar' ? 'إنشاء حساب جديد' : 'Create Account'}
        </button>
      </div>

      {mode === 'recover' && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-sky-500/10 border border-sky-400/30 text-xs text-sky-200">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <KeyRound className="w-3.5 h-3.5 shrink-0" />
            <span>
              {lang === 'ar' ? 'تفعيل ومزامنة حساب برمز الأدمن' : 'Activate / Recover with Admin Code'}
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setErrorText('');
            }}
            className="text-[11px] font-semibold text-sky-300 hover:text-white underline shrink-0"
          >
            {lang === 'ar' ? 'رجوع' : 'Back'}
          </button>
        </div>
      )}

      {/* Display Name (Sign Up only) */}
      {mode === 'signup' && (
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-zinc-300">
            {lang === 'ar' ? 'اسم العرض' : 'Display Name'}
          </label>
          <div className="relative">
            <User className="w-4 h-4 text-zinc-500 absolute top-1/2 -translate-y-1/2 start-3.5" />
            <input
              type="text"
              required
              minLength={2}
              maxLength={50}
              value={displayName}
              onChange={(e) => {
                setDisplayName(e.target.value);
                setErrorText('');
              }}
              placeholder={lang === 'ar' ? 'مثال: أحمد بنعلي' : 'e.g. Alex Carter'}
              className="w-full min-h-[46px] bg-white/[0.04] border border-white/10 rounded-xl ps-10 pe-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25 transition-colors"
            />
          </div>
        </div>
      )}

      {/* Username */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-medium text-zinc-300">
            {lang === 'ar' ? 'اسم المستخدم (Username)' : 'Username'}
          </label>
          {showAvailability && availability.state !== 'idle' && (
            <span
              className={`text-[11px] font-medium inline-flex items-center gap-1 px-2 py-0.5 rounded-full border ${
                availability.state === 'checking'
                  ? 'bg-white/[0.06] border-white/15 text-zinc-300'
                  : availability.state === 'available'
                  ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
              }`}
            >
              {availability.state === 'checking' ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>{lang === 'ar' ? 'جارٍ التحقق...' : 'Checking...'}</span>
                </>
              ) : availability.state === 'available' ? (
                <>
                  <CheckCircle2 className="w-3 h-3" />
                  <span>{lang === 'ar' ? 'متاح' : 'Available'}</span>
                </>
              ) : (
                <>
                  <AlertCircle className="w-3 h-3" />
                  <span>{lang === 'ar' ? 'مستخدم مسبقاً' : 'Taken'}</span>
                </>
              )}
            </span>
          )}
        </div>
        <div className="relative">
          <AtSign className="w-4 h-4 text-zinc-500 absolute top-1/2 -translate-y-1/2 start-3.5" />
          <input
            type="text"
            dir="ltr"
            required
            minLength={3}
            maxLength={28}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="username"
            value={username}
            onChange={(e) => {
              setUsername(e.target.value);
              setErrorText('');
            }}
            placeholder="ahmed_reels"
            className="w-full min-h-[46px] bg-white/[0.04] border border-white/10 rounded-xl ps-10 pe-3.5 text-sm text-zinc-100 font-mono placeholder:text-zinc-500 focus:outline-none focus:border-white/25 transition-colors"
          />
        </div>
        {mode === 'signup' &&
        (availability.reason === 'remote_user' || availability.reason === 'remote_reel') ? (
          <p className="text-[11px] text-amber-300">
            {lang === 'ar'
              ? `اسم المستخدم (@${normalized}) مرتبط بملف عام موجود. سجّل الدخول أو اختر اسماً آخر.`
              : `@${normalized} is linked to an existing public profile. Sign in or choose another username.`}
          </p>
        ) : mode === 'signup' ? (
          <p className="text-[11px] text-zinc-500">
            {lang === 'ar'
              ? 'حروف إنجليزية صغيرة، أرقام، أو شرطة سفلية (_) فقط.'
              : 'Lowercase letters, numbers, or underscore (_) only.'}
          </p>
        ) : null}
      </div>

      {/* One-Time Recovery Code (Recover mode only) */}
      {mode === 'recover' && (
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-zinc-300">
            {lang === 'ar' ? 'رمز الاسترداد من الأدمن' : 'Admin Recovery Code'}
          </label>
          <div className="relative">
            <KeyRound className="w-4 h-4 text-sky-400 absolute top-1/2 -translate-y-1/2 start-3.5" />
            <input
              type="text"
              dir="ltr"
              required
              value={recoveryCode}
              onChange={(e) => {
                setRecoveryCode(e.target.value.toUpperCase());
                setErrorText('');
              }}
              placeholder="XXXX-XXXX"
              className="w-full min-h-[46px] bg-white/[0.04] border border-sky-400/35 rounded-xl ps-10 pe-3.5 text-sm text-sky-100 font-mono tracking-wider placeholder:text-zinc-500 focus:outline-none focus:border-sky-300/60 transition-colors"
            />
          </div>
        </div>
      )}

      {/* Password */}
      <div className="space-y-1.5">
        <label className="text-xs font-medium text-zinc-300">
          {mode === 'recover'
            ? lang === 'ar'
              ? 'كلمة المرور الجديدة'
              : 'New Password'
            : lang === 'ar'
            ? 'كلمة المرور'
            : 'Password'}
        </label>
        <div className="relative">
          <Lock className="w-4 h-4 text-zinc-500 absolute top-1/2 -translate-y-1/2 start-3.5" />
          <input
            type={showPassword ? 'text' : 'password'}
            dir="ltr"
            required
            minLength={mode === 'signup' || mode === 'recover' ? 6 : 1}
            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setErrorText('');
            }}
            placeholder="••••••••"
            className="w-full min-h-[46px] bg-white/[0.04] border border-white/10 rounded-xl ps-10 pe-11 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25 transition-colors"
          />
          <button
            type="button"
            onClick={() => setShowPassword((s) => !s)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            className="absolute top-1/2 -translate-y-1/2 end-2.5 p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 transition-colors"
          >
            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <p className="text-[11px] text-zinc-500 flex items-center gap-1.5">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span>
          {lang === 'ar'
            ? 'تُشفّر كلمة المرور بـ SHA-256 وتُزامَن بشكل آمن عبر جميع الأجهزة.'
            : 'Password is salted & SHA-256 hashed and synced securely across devices.'}
        </span>
      </p>

      {errorText && (
        <div
          className={`rounded-xl border px-3 py-2.5 text-xs space-y-2 ${
            needsRecovery
              ? 'bg-amber-500/10 border-amber-400/35 text-amber-200'
              : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
          }`}
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{errorText}</span>
          </div>
          {needsRecovery && (
            <button
              type="button"
              onClick={() => {
                setMode('recover');
                setErrorText('');
                setNeedsRecovery(false);
                setPassword('');
              }}
              className="w-full h-9 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <KeyRound className="w-3.5 h-3.5 shrink-0" />
              <span>
                {lang === 'ar'
                  ? 'استرداد / تفعيل الحساب برمز الأدمن'
                  : 'Recover / Activate with Admin Code'}
              </span>
            </button>
          )}
        </div>
      )}

      <button
        type="submit"
        disabled={
          submitting ||
          (mode === 'signup' && showAvailability && availability.state === 'checking')
        }
        className="w-full min-h-[46px] rounded-xl bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 disabled:opacity-50 text-white text-sm font-semibold shadow-lg shadow-rose-500/20 transition-all"
      >
        {submitting
          ? lang === 'ar'
            ? 'جارٍ التحقق...'
            : 'Verifying...'
          : mode === 'signin'
          ? lang === 'ar'
            ? 'تسجيل الدخول'
            : 'Sign In'
          : mode === 'recover'
          ? lang === 'ar'
            ? 'تفعيل الحساب وتسجيل الدخول'
            : 'Activate & Sign In'
          : lang === 'ar'
          ? 'إنشاء الحساب والدخول'
          : 'Create Account'}
      </button>

      {mode === 'signin' && (
        <div className="text-center">
          <button
            type="button"
            onClick={() => {
              setMode('recover');
              setErrorText('');
              setNeedsRecovery(false);
              setPassword('');
            }}
            className="text-xs text-sky-300 hover:text-sky-200 underline-offset-4 hover:underline inline-flex items-center gap-1 transition-colors"
          >
            <KeyRound className="w-3 h-3" />
            <span>
              {lang === 'ar'
                ? 'لديك رمز استرداد / تفعيل حساب؟'
                : 'Have a recovery / activation code?'}
            </span>
          </button>
        </div>
      )}
    </form>
  );
}
