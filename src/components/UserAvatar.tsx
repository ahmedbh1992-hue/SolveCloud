import { useEffect, useState } from 'react';
import { User } from 'lucide-react';
import { isLegacyDefaultReelCover } from '../lib/videoUrl';

interface UserAvatarProps {
  src?: string | null;
  name?: string | null;
  username?: string | null;
  className?: string;
  textClassName?: string;
  iconClassName?: string;
  /** Allow legacy headphones image only for built-in showcase demo items. */
  allowLegacyDefault?: boolean;
}

function getSafeAvatarSrc(src?: string | null, allowLegacyDefault?: boolean): string {
  const trimmed = (src || '').trim();
  if (!trimmed) return '';
  if (!allowLegacyDefault && isLegacyDefaultReelCover(trimmed)) return '';
  return trimmed;
}

function getAvatarInitials(name?: string | null, username?: string | null): string {
  const raw = (name || username || '').replace(/^@+/, '').trim();
  if (!raw) return '';
  // Single Arabic character looks cleaner and sharper inside circular avatars
  if (/[\u0600-\u06FF]/.test(raw)) {
    const first = Array.from(raw)[0];
    return first || '';
  }
  const parts = raw.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    const a = Array.from(parts[0])[0] || '';
    const b = Array.from(parts[1])[0] || '';
    return `${a}${b}`.toUpperCase();
  }
  return (Array.from(parts[0])[0] || '').toUpperCase();
}

export function UserAvatar({
  src,
  name,
  username,
  className = 'w-10 h-10',
  textClassName = 'text-sm',
  iconClassName = 'w-4 h-4',
  allowLegacyDefault = false,
}: UserAvatarProps) {
  const safeSrc = getSafeAvatarSrc(src, allowLegacyDefault);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [safeSrc]);

  const showImage = Boolean(safeSrc && !failed);
  const initials = getAvatarInitials(name, username);
  const altText = (name || username || 'User').trim();

  if (showImage) {
    return (
      <img
        src={safeSrc}
        alt={altText}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${className} rounded-full object-cover border border-white/15 shrink-0`}
      />
    );
  }

  return (
    <div
      role="img"
      aria-label={altText}
      className={`${className} rounded-full border border-white/15 bg-gradient-to-br from-zinc-700 to-zinc-800 text-zinc-100 font-bold flex items-center justify-center shrink-0 select-none`}
    >
      {initials ? (
        <span className={`${textClassName} leading-none`}>{initials}</span>
      ) : (
        <User className={`${iconClassName} text-zinc-300`} />
      )}
    </div>
  );
}
