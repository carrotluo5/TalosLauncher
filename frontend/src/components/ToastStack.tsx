import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useLauncherStore } from '../store/useLauncherStore';

export function ToastStack() {
  const toasts = useLauncherStore((s) => s.toasts);
  const dismissToast = useLauncherStore((s) => s.dismissToast);

  return (
    <div className="pointer-events-none fixed left-1/2 top-4 z-[100] flex max-w-[420px] -translate-x-1/2 flex-col items-center gap-2">
      <AnimatePresence>
        {toasts.map((t) => {
          const Icon =
            t.kind === 'success'
              ? CheckCircle2
              : t.kind === 'error' || t.kind === 'warn'
                ? AlertCircle
                : Info;

          const toneClass =
            t.kind === 'error'
              ? 'bg-[#261B1D]/95 text-red-100 ring-1 ring-red-400/25'
              : t.kind === 'warn'
                ? 'bg-[#25211B]/95 text-amber-100 ring-1 ring-amber-400/25'
                : t.kind === 'success'
                  ? 'bg-[#1E1F26]/95 text-zinc-100 ring-1 ring-white/14'
                  : 'bg-[#1E1F26]/95 text-zinc-100 ring-1 ring-white/12';

          const iconClass =
            t.kind === 'error'
              ? 'text-red-400'
              : t.kind === 'warn'
                ? 'text-amber-300'
                : t.kind === 'info'
                  ? 'text-zinc-300'
                  : '';

          return (
            <motion.div
              key={t.id}
              data-testid="toast-item"
              data-toast-kind={t.kind}
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              className={`pointer-events-auto flex items-start gap-2.5 rounded-[14px] px-4 py-2.5 text-xs shadow-2xl backdrop-blur-md ${toneClass}`}
            >
              <Icon
                className={`mt-0.5 h-4 w-4 shrink-0 ${iconClass}`}
                style={t.kind === 'success' ? { color: 'var(--accent)' } : undefined}
              />
              <p className="min-w-0 flex-1 leading-relaxed break-words">
                {t.message}
              </p>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="shrink-0 opacity-60 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
