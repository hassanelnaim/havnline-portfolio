"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, Check, X, Pencil, Trophy, Award, Briefcase, Inbox, Gift } from "lucide-react";
import type { DbRank, DbMilestone, DbPromotion, DbSalespersonPromotion, DbProfile, MilestoneRequirementType, RewardType } from "@/lib/database/types";
import {
  createRankAction, updateRankAction, deleteRankAction,
  createMilestoneAction, deleteMilestoneAction, toggleMilestoneActiveAction,
  createPromotionAction, deletePromotionAction,
  approvePromotionAction, denyPromotionAction,
  updateMilestoneAction, updatePromotionAction, updateMilestoneRewardStatusAction,
} from "@/app/actions/progression-admin";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { formatDate, formatMoneyShort } from "@/lib/format";
import { RankBadge } from "@/components/progression/rank-badge";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

const REQUIREMENT_TYPES: { value: MilestoneRequirementType; label: string }[] = [
  { value: "businesses_sold", label: "Businesses sold (lifetime)" },
  { value: "active_businesses", label: "Active businesses" },
  { value: "commission_earned", label: "Commission earned ($, paid only)" },
  { value: "sales_in_month", label: "Sales in current month" },
  { value: "sales_in_week", label: "Sales in current week" },
  { value: "customer_retention", label: "Customer retention (%)" },
];

const REWARD_TYPES: RewardType[] = ["cash_bonus", "commission_bonus", "gift_card", "merchandise", "promotion", "rank_advancement", "recognition", "special_badge"];

