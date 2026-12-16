"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireSalesperson, requireAdmin, errorMessage, isUuid } from "@/lib/auth/guards";
import { startBridgedCall, fetchTranscript, startTranscript } from "@/lib/integrations/twilio";
import { toE164 } from "@/lib/format";
import type { ActionResult } from "./salespeople";

export interface StartCallActionResult extends ActionResult {
  callId?: string;
}

/**
 * Click-to-call: rings the salesperson's own phone first, then bridges
 * to the lead with the salesperson's HavnLine number as caller ID. The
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
    admin.from("profiles").select("phone, twilio_phone_number").eq("id", userId).maybeSingle(),
    admin.from("businesses").select("phone, assigned_to").eq("id", businessId).maybeSingle(),
  ]);

  if (!business || business.assigned_to !== userId) return { success: false, error: "This lead isn't assigned to you." };
  const salespersonPhone = toE164(profile?.phone);
  if (!salespersonPhone) return { success: false, error: "Your profile has no phone number on file — an admin needs to add one." };
  if (!profile?.twilio_phone_number) return { success: false, error: "You don't have a HavnLine number yet — ask an admin to set one up for you." };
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

  const result = await startBridgedCall({ callId: callRow.id, salespersonPhone, salespersonTwilioNumber: profile.twilio_phone_number, leadPhone });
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
