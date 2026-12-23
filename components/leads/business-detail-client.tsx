"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Phone, ArrowLeft, StickyNote, PhoneCall, CalendarClock, ArrowRightLeft, Check, ChevronDown, Clock, ThumbsUp, ThumbsDown,
  CalendarPlus, ShieldCheck, Lock, Pencil,
} from "lucide-react";
import type { DbBusiness, DbActivityLog, PipelineStatus, DbProfile } from "@/lib/database/types";
import { PIPELINE_LABELS } from "@/lib/database/types";
import { logOutcomeAction, addNoteAction, changeStatusAction, startTrialAction, type CallOutcome } from "@/app/actions/business-updates";
import { markFirstMonthCompleteAction, markSecondMonthCompleteAction, markPayingCustomerAction } from "@/app/actions/commissions";
import { assignLeadsAction } from "@/app/actions/leads";
import { SALESPERSON_STATUSES, CUSTOMER_STATUSES, CONTACT_MIN_SECONDS } from "@/lib/pipeline";
import { CallButton } from "@/components/sales/call-button";
import { LeadAdminTools } from "@/components/admin/lead-admin-tools";
import { SlowTimeCard } from "@/components/leads/slow-time-card";
import type { SlowWindow, SlowStatus } from "@/lib/slowTimes";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { StatusBadge } from "@/components/leads/status-badge";
import { formatDate, formatDateTime, formatPhone, displayUrl, hrefUrl, timeAgo, officeToday } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface CallSummary { id: string; status: string; duration_seconds: number | null; created_at: string; lead_status?: string | null; lead_duration_seconds?: number | null; verified?: boolean }

function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
/** The coming Monday (a week out when today is Monday). */
function nextMonday(today: string): string {
  const day = new Date(today + "T12:00:00Z").getUTCDay();
  return addDays(today, ((8 - day) % 7) || 7);
}

const HISTORY_ICON: Record<string, { icon: typeof Phone; tone: string }> = {
  call: { icon: PhoneCall, tone: "bg-brand-soft text-brand" },
  note: { icon: StickyNote, tone: "bg-[#FEF3E2] text-warning" },
  status_change: { icon: ArrowRightLeft, tone: "bg-[#EEEBFF] text-[#4C38C9]" },
  followup_scheduled: { icon: CalendarClock, tone: "bg-success-soft text-success" },
};