export function ProgressionAdminClient({
  ranks, milestones, promotions, pendingApprovals, salespeople, rewards = [],
}: {
  ranks: DbRank[]; milestones: DbMilestone[]; promotions: DbPromotion[]; pendingApprovals: DbSalespersonPromotion[]; salespeople: DbProfile[];
  rewards?: { id: string; salesperson_id: string; milestone_id: string; unlocked_at: string; reward_status: "pending" | "approved" | "paid"; reward_amount: number | null }[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [, startTransition] = useTransition();
  const [addRankOpen, setAddRankOpen] = useState(false);
  const [addMilestoneOpen, setAddMilestoneOpen] = useState(false);
  const [addPromotionOpen, setAddPromotionOpen] = useState(false);
  /** Runs a quick action and reports how it went. */
  function quick(fn: () => Promise<{ success: boolean; error?: string }>, done: string) {
    startTransition(async () => {
      const r = await fn();
      if (r.success) toast.success(done);
      else toast.error(r.error || "That didn't work.");
      router.refresh();
    });
  }

  const salespersonName = (id: string) => salespeople.find((s) => s.id === id)?.full_name || "—";
  const promotionTitle = (id: string) => promotions.find((p) => p.id === id)?.title || "—";

  // ---- Ranks form ----
  const [rankName, setRankName] = useState("");
  const [rankMin, setRankMin] = useState(0);
  const [rankEmoji, setRankEmoji] = useState("🏅");
  const [rankColor, setRankColor] = useState("#2563EB");
  const [rankBenefits, setRankBenefits] = useState("");
  const [rankBonus, setRankBonus] = useState(0);
  const [rankCommission, setRankCommission] = useState<string>("");
  const [rankError, setRankError] = useState<string | null>(null);
  const [rankSaving, setRankSaving] = useState(false);

  function addRank() {
    setRankSaving(true);
    setRankError(null);
    startTransition(async () => {
      const result = await createRankAction({
        name: rankName, description: "", minBusinessesSold: rankMin, badgeEmoji: rankEmoji, color: rankColor,
        benefits: rankBenefits, commissionBonusPercent: rankBonus,
        commissionPerMilestone: rankCommission ? parseFloat(rankCommission) : null,
        sortOrder: ranks.length,
      });
      setRankSaving(false);
      if (!result.success) {
        setRankError(result.error || "Could not save this rank.");
        return;
      }
      setRankName(""); setRankMin(0); setRankBenefits(""); setRankBonus(0); setRankCommission("");
      setAddRankOpen(false);
      toast.success("Rank added");
      router.refresh();
    });
  }
  function removeRank(id: string) { quick(() => deleteRankAction(id), "Rank deleted"); }

  // ---- Edit rank dialog ----
  const [editingRank, setEditingRank] = useState<DbRank | null>(null);
  const [editName, setEditName] = useState("");
  const [editMin, setEditMin] = useState(0);
  const [editEmoji, setEditEmoji] = useState("🏅");
  const [editColor, setEditColor] = useState("#2563EB");
  const [editBenefits, setEditBenefits] = useState("");
  const [editBonus, setEditBonus] = useState(0);
  const [editCommission, setEditCommission] = useState<string>("");
  const [editError, setEditError] = useState<string | null>(null);
  const [editSaving, setEditSaving] = useState(false);

  function openEditRank(rank: DbRank) {
    setEditingRank(rank);
    setEditName(rank.name);
    setEditMin(rank.min_businesses_sold);
    setEditEmoji(rank.badge_emoji);
    setEditColor(rank.color);
    setEditBenefits(rank.benefits || "");
    setEditBonus(rank.commission_bonus_percent);
    setEditCommission(rank.commission_per_milestone !== null ? String(rank.commission_per_milestone) : "");
    setEditError(null);
  }

  function saveEditRank() {
    if (!editingRank) return;
    setEditSaving(true);
    setEditError(null);
    startTransition(async () => {
      const result = await updateRankAction(editingRank.id, {
        name: editName, description: "", minBusinessesSold: editMin, badgeEmoji: editEmoji, color: editColor,
        benefits: editBenefits, commissionBonusPercent: editBonus,
        commissionPerMilestone: editCommission ? parseFloat(editCommission) : null,
        sortOrder: editingRank.sort_order,
      });
      setEditSaving(false);
      if (!result.success) {
        setEditError(result.error || "Could not save changes.");
        return;
      }
      setEditingRank(null);
      toast.success("Rank saved");
      router.refresh();
    });
  }

  // ---- Milestones form ----
  const [mName, setMName] = useState("");
  const [mIcon, setMIcon] = useState("🎯");
  const [mReqType, setMReqType] = useState<MilestoneRequirementType>("businesses_sold");
  const [mReqValue, setMReqValue] = useState(1);
  const [mRewardType, setMRewardType] = useState<RewardType>("recognition");
  const [mRewardDesc, setMRewardDesc] = useState("");
  const [mRewardAmount, setMRewardAmount] = useState<string>("");
  const [milestoneError, setMilestoneError] = useState<string | null>(null);
  const [milestoneSaving, setMilestoneSaving] = useState(false);

  const [editingMilestone, setEditingMilestone] = useState<DbMilestone | null>(null);
  function openEditMilestone(m: DbMilestone) {
    setEditingMilestone(m);
    setMName(m.name); setMIcon(m.icon); setMReqType(m.requirement_type); setMReqValue(Number(m.requirement_value));
    setMRewardType(m.reward_type); setMRewardDesc(m.reward_description || ""); setMRewardAmount(m.reward_amount !== null ? String(m.reward_amount) : "");
    setMilestoneError(null);
    setAddMilestoneOpen(true);
  }
  function addMilestone() {
    setMilestoneSaving(true);
    setMilestoneError(null);
    startTransition(async () => {
      const input = {
        name: mName, description: editingMilestone?.description || "", icon: mIcon, requirementType: mReqType, requirementValue: mReqValue,
        rewardType: mRewardType, rewardDescription: mRewardDesc, rewardAmount: mRewardAmount ? parseFloat(mRewardAmount) : null,
        isVisible: editingMilestone ? editingMilestone.is_visible : true, sortOrder: editingMilestone ? editingMilestone.sort_order : milestones.length,
      };
      const result = editingMilestone ? await updateMilestoneAction(editingMilestone.id, input) : await createMilestoneAction(input);
      setMilestoneSaving(false);
      if (!result.success) {
        setMilestoneError(result.error || "Could not save this milestone.");
        return;
      }
      setMName(""); setMReqValue(1); setMRewardDesc(""); setMRewardAmount("");
      setAddMilestoneOpen(false);
      toast.success(editingMilestone ? "Milestone saved" : "Milestone added");
      setEditingMilestone(null);
      router.refresh();
    });
  }
  function removeMilestone(id: string) { quick(() => deleteMilestoneAction(id), "Milestone deleted"); }
  function toggleMilestone(id: string, active: boolean) { quick(() => toggleMilestoneActiveAction(id, active), active ? "Milestone turned on" : "Milestone turned off"); }

  // ---- Promotions form ----
  const [pTitle, setPTitle] = useState("");
  const [pRequired, setPRequired] = useState(0);
  const [pRetention, setPRetention] = useState<string>("");
  const [pBenefits, setPBenefits] = useState("");
  const [pApproval, setPApproval] = useState<"automatic" | "admin_approval">("automatic");
  const [promotionError, setPromotionError] = useState<string | null>(null);
  const [promotionSaving, setPromotionSaving] = useState(false);

  const [editingPromotion, setEditingPromotion] = useState<DbPromotion | null>(null);
  function openEditPromotion(p: DbPromotion) {
    setEditingPromotion(p);
    setPTitle(p.title); setPRequired(p.required_businesses_sold); setPRetention(p.required_retention_percent !== null ? String(p.required_retention_percent) : "");
    setPBenefits(p.benefits || ""); setPApproval(p.approval_type);
    setPromotionError(null);
    setAddPromotionOpen(true);
  }
  function addPromotion() {
    setPromotionSaving(true);
    setPromotionError(null);
    startTransition(async () => {
      const input = {
        title: pTitle, description: editingPromotion?.description || "", requiredBusinessesSold: pRequired,
        requiredRetentionPercent: pRetention ? parseFloat(pRetention) : null, benefits: pBenefits, approvalType: pApproval, sortOrder: editingPromotion ? editingPromotion.sort_order : promotions.length,
      };
      const result = editingPromotion ? await updatePromotionAction(editingPromotion.id, input) : await createPromotionAction(input);
      setPromotionSaving(false);
      if (!result.success) {
        setPromotionError(result.error || "Could not save this promotion.");
        return;
      }
      setPTitle(""); setPRequired(0); setPRetention(""); setPBenefits("");
      setAddPromotionOpen(false);
      toast.success(editingPromotion ? "Promotion saved" : "Promotion added");
      setEditingPromotion(null);
      router.refresh();
    });
  }
  function removePromotion(id: string) { quick(() => deletePromotionAction(id), "Promotion deleted"); }

  const [approvalNotes, setApprovalNotes] = useState<Record<string, string>>({});
  function approve(id: string) { quick(() => approvePromotionAction(id, approvalNotes[id] || ""), "Promotion approved"); }
  function deny(id: string) { quick(() => denyPromotionAction(id, approvalNotes[id] || ""), "Promotion denied"); }

  const sortedRanks = [...ranks].sort((a, b) => a.min_businesses_sold - b.min_businesses_sold);
  const errorBox = (e: string | null) => e && <div className="rounded-lg border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-[12.5px] text-danger">{e}</div>;
  const listHeader = (title: string, sub: string, button: React.ReactNode) => (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
      <div><h2 className="font-display text-[16px] font-semibold text-ink">{title}</h2><p className="mt-0.5 text-[12.5px] text-text-muted">{sub}</p></div>
      {button}
    </div>
  );
  const emptyBox = (Icon: typeof Trophy, text: string) => <div className="flex flex-col items-center rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center"><Icon className="h-6 w-6 text-text-faint" /><p className="mt-2 text-[13.5px] text-text-muted">{text}</p></div>;
  const row = "flex items-center gap-4 rounded-2xl border border-border bg-card px-5 py-4 shadow-card";
  const iconBtn = "rounded-md p-1.5 text-text-faint hover:bg-paper";

  return (
    <Tabs defaultValue="ranks">
      <TabsList>
        <TabsTrigger value="ranks"><Trophy className="hidden h-4 w-4 sm:block" /> Ranks</TabsTrigger>
        <TabsTrigger value="milestones"><Award className="hidden h-4 w-4 sm:block" /> Milestones</TabsTrigger>
        <TabsTrigger value="promotions"><Briefcase className="hidden h-4 w-4 sm:block" /> Promotions</TabsTrigger>
        <TabsTrigger value="rewards"><Gift className="hidden h-4 w-4 sm:block" /> Rewards {rewards.filter((r) => r.reward_status !== "paid").length > 0 && <span className="rounded-full bg-achievement px-1.5 text-[11px] font-semibold text-white">{rewards.filter((r) => r.reward_status !== "paid").length}</span>}</TabsTrigger>
        <TabsTrigger value="approvals"><Inbox className="hidden h-4 w-4 sm:block" /> Approvals {pendingApprovals.length > 0 && <span className="rounded-full bg-warning px-1.5 text-[11px] font-semibold text-white">{pendingApprovals.length}</span>}</TabsTrigger>
      </TabsList>

      <TabsContent value="ranks">
        {listHeader("Ranks", "Salespeople move up automatically as they sell. Each rank can pay a different amount per paid month.", <Button variant="brand" size="sm" onClick={() => { setRankError(null); setAddRankOpen(true); }}><Plus className="h-4 w-4" /> Add rank</Button>)}
        {sortedRanks.length === 0 ? emptyBox(Trophy, "No ranks yet. Add a starting rank at 0 sales, then higher ones.") : (
          <div className="space-y-2.5">
            {sortedRanks.map((r) => (
              <div key={r.id} className={row}>
                <RankBadge rank={r} size="md" />
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-semibold" style={{ color: r.color }}>{r.name}</div>
                  <div className="mt-0.5 text-[12.5px] text-text-muted">{r.min_businesses_sold === 0 ? "Starting rank" : `${r.min_businesses_sold}+ sold`}{r.benefits ? ` · ${r.benefits}` : ""}</div>
                </div>
                <div className="hidden text-right sm:block">
                  <div className="tabular text-[14px] font-semibold text-ink">{r.commission_per_milestone !== null ? formatMoneyShort(Number(r.commission_per_milestone)) : "$150"}</div>
                  <div className="text-[11.5px] text-text-faint">per paid month{r.commission_per_milestone === null ? " (default)" : ""}{r.commission_bonus_percent > 0 ? ` · +${r.commission_bonus_percent}%` : ""}</div>
                </div>
                <div className="flex items-center">
                  <button onClick={() => openEditRank(r)} className={cn(iconBtn, "hover:text-brand")} aria-label={`Edit ${r.name}`}><Pencil className="h-4 w-4" /></button>
                  <button onClick={() => removeRank(r.id)} className={cn(iconBtn, "hover:text-danger")} aria-label={`Delete ${r.name}`}><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
            ))}
          </div>
        )}
      </TabsContent>

      <TabsContent value="milestones">
        {listHeader("Milestones", "One-time rewards that unlock on their own when a salesperson hits the goal.", <Button variant="brand" size="sm" onClick={() => { setEditingMilestone(null); setMName(""); setMReqValue(1); setMRewardDesc(""); setMRewardAmount(""); setMilestoneError(null); setAddMilestoneOpen(true); }}><Plus className="h-4 w-4" /> Add milestone</Button>)}
        {milestones.length === 0 ? emptyBox(Award, "No milestones yet. Try a bonus for the first sale, or for 3 sales in a month.") : (
          <div className="space-y-2.5">
            {milestones.map((m) => (
              <div key={m.id} className={cn(row, !m.is_active && "opacity-60")}>
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-achievement-soft text-[22px]">{m.icon}</div>
                <div className="min-w-0 flex-1">
                  <div className="text-[14.5px] font-semibold text-ink">{m.name}</div>
                  <div className="mt-0.5 text-[12.5px] text-text-muted">{REQUIREMENT_TYPES.find((t) => t.value === m.requirement_type)?.label || m.requirement_type}: {m.requirement_value} · Reward: {m.reward_description || m.reward_type.replace("_", " ")}{m.reward_amount ? ` (${formatMoneyShort(Number(m.reward_amount))})` : ""}</div>
                </div>
                <label className="flex items-center gap-2 text-[12px] text-text-muted"><Switch checked={m.is_active} onCheckedChange={(checked) => toggleMilestone(m.id, checked)} aria-label="On" /> <span className="hidden sm:inline">{m.is_active ? "On" : "Off"}</span></label>
                <button onClick={() => openEditMilestone(m)} className={cn(iconBtn, "hover:text-brand")} aria-label={`Edit ${m.name}`} data-testid="edit-milestone"><Pencil className="h-4 w-4" /></button>
                <button onClick={() => removeMilestone(m.id)} className={cn(iconBtn, "hover:text-danger")} aria-label={`Delete ${m.name}`}><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
          </div>
        )}
      </TabsContent>

      <TabsContent value="promotions">
        {listHeader("Promotions", "Job titles salespeople can earn. Some move up on their own, some wait for your approval.", <Button variant="brand" size="sm" onClick={() => { setEditingPromotion(null); setPTitle(""); setPRequired(0); setPRetention(""); setPBenefits(""); setPromotionError(null); setAddPromotionOpen(true); }}><Plus className="h-4 w-4" /> Add promotion</Button>)}
        {promotions.length === 0 ? emptyBox(Briefcase, "No promotions yet.") : (
          <div className="space-y-2.5">
            {promotions.map((p) => (
              <div key={p.id} className={row}>
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand"><Briefcase className="h-5 w-5" /></div>
                <div className="min-w-0 flex-1">
                  <div className="text-[14.5px] font-semibold text-ink">{p.title}</div>
                  <div className="mt-0.5 text-[12.5px] text-text-muted">{p.required_businesses_sold}+ sold{p.required_retention_percent ? `, ${p.required_retention_percent}%+ retention` : ""}{p.benefits ? ` · ${p.benefits}` : ""}</div>
                </div>
                <span className={cn("hidden rounded-full px-2.5 py-1 text-[11.5px] font-medium sm:inline", p.approval_type === "automatic" ? "bg-success-soft text-success" : "bg-warning-soft text-warning")}>{p.approval_type === "automatic" ? "Automatic" : "Needs your approval"}</span>
                <button onClick={() => openEditPromotion(p)} className={cn(iconBtn, "hover:text-brand")} aria-label={`Edit ${p.title}`}><Pencil className="h-4 w-4" /></button>
                <button onClick={() => removePromotion(p.id)} className={cn(iconBtn, "hover:text-danger")} aria-label={`Delete ${p.title}`}><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
          </div>
        )}
      </TabsContent>

      <TabsContent value="rewards">
        {listHeader("Milestone rewards", "Rewards salespeople unlocked. Approve them, then mark them paid once you've paid out.", null)}
        {rewards.length === 0 ? emptyBox(Gift, "Nobody has unlocked a milestone yet.") : (
          <div className="space-y-2.5" data-testid="rewards">
            {rewards.map((r) => {
              const m = milestones.find((x) => x.id === r.milestone_id);
              return (
                <div key={r.id} className={row}>
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-achievement-soft text-[22px]">{m?.icon || "🎯"}</div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[14.5px] font-semibold text-ink">{salespersonName(r.salesperson_id)} · {m?.name || "Milestone"}</div>
                    <div className="mt-0.5 text-[12.5px] text-text-muted">Unlocked {formatDate(r.unlocked_at)} · {m?.reward_description || (r.reward_amount ? formatMoneyShort(Number(r.reward_amount)) : "Reward")}</div>
                  </div>
                  <span className={cn("hidden rounded-full px-2.5 py-1 text-[11.5px] font-medium sm:inline", r.reward_status === "paid" ? "bg-success-soft text-success" : r.reward_status === "approved" ? "bg-brand-soft text-brand-dark" : "bg-warning-soft text-warning")}>{r.reward_status === "paid" ? "Paid" : r.reward_status === "approved" ? "Approved" : "Waiting"}</span>
                  {r.reward_status === "pending" && <Button size="sm" variant="outline" onClick={() => quick(() => updateMilestoneRewardStatusAction(r.id, "approved"), "Reward approved")}>Approve</Button>}
                  {r.reward_status !== "paid" && <Button size="sm" variant="brand" onClick={() => quick(() => updateMilestoneRewardStatusAction(r.id, "paid"), "Reward marked paid")} data-testid="reward-paid">Mark paid</Button>}
                </div>
              );
            })}
          </div>
        )}
      </TabsContent>

      <TabsContent value="approvals">
        {listHeader("Approvals", "Salespeople who qualified for a promotion that needs your OK.", null)}
        {pendingApprovals.length === 0 ? emptyBox(Inbox, "Nobody is waiting for approval.") : (
          <div className="space-y-3">
            {pendingApprovals.map((rec) => (
              <div key={rec.id} className="rounded-2xl border border-border bg-card p-5 shadow-card">
                <div className="text-[15px] font-semibold text-ink">{salespersonName(rec.salesperson_id)}</div>
                <div className="mt-0.5 text-[13px] text-text-muted">Qualified for <span className="font-medium text-text">{promotionTitle(rec.promotion_id)}</span> on {formatDate(rec.requested_at)}</div>
                <Textarea rows={2} placeholder="Note (optional)" className="mt-3" value={approvalNotes[rec.id] || ""} onChange={(e) => setApprovalNotes((prev) => ({ ...prev, [rec.id]: e.target.value }))} />
                <div className="mt-3 flex gap-2">
                  <Button size="sm" variant="brand" onClick={() => approve(rec.id)}><Check className="h-3.5 w-3.5" /> Approve</Button>
                  <Button size="sm" variant="outline" onClick={() => deny(rec.id)}><X className="h-3.5 w-3.5" /> Deny</Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </TabsContent>

      <Dialog open={addRankOpen} onOpenChange={setAddRankOpen}>
        <DialogContent className="max-w-lg">
          <DialogTitle className="font-display text-[17px] font-semibold text-ink">Add a rank</DialogTitle>
          <DialogDescription className="mt-1 text-[13px] text-text-muted">Ranks are ordered by how many sales they need.</DialogDescription>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">{errorBox(rankError)}</div>
            <div><Label htmlFor="r-name">Name</Label><Input id="r-name" className="mt-1.5" value={rankName} onChange={(e) => setRankName(e.target.value)} placeholder="Elite Seller" /></div>
            <div><Label htmlFor="r-min">Sales needed</Label><Input id="r-min" type="number" min={0} className="mt-1.5" value={rankMin} onChange={(e) => setRankMin(parseInt(e.target.value) || 0)} /></div>
            <div><Label htmlFor="r-emoji">Badge emoji</Label><Input id="r-emoji" className="mt-1.5" value={rankEmoji} onChange={(e) => setRankEmoji(e.target.value)} /></div>
            <div><Label htmlFor="r-color">Color</Label><Input id="r-color" type="color" className="mt-1.5 h-9 p-1" value={rankColor} onChange={(e) => setRankColor(e.target.value)} /></div>
            <div><Label htmlFor="r-comm">Pay per paid month ($)</Label><Input id="r-comm" type="number" step="0.01" className="mt-1.5" value={rankCommission} onChange={(e) => setRankCommission(e.target.value)} placeholder="150 if blank" /></div>
            <div><Label htmlFor="r-bonus">Extra bonus (%)</Label><Input id="r-bonus" type="number" step="0.1" className="mt-1.5" value={rankBonus} onChange={(e) => setRankBonus(parseFloat(e.target.value) || 0)} /></div>
            <div className="sm:col-span-2"><Label htmlFor="r-ben">Benefits</Label><Textarea id="r-ben" rows={2} className="mt-1.5" value={rankBenefits} onChange={(e) => setRankBenefits(e.target.value)} /></div>
          </div>
          <div className="mt-5 flex justify-end gap-2"><Button variant="outline" onClick={() => setAddRankOpen(false)}>Cancel</Button><Button variant="brand" onClick={addRank} disabled={!rankName.trim() || rankSaving}>{rankSaving ? "Saving…" : "Add rank"}</Button></div>
        </DialogContent>
      </Dialog>

      <Dialog open={addMilestoneOpen} onOpenChange={setAddMilestoneOpen}>
        <DialogContent className="max-w-lg">
          <DialogTitle className="font-display text-[17px] font-semibold text-ink">{editingMilestone ? "Edit milestone" : "Add a milestone"}</DialogTitle>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">{errorBox(milestoneError)}</div>
            <div><Label htmlFor="m-name">Name</Label><Input id="m-name" className="mt-1.5" value={mName} onChange={(e) => setMName(e.target.value)} placeholder="Double Digits" /></div>
            <div><Label htmlFor="m-icon">Icon</Label><Input id="m-icon" className="mt-1.5" value={mIcon} onChange={(e) => setMIcon(e.target.value)} /></div>
            <div>
              <Label htmlFor="m-type">Goal</Label>
              <select id="m-type" className="mt-1.5 h-9 w-full rounded-lg border border-border bg-card px-3 text-[13px]" value={mReqType} onChange={(e) => setMReqType(e.target.value as MilestoneRequirementType)}>
                {REQUIREMENT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
            <div><Label htmlFor="m-val">Target</Label><Input id="m-val" type="number" className="mt-1.5" value={mReqValue} onChange={(e) => setMReqValue(parseFloat(e.target.value) || 0)} /></div>
            <div>
              <Label htmlFor="m-rt">Reward type</Label>
              <select id="m-rt" className="mt-1.5 h-9 w-full rounded-lg border border-border bg-card px-3 text-[13px]" value={mRewardType} onChange={(e) => setMRewardType(e.target.value as RewardType)}>
                {REWARD_TYPES.map((t) => <option key={t} value={t}>{t.replace("_", " ")}</option>)}
              </select>
            </div>
            <div><Label htmlFor="m-amt">Reward amount ($, optional)</Label><Input id="m-amt" type="number" step="0.01" className="mt-1.5" value={mRewardAmount} onChange={(e) => setMRewardAmount(e.target.value)} /></div>
            <div className="sm:col-span-2"><Label htmlFor="m-desc">Reward description</Label><Input id="m-desc" className="mt-1.5" value={mRewardDesc} onChange={(e) => setMRewardDesc(e.target.value)} placeholder="$500 bonus" /></div>
          </div>
          <div className="mt-5 flex justify-end gap-2"><Button variant="outline" onClick={() => setAddMilestoneOpen(false)}>Cancel</Button><Button variant="brand" onClick={addMilestone} disabled={!mName.trim() || milestoneSaving}>{milestoneSaving ? "Saving…" : editingMilestone ? "Save" : "Add milestone"}</Button></div>
        </DialogContent>
      </Dialog>

      <Dialog open={addPromotionOpen} onOpenChange={setAddPromotionOpen}>
        <DialogContent className="max-w-lg">
          <DialogTitle className="font-display text-[17px] font-semibold text-ink">{editingPromotion ? "Edit promotion" : "Add a promotion"}</DialogTitle>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">{errorBox(promotionError)}</div>
            <div className="sm:col-span-2"><Label htmlFor="p-title">Title</Label><Input id="p-title" className="mt-1.5" value={pTitle} onChange={(e) => setPTitle(e.target.value)} placeholder="Senior Sales Representative" /></div>
            <div><Label htmlFor="p-req">Sales needed</Label><Input id="p-req" type="number" className="mt-1.5" value={pRequired} onChange={(e) => setPRequired(parseInt(e.target.value) || 0)} /></div>
            <div><Label htmlFor="p-ret">Retention % (optional)</Label><Input id="p-ret" type="number" step="0.1" className="mt-1.5" value={pRetention} onChange={(e) => setPRetention(e.target.value)} /></div>
            <div className="sm:col-span-2"><Label htmlFor="p-ben">Benefits</Label><Textarea id="p-ben" rows={2} className="mt-1.5" value={pBenefits} onChange={(e) => setPBenefits(e.target.value)} /></div>
            <div className="sm:col-span-2">
              <Label htmlFor="p-app">Approval</Label>
              <select id="p-app" className="mt-1.5 h-9 w-full rounded-lg border border-border bg-card px-3 text-[13px]" value={pApproval} onChange={(e) => setPApproval(e.target.value as "automatic" | "admin_approval")}>
                <option value="automatic">Automatic</option>
                <option value="admin_approval">Needs my approval</option>
              </select>
            </div>
          </div>
          <div className="mt-5 flex justify-end gap-2"><Button variant="outline" onClick={() => setAddPromotionOpen(false)}>Cancel</Button><Button variant="brand" onClick={addPromotion} disabled={!pTitle.trim() || promotionSaving}>{promotionSaving ? "Saving…" : editingPromotion ? "Save" : "Add promotion"}</Button></div>
        </DialogContent>
      </Dialog>

      <Dialog open={editingRank !== null} onOpenChange={(open) => !open && setEditingRank(null)}>
        <DialogContent>
          <DialogTitle className="font-display text-[17px] font-semibold text-ink">Edit rank</DialogTitle>
          <DialogDescription className="mt-1 text-[13px] text-text-muted">Changes apply immediately — any salesperson already at this rank keeps it, but the criteria and commission update right away.</DialogDescription>

          <div className="mt-5 space-y-4">
            {editError && <div className="rounded-lg border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-[12.5px] text-danger">{editError}</div>}

            <div><Label>Name</Label><Input className="mt-1.5" value={editName} onChange={(e) => setEditName(e.target.value)} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Min. businesses sold</Label><Input type="number" className="mt-1.5" value={editMin} onChange={(e) => setEditMin(parseInt(e.target.value) || 0)} /></div>
              <div><Label>Badge emoji</Label><Input className="mt-1.5" value={editEmoji} onChange={(e) => setEditEmoji(e.target.value)} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Color</Label><Input type="color" className="mt-1.5 h-9" value={editColor} onChange={(e) => setEditColor(e.target.value)} /></div>
              <div><Label>Commission per milestone ($)</Label><Input type="number" step="0.01" className="mt-1.5" value={editCommission} onChange={(e) => setEditCommission(e.target.value)} placeholder="150 (default)" /></div>
            </div>
            <div><Label>Commission bonus (%, optional)</Label><Input type="number" step="0.1" className="mt-1.5" value={editBonus} onChange={(e) => setEditBonus(parseFloat(e.target.value) || 0)} /></div>
            <div><Label>Benefits</Label><Textarea rows={3} className="mt-1.5" value={editBenefits} onChange={(e) => setEditBenefits(e.target.value)} /></div>

            <div className="flex gap-2">
              <Button variant="brand" onClick={saveEditRank} disabled={editSaving || !editName.trim()}>{editSaving ? "Saving…" : "Save changes"}</Button>
              <Button variant="outline" onClick={() => setEditingRank(null)} disabled={editSaving}>Cancel</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </Tabs>
  );
}
