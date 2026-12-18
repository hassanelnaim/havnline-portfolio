import Link from "next/link";
import { PhoneCall, Clock, CheckCircle2 } from "lucide-react";
import { getAllCallsWithDetails } from "@/lib/data/calls";
import { getAllSalespeople } from "@/lib/data/profiles";
import { dayRange } from "@/lib/data/feed";
import { isUuid } from "@/lib/auth/guards";
import { PageHeader, StatTile } from "@/components/ui/page";
import { CallsClient, type CallRow } from "@/components/admin/calls-client";
import { formatDuration } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Calls" };

const sel = "h-9 rounded-lg border border-border bg-card px-3 text-[13px] text-text";

export default async function AdminCallsPage({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const person = isUuid(searchParams.person) ? searchParams.person : undefined;
  const from = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.from || "") ? searchParams.from : undefined;
  const to = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.to || "") ? searchParams.to : undefined;
  const { since, until } = dayRange(from, to);
  const [calls, salespeople] = await Promise.all([
    getAllCallsWithDetails({ salespersonId: person, since, until, limit: 500 }) as unknown as Promise<CallRow[]>,
    getAllSalespeople(),
  ]);
  const verified = calls.filter((c) => c.verified);
  const avg = verified.length ? Math.round(verified.reduce((n, c) => n + (c.lead_duration_seconds || 0), 0) / verified.length) : 0;
  const filtered = !!(person || from || to);

  return (
    <div>
      <PageHeader title="Calls" description="Every call your salespeople make goes through HavnLine, so this is the full record: who called, whether the restaurant answered, and for how long." />

      <form method="get" className="mb-5 flex flex-wrap items-end gap-2.5 rounded-2xl border border-border bg-card p-3 shadow-card">
        <label className="text-[12px] font-medium text-text-muted">Salesperson<br />
          <select name="person" defaultValue={person || ""} className={sel}><option value="">Everyone</option>{salespeople.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select>
        </label>
        <label className="text-[12px] font-medium text-text-muted">From<br /><input type="date" name="from" defaultValue={from} className={sel} /></label>
        <label className="text-[12px] font-medium text-text-muted">To<br /><input type="date" name="to" defaultValue={to} className={sel} /></label>
        <button type="submit" className="h-9 rounded-lg bg-brand px-4 text-[13px] font-medium text-white hover:bg-brand-dark">Show</button>
        {filtered && <Link href="/admin/calls" className="h-9 px-2 text-[12.5px] font-medium leading-9 text-text-muted hover:text-ink">Clear</Link>}
      </form>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatTile label={filtered ? "Calls" : "Recent calls"} value={calls.length} sub={filtered ? "Matching these filters" : `The last ${calls.length >= 500 ? "500" : calls.length}`} icon={PhoneCall} />
        <StatTile label="Verified" value={calls.length ? `${Math.round((verified.length / calls.length) * 100)}%` : "—"} sub={`${verified.length} answered and long enough`} icon={CheckCircle2} tone="success" />
        <StatTile label="Average talk time" value={avg ? formatDuration(avg) : "—"} sub="Verified calls" icon={Clock} tone="neutral" />
      </div>
      <div className="mt-5"><CallsClient calls={calls} /></div>
    </div>
  );
}
