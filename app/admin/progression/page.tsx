import { getAllRanks, getAllMilestones, getAllPromotions, getPendingPromotionApprovals } from "@/lib/data/progression";
import { getAllSalespeople } from "@/lib/data/profiles";
import { ProgressionAdminClient } from "@/components/admin/progression-admin-client";
import { PageHeader } from "@/components/ui/page";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Progression" };

export default async function ProgressionAdminPage() {
  const [ranks, milestones, promotions, pendingApprovals, salespeople, rewards] = await Promise.all([
    getAllRanks(), getAllMilestones(), getAllPromotions(), getPendingPromotionApprovals(), getAllSalespeople(),
    createClient().from("salesperson_milestones").select("id, salesperson_id, milestone_id, unlocked_at, reward_status, reward_amount").order("unlocked_at", { ascending: false }).limit(300),
  ]);

  return (
    <div>
      <PageHeader title="Progression" description="Set up ranks, milestones and promotions. Salespeople see their progress on their own Progression page." />
      <ProgressionAdminClient ranks={ranks} milestones={milestones} promotions={promotions} pendingApprovals={pendingApprovals} salespeople={salespeople} rewards={rewards.data || []} />
    </div>
  );
}
