import { notFound } from "next/navigation";
import { getBusiness } from "@/lib/data/businesses";
import { getActivityForBusiness } from "@/lib/data/activity";
import { BusinessDetailClient } from "@/components/leads/business-detail-client";
import { getCallsForBusiness } from "@/lib/data/calls";
import { slowWindowFor, slowStatus } from "@/lib/slowTimes";
import { getSettings } from "@/lib/settings";
import { isUuid } from "@/lib/auth/guards";
import { getAllSalespeople } from "@/lib/data/profiles";

export const dynamic = "force-dynamic";
export const metadata = { title: "Lead" };

export default async function AdminBusinessDetailPage({ params }: { params: { id: string } }) {
  if (!isUuid(params.id)) notFound();
  const business = await getBusiness(params.id);
  if (!business) notFound();
  const [activity, calls, salespeople] = await Promise.all([getActivityForBusiness(params.id), getCallsForBusiness(params.id), getAllSalespeople()]);
  const settings = await getSettings();
  const slowWindow = slowWindowFor(business, settings.slowRules);

  return <BusinessDetailClient business={business} activity={activity} isAdmin={true} calls={calls} slowWindow={slowWindow} slowNow={slowStatus(slowWindow)} contactSeconds={settings.contactMinSeconds} salespeople={salespeople.map((s) => ({ id: s.id, full_name: s.full_name, is_active: s.is_active }))} />;
}
