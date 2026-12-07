import * as React from "react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const variants: Record<Variant, string> = {
  primary: "bg-[var(--accent)] text-[var(--accent-ink)] hover:bg-[var(--accent)]/90 border border-transparent",
  secondary: "bg-[var(--surface-2)] text-[var(--text)] border border-[var(--line)] hover:border-[var(--line-strong)]",
  ghost: "bg-transparent text-[var(--muted)] hover:text-[var(--text)] hover:bg-white/[0.04] border border-transparent",
  danger: "bg-[var(--danger)]/10 text-[var(--danger)] border border-[var(--danger)]/25 hover:bg-[var(--danger)]/15",
};
const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-[12.5px] rounded-lg gap-1.5",
  md: "h-10 px-4 text-[13.5px] rounded-xl gap-2",
  lg: "h-12 px-5 text-[14.5px] rounded-xl gap-2",
};

export const Button = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }>(
  ({ className, variant = "secondary", size = "md", ...props }, ref) => (
    <button
      ref={ref}
      className={cn(
        "inline-flex items-center justify-center font-medium transition-colors focus-ring disabled:opacity-45 disabled:pointer-events-none select-none",
        variants[variant], sizes[size], className
      )}
      {...props}
    />
  )
);
Button.displayName = "Button";

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("card", className)} {...props} />;
}

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-10 w-full rounded-xl bg-[var(--surface-2)] border border-[var(--line)] px-3 text-[13.5px] text-[var(--text)] placeholder:text-[var(--dim)] outline-none transition-colors focus:border-[var(--line-strong)] focus-ring",
        className
      )}
      {...props}
    />
  );
}

export function Select({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "h-10 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] px-3 text-[13.5px] text-[var(--text)] outline-none focus-ring",
        className
      )}
      {...props}
    >{children}</select>
  );
}

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("text-[11px] uppercase tracking-[0.12em] text-[var(--dim)]", className)} {...props} />;
}

export function Badge({ className, tone = "neutral", children }: { className?: string; tone?: "neutral" | "ok" | "warn" | "danger" | "accent"; children: React.ReactNode }) {
  const tones = {
    neutral: "bg-white/[0.04] text-[var(--muted)] border-[var(--line)]",
    ok: "bg-[var(--ok)]/10 text-[var(--ok)] border-[var(--ok)]/20",
    warn: "bg-[var(--warn)]/10 text-[var(--warn)] border-[var(--warn)]/20",
    danger: "bg-[var(--danger)]/10 text-[var(--danger)] border-[var(--danger)]/20",
    accent: "bg-[var(--accent)]/10 text-[var(--accent)] border-[var(--accent)]/25",
  };
  return <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium", tones[tone], className)}>{children}</span>;
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus-ring",
        checked ? "bg-[var(--accent)] border-[var(--accent)]" : "bg-[var(--surface-2)] border-[var(--line-strong)]"
      )}
    >
      <span
        className={cn(
          "inline-block h-5 w-5 rounded-full shadow-sm transition-transform duration-200",
          checked ? "translate-x-[22px] bg-[var(--accent-ink)]" : "translate-x-[2px] bg-[var(--muted)]"
        )}
      />
    </button>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      className={cn("inline-block h-4 w-4 animate-spin rounded-full border-2 border-[var(--line-strong)] border-t-[var(--accent)]", className)}
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-xl bg-white/[0.05]", className)} />;
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-[var(--radius-card)] border border-dashed border-[var(--line)] px-6 py-12 text-center">
      <div className="h-10 w-10 rounded-2xl border border-[var(--line)] bg-white/[0.03]" />
      <div className="text-[14px] font-medium">{title}</div>
      {description && <div className="max-w-sm text-[12.5px] leading-relaxed text-[var(--muted)]">{description}</div>}
      {action}
    </div>
  );
}

export function Section({ title, hint, right, children }: { title: string; hint?: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold tracking-[-0.01em]">{title}</h2>
          {hint && <p className="mt-0.5 text-[12px] text-[var(--muted)]">{hint}</p>}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

export function Progress({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]", className)}>
      <div className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-500" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-black/60 p-3 backdrop-blur-sm sm:place-items-center" onClick={onClose}>
      <div className="card w-full max-w-md p-4" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <div className="text-[14px] font-semibold">{title}</div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-[var(--dim)] hover:bg-white/[0.06]">×</button>
        </div>
        {children}
      </div>
    </div>
  );
}
