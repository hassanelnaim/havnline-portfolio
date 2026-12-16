import { getAllBusinesses } from "@/lib/data/businesses";
import { getAllSalespeople } from "@/lib/data/profiles";
import { LeadsClient } from "@/components/admin/leads-client";
import { inCallOrder } from "@/lib/data/callOrder";
import { PageHeader } from "@/components/ui/page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Leads" };

export default async function AdminLeadsPage() {
  const [businesses, salespeople] = await Promise.all([getAllBusinesses(), getAllSalespeople()]);
  // Only what the table needs goes to the browser.
  const rows = inCallOrder(businesses).map(({ slow, window: _w, closed, notes: _n, ...b }) => ({ ...b, notes: null, slowLabel: slow.label, slowNow: slow.slowNow && !closed }));

  return (
    <div>
      <PageHeader title="Leads" description="Every restaurant in the portfolio, in calling order: slow right now first, then by when their slow time starts. Times are Detroit time." />
      <LeadsClient initialBusinesses={rows} salespeople={salespeople} />
    </div>
  );
}
