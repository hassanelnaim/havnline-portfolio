"use client";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PhoneMissed, ChevronDown, FileText, BadgeCheck, Download, ShieldCheck } from "lucide-react";
import { overrideCallVerifiedAction } from "@/app/actions/calls";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { toCsv, downloadCsv } from "@/lib/csv";
import { officeToday } from "@/lib/format";
import { RefreshTranscriptButton } from "@/components/admin/refresh-transcript-button";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDateTime, formatDuration, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface CallRow {
  id: string;
  business_id: string;
  salesperson_id: string | null;
  status: string;
  duration_seconds: number | null;
  recording_sid: string | null;
  recording_url: string | null;
  transcript_status: string;
  transcript_text: string | null;
  created_at: string;
  lead_status: string | null;
  lead_duration_seconds: number | null;
  verified: boolean;
  auto_verified: boolean | null;
  override_reason: string | null;
  businesses: { business_name: string; phone: string | null } | null;
  profiles: { full_name: string } | null;
}

/** What happened with the restaurant, which is what matters. */
function outcome(c: CallRow): { label: string; cls: string } {
  if (c.verified) return { label: `Verified · talked ${formatDuration(c.lead_duration_seconds)}`, cls: "bg-success-soft text-success" };
  if (c.lead_status === "answered") return { label: `Answered ${formatDuration(c.lead_duration_seconds) || "0s"}, too short`, cls: "bg-warning-soft text-warning" };
  if (c.lead_status === "no-answer") return { label: "No answer", cls: "bg-paper text-text-muted" };
  if (c.lead_status === "busy") return { label: "Busy", cls: "bg-paper text-text-muted" };
  if (c.lead_status) return { label: "Didn't connect", cls: "bg-danger-soft text-danger" };
  if (["queued", "initiated", "ringing", "in-progress"].includes(c.status)) return { label: "In progress", cls: "bg-brand-soft text-brand-dark" };
  return { label: "Salesperson didn't pick up", cls: "bg-paper text-text-muted" };
}


function Transcript({ call }: { call: CallRow }) {
  const [open, setOpen] = useState(false);
  if (call.transcript_status === "completed" && call.transcript_text) {
    return (
      <div>
        <button onClick={() => setOpen((o) => !o)} className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-brand hover:text-brand-dark">
          <FileText className="h-3.5 w-3.5" /> {open ? "Hide transcript" : "Show transcript"} <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
        </button>
        {open && <pre className="mt-2 max-h-80 overflow-y-auto whitespace-pre-wrap rounded-xl bg-paper p-3.5 font-sans text-[13px] leading-relaxed text-text">{call.transcript_text}</pre>}
      </div>
    );
  }
  const note =
    call.transcript_status === "processing" ? "Transcript is still processing." :
    call.transcript_status === "failed" ? "Transcription failed." :
    call.recording_sid ? "Recording is in; the transcript hasn't started yet." :
    ["completed", "no-answer", "busy", "failed", "canceled"].includes(call.status) ? "No recording." : "Call may still be in progress.";
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className={cn("text-[12.5px]", call.transcript_status === "failed" ? "text-danger" : "text-text-faint")}>{note}</span>
      {(call.recording_sid || call.transcript_status === "processing" || call.transcript_status === "failed") && <RefreshTranscriptButton callId={call.id} />}
    </div>
  );
}

