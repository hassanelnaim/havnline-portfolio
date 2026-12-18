"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Phone, Globe, MapPin, User, Calendar, ChevronDown, RotateCcw, Clock, ArrowLeft, StickyNote, PhoneCall,
  CalendarClock, ArrowRightLeft, Check, Tag, Hash, Flag, Inbox, ShieldCheck, PhoneOutgoing, BadgeCheck, PhoneMissed,
} from "lucide-react";
import type { DbBusiness, DbActivityLog, PipelineStatus, DbProfile } from "@/lib/database/types";
import { PIPELINE_LABELS } from "@/lib/database/types";
import { addNoteAction, scheduleFollowupAction, changeStatusAction, startTrialAction } from "@/app/actions/business-updates";
import { markFirstMonthCompleteAction, markSecondMonthCompleteAction, markPayingCustomerAction } from "@/app/actions/commissions";
import { assignLeadsAction } from "@/app/actions/leads";
import { SALESPERSON_STATUSES, CUSTOMER_STATUSES, CLOSED_STATUSES, CONTACT_MIN_SECONDS } from "@/lib/pipeline";
import { CallButton } from "@/components/sales/call-button";
import { LeadAdminTools } from "@/components/admin/lead-admin-tools";
import { SlowTimeCard } from "@/components/leads/slow-time-card";
import type { SlowWindow, SlowStatus } from "@/lib/slowTimes";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Section, DetailRow } from "@/components/ui/page";
import { useToast } from "@/components/ui/toast";
import { StatusBadge } from "@/components/leads/status-badge";
import { formatDate, formatDateTime, formatDuration, formatPhone, displayUrl, hrefUrl, timeAgo, officeToday } from "@/lib/format";
import { cn } from "@/lib/utils";

const STAGES: { label: string; statuses: PipelineStatus[] }[] = [
  { label: "New", statuses: ["new_lead"] },
  { label: "Contacted", statuses: ["contacted"] },
  { label: "Interested", statuses: ["interested"] },
  { label: "Demo", statuses: ["demo"] },
  { label: "Trial", statuses: ["trial"] },
  { label: "Customer", statuses: ["paying_customer", "commission_1_pending", "commission_1_paid", "commission_2_pending", "commission_2_paid"] },
  { label: "Completed", statuses: ["completed"] },
];

function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const ACTIVITY_ICON: Record<string, { icon: typeof Phone; tone: string; label: string }> = {
  call: { icon: PhoneCall, tone: "bg-brand-soft text-brand", label: "Call" },
  note: { icon: StickyNote, tone: "bg-[#FEF3E2] text-warning", label: "Note" },
  status_change: { icon: ArrowRightLeft, tone: "bg-[#EEEBFF] text-[#4C38C9]", label: "Status" },
  followup_scheduled: { icon: CalendarClock, tone: "bg-success-soft text-success", label: "Follow-up" },
};

