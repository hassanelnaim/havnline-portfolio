import { notFound } from "next/navigation";
import { getBusiness } from "@/lib/data/businesses";
import { getActivityForBusiness } from "@/lib/data/activity";
import { BusinessDetailClient } from "@/components/leads/business-detail-client";
import { getCallsForBusiness } from "@/lib/data/calls";
import { slowWindowFor, slowStatus } from "@/lib/slowTimes";
import { getSettings } from "@/lib/settings";
import { isUuid } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";
export const metadata = { title: "Lead" };

export default async function SalesBusinessDetailPage({ params }: { params: { id: string } }) {
  // RLS guarantees a salesperson only ever gets a result here if this
  // business is actually assigned to them — not just a UI-level check.
  if (!isUuid(params.id)) notFound();
  const business = await getBusiness(params.id);
  if (!business) notFound();
  const [activity, calls] = await Promise.all([getActivityForBusiness(params.id), getCallsForBusiness(params.id)]);
  const settings = await getSettings();
  const slowWindow = slowWindowFor(business, settings.slowRules);

  return <BusinessDetailClient business={business} activity={activity} isAdmin={false} calls={calls} slowWindow={slowWindow} slowNow={slowStatus(slowWindow)} contactSeconds={settings.contactMinSeconds} />;
}
