"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin, errorMessage, isUuid } from "@/lib/auth/guards";
import { runProgressionEvaluation, computeSalespersonStats, computeRankProgress } from "@/lib/progression/engine";
import type { ActionResult } from "./salespeople";
import type { PipelineStatus } from "@/lib/database/types";

const DEFAULT_COMMISSION_AMOUNT = 150.0;

/** Where each status sits in the lifecycle, so a button never moves a business backwards. */
const ORDER: PipelineStatus[] = ["new_lead", "contacted", "interested", "demo", "trial", "paying_customer", "commission_1_pending", "commission_1_paid", "commission_2_pending", "commission_2_paid", "completed"];
const forward = (from: PipelineStatus, to: PipelineStatus) => {
  const a = ORDER.indexOf(from);
  return a === -1 || ORDER.indexOf(to) > a ? to : from;
};

/** The commission for one milestone at the salesperson's current rank ($150 unless their rank sets its own amount). */
async function resolveCommissionAmount(salespersonId: string): Promise<number> {
  const stats = await computeSalespersonStats(salespersonId);
  const { currentRank } = await computeRankProgress(stats.businessesSoldLifetime);
  if (currentRank?.commission_per_milestone !== null && currentRank?.commission_per_milestone !== undefined) {
    return Number(currentRank.commission_per_milestone);
  }
  return DEFAULT_COMMISSION_AMOUNT;
}

async function guard(businessOrCommissionId: string): Promise<ActionResult | null> {
  try {
    await requireAdmin();
  } catch (err) {
    return { success: false, error: errorMessage(err, "Not authorized.") };
  }
  if (!isUuid(businessOrCommissionId)) return { success: false, error: "Not found." };
  return null;
}

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Detroit" });

function revalidate(businessId: string) {
  revalidatePath("/admin/commissions");
  revalidatePath(`/admin/businesses/${businessId}`);
  revalidatePath(`/sales/businesses/${businessId}`);
  revalidatePath("/admin");
  revalidatePath("/sales");
  revalidatePath("/sales/earnings");
}

/**
 * The business paid for real: it becomes a paying customer, and this is
 * the sale that counts toward the salesperson's rank (first payment date).
 */
export async function markPayingCustomerAction(businessId: string): Promise<ActionResult> {
  const denied = await guard(businessId);
  if (denied) return denied;

  const admin = createAdminClient();
  const { data: business } = await admin.from("businesses").select("assigned_to, status, first_payment_date").eq("id", businessId).maybeSingle();
  if (!business) return { success: false, error: "Business not found." };
  if (!business.assigned_to) return { success: false, error: "Assign this business to a salesperson first, so the sale counts for someone." };
  if (business.first_payment_date) return { success: false, error: "This business is already marked as paying." };

  const { error } = await admin
    .from("businesses")
    .update({ first_payment_date: today(), status: forward(business.status, "paying_customer") })
    .eq("id", businessId)
    .is("first_payment_date", null);
  if (error) return { success: false, error: error.message };

  await admin.from("activity_log").insert({ business_id: businessId, salesperson_id: null, type: "status_change", content: "Status changed to paying_customer (first payment received)" });
  await runProgressionEvaluation(business.assigned_to);
  revalidate(businessId);
  return { success: true };
}

/**
 * Creates the commission for a completed paid month, only if it doesn't
 * exist yet. Never touches one that's already there: clicking again must
 * not turn a paid commission back into a pending one (and pay it twice).
 */
async function createCommission(businessId: string, salespersonId: string, number: 1 | 2): Promise<string | null> {
  const admin = createAdminClient();
  const amount = await resolveCommissionAmount(salespersonId);
  const { error } = await admin
    .from("commissions")
    .upsert(
      { business_id: businessId, salesperson_id: salespersonId, commission_number: number, amount, status: "pending", eligible_date: today() },
      { onConflict: "business_id,commission_number", ignoreDuplicates: true }
    );
  return error ? error.message : null;
}

/** First paid month complete: Commission #1 becomes owed. */
export async function markFirstMonthCompleteAction(businessId: string): Promise<ActionResult> {
  const denied = await guard(businessId);
  if (denied) return denied;

  const admin = createAdminClient();
  const { data: business } = await admin.from("businesses").select("assigned_to, status, first_payment_date, first_month_completed_at").eq("id", businessId).maybeSingle();
  if (!business) return { success: false, error: "Business not found." };
  if (!business.assigned_to) return { success: false, error: "This business has no salesperson assigned — nobody to pay a commission to." };
  if (business.first_month_completed_at) return { success: false, error: "The first month is already marked complete." };

  const { error: businessError } = await admin
    .from("businesses")
    .update({
      first_payment_date: business.first_payment_date || today(),
      first_month_completed_at: today(),
      status: forward(business.status, "commission_1_pending"),
    })
    .eq("id", businessId)
    .is("first_month_completed_at", null);
  if (businessError) return { success: false, error: businessError.message };

  const err = await createCommission(businessId, business.assigned_to, 1);
  if (err) return { success: false, error: err };

  await runProgressionEvaluation(business.assigned_to);
  revalidate(businessId);
  return { success: true };
}

/** Second paid month complete: Commission #2 becomes owed. Only after the first. */
export async function markSecondMonthCompleteAction(businessId: string): Promise<ActionResult> {
  const denied = await guard(businessId);
  if (denied) return denied;

  const admin = createAdminClient();
  const { data: business } = await admin.from("businesses").select("assigned_to, status, first_month_completed_at, second_month_completed_at").eq("id", businessId).maybeSingle();
  if (!business) return { success: false, error: "Business not found." };
  if (!business.assigned_to) return { success: false, error: "This business has no salesperson assigned." };
  if (!business.first_month_completed_at) return { success: false, error: "Mark the first month complete first." };
  if (business.second_month_completed_at) return { success: false, error: "The second month is already marked complete." };

  const { error: businessError } = await admin
    .from("businesses")
    .update({ second_month_completed_at: today(), status: forward(business.status, "commission_2_pending") })
    .eq("id", businessId)
    .is("second_month_completed_at", null);
  if (businessError) return { success: false, error: businessError.message };

  const err = await createCommission(businessId, business.assigned_to, 2);
  if (err) return { success: false, error: err };

  await runProgressionEvaluation(business.assigned_to);
  revalidate(businessId);
  return { success: true };
}

/** Marks a pending commission paid. Paying the same one twice does nothing. */
export async function markCommissionPaidAction(commissionId: string): Promise<ActionResult> {
  const denied = await guard(commissionId);
  if (denied) return denied;

  const admin = createAdminClient();
  const { data: rows, error } = await admin
    .from("commissions")
    .update({ status: "paid", paid_date: today() })
    .eq("id", commissionId)
    .eq("status", "pending")
    .select();
  if (error) return { success: false, error: error.message };
  const commission = rows?.[0];
  if (!commission) return { success: false, error: "That commission is already paid, or it doesn't exist." };

  const { data: business } = await admin.from("businesses").select("status").eq("id", commission.business_id).maybeSingle();
  if (business) {
    const next = commission.commission_number === 2 ? forward(business.status, "completed") : forward(business.status, "commission_1_paid");
    if (next !== business.status) await admin.from("businesses").update({ status: next }).eq("id", commission.business_id);
  }

  // Paid commissions count toward "commission earned" milestones.
  await runProgressionEvaluation(commission.salesperson_id);
  revalidate(commission.business_id);
  return { success: true };
}
