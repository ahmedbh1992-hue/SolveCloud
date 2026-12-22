import React, { useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  User,
  AtSign,
  AlertCircle,
  CheckCircle2,
  Smartphone,
  Tablet,
  Monitor,
} from 'lucide-react';
import type { Language, UserProfile } from '../types';
import { detectDevice } from '../lib/device';
import {
  isUsernameAvailable,
  loginUser,
  normalizeUsername,
  registerUser,
} from '../services/authService';

interface PasswordAuthFormProps {
  lang: Language;
  onSuccess: (message: string, user: UserProfile) => void;
}

export function PasswordAuthForm({ lang, onSuccess }: PasswordAuthFormProps) {
  const device = useMemo(() => detectDevice(lang), [lang]);
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState('');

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
  const usernameFree = showAvailability ? isUsernameAvailable(normalized) : false;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText('');
    setSubmitting(true);

    try {
      const result =
        mode === 'signin'
          ? await loginUser({ username, password, lang })
          : await registerUser({ username, password, displayName, lang });

      if (!result.ok || !result.user) {
        setErrorText(
          result.error || (lang === 'ar' ? 'حدث خطأ، حاول مجدداً.' : 'Something went wrong.')
        );
        return;
      }

      setPassword('');
      onSuccess(
        mode === 'signin'
          ? lang === 'ar'
            ? `مرحباً بعودتك، ${result.user.displayName}`
            : `Welcome back, ${result.user.displayName}`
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
      <div className="flex items-center gap-3 p-3 rounded-xl bg-[#0B0B0F] border border-white/10">
        <div className="w-9 h-9 rounded-xl bg-[#10B981]/15 text-[#10B981] flex items-center justify-center shrink-0">
          <DeviceIcon className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-white truncate">{device.model}</span>
            <span className="text-[11px] font-medium text-[#10B981] shrink-0">
              {deviceTypeLabel}
            </span>
          </div>
          <p className="text-[11px] text-zinc-400 truncate font-mono" dir="ltr">
            {device.os} • {device.browser}
          </p>
        </div>
      </div>

      {/* Mode Switch */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0B0B0F] border border-white/10">
        <button
          type="button"
          onClick={() => {
            setMode('signin');
            setErrorText('');
          }}
          className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
            mode === 'signin' ? 'bg-[#FF3B5C] text-white' : 'text-zinc-400 hover:text-white'
          }`}
        >
          {lang === 'ar' ? 'تسجيل الدخول' : 'Sign In'}
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('signup');
            setErrorText('');
          }}
          className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
            mode === 'signup' ? 'bg-[#FF3B5C] text-white' : 'text-zinc-400 hover:text-white'
          }`}
        >
          {lang === 'ar' ? 'إنشاء حساب جديد' : 'Create Account'}
        </button>
      </div>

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
              className="w-full min-h-[46px] bg-[#0B0B0F] border border-white/10 rounded-xl ps-10 pe-3.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#FF3B5C]"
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
          {showAvailability && (
            <span
              className={`text-[11px] font-medium inline-flex items-center gap-1 ${
                usernameFree ? 'text-[#10B981]' : 'text-[#FF3B5C]'
              }`}
            >
              {usernameFree ? (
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
            maxLength={24}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="username"
            value={username}
            onChange={(e) => {
              setUsername(e.target.value);
              setErrorText('');
            }}
            placeholder="ahmed_reels"
            className="w-full min-h-[46px] bg-[#0B0B0F] border border-white/10 rounded-xl ps-10 pe-3.5 text-sm text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-[#FF3B5C]"
          />
        </div>
        {mode === 'signup' && (
          <p className="text-[11px] text-zinc-500">
            {lang === 'ar'
              ? 'حروف إنجليزية صغيرة، أرقام، أو شرطة سفلية (_) فقط.'
              : 'Lowercase letters, numbers, or underscore (_) only.'}
          </p>
        )}
      </div>

      {/* Password */}
      <div className="space-y-1.5">
        <label className="text-xs font-medium text-zinc-300">
          {lang === 'ar' ? 'كلمة المرور' : 'Password'}
        </label>
        <div className="relative">
          <Lock className="w-4 h-4 text-zinc-500 absolute top-1/2 -translate-y-1/2 start-3.5" />
          <input
            type={showPassword ? 'text' : 'password'}
            dir="ltr"
            required
            minLength={mode === 'signup' ? 6 : 1}
            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setErrorText('');
            }}
            placeholder="••••••••"
            className="w-full min-h-[46px] bg-[#0B0B0F] border border-white/10 rounded-xl ps-10 pe-11 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#FF3B5C]"
          />
          <button
            type="button"
            onClick={() => setShowPassword((s) => !s)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            className="absolute top-1/2 -translate-y-1/2 end-2.5 p-1.5 rounded-lg text-zinc-400 hover:text-white"
          >
            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <p className="text-[11px] text-zinc-500 flex items-center gap-1.5">
        <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
        <span>
          {lang === 'ar'
            ? 'تُشفّر كلمة المرور بـ SHA-256 وتُحفظ جلستك تلقائياً على هذا الجهاز.'
            : 'Password is hashed with SHA-256 and your session stays signed in automatically.'}
        </span>
      </p>

      {errorText && (
        <div className="flex items-start gap-2 rounded-xl bg-[#FF3B5C]/10 border border-[#FF3B5C]/30 px-3 py-2.5 text-xs text-[#FF3B5C]">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="leading-relaxed">{errorText}</span>
        </div>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="w-full min-h-[46px] rounded-xl bg-[#FF3B5C] hover:bg-[#E62E4D] disabled:opacity-50 text-white text-sm font-semibold transition-colors"
      >
        {submitting
          ? lang === 'ar'
            ? 'جارٍ التحقق...'
            : 'Verifying...'
          : mode === 'signin'
          ? lang === 'ar'
            ? 'تسجيل الدخول'
            : 'Sign In'
          : lang === 'ar'
          ? 'إنشاء الحساب والدخول'
          : 'Create Account'}
      </button>
    </form>
  );
}
