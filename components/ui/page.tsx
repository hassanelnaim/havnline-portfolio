import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** The top of every page: title, one line of context, and the page's main buttons on the right. */
export function PageHeader({ title, description, actions, eyebrow }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; eyebrow?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-[12px] font-medium text-text-faint">{eyebrow}</div>}
        <h1 className="font-display text-[26px] font-semibold tracking-tight text-ink">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-[14px] text-text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const TONES = {
  brand: "bg-brand-soft text-brand",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  neutral: "bg-paper text-text-muted",
  achievement: "bg-achievement-soft text-achievement",
};
export type Tone = keyof typeof TONES;

/** One number with a label, an icon and an optional line under it. */
export function StatTile({ label, value, sub, icon: Icon, tone = "brand", href, children, testId }: { label: string; value: React.ReactNode; sub?: React.ReactNode; icon: LucideIcon; tone?: Tone; href?: string; children?: React.ReactNode; testId?: string }) {
  const body = (
    <div className={cn("h-full rounded-2xl border border-border bg-card p-5 shadow-card transition-colors", href && "hover:border-brand/30")} data-testid={testId}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] font-medium text-text-muted">{label}</span>
        <span className={cn("flex h-8 w-8 items-center justify-center rounded-lg", TONES[tone])}><Icon className="h-4 w-4" /></span>
      </div>
      <div className="tabular mt-3 font-display text-[28px] font-semibold leading-none tracking-tight text-ink">{value}</div>
      {sub && <div className="mt-2 text-[12.5px] text-text-faint">{sub}</div>}
      {children}
    </div>
  );
  return href ? <Link href={href} className="block">{body}</Link> : body;
}

/** A white card with a titled header row and an optional link or buttons on the right. */
export function Section({ title, description, action, children, className, bodyClassName, icon: Icon, testId }: { title: React.ReactNode; description?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string; bodyClassName?: string; icon?: LucideIcon; testId?: string }) {
  return (
    <section className={cn("rounded-2xl border border-border bg-card shadow-card", className)} data-testid={testId}>
      <div className="flex items-start justify-between gap-3 px-5 pt-5">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-display text-[15.5px] font-semibold text-ink">{Icon && <Icon className="h-4 w-4 text-brand" />}{title}</h2>
          {description && <p className="mt-0.5 text-[12.5px] text-text-muted">{description}</p>}
        </div>
        {action}
      </div>
      <div className={cn("p-5", bodyClassName)}>{children}</div>
    </section>
  );
}

export function SectionLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="flex shrink-0 items-center gap-1 text-[12.5px] font-medium text-brand hover:text-brand-dark">
      {children} <ArrowRight className="h-3.5 w-3.5" />
    </Link>
  );
}

/** A thin progress bar. */
export function Progress({ value, className, color }: { value: number; className?: string; color?: string }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-border-soft", className)} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-brand transition-[width] duration-500" style={{ width: `${pct}%`, ...(color ? { background: color } : {}) }} />
    </div>
  );
}

/** A labeled row in a details list. */
export function DetailRow({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-2.5">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-text-faint" />
      <div className="min-w-0 flex-1">
        <div className="text-[11.5px] font-medium uppercase tracking-wide text-text-faint">{label}</div>
        <div className="mt-0.5 break-words text-[13.5px] text-text">{children}</div>
      </div>
    </div>
  );
}

/** Pill-style filter buttons with counts. */
export function FilterChips<T extends string>({ options, value, onChange, testId }: { options: { value: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void; testId?: string }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="tablist" data-testid={testId}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            data-chip={o.value}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium transition-colors",
              active ? "border-ink bg-ink text-white" : "border-border bg-card text-text-muted hover:border-text-faint/40 hover:text-text"
            )}
          >
            {o.label}
            {o.count !== undefined && <span className={cn("tabular rounded-full px-1.5 text-[11px]", active ? "bg-white/15" : "bg-paper")}>{o.count.toLocaleString()}</span>}
          </button>
        );
      })}
    </div>
  );
}