export function CallsClient({ calls }: { calls: CallRow[] }) {
  const router = useRouter();
  const toast = useToast();
  const [, startTransition] = useTransition();
  const [overriding, setOverriding] = useState<CallRow | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  function saveOverride() {
    if (!overriding) return;
    setBusy(true);
    setErr(null);
    const target = !overriding.verified;
    startTransition(async () => {
      const r = await overrideCallVerifiedAction(overriding.id, target, reason);
      setBusy(false);
      if (!r.success) return setErr(r.error || "Couldn't change it.");
      toast.success(target ? "Call marked verified" : "Call marked not verified");
      setOverriding(null);
      setReason("");
      router.refresh();
    });
  }
  function exportCsv(rows: CallRow[]) {
    downloadCsv(`havnline-calls-${officeToday()}.csv`, toCsv(
      ["When", "Salesperson", "Lead", "Lead phone", "Result", "Talk time (seconds)", "Verified", "Admin note"],
      rows.map((c) => [formatDateTime(c.created_at), c.profiles?.full_name, c.businesses?.business_name, c.businesses?.phone, outcome(c).label, c.lead_duration_seconds ?? 0, c.verified ? "Yes" : "No", c.override_reason])
    ));
  }
  const [person, setPerson] = useState("all");
  const [status, setStatus] = useState("all");
  const people = useMemo(() => Array.from(new Map(calls.filter((c) => c.salesperson_id).map((c) => [c.salesperson_id!, c.profiles?.full_name || "Unknown"])).entries()), [calls]);
  const shown = calls.filter((c) => (person === "all" || c.salesperson_id === person) && (status === "all" || (status === "verified" ? c.verified : !c.verified)));

  if (calls.length === 0) {
    return <EmptyState icon={PhoneMissed} title="No HavnLine calls yet" description="When a salesperson presses Call on a lead, the call shows up here with its recording and transcript." />;
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2.5">
        <select value={person} onChange={(e) => setPerson(e.target.value)} aria-label="Salesperson" className="h-9 rounded-lg border border-border bg-card px-3 text-[13px]">
          <option value="all">All salespeople</option>
          {people.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Result" className="h-9 rounded-lg border border-border bg-card px-3 text-[13px]">
          <option value="all">Every result</option>
          <option value="verified">Verified (30s+)</option>
          <option value="missed">Not verified</option>
        </select>
        <Button size="sm" variant="outline" className="ml-auto h-9" onClick={() => exportCsv(shown)} disabled={shown.length === 0} data-testid="export-calls"><Download className="h-4 w-4" /> CSV</Button>
      </div>

      <Dialog open={!!overriding} onOpenChange={(o) => !o && setOverriding(null)}>
        <DialogContent>
          <DialogTitle className="font-display text-[17px] font-semibold text-ink">{overriding?.verified ? "Mark this call not verified?" : "Mark this call verified?"}</DialogTitle>
          <DialogDescription className="mt-1 text-[13px] text-text-muted">
            {overriding?.verified ? "It stops counting as a real contact. The lead's status isn't changed." : "It counts as a real contact. If the lead is still New, it moves to Contacted."}
          </DialogDescription>
          <div className="mt-4"><Label htmlFor="why">Why</Label><Input id="why" className="mt-1.5" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Talked 25s and booked a demo" data-testid="override-reason" /></div>
          {err && <p className="mt-3 text-[12.5px] text-danger">{err}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOverriding(null)}>Cancel</Button>
            <Button variant="brand" onClick={saveOverride} disabled={busy || !reason.trim()} data-testid="save-override">Save</Button>
          </div>
        </DialogContent>
      </Dialog>

      <div className="mt-3 divide-y divide-border-soft overflow-hidden rounded-2xl border border-border bg-card shadow-card">
        {shown.length === 0 && <div className="p-10 text-center text-[13.5px] text-text-muted">No calls match.</div>}
        {shown.map((call) => {
          const s = outcome(call);
          return (
            <div key={call.id} className="p-5" data-testid="call-row">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link href={`/admin/businesses/${call.business_id}`} className="text-[14.5px] font-semibold text-ink hover:text-brand">{call.businesses?.business_name || "Unknown business"}</Link>
                  <div className="mt-0.5 text-[12.5px] text-text-muted">
                    {call.profiles?.full_name || "Unknown salesperson"} · <span title={formatDateTime(call.created_at)}>{timeAgo(call.created_at)}</span>
                  </div>
                </div>
                <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium", s.cls)} data-testid="call-outcome">{call.verified && <BadgeCheck className="h-3.5 w-3.5" />}{s.label}</span>
              </div>
              <div className="mt-3 space-y-2.5">
                {call.recording_url && <audio controls preload="none" src={`/api/admin/recordings/${call.id}`} className="h-9 w-full max-w-md" />}
                <Transcript call={call} />
                {call.override_reason && <div className="rounded-lg bg-paper px-3 py-2 text-[12.5px] text-text-muted"><span className="font-medium text-ink">Changed by an admin:</span> {call.override_reason}</div>}
                {call.lead_status && (
                  <button onClick={() => { setOverriding(call); setReason(""); setErr(null); }} className="inline-flex items-center gap-1 text-[12px] font-medium text-text-faint hover:text-ink" data-testid="override-call">
                    <ShieldCheck className="h-3.5 w-3.5" /> {call.verified ? "Mark not verified" : "Mark verified"}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
