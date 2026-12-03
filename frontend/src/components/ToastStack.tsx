import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useLauncherStore } from '../store/useLauncherStore';

export function ToastStack() {
  const toasts = useLauncherStore((s) => s.toasts);
  const dismissToast = useLauncherStore((s) => s.dismissToast);

  return (
    <div className="pointer-events-none fixed right-6 top-14 z-[100] flex flex-col gap-2 max-w-[360px]">
      <AnimatePresence>
        {toasts.map((t) => {
          const Icon =
            t.kind === 'success'
              ? CheckCircle2
              : t.kind === 'error' || t.kind === 'warn'
                ? AlertCircle
                : Info;
          const border =
            t.kind === 'error'
              ? 'border-red-500/45 bg-red-950/85 text-red-100'
              : t.kind === 'warn'
                ? 'border-amber-400/45 bg-amber-950/85 text-amber-100'
                : t.kind === 'success'
                  ? 'border-emerald-500/45 bg-emerald-950/85 text-emerald-100'
                  : 'border-white/15 bg-[#10141F]/90 text-zinc-100';

          return (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 24 }}
              className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs shadow-2xl backdrop-blur-md ${border}`}
            >
              <Icon className="mt-0.5 h-4 w-4 shrink-0" />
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
