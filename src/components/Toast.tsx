import { CheckCircle2, AlertCircle, Info } from 'lucide-react';

export interface ToastMessage {
  id: number;
  text: string;
  tone?: 'success' | 'error' | 'info';
}

interface Props {
  toast: ToastMessage | null;
}

export function Toast({ toast }: Props) {
  if (!toast) return null;

  const Icon =
    toast.tone === 'error' ? AlertCircle : toast.tone === 'info' ? Info : CheckCircle2;
  const iconColor =
    toast.tone === 'error'
      ? 'text-rose-400'
      : toast.tone === 'info'
      ? 'text-zinc-300'
      : 'text-emerald-400';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-16 left-1/2 -translate-x-1/2 z-[120] max-w-[92vw] sm:max-w-md pointer-events-none animate-fade-in"
    >
      <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-zinc-900/85 backdrop-blur-md border border-white/10 shadow-2xl text-sm text-zinc-100">
        <Icon className={`w-4 h-4 shrink-0 ${iconColor}`} />
        <span className="truncate">{toast.text}</span>
      </div>
    </div>
  );
}
