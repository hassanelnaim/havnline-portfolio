import { redirect } from "next/navigation";
import { Lock, Check, Briefcase, UserCheck, Wallet, Repeat, Award } from "lucide-react";
import { getCurrentProfile } from "@/lib/supabase/profile";
import { computeSalespersonStats, computeRankProgress, type SalespersonStats } from "@/lib/progression/engine";
import { getAllRanks, getAllMilestones, getUnlockedMilestones, getAllPromotions, getSalespersonPromotionHistory } from "@/lib/data/progression";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate, formatMoneyShort } from "@/lib/format";
import type { DbMilestone } from "@/lib/database/types";
import { PageHeader, StatTile, Section, Progress } from "@/components/ui/page";
import { RankBadge } from "@/components/progression/rank-badge";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Progression" };

/** How far along a milestone is, for the types the app can measure. */
function milestoneProgress(m: DbMilestone, s: SalespersonStats): { have: number; text: string } | null {
  const need = Number(m.requirement_value);
  const v: Partial<Record<DbMilestone["requirement_type"], number>> = {
    businesses_sold: s.businessesSoldLifetime,
    active_businesses: s.activeBusinesses,
    commission_earned: s.commissionEarned,
    sales_in_month: s.salesThisMonth,
    sales_in_week: s.salesThisWeek,
    customer_retention: s.retentionPercent,
  };
  const have = v[m.requirement_type];
  if (have === undefined) return null;
  const fmt = (n: number) => (m.requirement_type === "commission_earned" ? formatMoneyShort(n) : m.requirement_type === "customer_retention" ? `${Math.round(n)}%` : String(Math.round(n)));
  return { have: need > 0 ? Math.min(100, (have / need) * 100) : 100, text: `${fmt(Math.min(have, need))} / ${fmt(need)}` };
}

