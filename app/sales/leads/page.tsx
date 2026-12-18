import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/supabase/profile";
import { getMyBusinesses } from "@/lib/data/businesses";
import { inCallOrder } from "@/lib/data/callOrder";
import { getSettings } from "@/lib/settings";
import { officeToday } from "@/lib/format";
import { PageHeader } from "@/components/ui/page";
import { MyLeadsClient, type MyLeadRow } from "@/components/sales/my-leads-client";

export const dynamic = "force-dynamic";
export const metadata = { title: "My Leads" };

export default async function SalesLeadsPage({ searchParams }: { searchParams: { view?: string } }) {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");

  const rows: MyLeadRow[] = inCallOrder(await getMyBusinesses(profile.id), new Date(), (await getSettings()).slowRules).map((b) => ({
    id: b.id,
    business_name: b.business_name,
    phone: b.phone,
    city: b.city,
    state: b.state,
    industry: b.industry,
    status: b.status,
    next_followup: b.next_followup,
    last_contacted: b.last_contacted,
    call_attempts: b.call_attempts,
    slowLabel: b.slow.label,
    slowNow: b.slow.slowNow && !b.closed,
    closed: b.closed,
  }));

  return (
    <div>
      <PageHeader title="My Leads" description="In calling order: slow right now first, then by when their slow time starts. Times are Detroit time." />
      <MyLeadsClient rows={rows} today={officeToday()} initialView={searchParams.view} />
    </div>
  );
}
