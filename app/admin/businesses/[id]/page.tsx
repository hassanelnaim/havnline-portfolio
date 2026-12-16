import { notFound } from "next/navigation";
import { getBusiness } from "@/lib/data/businesses";
import { getActivityForBusiness } from "@/lib/data/activity";
import { BusinessDetailClient } from "@/components/leads/business-detail-client";
import { getCallsForBusiness } from "@/lib/data/calls";
import { slowWindowFor, slowStatus } from "@/lib/slowTimes";
import { isUuid } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function AdminBusinessDetailPage({ params }: { params: { id: string } }) {
  if (!isUuid(params.id)) notFound();
  const business = await getBusiness(params.id);
  if (!business) notFound();
  const [activity, calls] = await Promise.all([getActivityForBusiness(params.id), getCallsForBusiness(params.id)]);
  const slowWindow = slowWindowFor(business);

  return <BusinessDetailClient business={business} activity={activity} isAdmin={true} calls={calls} slowWindow={slowWindow} slowNow={slowStatus(slowWindow)} />;
}
