import { Phone, PhoneMissed } from "lucide-react";
import { getAllCallsWithDetails } from "@/lib/data/calls";
import { formatDateTime } from "@/lib/format";
import { RefreshTranscriptButton } from "@/components/admin/refresh-transcript-button";

export const dynamic = "force-dynamic";

const STATUS_STYLES: Record<string, string> = {
  completed: "bg-success-soft text-success",
  "in-progress": "bg-brand-soft text-brand-dark",
  ringing: "bg-brand-soft text-brand-dark",
  queued: "bg-border-soft text-text-muted",
  "no-answer": "bg-amber-100 text-amber-700",
  busy: "bg-amber-100 text-amber-700",
  failed: "bg-danger-soft text-danger",
  canceled: "bg-danger-soft text-danger",
};

/**
 * Every call a salesperson has placed through the app, with its real
 * recording-derived transcript once Twilio Voice Intelligence finishes
 * processing it. This is what "lets me see their transcripts" actually
 * means — nothing here is simulated; a call with no transcript yet
 * genuinely hasn't finished being transcribed.
 */
export default async function AdminCallsPage() {
  const calls = await getAllCallsWithDetails();

  return (
    <div>
      <h1 className="font-display text-[24px] font-semibold text-ink">Calls</h1>
      <p className="mt-1 text-[13.5px] text-text-muted">Every call your salespeople have placed, with recordings and transcripts.</p>

      {calls.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-border bg-card p-8 text-center">
          <PhoneMissed className="mx-auto h-8 w-8 text-text-faint" />
          <p className="mt-3 text-[13px] text-text-muted">No calls placed yet.</p>
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          {calls.map((call: any) => (
            <div key={call.id} className="rounded-2xl border border-border bg-card p-5 shadow-card">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand-dark">
                    <Phone className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-[14px] font-semibold text-ink">{call.businesses?.business_name || "Unknown business"}</div>
                    <div className="text-[12px] text-text-faint">
                      {call.profiles?.full_name || "Unknown salesperson"} · {formatDateTime(call.created_at)}
                      {call.duration_seconds ? ` · ${Math.round(call.duration_seconds / 60)}m` : ""}
                    </div>
                  </div>
                </div>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLES[call.status] || STATUS_STYLES.queued}`}>{call.status}</span>
              </div>

              <div className="mt-3 border-t border-border-soft pt-3">
                {call.transcript_status === "completed" && call.transcript_text ? (
                  <pre className="whitespace-pre-wrap text-[12.5px] leading-relaxed text-text">{call.transcript_text}</pre>
                ) : call.transcript_status === "processing" ? (
                  <div className="flex items-center justify-between">
                    <p className="text-[12.5px] text-text-muted">Transcript is still processing…</p>
                    <RefreshTranscriptButton callId={call.id} />
                  </div>
                ) : call.transcript_status === "failed" ? (
                  <div className="flex items-center justify-between">
                    <p className="text-[12.5px] text-danger">Transcription failed.</p>
                    <RefreshTranscriptButton callId={call.id} />
                  </div>
                ) : call.recording_sid ? (
                  <div className="flex items-center justify-between">
                    <p className="text-[12.5px] text-text-muted">Recording is in, transcript hasn't started yet.</p>
                    <RefreshTranscriptButton callId={call.id} />
                  </div>
                ) : (
                  <p className="text-[12.5px] text-text-faint">No recording yet — this call may still be in progress.</p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