/** "status changed to interested" → "Status changed to Interested" with the label from the pipeline. */
function prettyContent(a: DbActivityLog): string {
  let text = a.content || "";
  for (const [k, v] of Object.entries(PIPELINE_LABELS)) text = text.replace(new RegExp(`\\b${k}\\b`, "g"), v);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export interface CallSummary { id: string; status: string; duration_seconds: number | null; created_at: string; lead_status?: string | null; lead_duration_seconds?: number | null; verified?: boolean }

type Tab = "note" | "followup";

export function BusinessDetailClient({
  business, activity, isAdmin, calls = [], slowWindow, slowNow, salespeople = [], contactSeconds = CONTACT_MIN_SECONDS,
}: {
  business: DbBusiness; activity: DbActivityLog[]; isAdmin: boolean; calls?: CallSummary[]; slowWindow: SlowWindow; slowNow: SlowStatus; salespeople?: Pick<DbProfile, "id" | "full_name" | "is_active">[]; contactSeconds?: number;
}) {
  const router = useRouter();
  const toast = useToast();
  const [, startTransition] = useTransition();
  const [status, setStatus] = useState<PipelineStatus>(business.status);
  const [busy, setBusy] = useState(false);
  const [showManualStatus, setShowManualStatus] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [tab, setTab] = useState<Tab>("note");
  const [note, setNote] = useState("");
  const [followupDate, setFollowupDate] = useState(business.next_followup || "");
  const [followupNote, setFollowupNote] = useState("");
  const [demoDate, setDemoDate] = useState("");
  const [demoTime, setDemoTime] = useState("");
  const [assignee, setAssignee] = useState(business.assigned_to || "");

  /** Runs an action; on failure shows the error, on success a short "saved" message. */
  async function run(action: () => Promise<{ success: boolean; error?: string }>, saved?: string): Promise<boolean> {
    setError(null);
    const r = await action();
    if (!r.success) {
      setError(r.error || "That didn't save. Try again.");
      toast.error(r.error || "That didn't save. Try again.");
    } else if (saved) toast.success(saved);
    return r.success;
  }
  function act(fn: () => Promise<void>) {
    setBusy(true);
    startTransition(async () => {
      await fn();
      setBusy(false);
      router.refresh();
    });
  }

  const handleAddNote = () => note.trim() && act(async () => { if (await run(() => addNoteAction(business.id, note), "Note added")) setNote(""); });
  const handleScheduleFollowup = () => followupDate && act(async () => { if (await run(() => scheduleFollowupAction(business.id, followupDate, followupNote), `Follow-up set for ${formatDate(followupDate)}`)) setFollowupNote(""); });
  function handleChangeStatus(newStatus: PipelineStatus) {
    const before = status;
    setStatus(newStatus);
    act(async () => { if (!(await run(() => changeStatusAction(business.id, newStatus), `Moved to ${PIPELINE_LABELS[newStatus]}`))) setStatus(before); });
  }
  const handleScheduleDemo = () => demoDate && act(async () => {
    const demoNote = `Demo scheduled for ${demoDate}${demoTime ? ` at ${demoTime}` : ""}`;
    if ((await run(() => scheduleFollowupAction(business.id, demoDate, demoNote))) && (await run(() => changeStatusAction(business.id, "demo"), "Demo scheduled"))) setStatus("demo");
    setDemoDate(""); setDemoTime("");
  });
  const handleStartTrialNow = () => act(async () => {
    const today = officeToday();
    if (await run(() => startTrialAction(business.id, today, addDays(today, 7)), "Trial started: 7 days")) setStatus("trial");
  });
  const handleMarkFirstMonth = () => act(async () => { await run(() => markFirstMonthCompleteAction(business.id), "First month marked complete"); });
  const handleMarkSecondMonth = () => act(async () => { await run(() => markSecondMonthCompleteAction(business.id), "Second month marked complete"); });
  const handleMarkPaying = () => act(async () => { if (await run(() => markPayingCustomerAction(business.id), "Marked as paying customer")) setStatus("paying_customer"); });
  const handleAssign = () => act(async () => { await run(() => assignLeadsAction([business.id], assignee || null), assignee ? `Assigned to ${salespeople.find((s) => s.id === assignee)?.full_name}` : "Unassigned"); });

  const isNegative = CLOSED_STATUSES.includes(status);
  const isCustomerStage = CUSTOMER_STATUSES.includes(status);
  const currentIndex = STAGES.findIndex((s) => s.statuses.includes(status));
  const backHref = isAdmin ? "/admin/leads" : "/sales/leads";
  const area = [business.city, business.state].filter(Boolean).join(", ");
  const fullAddress = [business.address, area].filter(Boolean).join(", ");

  return (
    <div>
      <Link href={backHref} className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" /> {isAdmin ? "Leads" : "My Leads"}</Link>

      {/* Header */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-card sm:p-6">
        <div className="flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-[26px] font-semibold tracking-tight text-ink">{business.business_name}</h1>
              <StatusBadge status={status} />
            </div>
            <div className="mt-1 text-[13.5px] text-text-muted">{[business.industry, area].filter(Boolean).join(" · ") || "No details yet"}</div>
            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[13.5px]">
              {business.phone && <a href={`tel:${business.phone}`} className="inline-flex items-center gap-1.5 font-medium text-ink hover:text-brand"><Phone className="h-4 w-4 text-text-faint" /> {formatPhone(business.phone)}</a>}
              {business.website && <a href={hrefUrl(business.website)} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-[260px] items-center gap-1.5 text-brand hover:underline"><Globe className="h-4 w-4 shrink-0 text-text-faint" /> <span className="truncate">{displayUrl(business.website)}</span></a>}
              {business.address && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${business.business_name} ${fullAddress}`)}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-text-muted hover:text-ink"><MapPin className="h-4 w-4 text-text-faint" /> {fullAddress}</a>}
              {business.contact_name && <span className="inline-flex items-center gap-1.5 text-text-muted"><User className="h-4 w-4 text-text-faint" /> {business.contact_name}</span>}
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-start gap-2.5 md:items-end">
            {!isAdmin && business.phone && <CallButton businessId={business.id} />}
            <span className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-medium", slowNow.slowNow ? "bg-success-soft text-success" : "bg-paper text-text-muted")} data-testid="slow-chip">
              {slowNow.slowNow ? <span className="h-2 w-2 animate-pulse-ring rounded-full bg-[#22C55E]" /> : <Clock className="h-3.5 w-3.5" />}
              {slowNow.slowNow ? slowNow.label : `Best time: ${slowNow.label}`}
            </span>
          </div>
        </div>
      </div>

      {error && <div className="mt-4 rounded-lg border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-[13px] text-danger" role="alert" data-testid="action-error">{error}</div>}

      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] [&>*]:min-w-0">
        <div className="space-y-5">
          {/* Where they are and the next step */}
          <Section title="Next step" description={isNegative ? undefined : currentIndex >= 0 ? `Stage ${currentIndex + 1} of ${STAGES.length}: ${STAGES[currentIndex].label}` : undefined}>
            {!isNegative && (
              <ol className="mb-5 flex items-center" aria-label="Pipeline">
                {STAGES.map((stage, i) => {
                  const done = i < currentIndex;
                  const current = i === currentIndex;
                  return (
                    <li key={stage.label} className="flex flex-1 items-center last:flex-none" aria-current={current ? "step" : undefined}>
                      <div className="flex flex-col items-center gap-1.5">
                        <div className={cn("flex h-7 w-7 items-center justify-center rounded-full text-[11.5px] font-semibold transition-colors", done ? "bg-brand text-white" : current ? "bg-brand text-white ring-4 ring-brand/15" : "bg-border-soft text-text-faint")}>
                          {done ? <Check className="h-3.5 w-3.5" /> : i + 1}
                        </div>
                        <span className={cn("whitespace-nowrap text-[11px]", current ? "font-semibold text-ink" : "hidden text-text-faint sm:inline", done && "text-text-muted")}>{stage.label}</span>
                      </div>
                      {i < STAGES.length - 1 && <div className={cn("mx-1 mb-5 h-0.5 flex-1 rounded sm:mb-6", i < currentIndex ? "bg-brand" : "bg-border-soft")} />}
                    </li>
                  );
                })}
              </ol>
            )}

            {isNegative ? (
              <div className="rounded-xl border border-danger/20 bg-danger-soft px-4 py-3.5">
                <div className="text-[13.5px] font-medium text-danger">Marked as {PIPELINE_LABELS[status]}</div>
                <Button size="sm" variant="outline" className="mt-2.5" onClick={() => handleChangeStatus("new_lead")} disabled={busy}><RotateCcw className="h-3.5 w-3.5" /> Reopen this lead</Button>
              </div>
            ) : status === "new_lead" || status === "no_response" ? (
              isAdmin ? (
                <div className="flex flex-wrap items-center gap-3">
                  <Button variant="brand" onClick={() => handleChangeStatus("contacted")} disabled={busy}>Mark as contacted</Button>
                  <span className="text-[12.5px] text-text-muted">Salespeople can&apos;t do this by hand. It happens on its own after a verified call.</span>
                </div>
              ) : (
                <div className="rounded-xl border border-brand/20 bg-brand-50 px-4 py-3.5" data-testid="call-to-contact">
                  <div className="flex items-start gap-2.5 text-[13.5px] text-brand-dark">
                    <PhoneCall className="mt-0.5 h-4 w-4 shrink-0" />
                    <div><span className="font-semibold">Call them with the Call button.</span> When they pick up and you talk for {contactSeconds} seconds or more, this lead moves to Contacted on its own.</div>
                  </div>
                  {status === "new_lead" && business.call_attempts > 0 && (
                    <Button size="sm" variant="outline" className="mt-3" onClick={() => handleChangeStatus("no_response")} disabled={busy}>No luck after {business.call_attempts} {business.call_attempts === 1 ? "try" : "tries"}? Mark no response</Button>
                  )}
                </div>
              )
            ) : status === "contacted" ? (
              <div className="flex flex-wrap gap-2">
                <Button variant="brand" onClick={() => handleChangeStatus("interested")} disabled={busy}>They&apos;re interested</Button>
                <Button variant="outline" onClick={() => handleChangeStatus("not_interested")} disabled={busy}>Not interested</Button>
              </div>
            ) : status === "interested" ? (
              <div className="rounded-xl border border-border bg-paper p-4">
                <div className="text-[13.5px] font-semibold text-ink">Schedule their demo</div>
                <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                  <Input type="date" value={demoDate} min={officeToday()} onChange={(e) => setDemoDate(e.target.value)} aria-label="Demo date" />
                  <Input type="time" value={demoTime} onChange={(e) => setDemoTime(e.target.value)} aria-label="Demo time (optional)" />
                  <Button variant="brand" onClick={handleScheduleDemo} disabled={busy || !demoDate}><Calendar className="h-4 w-4" /> Schedule demo</Button>
                </div>
              </div>
            ) : status === "demo" ? (
              <div className="flex flex-wrap gap-2">
                <Button variant="brand" onClick={handleStartTrialNow} disabled={busy}>They want it: start 7-day trial</Button>
                <Button variant="outline" onClick={() => handleChangeStatus("not_interested")} disabled={busy}>Didn&apos;t convert</Button>
              </div>
            ) : status === "trial" ? (
              <div className="rounded-xl border border-brand/20 bg-brand-50 px-4 py-3.5 text-[13.5px] text-brand-dark">
                <div className="font-semibold">On their free trial{business.trial_end ? `, ends ${formatDate(business.trial_end)}` : ""}</div>
                <div className="mt-0.5 text-[13px]">{isAdmin ? "Once they pay, mark them as a paying customer. That's the sale that counts toward the salesperson's rank." : "Your admin marks them as a paying customer once they pay."}</div>
                {isAdmin && <Button size="sm" variant="brand" className="mt-3" onClick={handleMarkPaying} disabled={busy} data-testid="mark-paying">They paid: mark as paying customer</Button>}
              </div>
            ) : isCustomerStage ? (
              <div className="flex items-start gap-3 rounded-xl border border-success/20 bg-success-soft px-4 py-3.5 text-[13.5px] text-success">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                <div><span className="font-semibold">Paying customer.</span> {isAdmin ? "Track their paid months in the admin box below." : "Your admin tracks their paid months and your commissions."}</div>
              </div>
            ) : null}

            {(isAdmin || SALESPERSON_STATUSES.includes(status)) && (
              <button onClick={() => setShowManualStatus((v) => !v)} className="mt-4 flex items-center gap-1 text-[12px] font-medium text-text-faint hover:text-text-muted">
                <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", showManualStatus && "rotate-180")} /> Change status manually
              </button>
            )}
            {showManualStatus && (
              <select value={status} onChange={(e) => handleChangeStatus(e.target.value as PipelineStatus)} aria-label="Status" className="mt-2 h-9 w-full rounded-lg border border-border bg-card px-3 text-[13.5px] sm:w-72">
                {Object.entries(PIPELINE_LABELS)
                  .filter(([k]) => isAdmin || SALESPERSON_STATUSES.includes(k as PipelineStatus) || k === status)
                  .map(([k, v]) => <option key={k} value={k} disabled={!isAdmin && !SALESPERSON_STATUSES.includes(k as PipelineStatus)}>{v}</option>)}
              </select>
            )}
          </Section>

          {/* One place to log what happened */}
          <section className="rounded-2xl border border-border bg-card shadow-card" data-testid="log-box">
            <div className="flex gap-1 border-b border-border px-3 pt-3" role="tablist">
              {([["note", "Add a note", "Note", StickyNote], ["followup", "Follow-up", "Follow-up", CalendarClock]] as const).map(([k, label, short, Icon]) => (
                <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} data-tab={k}
                  className={cn("-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 pb-2.5 pt-1.5 text-[13px] font-medium transition-colors", tab === k ? "border-brand text-brand" : "border-transparent text-text-muted hover:text-text")}>
                  <Icon className="h-4 w-4" /> <span className="hidden sm:inline">{label}</span><span className="sm:hidden">{short}</span>
                </button>
              ))}
            </div>
            <div className="p-5">
              {tab === "note" && (
                <div className="space-y-2.5">
                  <Label htmlFor="note">Note</Label>
                  <Textarea id="note" rows={3} placeholder="Owner's name, best day to reach them, what they use now…" value={note} onChange={(e) => setNote(e.target.value)} />
                  <div className="flex justify-end"><Button variant="brand" size="sm" onClick={handleAddNote} disabled={busy || !note.trim()}><StickyNote className="h-3.5 w-3.5" /> Add note</Button></div>
                </div>
              )}
              {tab === "followup" && (
                <div className="space-y-2.5">
                  <Label htmlFor="fu-note">What&apos;s this follow-up about?</Label>
                  <Textarea id="fu-note" rows={2} placeholder="e.g. Check if they've talked to their business partner" value={followupNote} onChange={(e) => setFollowupNote(e.target.value)} />
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="w-full sm:w-auto sm:flex-1"><Label htmlFor="fu-date">Date</Label><Input id="fu-date" type="date" className="mt-1.5" min={officeToday()} value={followupDate} onChange={(e) => setFollowupDate(e.target.value)} /></div>
                    <div className="flex gap-1.5">
                      {[1, 3, 7].map((d) => <Button key={d} type="button" size="sm" variant="outline" onClick={() => setFollowupDate(addDays(officeToday(), d))}>{d === 1 ? "Tomorrow" : `${d} days`}</Button>)}
                    </div>
                    <Button variant="brand" size="sm" onClick={handleScheduleFollowup} disabled={busy || !followupDate}><Calendar className="h-3.5 w-3.5" /> Schedule</Button>
                  </div>
                  {business.next_followup && <div className="text-[12.5px] text-text-faint">Current follow-up: {formatDate(business.next_followup)}</div>}
                </div>
              )}
            </div>
          </section>

          <Section title="Activity" description={activity.length ? `${activity.length} ${activity.length === 1 ? "entry" : "entries"}` : undefined} testId="activity">
            {activity.length === 0 ? (
              <p className="text-[13.5px] text-text-muted">Nothing logged yet. Calls, notes and status changes show up here.</p>
            ) : (
              <ol className="relative space-y-4 before:absolute before:bottom-2 before:left-[15px] before:top-2 before:w-px before:bg-border">
                {activity.map((a) => {
                  const kind = ACTIVITY_ICON[a.type] || ACTIVITY_ICON.note;
                  return (
                    <li key={a.id} className="relative flex gap-3">
                      <div className={cn("relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ring-4 ring-card", kind.tone)}><kind.icon className="h-3.5 w-3.5" /></div>
                      <div className="min-w-0 flex-1 pt-1">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                          <span className="text-[12px] font-semibold uppercase tracking-wide text-text-faint">{kind.label}</span>
                          <time className="text-[12px] text-text-faint" title={formatDateTime(a.created_at)}>{timeAgo(a.created_at)}</time>
                        </div>
                        {a.content && <div className="mt-0.5 whitespace-pre-wrap break-words text-[13.5px] text-text">{prettyContent(a)}</div>}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </Section>

          {isAdmin && (
            <Section title="Admin" icon={ShieldCheck} description="Only admins see this box." testId="admin-box">
              <div className="space-y-4">
                <LeadAdminTools business={business} />
                <div>
                  <Label htmlFor="assignee">Salesperson</Label>
                  <div className="mt-1.5 flex gap-2">
                    <select id="assignee" value={assignee} onChange={(e) => setAssignee(e.target.value)} className="h-9 flex-1 rounded-lg border border-border bg-card px-3 text-[13.5px]">
                      <option value="">Nobody (unassigned)</option>
                      {salespeople.filter((s) => s.is_active || s.id === business.assigned_to).map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
                    </select>
                    <Button variant="outline" onClick={handleAssign} disabled={busy || assignee === (business.assigned_to || "")}>Save</Button>
                  </div>
                </div>
                <div>
                  <div className="mb-1.5 text-[12.5px] font-medium text-text">Paid months (commissions)</div>
                  <div className="divide-y divide-border-soft rounded-xl border border-border">
                    {[
                      { label: "First paid month", done: business.first_month_completed_at, onClick: handleMarkFirstMonth, disabled: !isCustomerStage },
                      { label: "Second paid month", done: business.second_month_completed_at, onClick: handleMarkSecondMonth, disabled: !business.first_month_completed_at },
                    ].map((m) => (
                      <div key={m.label} className="flex items-center justify-between gap-3 px-4 py-3">
                        <span className="text-[13.5px] text-text">{m.label}</span>
                        {m.done ? <span className="inline-flex items-center gap-1 text-[12.5px] font-medium text-success"><Check className="h-3.5 w-3.5" /> Done {formatDate(m.done)}</span> : <Button size="sm" variant="outline" onClick={m.onClick} disabled={busy || m.disabled}>Mark complete</Button>}
                      </div>
                    ))}
                  </div>
                  {!isCustomerStage && <p className="mt-1.5 text-[12px] text-text-faint">Available once they&apos;re a paying customer.</p>}
                </div>
              </div>
            </Section>
          )}
        </div>

        <div className="space-y-5">
          <SlowTimeCard businessId={business.id} window={slowWindow} industry={business.industry} />

          <Section title="Details" bodyClassName="px-5 pb-3 pt-2">
            <div className="divide-y divide-border-soft">
              <DetailRow icon={Phone} label="Phone">{business.phone ? <a href={`tel:${business.phone}`} className="hover:text-brand">{formatPhone(business.phone)}</a> : "—"}</DetailRow>
              <DetailRow icon={Globe} label="Website">{business.website ? <a href={hrefUrl(business.website)} target="_blank" rel="noopener noreferrer" className="text-brand hover:underline">{displayUrl(business.website)}</a> : "—"}</DetailRow>
              <DetailRow icon={MapPin} label="Address">{fullAddress || "—"}</DetailRow>
              <DetailRow icon={Tag} label="Type">{business.industry || "—"}</DetailRow>
              <DetailRow icon={PhoneOutgoing} label="Calls">{business.call_attempts ? `${business.call_attempts} ${business.call_attempts === 1 ? "call" : "calls"}${business.last_contacted ? ` · last answered ${timeAgo(business.last_contacted)}` : ", none answered yet"}` : "Not called yet"}</DetailRow>
              <DetailRow icon={CalendarClock} label="Next follow-up">{business.next_followup ? formatDate(business.next_followup) : "None scheduled"}</DetailRow>
              {(business.trial_start || business.trial_end) && <DetailRow icon={Calendar} label="Trial">{formatDate(business.trial_start)} to {formatDate(business.trial_end)}</DetailRow>}
              {business.priority !== "normal" && <DetailRow icon={Flag} label="Priority">{business.priority === "high" ? "High" : "Low"}</DetailRow>}
              {business.source && <DetailRow icon={Inbox} label="Source">{business.source}</DetailRow>}
              {isAdmin && business.imported_batch && <DetailRow icon={Hash} label="Import">{business.imported_batch}</DetailRow>}
            </div>
          </Section>

          <Section title="Calls" icon={PhoneCall} description={calls.some((c) => c.verified) ? `Verified: they answered and you talked ${contactSeconds}+ seconds.` : undefined} testId="calls-card">
            {calls.length === 0 ? (
              <p className="text-[13.5px] text-text-muted">{isAdmin ? "No calls placed through HavnLine yet." : `No calls yet. Press Call at the top: your phone rings, then you're connected to them. Calls they answer for ${contactSeconds}+ seconds count as verified.`}</p>
            ) : (
              <ul className="space-y-2" data-testid="recent-calls">
                {calls.slice(0, 6).map((c) => {
                  const outcome = c.verified
                    ? { text: `Talked ${formatDuration(c.lead_duration_seconds)}`, cls: "text-success", icon: BadgeCheck }
                    : c.lead_status === "answered"
                      ? { text: `Answered ${formatDuration(c.lead_duration_seconds) || "0s"} (too short)`, cls: "text-warning", icon: PhoneCall }
                      : c.lead_status
                        ? { text: c.lead_status === "no-answer" ? "No answer" : c.lead_status === "busy" ? "Busy" : "Didn't connect", cls: "text-text-muted", icon: PhoneMissed }
                        : ["queued", "initiated", "ringing", "in-progress"].includes(c.status)
                          ? { text: "In progress", cls: "text-brand", icon: PhoneOutgoing }
                          : { text: "You didn't pick up", cls: "text-text-muted", icon: PhoneMissed };
                  return (
                    <li key={c.id} className="flex items-center justify-between gap-3 rounded-lg bg-paper px-3 py-2 text-[12.5px]" data-testid="call-item">
                      <span className="text-text">{formatDateTime(c.created_at)}</span>
                      <span className={cn("inline-flex items-center gap-1 font-medium", outcome.cls)}><outcome.icon className="h-3.5 w-3.5" />{outcome.text}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>

          {business.notes && (
            <Section title="Notes from import"><p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-text">{business.notes}</p></Section>
          )}
        </div>
      </div>
    </div>
  );
}
