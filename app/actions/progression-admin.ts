"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin as guardAdmin, isUuid } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ActionResult } from "./salespeople";
import { logAudit } from "@/lib/audit";
import type { MilestoneRequirementType, RewardType } from "@/lib/database/types";

async function requireAdmin(): Promise<string> {
  return (await guardAdmin()).userId;
}

const num = (v: unknown, min = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) && n >= min ? n : min;
};
const text = (v: unknown, n = 500): string => (typeof v === "string" ? v.trim().slice(0, n) : "");

// ---------- Ranks ----------

export interface RankInput {
  name: string;
  description: string;
  minBusinessesSold: number;
  badgeEmoji: string;
  color: string;
  benefits: string;
  commissionBonusPercent: number;
  commissionPerMilestone: number | null;
  sortOrder: number;
}

export async function createRankAction(input: RankInput): Promise<ActionResult> {
  let adminId: string;
  try { adminId = await requireAdmin(); } catch (err) { return { success: false, error: err instanceof Error ? err.message : "Not authorized." }; }

  if (!text(input.name, 80)) return { success: false, error: "Give the rank a name." };
  const admin = createAdminClient();
  const { error } = await admin.from("ranks").insert({
    name: text(input.name, 80), description: input.description || null, min_businesses_sold: Math.floor(num(input.minBusinessesSold)),
    badge_emoji: input.badgeEmoji || "🏅", color: input.color || "#2563EB", benefits: input.benefits || null,
    commission_bonus_percent: num(input.commissionBonusPercent), commission_per_milestone: input.commissionPerMilestone === null || input.commissionPerMilestone === undefined || (input.commissionPerMilestone as unknown) === "" ? null : num(input.commissionPerMilestone), sort_order: input.sortOrder,
  });
  if (error) return { success: false, error: error.message };

  await logAudit({ actorId: adminId, action: "progression.createRank", summary: `Added rank ${text(input.name, 60)}`, salespersonId: null });
  revalidatePath("/admin/progression");
  revalidatePath("/sales/progression");
  return { success: true };
}

export async function updateRankAction(id: string, input: RankInput): Promise<ActionResult> {
  let adminId: string;
  try { adminId = await requireAdmin(); } catch (err) { return { success: false, error: err instanceof Error ? err.message : "Not authorized." }; }
  if (!isUuid(id)) return { success: false, error: "Not found." };

  const admin = createAdminClient();
  const { error } = await admin.from("ranks").update({
    name: input.name, description: input.description || null, min_businesses_sold: Math.floor(num(input.minBusinessesSold)),
    badge_emoji: input.badgeEmoji, color: input.color, benefits: input.benefits || null,
    commission_bonus_percent: num(input.commissionBonusPercent), commission_per_milestone: input.commissionPerMilestone === null || input.commissionPerMilestone === undefined || (input.commissionPerMilestone as unknown) === "" ? null : num(input.commissionPerMilestone), sort_order: input.sortOrder,
  }).eq("id", id);
  if (error) return { success: false, error: error.message };

  await logAudit({ actorId: adminId, action: "progression.updateRank", summary: `Edited rank ${text(input.name, 60)}`, salespersonId: null });
  revalidatePath("/admin/progression");
  revalidatePath("/sales/progression");
  return { success: true };
}

export async function deleteRankAction(id: string): Promise<ActionResult> {
  let adminId: string;
  try { adminId = await requireAdmin(); } catch (err) { return { success: false, error: err instanceof Error ? err.message : "Not authorized." }; }
  if (!isUuid(id)) return { success: false, error: "Not found." };

  const admin = createAdminClient();
  const { error } = await admin.from("ranks").delete().eq("id", id);
  if (error) return { success: false, error: error.message };

  await logAudit({ actorId: adminId, action: "progression.deleteRank", summary: "Deleted a rank", salespersonId: null });
  revalidatePath("/admin/progression");
  revalidatePath("/sales/progression");
  return { success: true };
}

// ---------- Milestones ----------

export interface MilestoneInput {
  name: string;
  description: string;
  icon: string;
  requirementType: MilestoneRequirementType;
  requirementValue: number;
  rewardType: RewardType;
  rewardDescription: string;
  rewardAmount: number | null;
  isVisible: boolean;
  sortOrder: number;
}

