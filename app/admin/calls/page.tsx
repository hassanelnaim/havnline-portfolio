import { PhoneCall, Clock, CheckCircle2 } from "lucide-react";
import { getAllCallsWithDetails } from "@/lib/data/calls";
import { PageHeader, StatTile } from "@/components/ui/page";
import { CallsClient, type CallRow } from "@/components/admin/calls-client";
import { formatDuration } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Calls" };

export default async function AdminCallsPage() {
  const calls = (await getAllCallsWithDetails()) as unknown as CallRow[];
  const weekAgo = Date.now() - 7 * 86400000;
  const week = calls.filter((c) => new Date(c.created_at).getTime() >= weekAgo);
  const verified = week.filter((c) => c.verified);
  const avg = verified.length ? Math.round(verified.reduce((n, c) => n + (c.lead_duration_seconds || 0), 0) / verified.length) : 0;

  return (
    <div>
      <PageHeader title="Calls" description="Every call your salespeople make goes through HavnLine, so this is the full record: who called, whether the restaurant answered, and for how long." />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatTile label="Calls this week" value={week.length} icon={PhoneCall} />
        <StatTile label="Verified" value={week.length ? `${Math.round((verified.length / week.length) * 100)}%` : "—"} sub={`${verified.length} answered and 30+ seconds`} icon={CheckCircle2} tone="success" />
        <StatTile label="Average talk time" value={avg ? formatDuration(avg) : "—"} sub="Verified calls" icon={Clock} tone="neutral" />
      </div>
      <div className="mt-5"><CallsClient calls={calls} /></div>
    </div>
  );
}
