"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Clock, Search, Users, ChevronRight } from "lucide-react";
import type { PipelineStatus } from "@/lib/database/types";
import { CUSTOMER_STATUSES, IN_PROGRESS_STATUSES } from "@/lib/pipeline";
import { formatDate, formatPhone, timeAgo } from "@/lib/format";
import { FilterChips } from "@/components/ui/page";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/leads/status-badge";
import { CallButton } from "@/components/sales/call-button";
import { cn } from "@/lib/utils";

export interface MyLeadRow {
  id: string;
  business_name: string;
  phone: string | null;
  city: string | null;
  state: string | null;
  industry: string | null;
  status: PipelineStatus;
  next_followup: string | null;
  last_contacted: string | null;
  call_attempts: number;
  slowLabel: string;
  slowNow: boolean;
  closed: boolean;
}

type View = "all" | "slow" | "new" | "followups" | "progress" | "customers" | "closed";
const VIEWS: View[] = ["all", "slow", "new", "followups", "progress", "customers", "closed"];

function SlowLabel({ label, now }: { label: string; now: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px]", now ? "font-semibold text-success" : "text-text-muted")} data-testid="slow-label">
      {now ? <span className="h-2 w-2 rounded-full bg-[#22C55E]" /> : <Clock className="h-3.5 w-3.5 shrink-0 text-text-faint" />} {label}
    </span>
  );
}

/** A salesperson's leads. readOnly is the admin's view of someone else's list: no Call buttons, links open the admin lead page. */
export function MyLeadsClient({ rows, today, initialView, readOnly = false }: { rows: MyLeadRow[]; today: string; initialView?: string; readOnly?: boolean }) {
  const leadHref = (id: string) => (readOnly ? `/admin/businesses/${id}` : `/sales/businesses/${id}`);
  const [view, setView] = useState<View>(VIEWS.includes(initialView as View) ? (initialView as View) : "all");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(60);

  const match: Record<View, (r: MyLeadRow) => boolean> = {
    all: () => true,
    slow: (r) => r.slowNow,
    new: (r) => r.status === "new_lead",
    followups: (r) => !!r.next_followup && r.next_followup <= today && !r.closed,
    progress: (r) => IN_PROGRESS_STATUSES.includes(r.status),
    customers: (r) => CUSTOMER_STATUSES.includes(r.status),
    closed: (r) => r.closed && !CUSTOMER_STATUSES.includes(r.status),
  };
  const counts = useMemo(() => Object.fromEntries(VIEWS.map((v) => [v, rows.filter(match[v]).length])) as Record<View, number>, [rows]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const digits = needle.replace(/\D/g, "");
    return rows.filter((r) => match[view](r) && (!needle || r.business_name.toLowerCase().includes(needle) || (r.city || "").toLowerCase().includes(needle) || (digits.length >= 3 && (r.phone || "").replace(/\D/g, "").includes(digits))));
  }, [rows, view, q]); // eslint-disable-line react-hooks/exhaustive-deps

  const options = [
    { value: "all" as View, label: "All", count: counts.all },
    { value: "slow" as View, label: "Slow now", count: counts.slow },
    { value: "followups" as View, label: "Follow-ups due", count: counts.followups },
    { value: "new" as View, label: "New", count: counts.new },
    { value: "progress" as View, label: "In progress", count: counts.progress },
    { value: "customers" as View, label: "Customers", count: counts.customers },
    { value: "closed" as View, label: "Closed", count: counts.closed },
  ];

  if (rows.length === 0) {
    return <EmptyState icon={Users} title="No leads yet" description={readOnly ? "Nobody has assigned leads to this salesperson yet. Assign some from the Leads page." : "Your admin assigns leads to you. They'll show up here in calling order as soon as they do."} />;
  }

  return (
    <div>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <FilterChips options={options} value={view} onChange={(v) => { setView(v); setLimit(60); }} testId="lead-views" />
        <div className="relative lg:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-faint" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, city or phone" aria-label="Search leads" className="h-9 w-full rounded-lg border border-border bg-card pl-9 pr-3 text-[13.5px] placeholder:text-text-faint focus:outline-none focus:ring-2 focus:ring-brand/30" data-testid="lead-search" />
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center text-[13.5px] text-text-muted">No leads match{q ? ` "${q}"` : " this filter"}.</div>
      ) : (
        <>
          <div className="mt-4 hidden overflow-hidden rounded-2xl border border-border bg-card shadow-card md:block">
            <table className="w-full text-[13.5px]">
              <thead>
                <tr className="border-b border-border bg-paper/60 text-left text-[11px] font-semibold uppercase tracking-wide text-text-faint">
                  <th className="px-5 py-3">Business</th>
                  <th className="px-4 py-3">Best time to call</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="hidden px-4 py-3 xl:table-cell">Last contact</th>
                  <th className="px-4 py-3">Follow-up</th>
                  <th className="px-5 py-3 text-right"><span className="sr-only">Call</span></th>
                </tr>
              </thead>
              <tbody>
                {shown.slice(0, limit).map((r) => (
                  <tr key={r.id} data-testid="lead-row" className={cn("group border-b border-border-soft last:border-0 hover:bg-paper/70", r.closed && "opacity-60")}>
                    <td className="px-5 py-3.5">
                      <Link href={leadHref(r.id)} className="font-semibold text-ink group-hover:text-brand">{r.business_name}</Link>
                      <div className="mt-0.5 text-[12.5px] text-text-faint">{[r.city && `${r.city}${r.state ? `, ${r.state}` : ""}`, formatPhone(r.phone)].filter(Boolean).join(" · ") || "—"}</div>
                    </td>
                    <td className="px-4 py-3.5"><SlowLabel label={r.slowLabel} now={r.slowNow} /></td>
                    <td className="px-4 py-3.5"><StatusBadge status={r.status} /></td>
                    <td className="hidden px-4 py-3.5 text-[12.5px] text-text-muted xl:table-cell">{r.last_contacted ? timeAgo(r.last_contacted) : "Never"}{r.call_attempts ? ` · ${r.call_attempts} ${r.call_attempts === 1 ? "call" : "calls"}` : ""}</td>
                    <td className={cn("px-4 py-3.5 text-[12.5px]", r.next_followup && r.next_followup < today ? "font-medium text-danger" : "text-text-muted")}>{r.next_followup ? formatDate(r.next_followup) : "—"}</td>
                    <td className="px-5 py-3.5 text-right">{r.phone && !r.closed && !readOnly && <CallButton businessId={r.id} size="compact" />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 space-y-2.5 md:hidden">
            {shown.slice(0, limit).map((r) => (
              <Link key={r.id} href={leadHref(r.id)} data-testid="lead-card" className={cn("block rounded-2xl border border-border bg-card p-4 shadow-card", r.closed && "opacity-60")}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-[15px] font-semibold text-ink">{r.business_name}</div>
                    <div className="mt-0.5 truncate text-[12.5px] text-text-faint">{[r.city, formatPhone(r.phone)].filter(Boolean).join(" · ")}</div>
                  </div>
                  <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-text-faint" />
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <SlowLabel label={r.slowLabel} now={r.slowNow} />
                  <StatusBadge status={r.status} />
                </div>
              </Link>
            ))}
          </div>

          {shown.length > limit && (
            <div className="mt-4 text-center">
              <button onClick={() => setLimit((l) => l + 100)} className="rounded-lg border border-border bg-card px-4 py-2 text-[13px] font-medium text-text hover:bg-paper">Show more ({(shown.length - limit).toLocaleString()} left)</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
