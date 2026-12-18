import Link from "next/link";
import { Users, UserCheck, Wallet, PhoneCall, Hourglass, TrendingUp, Filter, Activity as ActivityIcon, ChevronRight, UserPlus } from "lucide-react";
import { getAllBusinesses, countByStatus } from "@/lib/data/businesses";
import { getAllCommissions, summarizeCommissions } from "@/lib/data/commissions";
import { getAllSalespeople } from "@/lib/data/profiles";
import { getRecentActivityCompanyWide } from "@/lib/data/activity";
import { getRecentCallActivity, barsByDay, isToday } from "@/lib/data/stats";
import { computeSalespersonStats } from "@/lib/progression/engine";
import { formatMoneyShort, timeAgo, initials } from "@/lib/format";
import { FUNNEL, CUSTOMER_STATUSES } from "@/lib/pipeline";
import { PIPELINE_LABELS } from "@/lib/database/types";
import { PageHeader, StatTile, Section, SectionLink } from "@/components/ui/page";
import { BarChart } from "@/components/ui/charts";
import { EmptyState } from "@/components/ui/empty-state";
import { teamCallerNumber } from "@/lib/settings";
import { AlertTriangle } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata = { title: "Overview" };

const FUNNEL_COLORS = ["#8A93A6", "#2563EB", "#6D5AE6", "#A855F7", "#F59E0B", "#16A34A"];

