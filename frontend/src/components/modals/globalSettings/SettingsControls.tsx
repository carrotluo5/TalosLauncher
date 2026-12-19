import type { ReactNode } from 'react';

export function SettingsGroup({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      {title && <h3 className="px-1 text-xs font-semibold text-zinc-300">{title}</h3>}
      <div className="divide-y divide-white/8 overflow-hidden rounded-xl border border-white/10 bg-white/[0.025]">
        {children}
      </div>
    </section>
  );
}

export function SettingsToggle({
  title,
  checked,
  onChange,
  badge,
  description,
}: {
  title: string;
  checked: boolean;
  onChange: (val: boolean) => void;
  badge?: string;
  description?: string;
}) {
  return (
    <label className="flex min-h-[42px] cursor-pointer items-center justify-between gap-4 px-3.5 py-2 transition-colors hover:bg-white/5 focus-within:bg-white/5">
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-medium leading-5 text-zinc-100">
          {title}
          {badge && (
            <span className="rounded-md bg-white/8 px-1.5 text-[11px] font-normal leading-[18px] text-zinc-300">{badge}</span>
          )}
        </span>
        {description && (
          <span className="mt-0.5 block text-balance text-xs leading-[18px] text-zinc-400">{description}</span>
        )}
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-5 w-9 shrink-0 appearance-none rounded-full bg-white/20 p-[3px] transition-colors before:block before:size-3.5 before:rounded-full before:bg-zinc-100 before:shadow-sm before:transition-transform checked:bg-[var(--accent)] checked:before:translate-x-4 checked:before:bg-[var(--accent-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] motion-reduce:before:transition-none"
      />
    </label>
  );
}
