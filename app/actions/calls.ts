"use server";

import { logAudit } from "@/lib/audit";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireSalesperson, requireAdmin, errorMessage, isUuid } from "@/lib/auth/guards";
import { startBridgedCall, fetchTranscript, startTranscript } from "@/lib/integrations/twilio";
import { teamCallerNumber } from "@/lib/settings";
import { toE164 } from "@/lib/format";
import type { ActionResult } from "./salespeople";

export interface StartCallActionResult extends ActionResult {
  callId?: string;
}

/**
 * Click-to-call: rings the salesperson's own phone first, then bridges
 * to the lead, both from the team's shared HavnLine number. The
 * "calls" row is made first (status "queued") so it shows right away.
 * One call at a time: a second tap while a call is still ringing or
 * connected is refused, so a double-click doesn't ring the lead twice.
 */
export async function startCallAction(businessId: string): Promise<StartCallActionResult> {
  let userId: string;
  try {
    ({ userId } = await requireSalesperson());
  } catch (err) {
    return { success: false, error: errorMessage(err, "Please log in again.") };
  }
  if (!isUuid(businessId)) return { success: false, error: "Business not found." };

  const admin = createAdminClient();
  const [{ data: profile }, { data: business }] = await Promise.all([
    admin.from("profiles").select("phone").eq("id", userId).maybeSingle(),
    admin.from("businesses").select("phone, assigned_to").eq("id", businessId).maybeSingle(),
  ]);

  if (!business || business.assigned_to !== userId) return { success: false, error: "This lead isn't assigned to you." };
  const salespersonPhone = toE164(profile?.phone);
  if (!salespersonPhone) return { success: false, error: "Your profile has no cell number on file. Ask your admin to add it on the Salespeople page." };
  const callerNumber = await teamCallerNumber();
  if (!callerNumber) return { success: false, error: "The team's HavnLine calling number isn't set up yet. Ask your admin to set it in Settings → Calling." };
  const leadPhone = toE164(business.phone);
  if (!leadPhone) return { success: false, error: "This business has no valid US phone number on file." };

  const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000).toISOString();
  const { data: live } = await admin
    .from("calls")
    .select("id")
    .eq("salesperson_id", userId)
    .in("status", ["queued", "initiated", "ringing", "in-progress"])
    .gte("created_at", twoMinutesAgo)
    .limit(1);
  if (live?.length) return { success: false, error: "You already have a call starting. Answer your phone, or wait a minute and try again." };

  const { data: callRow, error: insertError } = await admin.from("calls").insert({ business_id: businessId, salesperson_id: userId, status: "queued" }).select().single();
  if (insertError || !callRow) return { success: false, error: insertError?.message || "Could not start the call." };

  const result = await startBridgedCall({ callId: callRow.id, salespersonPhone, callerNumber });
  if (!result.success) {
    await admin.from("calls").update({ status: "failed", logged_at: new Date().toISOString() }).eq("id", callRow.id);
    return { success: false, error: result.error };
  }

  await admin.from("calls").update({ twilio_call_sid: result.callSid }).eq("id", callRow.id);
  revalidatePath(`/sales/businesses/${businessId}`);
  return { success: true, callId: callRow.id };
}

/** Admin: re-checks a transcript (or starts one if the recording is in but it never began). */
export async function refreshTranscriptAction(callId: string): Promise<ActionResult> {
  try {
    await requireAdmin();
  } catch (err) {
    return { success: false, error: errorMessage(err, "Not authorized.") };
  }
  if (!isUuid(callId)) return { success: false, error: "Call not found." };

  const admin = createAdminClient();
  const { data: call } = await admin.from("calls").select("transcript_sid, recording_sid, transcript_status").eq("id", callId).maybeSingle();
  if (!call) return { success: false, error: "Call not found." };

  if (!call.transcript_sid && call.recording_sid) {
    const started = await startTranscript(call.recording_sid);
    if (!started.success) return { success: false, error: started.error };
    await admin.from("calls").update({ transcript_sid: started.transcriptSid, transcript_status: "processing" }).eq("id", callId);
    revalidatePath("/admin/calls");
    return { success: true };
  }
  if (!call.transcript_sid) return { success: false, error: "No recording is available yet for this call." };

  const result = await fetchTranscript(call.transcript_sid);
  await admin.from("calls").update({ transcript_status: result.status, transcript_text: result.text || null }).eq("id", callId);
  revalidatePath("/admin/calls");
  if (result.status === "failed") return { success: false, error: result.error || "Transcription failed." };
  return { success: true };
}

/**
 * Admin correction of a call's "verified" result, with a reason, e.g. a
 * real conversation Twilio cut short. Marking it verified moves an
 * untouched lead to Contacted, the same as an automatic verified call.
 */
export async function overrideCallVerifiedAction(callId: string, verified: boolean, reason: string): Promise<{ success: boolean; error?: string }> {
  let adminId: string;
  try {
    adminId = (await requireAdmin()).userId;
  } catch (err) {
    return { success: false, error: errorMessage(err, "Not authorized.") };
  }
  if (!isUuid(callId)) return { success: false, error: "Call not found." };
  const why = (reason || "").trim().slice(0, 500);
  if (!why) return { success: false, error: "Say why, so the change makes sense later." };

  const admin = createAdminClient();
  const { data: call } = await admin.from("calls").select("business_id, salesperson_id, verified, auto_verified, lead_status").eq("id", callId).maybeSingle();
  if (!call) return { success: false, error: "Call not found." };
  if (call.verified === verified) return { success: false, error: verified ? "That call is already verified." : "That call is already not verified." };

  const { error } = await admin
    .from("calls")
    .update({ verified, auto_verified: call.auto_verified ?? call.verified, override_reason: why, overridden_by: adminId, overridden_at: new Date().toISOString() })
    .eq("id", callId);
  if (error) return { success: false, error: error.message };

  const { data: business } = await admin.from("businesses").select("business_name, status").eq("id", call.business_id).maybeSingle();
  if (verified && business && (business.status === "new_lead" || business.status === "no_response")) {
    await admin.from("businesses").update({ status: "contacted", last_contacted: new Date().toISOString() }).eq("id", call.business_id);
    await admin.from("activity_log").insert({ business_id: call.business_id, salesperson_id: call.salesperson_id, type: "status_change", content: "Status changed to contacted (an admin verified the call)" });
  }
  await logAudit({
    actorId: adminId,
    action: verified ? "call.verify" : "call.unverify",
    summary: `${verified ? "Marked a call as verified" : "Marked a call as not verified"}: ${why}`,
    businessId: call.business_id,
    salespersonId: call.salesperson_id,
  });
  revalidatePath("/admin/calls");
  revalidatePath(`/admin/businesses/${call.business_id}`);
  return { success: true };
}
