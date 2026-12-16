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
  const connected = week.filter((c) => c.status === "completed" && (c.duration_seconds || 0) > 0);
  const avg = connected.length ? Math.round(connected.reduce((n, c) => n + (c.duration_seconds || 0), 0) / connected.length) : 0;

  return (
    <div>
      <PageHeader title="Calls" description="Calls your salespeople placed through HavnLine, with recordings and transcripts. Calls they log by hand are on each lead's page." />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatTile label="Calls this week" value={week.length} icon={PhoneCall} />
        <StatTile label="Connected" value={week.length ? `${Math.round((connected.length / week.length) * 100)}%` : "—"} sub={`${connected.length} answered this week`} icon={CheckCircle2} tone="success" />
        <StatTile label="Average length" value={avg ? formatDuration(avg) : "—"} sub="Answered calls" icon={Clock} tone="neutral" />
      </div>
      <div className="mt-5"><CallsClient calls={calls} /></div>
    </div>
  );
}
