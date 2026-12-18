import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Eye, Users, PhoneCall, Wallet, Activity as ActivityIcon } from "lucide-react";
import { isUuid } from "@/lib/auth/guards";
import { getProfile } from "@/lib/data/profiles";
import { getMyBusinesses } from "@/lib/data/businesses";
import { getMyCommissions } from "@/lib/data/commissions";
import { getAllCallsWithDetails } from "@/lib/data/calls";
import { getFeed } from "@/lib/data/feed";
import { getSettings } from "@/lib/settings";
import { computeSalespersonStats, computeRankProgress } from "@/lib/progression/engine";
import { inCallOrder } from "@/lib/data/callOrder";
import { officeToday } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { SalespersonHeader } from "@/components/admin/salesperson-header";
import { TodayView } from "@/components/sales/today-view";
import { MyLeadsClient, type MyLeadRow } from "@/components/sales/my-leads-client";
import { CallsClient, type CallRow } from "@/components/admin/calls-client";
import { CommissionsClient } from "@/components/admin/commissions-client";
import { FeedList } from "@/components/admin/feed-list";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Salesperson" };

const TABS = [
  { key: "overview", label: "Their Today", icon: Eye },
  { key: "leads", label: "Leads", icon: Users },
  { key: "calls", label: "Calls", icon: PhoneCall },
  { key: "commissions", label: "Commissions", icon: Wallet },
  { key: "activity", label: "Activity", icon: ActivityIcon },
] as const;
type TabKey = (typeof TABS)[number]["key"];

export default async function SalespersonAdminPage({ params, searchParams }: { params: { id: string }; searchParams: { tab?: string } }) {
  if (!isUuid(params.id)) notFound();
  const person = await getProfile(params.id);
  if (!person || person.role !== "salesperson") notFound();
  const tab: TabKey = (TABS.find((t) => t.key === searchParams.tab)?.key || "overview") as TabKey;

  const [settings, stats] = await Promise.all([getSettings(), computeSalespersonStats(person.id)]);
  const rank = await computeRankProgress(stats.businessesSoldLifetime);
  const rankAmount = rank.currentRank?.commission_per_milestone !== null && rank.currentRank?.commission_per_milestone !== undefined ? Number(rank.currentRank.commission_per_milestone) : null;

  let body: React.ReactNode = null;
  if (tab === "overview") {
    body = (
      <>
        <p className="mb-4 text-[13px] text-text-muted">This is {person.full_name.split(" ")[0]}&apos;s Today page as they see it. It&apos;s read-only here: Call buttons are hidden and leads open in the admin.</p>
        <TodayView profile={person} readOnly />
      </>
    );
  } else if (tab === "leads") {
    const rows: MyLeadRow[] = inCallOrder(await getMyBusinesses(person.id), new Date(), settings.slowRules).map((b) => ({
      id: b.id, business_name: b.business_name, phone: b.phone, city: b.city, state: b.state, industry: b.industry, status: b.status,
      next_followup: b.next_followup, last_contacted: b.last_contacted, call_attempts: b.call_attempts, slowLabel: b.slow.label, slowNow: b.slow.slowNow && !b.closed, closed: b.closed,
    }));
    body = <MyLeadsClient rows={rows} today={officeToday()} readOnly />;
  } else if (tab === "calls") {
    const calls = (await getAllCallsWithDetails({ salespersonId: person.id, limit: 500 })) as unknown as CallRow[];
    body = <CallsClient calls={calls} />;
  } else if (tab === "commissions") {
    const commissions = await getMyCommissions(person.id);
    const ids = Array.from(new Set(commissions.map((c) => c.business_id).filter((x): x is string => !!x)));
    const { data: names } = ids.length ? await createClient().from("businesses").select("id, business_name").in("id", ids) : { data: [] as { id: string; business_name: string }[] };
    body = <CommissionsClient commissions={commissions} businessNames={Object.fromEntries((names || []).map((b) => [b.id, b.business_name]))} salespeople={{ [person.id]: person.full_name }} fixedSalesperson={person.id} />;
  } else {
    const { items, more } = await getFeed({ salespersonId: person.id, limit: 100 });
    body = (
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
        <FeedList items={items} />
        {more && <div className="border-t border-border-soft p-3 text-center"><Link href={`/admin/activity?person=${person.id}`} className="text-[13px] font-medium text-brand hover:underline">See older activity</Link></div>}
      </div>
    );
  }

  return (
    <div>
      <Link href="/admin/salespeople" className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" /> Salespeople</Link>
      <SalespersonHeader
        person={{ id: person.id, full_name: person.full_name, email: person.email, phone: person.phone, is_active: person.is_active, commission_override: person.commission_override ?? null }}
        rank={rank.currentRank}
        rankAmount={rankAmount}
        defaultAmount={settings.defaultCommission}
      />
      <nav className="mt-5 flex flex-wrap gap-x-0.5 border-b border-border sm:gap-x-1.5" aria-label="Salesperson sections">
        {TABS.map((t) => (
          <Link key={t.key} href={`/admin/salespeople/${person.id}${t.key === "overview" ? "" : `?tab=${t.key}`}`} aria-current={tab === t.key ? "page" : undefined} data-tab={t.key}
            className={cn("-mb-px flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 py-2.5 text-[13px] font-medium sm:px-3", tab === t.key ? "border-brand text-brand" : "border-transparent text-text-muted hover:text-text")}>
            <t.icon className="hidden h-4 w-4 sm:block" /> {t.label}
          </Link>
        ))}
      </nav>
      <div className="mt-5">{body}</div>
    </div>
  );
}