/** "Status changed to not_interested" → "Status changed to Not interested" */
function pretty(text: string | null): string {
  const t = (text || "").replace(/^(Status changed to )(\w+)/, (m, lead: string, k: string) => (k in PIPELINE_LABELS ? lead + PIPELINE_LABELS[k as PipelineStatus] : m));
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const OUTCOMES: { key: CallOutcome; label: string; icon: typeof Phone; needsTalk: boolean; tone: string }[] = [
  { key: "interested", label: "Interested", icon: ThumbsUp, needsTalk: true, tone: "data-[on=true]:border-success data-[on=true]:bg-success-soft data-[on=true]:text-success" },
  { key: "call_back", label: "Call back later", icon: CalendarPlus, needsTalk: false, tone: "data-[on=true]:border-brand data-[on=true]:bg-brand-soft data-[on=true]:text-brand" },
  { key: "not_interested", label: "Not interested", icon: ThumbsDown, needsTalk: true, tone: "data-[on=true]:border-danger data-[on=true]:bg-danger/10 data-[on=true]:text-danger" },
];

export function BusinessDetailClient({
  business, activity, isAdmin, calls = [], slowWindow, slowNow, salespeople = [], contactSeconds = CONTACT_MIN_SECONDS,
}: {
  business: DbBusiness; activity: DbActivityLog[]; isAdmin: boolean; calls?: CallSummary[]; slowWindow: SlowWindow; slowNow: SlowStatus; salespeople?: Pick<DbProfile, "id" | "full_name" | "is_active">[]; contactSeconds?: number;
}) {
  const router = useRouter();
  const toast = useToast();
  const [, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const today = officeToday();

  const [outcome, setOutcome] = useState<CallOutcome | "note" | null>(null);
  const [note, setNote] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [bestTimeOpen, setBestTimeOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [assignee, setAssignee] = useState(business.assigned_to || "");

  const status = business.status;
  // Interested / Not interested mean you talked to them. For a salesperson the database only
  // allows that once a verified call moved the lead past New, so the buttons follow the same rule.
  const talked = isAdmin || calls.some((c) => c.verified) || !["new_lead", "no_response", "bad_fit"].includes(status);
  const isCustomer = CUSTOMER_STATUSES.includes(status);
  const overdue = !!business.next_followup && business.next_followup < today;

  function run(fn: () => Promise<{ success: boolean; error?: string }>, done: string, after?: () => void) {
    setBusy(true);
    setError(null);
    startTransition(async () => {
      const r = await fn();
      setBusy(false);
      if (!r.success) {
        setError(r.error || "That didn't save. Try again.");
        toast.error(r.error || "That didn't save. Try again.");
        return;
      }
      toast.success(done);
      after?.();
      router.refresh();
    });
  }
  const reset = () => { setOutcome(null); setNote(""); setDate(""); setTime(""); setError(null); };

  function pick(o: CallOutcome | "note") {
    if (outcome === o) return reset();
    setOutcome(o);
    setError(null);
    setDate(o === "call_back" ? addDays(today, 1) : "");
    setTime("");
  }

  function save() {
    if (outcome === "note") {
      if (!note.trim()) return setError("Write the note first.");
      return run(() => addNoteAction(business.id, note), "Note added", reset);
    }
    if (!outcome) return;
    if (outcome === "call_back" && !date) return setError("Pick the day to call them back.");
    const done = outcome === "call_back" ? `Call back ${formatDate(date)}` : outcome === "interested" ? (date ? "Demo booked" : "Marked interested") : "Marked not interested";
    run(() => logOutcomeAction(business.id, { outcome, note, date: date || undefined, time: time || undefined }), done, reset);
  }

  const area = [business.city, business.state].filter(Boolean).join(", ");
  const fullAddress = [business.address, area].filter(Boolean).join(", ");

  // One line about where the lead stands, only when there's a next move past the call.
  const stage =
    status === "demo" ? { text: `Demo booked${business.next_followup ? ` for ${formatDate(business.next_followup)}` : ""}. After the demo, if they want it:`, action: <Button size="sm" variant="brand" onClick={() => run(() => startTrialAction(business.id, today, addDays(today, 7)), "Trial started: 7 days")} disabled={busy} data-testid="start-trial">Start 7-day trial</Button> }
    : status === "trial" ? { text: `On their free trial${business.trial_end ? ` until ${formatDate(business.trial_end)}` : ""}. ${isAdmin ? "" : "Your admin marks them paying once they pay."}`, action: isAdmin ? <Button size="sm" variant="brand" onClick={() => run(() => markPayingCustomerAction(business.id), "Marked as paying customer")} disabled={busy} data-testid="mark-paying">They paid: mark as paying customer</Button> : null }
    : isCustomer ? { text: "Paying customer.", action: null }
    : null;

  return (
    <div className="mx-auto max-w-3xl">
      <Link href={isAdmin ? "/admin/leads" : "/sales/leads"} className="mb-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" /> {isAdmin ? "Leads" : "My Leads"}</Link>

      {/* 1. Who they are, when to call, Call */}
      <section className="rounded-2xl border border-border bg-card p-5 shadow-card sm:p-6" data-testid="lead-header">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-[24px] font-semibold leading-tight tracking-tight text-ink">{business.business_name}</h1>
              <StatusBadge status={status} />
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px]">
              {business.phone && <a href={`tel:${business.phone}`} className="inline-flex items-center gap-1.5 font-semibold text-ink hover:text-brand"><Phone className="h-4 w-4 text-text-faint" /> {formatPhone(business.phone)}</a>}
              {area && <span className="text-text-muted">{area}</span>}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button onClick={() => setBestTimeOpen(true)} className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-medium", slowNow.slowNow ? "bg-success-soft text-success" : "bg-paper text-text-muted hover:text-ink")} data-testid="slow-chip" title="Change the best time to call">
                {slowNow.slowNow ? <span className="h-2 w-2 animate-pulse-ring rounded-full bg-[#22C55E]" /> : <Clock className="h-3.5 w-3.5" />}
                {slowNow.slowNow ? slowNow.label : `Best time: ${slowNow.label}`}
                <Pencil className="h-3 w-3 opacity-60" />
              </button>
              {business.next_followup && status !== "demo" && (
                <span className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-medium", overdue ? "bg-danger/10 text-danger" : "bg-brand-soft text-brand")} data-testid="followup-chip">
                  <CalendarClock className="h-3.5 w-3.5" /> {overdue ? `Call back was due ${formatDate(business.next_followup)}` : business.next_followup === today ? "Call back today" : `Call back ${formatDate(business.next_followup)}`}
                </span>
              )}
            </div>
          </div>
          {!isAdmin && business.phone && <CallButton businessId={business.id} />}
        </div>
      </section>

      {/* 2. How did it go? */}
      <section className="mt-4 rounded-2xl border border-border bg-card p-5 shadow-card sm:p-6" data-testid="outcome-box">
        {stage && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-paper px-4 py-3 text-[13.5px] text-text" data-testid="stage-line">
            <span>{stage.text}</span>
            {stage.action}
          </div>
        )}
        <h2 className="font-display text-[16px] font-semibold text-ink">How did it go?</h2>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {OUTCOMES.map((o) => {
            const locked = o.needsTalk && !talked;
            return (
              <button
                key={o.key}
                onClick={() => !locked && pick(o.key)}
                disabled={locked || busy}
                data-on={outcome === o.key}
                data-outcome={o.key}
                title={locked ? `Unlocks after a verified call: they answer and you talk ${contactSeconds}+ seconds.` : undefined}
                className={cn("flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-xl border-2 border-border px-2 py-2.5 text-center text-[13px] font-semibold leading-tight text-text transition-colors hover:border-text-faint/50 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-border", o.tone)}
              >
                {locked ? <Lock className="h-4 w-4" /> : <o.icon className="h-4 w-4" />}
                {o.label}
              </button>
            );
          })}
        </div>
        {!talked && <p className="mt-2 text-[12.5px] text-text-faint" data-testid="locked-hint">Press Call first. Interested and Not interested unlock once they answer and you talk {contactSeconds}+ seconds.</p>}

        {outcome && (
          <div className="mt-4 space-y-3 border-t border-border pt-4" data-testid="outcome-form">
            {outcome === "call_back" && (
              <div>
                <div className="text-[13px] font-medium text-text">When?</div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {([["Tomorrow", addDays(today, 1)], ["In 3 days", addDays(today, 3)], ["Next week", nextMonday(today)]] as const).map(([l, d]) => (
                    <button key={l} type="button" onClick={() => setDate(d)} data-on={date === d} className="h-10 rounded-lg border border-border px-3 text-[13px] font-medium text-text-muted data-[on=true]:border-brand data-[on=true]:bg-brand-soft data-[on=true]:text-brand">{l}</button>
                  ))}
                  <Input type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} className="h-10 w-40" aria-label="Call back date" data-testid="callback-date" />
                </div>
              </div>
            )}
            {outcome === "interested" && (
              <div>
                <div className="text-[13px] font-medium text-text">Booked a demo? <span className="font-normal text-text-faint">Optional. Leave empty if not yet.</span></div>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  <Input type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} className="h-10 w-40" aria-label="Demo date" data-testid="demo-date" />
                  <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="h-10 w-32" aria-label="Demo time" disabled={!date} />
                </div>
              </div>
            )}
            <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder={outcome === "not_interested" ? "Why? (optional)" : outcome === "note" ? "Write a note" : "Note (optional), e.g. talked to the owner, Mike"} aria-label="Note" data-testid="outcome-note" />
            {error && <p className="text-[12.5px] text-danger" role="alert" data-testid="action-error">{error}</p>}
            <div className="flex gap-2">
              <Button variant="brand" onClick={save} disabled={busy} data-testid="save-outcome">{busy ? "Saving…" : "Save"}</Button>
              <Button variant="ghost" onClick={reset} disabled={busy}>Cancel</Button>
            </div>
          </div>
        )}
        {!outcome && (
          <button onClick={() => pick("note")} className="mt-3 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-text-muted hover:text-ink" data-testid="just-note"><StickyNote className="h-3.5 w-3.5" /> Just add a note</button>
        )}
      </section>

      {/* 3. History: calls, outcomes, notes, follow-ups */}
      <section className="mt-4 rounded-2xl border border-border bg-card p-5 shadow-card sm:p-6" data-testid="activity">
        <h2 className="font-display text-[16px] font-semibold text-ink">History</h2>
        {activity.length === 0 ? (
          <p className="mt-2 text-[13.5px] text-text-muted">Nothing yet. Calls, outcomes and notes show up here.</p>
        ) : (
          <ol className="mt-3 space-y-3.5">
            {activity.map((a) => {
              const k = HISTORY_ICON[a.type] || HISTORY_ICON.note;
              const verified = a.type === "call" && /Verified call/.test(a.content || "");
              const Icon = verified ? Check : k.icon;
              return (
                <li key={a.id} className="flex gap-3">
                  <span className={cn("mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full", verified ? "bg-success-soft text-success" : k.tone)}><Icon className="h-3.5 w-3.5" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="whitespace-pre-wrap break-words text-[13.5px] text-text">{pretty(a.content)}</div>
                    <time className="text-[12px] text-text-faint" title={formatDateTime(a.created_at)}>{timeAgo(a.created_at)}</time>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {/* Tucked away: details, fixing the status, admin */}
      <div className="mt-4 space-y-2">
        <button onClick={() => setMoreOpen((v) => !v)} className="flex w-full items-center justify-between rounded-xl border border-border bg-card px-4 py-3 text-[13.5px] font-medium text-text" data-testid="more-toggle" aria-expanded={moreOpen}>
          Details <ChevronDown className={cn("h-4 w-4 text-text-faint transition-transform", moreOpen && "rotate-180")} />
        </button>
        {moreOpen && (
          <div className="rounded-xl border border-border bg-card px-4 py-3 text-[13.5px]" data-testid="more">
            <dl className="grid grid-cols-[96px_minmax(0,1fr)] gap-x-3 gap-y-2">
              {fullAddress && <><dt className="text-text-faint">Address</dt><dd><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${business.business_name} ${fullAddress}`)}`} target="_blank" rel="noopener noreferrer" className="text-brand hover:underline">{fullAddress}</a></dd></>}
              {business.website && <><dt className="text-text-faint">Website</dt><dd className="truncate"><a href={hrefUrl(business.website)} target="_blank" rel="noopener noreferrer" className="text-brand hover:underline">{displayUrl(business.website)}</a></dd></>}
              {business.contact_name && <><dt className="text-text-faint">Contact</dt><dd>{business.contact_name}</dd></>}
              {business.industry && <><dt className="text-text-faint">Type</dt><dd>{business.industry}</dd></>}
              <dt className="text-text-faint">Calls</dt><dd>{business.call_attempts ? `${business.call_attempts}${business.last_contacted ? `, last answered ${timeAgo(business.last_contacted)}` : ", none answered yet"}` : "None yet"}</dd>
              {business.notes && <><dt className="text-text-faint">Notes</dt><dd className="whitespace-pre-wrap break-words">{business.notes}</dd></>}
            </dl>
            {(isAdmin || SALESPERSON_STATUSES.includes(status)) && (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3" data-testid="manual-status">
                <span className="text-[12.5px] text-text-faint">Fix the status by hand:</span>
                <select value={status} disabled={busy} onChange={(e) => { const s = e.target.value as PipelineStatus; run(() => changeStatusAction(business.id, s), `Moved to ${PIPELINE_LABELS[s]}`); }} aria-label="Status" className="h-9 rounded-lg border border-border bg-card px-2 text-[13px]">
                  {Object.entries(PIPELINE_LABELS)
                    .filter(([k]) => isAdmin || SALESPERSON_STATUSES.includes(k as PipelineStatus) || k === status)
                    .map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
            )}
          </div>
        )}

        {isAdmin && (
          <>
            <button onClick={() => setAdminOpen((v) => !v)} className="flex w-full items-center justify-between rounded-xl border border-border bg-card px-4 py-3 text-[13.5px] font-medium text-text" data-testid="admin-toggle" aria-expanded={adminOpen}>
              <span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-brand" /> Admin</span> <ChevronDown className={cn("h-4 w-4 text-text-faint transition-transform", adminOpen && "rotate-180")} />
            </button>
            {adminOpen && (
              <div className="space-y-4 rounded-xl border border-border bg-card p-4" data-testid="admin-box">
                <LeadAdminTools business={business} />
                <div>
                  <div className="text-[12.5px] font-medium text-text">Salesperson</div>
                  <div className="mt-1.5 flex gap-2">
                    <select value={assignee} onChange={(e) => setAssignee(e.target.value)} aria-label="Salesperson" className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-card px-3 text-[13.5px]">
                      <option value="">Nobody (unassigned)</option>
                      {salespeople.filter((s) => s.is_active || s.id === business.assigned_to).map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
                    </select>
                    <Button variant="outline" onClick={() => run(() => assignLeadsAction([business.id], assignee || null), assignee ? `Assigned to ${salespeople.find((s) => s.id === assignee)?.full_name}` : "Unassigned")} disabled={busy || assignee === (business.assigned_to || "")}>Save</Button>
                  </div>
                </div>
                <div>
                  <div className="mb-1.5 text-[12.5px] font-medium text-text">Paid months (commissions)</div>
                  <div className="divide-y divide-border rounded-xl border border-border">
                    {[
                      { label: "First paid month", done: business.first_month_completed_at, onClick: () => run(() => markFirstMonthCompleteAction(business.id), "First month marked complete"), disabled: !isCustomer },
                      { label: "Second paid month", done: business.second_month_completed_at, onClick: () => run(() => markSecondMonthCompleteAction(business.id), "Second month marked complete"), disabled: !business.first_month_completed_at },
                    ].map((m) => (
                      <div key={m.label} className="flex items-center justify-between gap-3 px-4 py-3">
                        <span className="text-[13.5px] text-text">{m.label}</span>
                        {m.done ? <span className="inline-flex items-center gap-1 text-[12.5px] font-medium text-success"><Check className="h-3.5 w-3.5" /> Done {formatDate(m.done)}</span> : <Button size="sm" variant="outline" onClick={m.onClick} disabled={busy || m.disabled}>Mark complete</Button>}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <Dialog open={bestTimeOpen} onOpenChange={setBestTimeOpen}>
        <DialogContent>
          <DialogTitle className="mb-3 font-display text-[17px] font-semibold text-ink">Best time to call</DialogTitle>
          <SlowTimeCard businessId={business.id} window={slowWindow} industry={business.industry} bare onSaved={() => setBestTimeOpen(false)} />
        </DialogContent>
      </Dialog>
    </div>
  );
}