export async function createMilestoneAction(input: MilestoneInput): Promise<ActionResult> {
  let adminId: string;
  try { adminId = await requireAdmin(); } catch (err) { return { success: false, error: err instanceof Error ? err.message : "Not authorized." }; }

  const admin = createAdminClient();
  const { error } = await admin.from("milestones").insert({
    name: input.name, description: input.description || null, icon: input.icon || "🎯",
    requirement_type: input.requirementType, requirement_value: num(input.requirementValue),
    reward_type: input.rewardType, reward_description: input.rewardDescription || null,
    reward_amount: input.rewardAmount === null || input.rewardAmount === undefined ? null : num(input.rewardAmount), is_visible: input.isVisible, sort_order: input.sortOrder,
  });
  if (error) return { success: false, error: error.message };

  await logAudit({ actorId: adminId, action: "progression.createMilestone", summary: `Added milestone ${text(input.name, 60)}`, salespersonId: null });
  revalidatePath("/admin/progression");
  revalidatePath("/sales/progression");
  return { success: true };
}

export async function updateMilestoneAction(id: string, input: MilestoneInput): Promise<ActionResult> {
  let adminId: string;
  try { adminId = await requireAdmin(); } catch (err) { return { success: false, error: err instanceof Error ? err.message : "Not authorized." }; }
  if (!isUuid(id)) return { success: false, error: "Not found." };

  const admin = createAdminClient();
  const { error } = await admin.from("milestones").update({
    name: input.name, description: input.description || null, icon: input.icon,
    requirement_type: input.requirementType, requirement_value: num(input.requirementValue),
    reward_type: input.rewardType, reward_description: input.rewardDescription || null,
    reward_amount: input.rewardAmount === null || input.rewardAmount === undefined ? null : num(input.rewardAmount), is_visible: input.isVisible, sort_order: input.sortOrder,
  }).eq("id", id);
  if (error) return { success: false, error: error.message };

  await logAudit({ actorId: adminId, action: "progression.updateMilestone", summary: `Edited milestone ${text(input.name, 60)}`, salespersonId: null });
  revalidatePath("/admin/progression");
  revalidatePath("/sales/progression");
  return { success: true };
}

export async function deleteMilestoneAction(id: string): Promise<ActionResult> {
  let adminId: string;
  try { adminId = await requireAdmin(); } catch (err) { return { success: false, error: err instanceof Error ? err.message : "Not authorized." }; }
  if (!isUuid(id)) return { success: false, error: "Not found." };

  const admin = createAdminClient();
  const { error } = await admin.from("milestones").delete().eq("id", id);
  if (error) return { success: false, error: error.message };

  await logAudit({ actorId: adminId, action: "progression.deleteMilestone", summary: "Deleted a milestone", salespersonId: null });
  revalidatePath("/admin/progression");
  revalidatePath("/sales/progression");
  return { success: true };
}

export async function toggleMilestoneActiveAction(id: string, isActive: boolean): Promise<ActionResult> {
  let adminId: string;
  try { adminId = await requireAdmin(); } catch (err) { return { success: false, error: err instanceof Error ? err.message : "Not authorized." }; }
  if (!isUuid(id)) return { success: false, error: "Not found." };

  const admin = createAdminClient();
  const { error } = await admin.from("milestones").update({ is_active: isActive }).eq("id", id);
  if (error) return { success: false, error: error.message };

  await logAudit({ actorId: adminId, action: "progression.toggleMilestoneActive", summary: isActive ? "Turned a milestone on" : "Turned a milestone off", salespersonId: null });
  revalidatePath("/admin/progression");
  revalidatePath("/sales/progression");
  return { success: true };
}

// ---------- Promotions ----------

export interface PromotionInput {
  title: string;
  description: string;
  requiredBusinessesSold: number;
  requiredRetentionPercent: number | null;
  benefits: string;
  approvalType: "automatic" | "admin_approval";
  sortOrder: number;
}

export async function createPromotionAction(input: PromotionInput): Promise<ActionResult> {
  let adminId: string;
  try { adminId = await requireAdmin(); } catch (err) { return { success: false, error: err instanceof Error ? err.message : "Not authorized." }; }

  const admin = createAdminClient();
  const { error } = await admin.from("promotions").insert({
    title: input.title, description: input.description || null, required_businesses_sold: Math.floor(num(input.requiredBusinessesSold)),
    required_retention_percent: input.requiredRetentionPercent, benefits: input.benefits || null,
    approval_type: input.approvalType, sort_order: input.sortOrder,
  });
  if (error) return { success: false, error: error.message };

  await logAudit({ actorId: adminId, action: "progression.createPromotion", summary: `Added promotion ${text(input.title, 60)}`, salespersonId: null });
  revalidatePath("/admin/progression");
  revalidatePath("/sales/progression");
  return { success: true };
}

