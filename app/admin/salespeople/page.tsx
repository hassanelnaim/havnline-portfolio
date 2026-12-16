import { getAllSalespeople } from "@/lib/data/profiles";
import { getAllBusinesses } from "@/lib/data/businesses";
import { getRecentCallActivity } from "@/lib/data/stats";
import { computeSalespersonStats, computeRankProgress } from "@/lib/progression/engine";
import { CUSTOMER_STATUSES } from "@/lib/pipeline";
import { SalespeopleClient } from "@/components/admin/salespeople-client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Salespeople" };

export default async function SalespeoplePage() {
  const [salespeople, businesses, calls] = await Promise.all([getAllSalespeople(), getAllBusinesses(), getRecentCallActivity(30)]);
  const weekAgo = Date.now() - 7 * 86400000;

  const rows = await Promise.all(
    salespeople.map(async (s) => {
      const stats = await computeSalespersonStats(s.id);
      const rankProgress = await computeRankProgress(stats.businessesSoldLifetime);
      const mine = businesses.filter((b) => b.assigned_to === s.id);
      const myCalls = calls.filter((c) => c.salesperson_id === s.id);
      return {
        ...s,
        leadCount: mine.length,
        customerCount: mine.filter((b) => CUSTOMER_STATUSES.includes(b.status)).length,
        rank: rankProgress.currentRank,
        callsWeek: myCalls.filter((c) => new Date(c.created_at).getTime() >= weekAgo).length,
        soldMonth: stats.salesThisMonth,
        lastActive: myCalls[0]?.created_at || null,
      };
    })
  );
  rows.sort((a, b) => Number(b.is_active) - Number(a.is_active) || a.full_name.localeCompare(b.full_name));

  return <SalespeopleClient salespeople={rows} />;
}
