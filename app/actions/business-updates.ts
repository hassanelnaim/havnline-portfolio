"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireActiveUser, errorMessage, isUuid } from "@/lib/auth/guards";
import type { ActionResult } from "./salespeople";
import type { PipelineStatus } from "@/lib/database/types";
import { PIPELINE_LABELS } from "@/lib/database/types";
import { SALESPERSON_STATUSES } from "@/lib/pipeline";

/**
 * Uses the REGULAR (row-level-security) client, not the service key:
 * a salesperson can only touch a business assigned to them, and only
 * the fields a salesperson may change (migration 002's trigger), no
 * matter what this code does.
 */
async function ctx() {
  const caller = await requireActiveUser();
  return { supabase: createClient(), ...caller };
}


const MAX_NOTE = 2000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function revalidateAll(businessId: string) {
  revalidatePath(`/sales/businesses/${businessId}`);
  revalidatePath(`/admin/businesses/${businessId}`);
  revalidatePath("/sales");
  revalidatePath("/admin");
  revalidatePath("/sales/leads");
  revalidatePath("/admin/leads");
}

function friendly(message: string): string {
  if (/Only an admin|counted one at a time|row-level security|42501/i.test(message)) {
    return message.includes("Only an admin") ? message : "You can't make that change on this business.";
  }
  return message;
}

async function updateOne(c: Awaited<ReturnType<typeof ctx>>, businessId: string, patch: Record<string, unknown>): Promise<string | null> {
  const { data, error } = await c.supabase.from("businesses").update(patch).eq("id", businessId).select("id");
  if (error) return friendly(error.message);
  if (!data?.length) return "Business not found, or it isn't assigned to you.";
  return null;
}

async function logActivity(c: Awaited<ReturnType<typeof ctx>>, businessId: string, type: string, content: string | null) {
  await c.supabase.from("activity_log").insert({ business_id: businessId, salesperson_id: c.userId, type, content });
}

async function start(businessId: string): Promise<{ c?: Awaited<ReturnType<typeof ctx>>; fail?: ActionResult }> {
  if (!isUuid(businessId)) return { fail: { success: false, error: "Business not found." } };
  try {
    return { c: await ctx() };
  } catch (err) {
    return { fail: { success: false, error: errorMessage(err, "Please log in again.") } };
  }
}

export async function logCallAction(businessId: string, note: string): Promise<ActionResult> {
  const { c, fail } = await start(businessId);
  if (!c) return fail!;

  const { data: business } = await c.supabase.from("businesses").select("call_attempts").eq("id", businessId).maybeSingle();
  if (!business) return { success: false, error: "Business not found, or it isn't assigned to you." };

  const err = await updateOne(c, businessId, { call_attempts: (business.call_attempts || 0) + 1, last_contacted: new Date().toISOString() });
  if (err) return { success: false, error: err };

  await logActivity(c, businessId, "call", (note || "").trim().slice(0, MAX_NOTE) || null);
  revalidateAll(businessId);
  return { success: true };
}

export async function addNoteAction(businessId: string, note: string): Promise<ActionResult> {
  const { c, fail } = await start(businessId);
  if (!c) return fail!;
  const text = (note || "").trim();
  if (!text) return { success: false, error: "Note cannot be empty." };
  if (text.length > MAX_NOTE) return { success: false, error: `Notes can be up to ${MAX_NOTE} characters.` };

  const { error } = await c.supabase.from("activity_log").insert({ business_id: businessId, salesperson_id: c.userId, type: "note", content: text });
  if (error) return { success: false, error: friendly(error.message) };

  revalidateAll(businessId);
  return { success: true };
}

export async function scheduleFollowupAction(businessId: string, date: string, note: string): Promise<ActionResult> {
  const { c, fail } = await start(businessId);
  if (!c) return fail!;
  if (!DATE.test(date || "")) return { success: false, error: "Pick a date." };

  const err = await updateOne(c, businessId, { next_followup: date });
  if (err) return { success: false, error: err };

  const extra = (note || "").trim().slice(0, MAX_NOTE);
  await logActivity(c, businessId, "followup_scheduled", extra ? `Follow-up on ${date}: ${extra}` : `Follow-up scheduled for ${date}`);
  revalidateAll(businessId);
  return { success: true };
}

export async function changeStatusAction(businessId: string, status: PipelineStatus): Promise<ActionResult> {
  const { c, fail } = await start(businessId);
  if (!c) return fail!;
  if (!(status in PIPELINE_LABELS)) return { success: false, error: "Unknown status." };
  if (c.role !== "admin" && !SALESPERSON_STATUSES.includes(status)) {
    return { success: false, error: "Only an admin can move a business into the customer and commission stages." };
  }

  const err = await updateOne(c, businessId, { status });
  if (err) return { success: false, error: err };

  await logActivity(c, businessId, "status_change", `Status changed to ${status}`);
  revalidateAll(businessId);
  return { success: true };
}

export async function startTrialAction(businessId: string, trialStart: string, trialEnd: string): Promise<ActionResult> {
  const { c, fail } = await start(businessId);
  if (!c) return fail!;
  if (!DATE.test(trialStart || "") || !DATE.test(trialEnd || "") || trialEnd < trialStart) return { success: false, error: "Those trial dates don't look right." };

  const err = await updateOne(c, businessId, { status: "trial", trial_start: trialStart, trial_end: trialEnd });
  if (err) return { success: false, error: err };

  await logActivity(c, businessId, "status_change", "Status changed to trial");
  revalidateAll(businessId);
  return { success: true };
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Sets the business's best time to call (when it's usually slow), or
 * clears it to use the default for its type. Times are the business's
 * own local time.
 */
export async function setSlowTimeAction(businessId: string, input: { start: string; end: string; days: number[] } | null): Promise<ActionResult> {
  const { c, fail } = await start(businessId);
  if (!c) return fail!;

  let patch: Record<string, unknown>;
  if (input === null) {
    patch = { slow_start: null, slow_end: null, slow_days: null };
  } else {
    const days = [...new Set((Array.isArray(input.days) ? input.days : []).map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort();
    if (!HHMM.test(input.start || "") || !HHMM.test(input.end || "")) return { success: false, error: "Pick a start and end time." };
    if (input.end <= input.start) return { success: false, error: "The end time has to be after the start time." };
    if (days.length === 0) return { success: false, error: "Pick at least one day." };
    patch = { slow_start: input.start, slow_end: input.end, slow_days: days };
  }

  const err = await updateOne(c, businessId, patch);
  if (err) return { success: false, error: err };
  revalidateAll(businessId);
  return { success: true };
}
