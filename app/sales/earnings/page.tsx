import { redirect } from "next/navigation";
import Link from "next/link";
import { Wallet, CheckCircle2, Hourglass, BarChart3, Receipt } from "lucide-react";
import { getCurrentProfile } from "@/lib/supabase/profile";
import { getMyCommissions, summarizeCommissions } from "@/lib/data/commissions";
import { createClient } from "@/lib/supabase/server";
import { barsByMonth } from "@/lib/data/stats";
import { formatCurrency, formatDate, formatMoneyShort } from "@/lib/format";
import { PageHeader, StatTile, Section } from "@/components/ui/page";
import { BarChart } from "@/components/ui/charts";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Earnings" };

function StatusPill({ status }: { status: "pending" | "paid" }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium", status === "paid" ? "bg-success-soft text-success" : "bg-warning-soft text-warning")}>{status === "paid" ? <CheckCircle2 className="h-3 w-3" /> : <Hourglass className="h-3 w-3" />}{status === "paid" ? "Paid" : "Pending"}</span>;
}

export default async function EarningsPage() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");

  const commissions = await getMyCommissions(profile.id);
  const ids = Array.from(new Set(commissions.map((c) => c.business_id).filter((id): id is string => !!id)));
  const supabase = createClient();
  const { data: names } = ids.length ? await supabase.from("businesses").select("id, business_name").in("id", ids) : { data: [] as { id: string; business_name: string }[] };
  const title = (c: { business_id: string | null; note?: string | null }) => (c.business_id ? names?.find((b) => b.id === c.business_id)?.business_name || "A business" : `Bonus${c.note ? `: ${c.note}` : ""}`);
  const forText = (n: number, short = false) => (n === 0 ? "Bonus" : n === 1 ? (short ? "1st" : "1st paid month") : short ? "2nd" : "2nd paid month");

  const { pending, paid, lifetime } = summarizeCommissions(commissions);
  const bars = barsByMonth(commissions.map((c) => ({ date: c.paid_date || c.eligible_date || c.created_at.slice(0, 10), amount: Number(c.amount) })), 6);
  const thisMonth = bars[bars.length - 1]?.value || 0;

  return (
    <div>
      <PageHeader title="Earnings" description="You earn a commission for each of a customer's first two paid months. Your admin sets the amounts and marks them paid." />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatTile label="Pending" value={formatMoneyShort(pending)} sub="Earned, not paid out yet" icon={Hourglass} tone="warning" testId="earn-pending" />
        <StatTile label="Paid" value={formatMoneyShort(paid)} sub="Already paid to you" icon={CheckCircle2} tone="success" testId="earn-paid" />
        <StatTile label="All time" value={formatMoneyShort(lifetime)} sub={`${formatMoneyShort(thisMonth)} this month`} icon={Wallet} testId="earn-lifetime" />
      </div>

      <div className="mt-5">
        <Section title="Last 6 months" icon={BarChart3} description="By the month each commission was earned or paid.">
          <BarChart bars={bars} height={130} ariaLabel={`Commissions per month: ${bars.map((b) => `${b.label} $${b.value}`).join(", ")}`} />
        </Section>
      </div>

      <div className="mt-5">
        {commissions.length === 0 ? (
          <EmptyState icon={Receipt} title="No commissions yet" description="When a restaurant you sold finishes its first paid month, your first commission shows up here." action={<Link href="/sales/leads" className="text-[13px] font-medium text-brand hover:underline">Go to My Leads</Link>} />
        ) : (
          <Section title="Commission history" bodyClassName="p-0">
            <div className="hidden md:block">
              <table className="w-full text-[13.5px]">
                <thead><tr className="border-y border-border bg-paper/60 text-left text-[11px] font-semibold uppercase tracking-wide text-text-faint"><th className="px-5 py-3">Business</th><th className="px-4 py-3">For</th><th className="px-4 py-3">Earned</th><th className="px-4 py-3">Paid</th><th className="px-4 py-3">Status</th><th className="px-5 py-3 text-right">Amount</th></tr></thead>
                <tbody>
                  {commissions.map((c) => (
                    <tr key={c.id} className="border-b border-border-soft last:border-0">
                      <td className="px-5 py-3.5 font-medium text-ink">{title(c)}</td>
                      <td className="px-4 py-3.5 text-text-muted">{forText(c.commission_number)}</td>
                      <td className="px-4 py-3.5 text-text-muted">{formatDate(c.eligible_date)}</td>
                      <td className="px-4 py-3.5 text-text-muted">{formatDate(c.paid_date)}</td>
                      <td className="px-4 py-3.5"><StatusPill status={c.status} /></td>
                      <td className="tabular px-5 py-3.5 text-right font-semibold text-ink">{formatCurrency(Number(c.amount))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-border-soft border-t border-border md:hidden">
              {commissions.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-semibold text-ink">{title(c)}</div>
                    <div className="mt-0.5 text-[12.5px] text-text-muted">{c.commission_number === 0 ? "Bonus" : `${forText(c.commission_number, true)} paid month`} · {formatDate(c.paid_date || c.eligible_date)}</div>
                  </div>
                  <div className="text-right">
                    <div className="tabular text-[14px] font-semibold text-ink">{formatCurrency(Number(c.amount))}</div>
                    <div className="mt-1"><StatusPill status={c.status} /></div>
                  </div>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>
    </div>
  );
}
