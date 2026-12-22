import { useState } from 'react';
import {
  X,
  ExternalLink,
  ShieldCheck,
  Copy,
  Check,
  RotateCw,
  AlertTriangle,
} from 'lucide-react';
import type { Language } from '../types';
import { getTranslations } from '../lib/i18n';
import { sanitizeExternalUrl, verifyOfferLink } from '../lib/linkVerifier';

interface InAppBrowserModalProps {
  url: string | null;
  title?: string;
  promoCode?: string;
  lang: Language;
  onClose: () => void;
  onCopyPromo?: (code: string) => void;
}

export function InAppBrowserModal({
  url,
  title,
  promoCode,
  lang,
  onClose,
  onCopyPromo,
}: InAppBrowserModalProps) {
  const t = getTranslations(lang);
  const [reloadKey, setReloadKey] = useState(0);
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (!url) return null;

  const safeUrl = sanitizeExternalUrl(url);
  const verification = verifyOfferLink(url);

  const handleCopyUrl = async () => {
    if (!safeUrl) return;
    try {
      await navigator.clipboard.writeText(safeUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Clipboard fallback ignored safely
    }
  };

  return (
    <div className="fixed inset-0 z-[100] bg-black/85 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4 animate-fade-in">
      <div className="w-full h-full sm:h-[90vh] sm:max-w-4xl bg-[#14141B] sm:border border-white/15 sm:rounded-2xl flex flex-col overflow-hidden">
        {/* Browser Chrome Header */}
        <div className="flex items-center justify-between gap-2 px-3 py-2.5 bg-[#0B0B0F] border-b border-white/10 pt-safe">
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              aria-label={t.close}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg hover:bg-white/10 text-zinc-200"
            >
              <X className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              aria-label="Reload"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg hover:bg-white/10 text-zinc-300"
            >
              <RotateCw className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 min-w-0 flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#14141B] border border-white/10">
            {verification.isVerified ? (
              <ShieldCheck className="w-4 h-4 text-[#10B981] shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            <span className="text-xs text-zinc-200 truncate font-mono" dir="ltr">
              {verification.hostname || safeUrl || url}
            </span>
            <button
              type="button"
              onClick={handleCopyUrl}
              aria-label="Copy link"
              className="ms-auto text-zinc-400 hover:text-white shrink-0"
            >
              {copiedUrl ? <Check className="w-3.5 h-3.5 text-[#10B981]" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>

          {safeUrl && (
            <a
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg bg-[#FF3B5C] hover:bg-[#E62E4D] text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.openExternal}</span>
            </a>
          )}
        </div>

        {/* Verified Info Strip */}
        <div className="px-4 py-2 bg-[#14141B] border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[#10B981] font-medium whitespace-nowrap">
              {lang === 'ar' ? verification.labelAr : verification.labelEn}
            </span>
            {title && (
              <>
                <span className="text-zinc-600" aria-hidden="true">·</span>
                <span className="text-zinc-300 truncate">{title}</span>
              </>
            )}
          </div>
          {promoCode && onCopyPromo && (
            <button
              type="button"
              onClick={() => onCopyPromo(promoCode)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-white font-mono text-xs transition-colors"
            >
              <span>{promoCode}</span>
              <Copy className="w-3 h-3 text-[#FF3B5C]" />
            </button>
          )}
        </div>

        {/* Sandboxed Preview Frame */}
        <div className="relative flex-1 bg-zinc-950">
          {safeUrl ? (
            <>
              <iframe
                key={reloadKey}
                src={safeUrl}
                title={title || 'SolveReels Offer Browser'}
                sandbox="allow-scripts allow-forms allow-same-origin allow-popups"
                referrerPolicy="no-referrer"
                className="w-full h-full border-0 bg-white"
              />
              <div className="absolute bottom-3 inset-x-3 flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[#0B0B0F]/90 backdrop-blur-md border border-white/15 text-xs text-zinc-200">
                <span className="truncate">{t.browserNotice}</span>
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="text-[#FF3B5C] hover:underline font-medium whitespace-nowrap shrink-0"
                >
                  {t.openExternal}
                </a>
              </div>
            </>
          ) : (
            <div className="h-full flex flex-col items-center justify-center p-6 text-center space-y-2">
              <AlertTriangle className="w-8 h-8 text-[#FF3B5C]" />
              <p className="text-sm text-zinc-300">
                {lang === 'ar' ? 'هذا الرابط غير آمن أو غير صالح للعرض.' : 'This URL is invalid or unsafe to open.'}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