export default async function AdminOverviewPage() {
  const now = new Date();
  const [businesses, commissions, salespeople, recentActivity, calls, callerNumber] = await Promise.all([
    getAllBusinesses(), getAllCommissions(), getAllSalespeople(), getRecentActivityCompanyWide(7), getRecentCallActivity(14), teamCallerNumber(),
  ]);

  const unassigned = businesses.filter((b) => !b.assigned_to).length;
  const customers = businesses.filter((b) => CUSTOMER_STATUSES.includes(b.status)).length;
  const trials = businesses.filter((b) => b.status === "trial").length;
  const { pending } = summarizeCommissions(commissions);
  const counts = countByStatus(businesses);
  const callsToday = calls.filter((c) => isToday(c.created_at, now)).length;
  const weekAgo = now.getTime() - 7 * 86400000;
  const callsWeek = calls.filter((c) => new Date(c.created_at).getTime() >= weekAgo);
  const bars = barsByDay(calls, 14, "call", now);

  // Everyone who reached at least this stage, so the funnel only narrows.
  const funnel = FUNNEL.map((stage, i) => ({
    ...stage,
    count: FUNNEL.slice(i).reduce((sum, s) => sum + s.statuses.reduce((n, st) => n + (counts[st] || 0), 0), 0),
    color: FUNNEL_COLORS[i],
  }));
  const top = Math.max(1, funnel[0].count);
  const lost = (counts.not_interested || 0) + (counts.bad_fit || 0) + (counts.no_response || 0) + (counts.cancelled || 0);

  const team = await Promise.all(
    salespeople.filter((s) => s.is_active).map(async (s) => {
      const stats = await computeSalespersonStats(s.id);
      const mine = businesses.filter((b) => b.assigned_to === s.id);
      return {
        person: s,
        callsWeek: callsWeek.filter((c) => c.salesperson_id === s.id).length,
        leads: mine.length,
        trials: mine.filter((b) => b.status === "trial").length,
        soldMonth: stats.salesThisMonth,
        sold: stats.businessesSoldLifetime,
      };
    })
  );
  team.sort((a, b) => b.soldMonth - a.soldMonth || b.callsWeek - a.callsWeek);

  return (
    <div>
      <PageHeader title="Overview" description="How the whole sales team is doing right now." actions={<Link href="/admin/leads" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand px-4 text-[13px] font-medium text-white hover:bg-brand-dark"><UserPlus className="h-4 w-4" /> Import or assign leads</Link>} />

      {!callerNumber && (
        <Link href="/admin/settings#calling" className="mb-5 flex items-start gap-3 rounded-2xl border border-warning/30 bg-warning-soft px-4 py-3.5 text-[13.5px] text-warning hover:border-warning/50" data-testid="calling-warning">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span><span className="font-semibold">Salespeople can&apos;t call yet.</span> The team calling number isn&apos;t set up. Set it up in Settings → Calling.</span>
        </Link>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatTile label="Leads" value={businesses.length.toLocaleString()} sub={unassigned ? `${unassigned.toLocaleString()} unassigned` : "All assigned"} icon={Users} href="/admin/leads" />
        <StatTile label="Calls today" value={callsToday} sub={`${callsWeek.length} this week`} icon={PhoneCall} href="/admin/calls" />
        <StatTile label="On trial" value={trials} sub="Waiting to pay" icon={Hourglass} tone="warning" />
        <StatTile label="Customers" value={customers} sub="Sold and paying" icon={UserCheck} tone="success" />
        <StatTile label="Commissions owed" value={formatMoneyShort(pending)} sub="Pending payout" icon={Wallet} tone="achievement" href="/admin/commissions" />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Section title="Calls per day" icon={PhoneCall} description={`${calls.length} calls in the last 14 days`} action={<SectionLink href="/admin/calls">Calls</SectionLink>}>
          <BarChart bars={bars} height={150} ariaLabel={`Calls per day for the last 14 days: ${bars.map((b) => `${b.key} ${b.value}`).join(", ")}`} />
        </Section>

        <Section title="Pipeline" icon={Filter} description="Leads that reached each stage." testId="funnel">
          <div className="space-y-2.5">
            {funnel.map((f, i) => (
              <div key={f.label}>
                <div className="mb-1 flex items-baseline justify-between text-[13px]">
                  <span className="font-medium text-text">{f.label}</span>
                  <span className="tabular text-text-muted">{f.count.toLocaleString()}{i > 0 && funnel[i - 1].count ? <span className="ml-1.5 text-[11.5px] text-text-faint">{Math.round((f.count / funnel[i - 1].count) * 100)}%</span> : null}</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-border-soft"><div className="h-full rounded-full" style={{ width: `${f.count ? Math.max(2, (f.count / top) * 100) : 0}%`, background: f.color }} /></div>
              </div>
            ))}
          </div>
          {lost > 0 && <div className="mt-4 border-t border-border-soft pt-3 text-[12.5px] text-text-muted">{lost.toLocaleString()} closed out (not interested, bad fit, no response or cancelled)</div>}
        </Section>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Section title="Team this week" icon={TrendingUp} action={<SectionLink href="/admin/salespeople">Salespeople</SectionLink>} bodyClassName="p-0 pb-1" testId="leaderboard">
          {team.length === 0 ? (
            <div className="p-5"><EmptyState icon={UserPlus} title="No salespeople yet" description="Add your first salesperson, then assign them leads." action={<Link href="/admin/salespeople" className="text-[13px] font-medium text-brand hover:underline">Add a salesperson</Link>} className="border-none py-6" /></div>
          ) : (
            <>
            <ul className="divide-y divide-border-soft border-t border-border sm:hidden">
              {team.map((t, i) => (
                <li key={t.person.id} className="flex items-center gap-3 px-5 py-3">
                  <span className="tabular w-4 text-[12px] font-semibold text-text-faint">{i + 1}</span>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[11px] font-semibold text-brand-dark">{initials(t.person.full_name)}</span>
                  <div className="min-w-0 flex-1">
                    <Link href={`/admin/salespeople/${t.person.id}`} className="block truncate text-[14px] font-medium text-ink">{t.person.full_name}</Link>
                    <div className="text-[12px] text-text-muted">{t.callsWeek} {t.callsWeek === 1 ? "call" : "calls"} · {t.leads.toLocaleString()} {t.leads === 1 ? "lead" : "leads"} · {t.trials} on trial</div>
                  </div>
                  <div className="text-right"><div className="tabular text-[16px] font-semibold text-ink">{t.soldMonth}</div><div className="text-[11px] text-text-faint">sold</div></div>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full text-[13.5px]">
                <thead><tr className="border-y border-border bg-paper/60 text-left text-[11px] font-semibold uppercase tracking-wide text-text-faint"><th className="px-5 py-2.5">Salesperson</th><th className="px-3 py-2.5 text-right">Calls (7d)</th><th className="px-3 py-2.5 text-right">Leads</th><th className="px-3 py-2.5 text-right">Trials</th><th className="px-5 py-2.5 text-right">Sold (month)</th></tr></thead>
                <tbody>
                  {team.map((t, i) => (
                    <tr key={t.person.id} className="border-b border-border-soft last:border-0">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2.5">
                          <span className="tabular w-4 text-[12px] font-semibold text-text-faint">{i + 1}</span>
                          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-soft text-[11px] font-semibold text-brand-dark">{initials(t.person.full_name)}</span>
                          <Link href={`/admin/salespeople/${t.person.id}`} className="font-medium text-ink hover:text-brand">{t.person.full_name}</Link>
                        </div>
                      </td>
                      <td className="tabular px-3 py-3 text-right">{t.callsWeek}</td>
                      <td className="tabular px-3 py-3 text-right text-text-muted">{t.leads.toLocaleString()}</td>
                      <td className="tabular px-3 py-3 text-right text-text-muted">{t.trials}</td>
                      <td className="tabular px-5 py-3 text-right font-semibold text-ink">{t.soldMonth}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          )}
        </Section>

        <Section title="Recent activity" icon={ActivityIcon} action={<SectionLink href="/admin/activity">All activity</SectionLink>} bodyClassName="p-0 pb-1" testId="recent-activity">
          {recentActivity.length === 0 ? (
            <p className="px-5 pb-4 text-[13.5px] text-text-muted">Calls, notes and status changes from the team show up here.</p>
          ) : (
            <ul className="divide-y divide-border-soft">
              {recentActivity.map((a: { id: string; type: string; content: string | null; created_at: string; business_id: string; businesses?: { business_name: string } | null }) => {
                let text = a.content || a.type.replace("_", " ");
                for (const [k, v] of Object.entries(PIPELINE_LABELS)) text = text.replace(new RegExp(`\\b${k}\\b`, "g"), v);
                return (
                  <li key={a.id}>
                    <Link href={`/admin/businesses/${a.business_id}`} className="flex items-start gap-3 px-5 py-3 hover:bg-paper">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13.5px] font-medium text-ink">{a.businesses?.business_name || "A lead"}</div>
                        <div className="mt-0.5 line-clamp-1 text-[12.5px] text-text-muted">{text}</div>
                      </div>
                      <time className="shrink-0 text-[12px] text-text-faint">{timeAgo(a.created_at, now)}</time>
                      <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-text-faint" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}
