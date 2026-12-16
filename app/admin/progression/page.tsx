import { getAllRanks, getAllMilestones, getAllPromotions, getPendingPromotionApprovals } from "@/lib/data/progression";
import { getAllSalespeople } from "@/lib/data/profiles";
import { ProgressionAdminClient } from "@/components/admin/progression-admin-client";
import { PageHeader } from "@/components/ui/page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Progression" };

export default async function ProgressionAdminPage() {
  const [ranks, milestones, promotions, pendingApprovals, salespeople] = await Promise.all([
    getAllRanks(), getAllMilestones(), getAllPromotions(), getPendingPromotionApprovals(), getAllSalespeople(),
  ]);

  return (
    <div>
      <PageHeader title="Progression" description="Set up ranks, milestones and promotions. Salespeople see their progress on their own Progression page." />
      <ProgressionAdminClient ranks={ranks} milestones={milestones} promotions={promotions} pendingApprovals={pendingApprovals} salespeople={salespeople} />
    </div>
  );
}
