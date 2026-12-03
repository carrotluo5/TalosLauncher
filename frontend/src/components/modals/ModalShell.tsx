import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { X } from 'lucide-react';

interface ModalShellProps {
  title: string;
  subtitle?: string;
  widthClass?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}

const MODAL_TRANSITION = {
  duration: 0.2,
  ease: [0.22, 1, 0.36, 1] as const,
};

export function ModalShell({
  title,
  subtitle,
  widthClass = 'w-[680px]',
  onClose,
  children,
  footer,
}: ModalShellProps) {
  return (
    <motion.div
      data-testid="modal-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={MODAL_TRANSITION}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-6 backdrop-blur-md"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 10 }}
        transition={MODAL_TRANSITION}
        onClick={(e) => e.stopPropagation()}
        className={`flex max-h-[85vh] max-w-[92vw] flex-col overflow-hidden rounded-[16px] bg-[#1D1E24]/95 shadow-[0_24px_80px_rgba(0,0,0,0.65)] backdrop-blur-xl ${widthClass}`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold text-white">{title}</h2>
            {subtitle && (
              <p className="mt-0.5 truncate text-xs text-zinc-400">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            data-testid="modal-close-button"
            onClick={onClose}
            className="ml-4 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>

        {footer && (
          <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-white/10 bg-black/25 px-5 py-3.5">
            {footer}
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
