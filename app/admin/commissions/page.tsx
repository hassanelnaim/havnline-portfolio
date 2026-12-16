import { Hourglass, CheckCircle2, Wallet } from "lucide-react";
import { getAllCommissions, summarizeCommissions } from "@/lib/data/commissions";
import { getAllBusinesses } from "@/lib/data/businesses";
import { getAllSalespeople } from "@/lib/data/profiles";
import { CommissionsClient } from "@/components/admin/commissions-client";
import { PageHeader, StatTile } from "@/components/ui/page";
import { formatMoneyShort, officeToday } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Commissions" };

export default async function CommissionsPage() {
  const [commissions, businesses, salespeople] = await Promise.all([getAllCommissions(), getAllBusinesses(), getAllSalespeople()]);
  const { pending, paid } = summarizeCommissions(commissions);
  const month = officeToday().slice(0, 7);
  const paidThisMonth = commissions.filter((c) => c.status === "paid" && (c.paid_date || "").startsWith(month)).reduce((n, c) => n + Number(c.amount), 0);
  const names = Object.fromEntries(businesses.map((b) => [b.id, b.business_name]));
  const people = Object.fromEntries(salespeople.map((s) => [s.id, s.full_name]));

  return (
    <div>
      <PageHeader title="Commissions" description="One commission per paid month, for each customer's first two months. Mark them paid once you've sent the money." />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatTile label="Owed" value={formatMoneyShort(pending)} sub={`${commissions.filter((c) => c.status === "pending").length} waiting`} icon={Hourglass} tone="warning" />
        <StatTile label="Paid this month" value={formatMoneyShort(paidThisMonth)} icon={CheckCircle2} tone="success" />
        <StatTile label="Paid all time" value={formatMoneyShort(paid)} icon={Wallet} />
      </div>
      <div className="mt-5"><CommissionsClient commissions={commissions} businessNames={names} salespeople={people} /></div>
    </div>
  );
}