export async function updatePromotionAction(id: string, input: PromotionInput): Promise<ActionResult> {
  let adminId: string;
  try { adminId = await requireAdmin(); } catch (err) { return { success: false, error: err instanceof Error ? err.message : "Not authorized." }; }
  if (!isUuid(id)) return { success: false, error: "Not found." };

  const admin = createAdminClient();
  const { error } = await admin.from("promotions").update({
    title: input.title, description: input.description || null, required_businesses_sold: Math.floor(num(input.requiredBusinessesSold)),
    required_retention_percent: input.requiredRetentionPercent, benefits: input.benefits || null,
    approval_type: input.approvalType, sort_order: input.sortOrder,
  }).eq("id", id);
  if (error) return { success: false, error: error.message };

  await logAudit({ actorId: adminId, action: "progression.updatePromotion", summary: `Edited promotion ${text(input.title, 60)}`, salespersonId: null });
  revalidatePath("/admin/progression");
  revalidatePath("/sales/progression");
  return { success: true };
}

export async function deletePromotionAction(id: string): Promise<ActionResult> {
  let adminId: string;
  try { adminId = await requireAdmin(); } catch (err) { return { success: false, error: err instanceof Error ? err.message : "Not authorized." }; }
  if (!isUuid(id)) return { success: false, error: "Not found." };

  const admin = createAdminClient();
  const { error } = await admin.from("promotions").delete().eq("id", id);
  if (error) return { success: false, error: error.message };

  await logAudit({ actorId: adminId, action: "progression.deletePromotion", summary: "Deleted a promotion", salespersonId: null });
  revalidatePath("/admin/progression");
  revalidatePath("/sales/progression");
  return { success: true };
}

/** Approves a pending (admin_approval-type) promotion — this is the only way such a promotion actually takes effect. */
export async function approvePromotionAction(salespersonPromotionId: string, notes: string): Promise<ActionResult> {
  let adminId: string;
  try { adminId = await requireAdmin(); } catch (err) { return { success: false, error: err instanceof Error ? err.message : "Not authorized." }; }
  if (!isUuid(salespersonPromotionId)) return { success: false, error: "Not found." };

  const admin = createAdminClient();
  const { data: record, error } = await admin
    .from("salesperson_promotions")
    .update({ status: "approved", decided_at: new Date().toISOString(), decided_by: adminId, notes: text(notes) || null })
    .eq("id", salespersonPromotionId)
    .eq("status", "eligible")
    .select()
    .maybeSingle();
  if (error) return { success: false, error: error.message };
  if (!record) return { success: false, error: "That request was already decided." };

  await admin.from("profiles").update({ current_promotion_id: record.promotion_id }).eq("id", record.salesperson_id);

  await logAudit({ actorId: adminId, action: "progression.approvePromotion", summary: "Approved a promotion", salespersonId: record.salesperson_id });
  revalidatePath("/admin/progression");
  revalidatePath("/sales/progression");
  return { success: true };
}

export async function denyPromotionAction(salespersonPromotionId: string, notes: string): Promise<ActionResult> {
  let adminId: string;
  try { adminId = await requireAdmin(); } catch (err) { return { success: false, error: err instanceof Error ? err.message : "Not authorized." }; }
  if (!isUuid(salespersonPromotionId)) return { success: false, error: "Not found." };

  const admin = createAdminClient();
  const { error } = await admin
    .from("salesperson_promotions")
    .update({ status: "denied", decided_at: new Date().toISOString(), decided_by: adminId, notes: text(notes) || null })
    .eq("id", salespersonPromotionId)
    .eq("status", "eligible");
  if (error) return { success: false, error: error.message };

  await logAudit({ actorId: adminId, action: "progression.denyPromotion", summary: "Denied a promotion", salespersonId: null });
  revalidatePath("/admin/progression");
  revalidatePath("/sales/progression");
  return { success: true };
}

/** Marks a milestone's reward as approved or paid — separate tracking, not just "unlocked". */
export async function updateMilestoneRewardStatusAction(salespersonMilestoneId: string, status: "approved" | "paid", paymentReference?: string): Promise<ActionResult> {
  let adminId: string;
  try { adminId = await requireAdmin(); } catch (err) { return { success: false, error: err instanceof Error ? err.message : "Not authorized." }; }
  if (!isUuid(salespersonMilestoneId)) return { success: false, error: "Not found." };

  const admin = createAdminClient();
  const patch: Record<string, unknown> = { reward_status: status };
  if (status === "approved") { patch.approved_by = adminId; patch.approved_at = new Date().toISOString(); }
  if (status === "paid") { patch.paid_at = new Date().toISOString(); if (paymentReference) patch.payment_reference = paymentReference; }

  const { error } = await admin.from("salesperson_milestones").update(patch).eq("id", salespersonMilestoneId);
  if (error) return { success: false, error: error.message };

  await logAudit({ actorId: adminId, action: "progression.updateMilestoneRewardStatus", summary: status === "paid" ? "Marked a milestone reward paid" : "Approved a milestone reward", salespersonId: null });
  revalidatePath("/admin/progression");
  revalidatePath("/sales/progression");
  return { success: true };
}
