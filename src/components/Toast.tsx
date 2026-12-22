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
      ? 'text-[#FF3B5C]'
      : toast.tone === 'info'
      ? 'text-zinc-300'
      : 'text-[#10B981]';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-16 left-1/2 -translate-x-1/2 z-[120] max-w-[92vw] sm:max-w-md pointer-events-none animate-fade-in"
    >
      <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-[#1C1C26]/95 backdrop-blur-md border border-white/15 shadow-2xl text-sm text-white">
        <Icon className={`w-4 h-4 shrink-0 ${iconColor}`} />
        <span className="truncate">{toast.text}</span>
      </div>
    </div>
  );
}
