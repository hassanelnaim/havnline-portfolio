import Link from "next/link";
import { getFeed, type FeedKind } from "@/lib/data/feed";
import { getAllSalespeople } from "@/lib/data/profiles";
import { isUuid } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page";
import { FeedList } from "@/components/admin/feed-list";

export const dynamic = "force-dynamic";
export const metadata = { title: "Activity" };

const KINDS: [FeedKind | "all", string][] = [["all", "Everything"], ["call", "Calls"], ["status_change", "Status changes"], ["note", "Notes"], ["followup_scheduled", "Follow-ups"], ["admin", "Admin changes"]];
const sel = "h-9 rounded-lg border border-border bg-card px-3 text-[13px] text-text";

export default async function ActivityPage({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const person = isUuid(searchParams.person) ? searchParams.person : undefined;
  const lead = isUuid(searchParams.lead) ? searchParams.lead : undefined;
  const kind = (KINDS.find(([k]) => k === searchParams.kind)?.[0] || "all") as FeedKind | "all";
  const from = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.from || "") ? searchParams.from : undefined;
  const to = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.to || "") ? searchParams.to : undefined;
  const before = searchParams.before && !Number.isNaN(Date.parse(searchParams.before)) ? searchParams.before : undefined;

  const [{ items, more }, salespeople, leadRow] = await Promise.all([
    getFeed({ salespersonId: person, businessId: lead, kind, from, to, before, limit: 80 }),
    getAllSalespeople(),
    lead ? createClient().from("businesses").select("business_name").eq("id", lead).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const qs = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ person, lead, kind: kind === "all" ? undefined : kind, from, to, ...extra })) if (v) p.set(k, v);
    return `/admin/activity${p.toString() ? `?${p}` : ""}`;
  };

  return (
    <div>
      <PageHeader title="Activity" description="Everything that happened in the portfolio, newest first: every call, status change, note and follow-up, and every change an admin made." />

      <form method="get" className="flex flex-wrap items-end gap-2.5 rounded-2xl border border-border bg-card p-3 shadow-card" data-testid="activity-filters">
        {lead && <input type="hidden" name="lead" value={lead} />}
        <label className="text-[12px] font-medium text-text-muted">Who<br />
          <select name="person" defaultValue={person || ""} className={sel}><option value="">Everyone</option>{salespeople.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select>
        </label>
        <label className="text-[12px] font-medium text-text-muted">What<br />
          <select name="kind" defaultValue={kind} className={sel}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </label>
        <label className="text-[12px] font-medium text-text-muted">From<br /><input type="date" name="from" defaultValue={from} className={sel} /></label>
        <label className="text-[12px] font-medium text-text-muted">To<br /><input type="date" name="to" defaultValue={to} className={sel} /></label>
        <button type="submit" className="h-9 rounded-lg bg-brand px-4 text-[13px] font-medium text-white hover:bg-brand-dark">Show</button>
        {(person || lead || kind !== "all" || from || to) && <Link href="/admin/activity" className="h-9 px-2 text-[12.5px] font-medium leading-9 text-text-muted hover:text-ink">Clear</Link>}
      </form>
      {lead && <p className="mt-3 text-[13px] text-text-muted">Showing only <span className="font-semibold text-ink">{leadRow.data?.business_name || "one lead"}</span>.</p>}

      <div className="mt-4 overflow-hidden rounded-2xl border border-border bg-card shadow-card">
        <FeedList items={items} showLead={!lead} />
      </div>
      <div className="mt-4 flex justify-center gap-3 text-[13px]">
        {before && <Link href={qs({})} className="rounded-lg border border-border bg-card px-4 py-2 font-medium text-text hover:bg-paper">Back to newest</Link>}
        {more && items.length > 0 && <Link href={qs({ before: items[items.length - 1].at })} className="rounded-lg border border-border bg-card px-4 py-2 font-medium text-text hover:bg-paper" data-testid="older">Older</Link>}
      </div>
    </div>
  );
}
