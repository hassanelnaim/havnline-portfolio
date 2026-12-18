import Link from "next/link";
import { PhoneCall, Users, UserCheck, Wallet, Clock, CalendarClock, Sparkles, ChevronRight, Trophy } from "lucide-react";
import { getSettings } from "@/lib/settings";
import { getMyBusinesses } from "@/lib/data/businesses";
import { getMyCommissions, summarizeCommissions } from "@/lib/data/commissions";
import { computeRankProgress, computeSalespersonStats } from "@/lib/progression/engine";
import { getRecentCallActivity, barsByDay, isToday } from "@/lib/data/stats";
import { formatDate, formatMoneyShort, formatPhone, officeToday } from "@/lib/format";
import { inCallOrder } from "@/lib/data/callOrder";
import { CUSTOMER_STATUSES, IN_PROGRESS_STATUSES } from "@/lib/pipeline";
import { PageHeader, StatTile, Section, SectionLink } from "@/components/ui/page";
import { BarChart, ProgressRing } from "@/components/ui/charts";
import { StatusBadge } from "@/components/leads/status-badge";
import { RankBadge } from "@/components/progression/rank-badge";
import { CallButton } from "@/components/sales/call-button";


function greeting(now: Date) {
  const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Detroit", hour: "numeric", hourCycle: "h23" }).format(now));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/**
 * A salesperson's Today page. Salespeople see their own; admins see anyone's
 * read-only (no Call buttons, links open the admin lead page).
 */
export async function TodayView({ profile, readOnly = false }: { profile: { id: string; full_name: string }; readOnly?: boolean }) {
  const now = new Date();
  const leadHref = (id: string) => (readOnly ? `/admin/businesses/${id}` : `/sales/businesses/${id}`);
  // In the admin's read-only view, links go to the matching tab of the salesperson's admin page.
  const nav = (path: string) => {
    if (!readOnly) return path;
    const base = `/admin/salespeople/${profile.id}`;
    if (path.startsWith("/sales/leads")) return `${base}?tab=leads`;
    if (path.startsWith("/sales/earnings")) return `${base}?tab=commissions`;
    return base;
  };
  const [businesses, commissions, stats, callActivity, settings] = await Promise.all([
    getMyBusinesses(profile.id),
    getMyCommissions(profile.id),
    computeSalespersonStats(profile.id),
    getRecentCallActivity(7, profile.id),
    getSettings(),
  ]);
  const rank = await computeRankProgress(stats.businessesSoldLifetime);
  const { pending } = summarizeCommissions(commissions);

  const today = officeToday(now);
  const ordered = inCallOrder(businesses, now, settings.slowRules);
  const open = ordered.filter((b) => !b.closed && !CUSTOMER_STATUSES.includes(b.status));
  const slowNow = open.filter((b) => b.slow.slowNow);
  const upNext = open.filter((b) => !b.slow.slowNow);
  const followUps = ordered.filter((b) => b.next_followup && b.next_followup <= today && !b.closed).sort((a, b) => (a.next_followup || "").localeCompare(b.next_followup || ""));
  const customers = businesses.filter((b) => CUSTOMER_STATUSES.includes(b.status)).length;
  const inProgress = businesses.filter((b) => IN_PROGRESS_STATUSES.includes(b.status)).length;
  const callsToday = callActivity.filter((a) => isToday(a.created_at, now)).length;
  const bars = barsByDay(callActivity, 7, "call", now);
  const callsWeek = callActivity.length;
  const firstName = profile.full_name.split(" ")[0];
  const dateLine = new Intl.DateTimeFormat("en-US", { timeZone: "America/Detroit", weekday: "long", month: "long", day: "numeric" }).format(now);

  return (
    <div>
      {!readOnly && <PageHeader eyebrow={dateLine} title={`${greeting(now)}, ${firstName}`} description={slowNow.length > 0 ? `${slowNow.length} of your leads ${slowNow.length === 1 ? "is" : "are"} slow right now. It's a good time to call.` : "Here's who to call and when."} />}

      {/* The one thing to do right now. */}
      <section className="relative overflow-hidden rounded-2xl bg-ink p-5 text-white shadow-card sm:p-6" data-testid="slow-now">
        <div className="pointer-events-none absolute -right-20 -top-28 h-72 w-72 rounded-full bg-brand/30 blur-[90px]" />
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className={`flex h-2.5 w-2.5 rounded-full ${slowNow.length ? "animate-pulse-ring bg-[#22C55E]" : "bg-[#8A93A6]"}`} />
            <h2 className="font-display text-[17px] font-semibold">{slowNow.length ? "Slow right now" : "Nobody's slow right now"}</h2>
          </div>
          <Link href={nav("/sales/leads")} className="flex items-center gap-1 text-[12.5px] font-medium text-[#BFD3FB] hover:text-white">All leads in calling order <ChevronRight className="h-3.5 w-3.5" /></Link>
        </div>

        {slowNow.length > 0 ? (
          <div className="relative mt-4 grid gap-2.5 md:grid-cols-2">
            {slowNow.slice(0, 6).map((b) => (
              <div key={b.id} className="flex items-center gap-3 rounded-xl bg-white/[0.06] p-3.5 ring-1 ring-white/10" data-testid="slow-now-lead">
                <Link href={leadHref(b.id)} className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-semibold text-white">{b.business_name}</div>
                  <div className="mt-0.5 truncate text-[12px] text-[#9AA3B5]">{b.slow.label.replace("Slow now · ", "Slow ")} · {b.city || "—"}</div>
                </Link>
                {b.phone && !readOnly && <CallButton businessId={b.id} size="compact" />}
              </div>
            ))}
          </div>
        ) : (
          <p className="relative mt-3 max-w-xl text-[13.5px] text-[#9AA3B5]">
            {upNext[0] ? (
              <>Next up: <Link href={leadHref(upNext[0].id)} className="font-semibold text-white underline-offset-2 hover:underline">{upNext[0].business_name}</Link>, {upNext[0].slow.label}. Use the time to follow up with leads below.</>
            ) : (
              "You don't have any open leads yet. Your admin will assign some soon."
            )}
          </p>
        )}
        {slowNow.length > 6 && <div className="relative mt-3 text-[12.5px] text-[#9AA3B5]">+{slowNow.length - 6} more slow right now in <Link href={nav("/sales/leads?view=slow")} className="font-medium text-white hover:underline">My Leads</Link></div>}
      </section>

      <div className="mt-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile label="Calls today" value={callsToday} sub={`${callsWeek} in the last 7 days`} icon={PhoneCall} />
        <StatTile label="In progress" value={inProgress} sub={`${businesses.length.toLocaleString()} leads total`} icon={Users} href={nav("/sales/leads?view=progress")} />
        <StatTile label="Customers" value={customers} sub={stats.salesThisMonth ? `${stats.salesThisMonth} sold this month` : "Sold and paying"} icon={UserCheck} tone="success" />
        <StatTile label="Pending commission" value={formatMoneyShort(pending)} sub="Waiting to be paid" icon={Wallet} tone="warning" href={nav("/sales/earnings")} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <Section title="Follow-ups due" icon={CalendarClock} description={followUps.length ? "Due today or overdue, oldest first." : undefined} action={<SectionLink href={nav("/sales/leads?view=followups")}>See all</SectionLink>} bodyClassName="p-0 pb-2" testId="followups">
            {followUps.length === 0 ? (
              <p className="px-5 pb-4 text-[13.5px] text-text-muted">No follow-ups due. Schedule them from a lead&apos;s page and they&apos;ll show up here on the day.</p>
            ) : (
              <ul className="divide-y divide-border-soft">
                {followUps.slice(0, 5).map((b) => {
                  const overdue = (b.next_followup || "") < today;
                  return (
                    <li key={b.id}>
                      <Link href={leadHref(b.id)} className="flex items-center gap-3 px-5 py-3 hover:bg-paper">
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[14px] font-medium text-ink">{b.business_name}</div>
                          <div className={`mt-0.5 text-[12.5px] ${overdue ? "font-medium text-danger" : "text-text-muted"}`}>{overdue ? `Overdue since ${formatDate(b.next_followup)}` : "Due today"} · <span className="text-text-muted">{b.slow.label}</span></div>
                        </div>
                        <StatusBadge status={b.status} className="hidden sm:inline-flex" />
                        <ChevronRight className="h-4 w-4 text-text-faint" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>

          <Section title="Coming up" icon={Clock} description="Open leads by when they're slow next." action={<SectionLink href={nav("/sales/leads")}>My Leads</SectionLink>} bodyClassName="p-0 pb-2" testId="call-next">
            {upNext.length === 0 ? (
              <p className="px-5 pb-4 text-[13.5px] text-text-muted">{open.length ? "Every open lead is slow right now. Call them above." : "No open leads right now."}</p>
            ) : (
              <ul className="divide-y divide-border-soft">
                {upNext.slice(0, 6).map((b) => (
                  <li key={b.id}>
                    <Link href={leadHref(b.id)} className="flex items-center gap-3 px-5 py-3 hover:bg-paper">
                      <div className="hidden w-[142px] shrink-0 items-center gap-1.5 whitespace-nowrap text-[12.5px] font-medium text-text-muted sm:flex"><Clock className="h-3.5 w-3.5 text-text-faint" /> {b.slow.label}</div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[14px] font-medium text-ink">{b.business_name}</div>
                        <div className="mt-0.5 truncate text-[12.5px] text-text-faint"><span className="font-medium text-text-muted sm:hidden">{b.slow.label} · </span>{[b.city, formatPhone(b.phone)].filter(Boolean).join(" · ")}</div>
                      </div>
                      <StatusBadge status={b.status} className="hidden sm:inline-flex" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        <div className="space-y-5">
          <Section title="Your rank" icon={Trophy} action={<SectionLink href={nav("/sales/progression")}>Progression</SectionLink>} testId="rank-card">
            <div className="flex items-center gap-5">
              <ProgressRing value={rank.nextRank ? rank.progressPercent : 100} color={rank.currentRank?.color || "#2563EB"}>
                <RankBadge rank={rank.currentRank} size="sm" />
              </ProgressRing>
              <div className="min-w-0">
                <div className="font-display text-[19px] font-semibold text-ink">{rank.currentRank?.name || "Getting started"}</div>
                {rank.nextRank ? (
                  <div className="mt-1 text-[13px] text-text-muted">
                    <span className="font-semibold text-ink">{Math.max(0, rank.nextRank.min_businesses_sold - stats.businessesSoldLifetime)}</span> more {rank.nextRank.min_businesses_sold - stats.businessesSoldLifetime === 1 ? "sale" : "sales"} to reach <span className="font-medium text-ink">{rank.nextRank.name}</span>
                  </div>
                ) : (
                  <div className="mt-1 text-[13px] text-text-muted">Top rank. Nice work.</div>
                )}
                <div className="mt-1 text-[12.5px] text-text-faint">{stats.businessesSoldLifetime} sold all time</div>
              </div>
            </div>
          </Section>

          <Section title="Your calls this week" icon={Sparkles} description={`${callsWeek} ${callsWeek === 1 ? "call" : "calls"} in the last 7 days`}>
            <BarChart bars={bars} height={110} ariaLabel={`Calls per day for the last 7 days: ${bars.map((b) => `${b.label} ${b.value}`).join(", ")}`} />
          </Section>
        </div>
      </div>
    </div>
  );
}
