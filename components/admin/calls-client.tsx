"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { PhoneMissed, ChevronDown, FileText, BadgeCheck } from "lucide-react";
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
        <span className="ml-auto self-center text-[12.5px] text-text-muted">Last {calls.length} calls</span>
      </div>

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
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