export default async function SalesProgressionPage() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");

  const stats = await computeSalespersonStats(profile.id);
  const [rankProgress, ranks, allMilestones, unlockedMilestones, allPromotions, promotionHistory] = await Promise.all([
    computeRankProgress(stats.businessesSoldLifetime), getAllRanks(), getAllMilestones(), getUnlockedMilestones(profile.id), getAllPromotions(), getSalespersonPromotionHistory(profile.id),
  ]);

  const supabase = createClient();
  const { data: fullProfile } = await supabase.from("profiles").select("current_promotion_id").eq("id", profile.id).single();
  const currentPromotion = allPromotions.find((p) => p.id === fullProfile?.current_promotion_id);
  const nextPromotion = allPromotions.filter((p) => p.is_active && p.required_businesses_sold > stats.businessesSoldLifetime).sort((a, b) => a.required_businesses_sold - b.required_businesses_sold)[0];

  const unlocked = new Map(unlockedMilestones.map((m) => [m.milestone_id, m]));
  const visibleMilestones = allMilestones.filter((m) => m.is_visible && m.is_active);
  const ladder = ranks.filter((r) => r.is_active).sort((a, b) => a.min_businesses_sold - b.min_businesses_sold);
  const current = rankProgress.currentRank;
  const toNext = rankProgress.nextRank ? Math.max(0, rankProgress.nextRank.min_businesses_sold - stats.businessesSoldLifetime) : 0;

  return (
    <div>
      <PageHeader title="Progression" description="Your rank goes up with every restaurant you sell. Milestones and promotions add bonuses along the way." />

      <section className="relative overflow-hidden rounded-2xl bg-ink p-6 text-white shadow-card sm:p-7" data-testid="rank-hero">
        <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full blur-[90px]" style={{ background: `${current?.color || "#2563EB"}55` }} />
        <div className="relative flex flex-wrap items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <RankBadge rank={current} size="lg" />
            <div>
              <div className="text-[12.5px] text-[#8A93A6]">Your rank</div>
              <div className="font-display text-[28px] font-semibold tracking-tight" style={{ color: current?.color || "#fff" }}>{current?.name || "Unranked"}</div>
              {current?.benefits && <div className="mt-0.5 max-w-md text-[13px] text-[#B8C0D0]">{current.benefits}</div>}
            </div>
          </div>
          <div className="flex gap-8">
            <div><div className="text-[12.5px] text-[#8A93A6]">Sold all time</div><div className="tabular font-display text-[32px] font-semibold">{stats.businessesSoldLifetime}</div></div>
            <div><div className="text-[12.5px] text-[#8A93A6]">This month</div><div className="tabular font-display text-[32px] font-semibold">{stats.salesThisMonth}</div></div>
          </div>
        </div>
        {rankProgress.nextRank ? (
          <div className="relative mt-6">
            <div className="mb-2 flex flex-wrap justify-between gap-2 text-[13px]">
              <span className="text-[#B8C0D0]"><span className="font-semibold text-white">{toNext}</span> more {toNext === 1 ? "sale" : "sales"} to <span className="font-semibold" style={{ color: rankProgress.nextRank.color }}>{rankProgress.nextRank.name}</span></span>
              <span className="tabular text-[#8A93A6]">{rankProgress.progressPercent}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${Math.max(2, rankProgress.progressPercent)}%`, background: `linear-gradient(90deg, ${current?.color || "#2563EB"}, ${rankProgress.nextRank.color})` }} />
            </div>
          </div>
        ) : (
          <div className="relative mt-6 text-[13.5px] text-[#B8C0D0]">You&apos;re at the top rank.</div>
        )}
      </section>

      <div className="mt-5 grid gap-4 sm:grid-cols-3">
        <StatTile label="Active customers" value={stats.activeBusinesses} sub="Sold and still paying" icon={UserCheck} tone="success" />
        <StatTile label="Commission earned" value={formatMoneyShort(stats.commissionEarned)} sub="Paid out so far" icon={Wallet} tone="warning" />
        <StatTile label="Retention" value={`${stats.retentionPercent.toFixed(0)}%`} sub="Customers who stayed" icon={Repeat} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Section title="Rank ladder" description="Sales needed for each rank." testId="rank-ladder">
          {ladder.length === 0 ? (
            <p className="text-[13.5px] text-text-muted">Your admin hasn&apos;t set up ranks yet.</p>
          ) : (
            <ol className="space-y-2">
              {ladder.map((r) => {
                const reached = stats.businessesSoldLifetime >= r.min_businesses_sold;
                const isCurrent = current?.id === r.id;
                const amount = r.commission_per_milestone;
                return (
                  <li key={r.id} className={cn("flex items-center gap-3.5 rounded-xl border px-4 py-3", isCurrent ? "border-brand/30 bg-brand-50" : "border-border", !reached && "opacity-70")}>
                    <RankBadge rank={r} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-[14px] font-semibold text-ink">{r.name}{isCurrent && <span className="rounded-full bg-brand px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-white">You</span>}</div>
                      <div className="mt-0.5 text-[12.5px] text-text-muted">{r.min_businesses_sold === 0 ? "Starting rank" : `${r.min_businesses_sold}+ sold`}{amount ? ` · ${formatMoneyShort(Number(amount))} per paid month` : ""}{r.commission_bonus_percent ? ` · +${r.commission_bonus_percent}% bonus` : ""}</div>
                    </div>
                    {reached ? <Check className="h-4 w-4 text-success" /> : <Lock className="h-4 w-4 text-text-faint" />}
                  </li>
                );
              })}
            </ol>
          )}
        </Section>

        <Section title="Position" icon={Briefcase} testId="position">
          <div className="text-[12.5px] text-text-muted">Current</div>
          <div className="font-display text-[20px] font-semibold text-ink">{currentPromotion?.title || "Sales Representative"}</div>
          {nextPromotion ? (
            <div className="mt-4 rounded-xl border border-border bg-paper p-4">
              <div className="text-[13.5px] font-semibold text-ink">Next: {nextPromotion.title}</div>
              <div className="mt-2 flex justify-between text-[12.5px] text-text-muted"><span>Businesses sold</span><span className="tabular">{stats.businessesSoldLifetime} / {nextPromotion.required_businesses_sold}</span></div>
              <Progress className="mt-1.5" value={(stats.businessesSoldLifetime / Math.max(1, nextPromotion.required_businesses_sold)) * 100} />
              {nextPromotion.required_retention_percent ? (
                <>
                  <div className="mt-3 flex justify-between text-[12.5px] text-text-muted"><span>Retention</span><span className="tabular">{stats.retentionPercent.toFixed(0)}% / {nextPromotion.required_retention_percent}%</span></div>
                  <Progress className="mt-1.5" value={(stats.retentionPercent / Number(nextPromotion.required_retention_percent)) * 100} />
                </>
              ) : null}
              {nextPromotion.benefits && <div className="mt-3 text-[12.5px] text-text-muted">{nextPromotion.benefits}</div>}
              {nextPromotion.approval_type === "admin_approval" && <div className="mt-2 text-[12px] text-text-faint">Your admin approves this one once you qualify.</div>}
            </div>
          ) : (
            <p className="mt-3 text-[13px] text-text-muted">{allPromotions.length ? "You've reached the top position." : "No promotions set up yet."}</p>
          )}
          {promotionHistory.length > 0 && (
            <div className="mt-4 border-t border-border-soft pt-3">
              <div className="mb-1 text-[12px] font-semibold uppercase tracking-wide text-text-faint">History</div>
              {promotionHistory.map((h) => (
                <div key={h.id} className="flex items-center justify-between py-1.5 text-[13px]">
                  <span className="text-text">{allPromotions.find((p) => p.id === h.promotion_id)?.title || "Promotion"} <span className="text-text-faint">· {formatDate(h.requested_at)}</span></span>
                  <span className={cn("rounded-full px-2 py-0.5 text-[11.5px] font-medium", h.status === "approved" ? "bg-success-soft text-success" : h.status === "denied" ? "bg-danger-soft text-danger" : "bg-warning-soft text-warning")}>{h.status === "eligible" ? "Waiting for approval" : h.status === "approved" ? "Approved" : "Not approved"}</span>
                </div>
              ))}
            </div>
          )}
        </Section>
      </div>

      <div className="mt-5">
        <Section title="Milestones" icon={Award} description={visibleMilestones.length ? `${visibleMilestones.filter((m) => unlocked.has(m.id)).length} of ${visibleMilestones.length} unlocked` : undefined} testId="milestones">
          {visibleMilestones.length === 0 ? (
            <p className="text-[13.5px] text-text-muted">No milestones yet. Your admin can add bonuses for things like your first sale or 5 sales in a month.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {visibleMilestones.map((m) => {
                const got = unlocked.get(m.id);
                const prog = milestoneProgress(m, stats);
                return (
                  <div key={m.id} className={cn("rounded-xl border p-4", got ? "border-achievement/30 bg-achievement-soft" : "border-border bg-card")}>
                    <div className="flex items-start justify-between gap-2">
                      <div className={cn("text-[26px] leading-none", !got && "grayscale")}>{m.icon}</div>
                      {got ? <span className="rounded-full bg-achievement px-2 py-0.5 text-[11px] font-semibold text-white">Unlocked</span> : <Lock className="h-4 w-4 text-text-faint" />}
                    </div>
                    <div className="mt-2.5 text-[14px] font-semibold text-ink">{m.name}</div>
                    {m.description && <div className="mt-0.5 text-[12.5px] text-text-muted">{m.description}</div>}
                    {(m.reward_description || m.reward_amount) && <div className="mt-1.5 text-[12.5px] font-medium text-achievement">{m.reward_description || formatCurrency(Number(m.reward_amount))}</div>}
                    {!got && prog && (
                      <div className="mt-3">
                        <div className="mb-1 flex justify-between text-[11.5px] text-text-faint"><span>Progress</span><span className="tabular">{prog.text}</span></div>
                        <Progress value={prog.have} className="h-1.5" />
                      </div>
                    )}
                    {got && <div className="mt-2 text-[11.5px] text-text-faint">Unlocked {formatDate(got.unlocked_at)}{got.reward_status === "paid" ? " · reward paid" : got.reward_status === "approved" ? " · reward approved" : ""}</div>}
                  </div>
                );
              })}
            </div>
          )}
        </Section>
      </div>
    </div>
  );
}
