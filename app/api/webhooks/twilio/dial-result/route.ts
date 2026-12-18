import { NextRequest, NextResponse } from "next/server";
import twilio from "twilio";
import { createAdminClient } from "@/lib/supabase/admin";
import { readTwilioWebhook } from "@/lib/integrations/twilio";
import { isUuid } from "@/lib/auth/guards";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

const xml = (body: string) => new NextResponse(body, { headers: { "Content-Type": "text/xml" } });

/** "1m 15s" */
const dur = (s: number) => `${Math.floor(s / 60)}m ${s % 60}s`;

/**
 * POST /api/webhooks/twilio/dial-result
 *
 * Twilio posts here when the restaurant's side of a call ends, with
 * DialCallStatus (answered = "completed", "no-answer", "busy"...) and
 * DialCallDuration (seconds talking to the restaurant). This is the only
 * place a call gets counted on a lead:
 *   - every attempt adds 1 to the lead's call count and an Activity entry;
 *   - an answered call that lasts long enough (Settings → Calling, 30s by default) is "verified", and a lead that was
 *     New or No response moves to Contacted on its own.
 * Twilio retries webhooks, so the call is only counted the first time.
 */
export async function POST(request: NextRequest) {
  const params = await readTwilioWebhook(request);
  if (!params) return new NextResponse("Invalid signature", { status: 403 });

  const done = new twilio.twiml.VoiceResponse();
  done.hangup();

  const callId = request.nextUrl.searchParams.get("callId");
  if (!isUuid(callId)) return xml(done.toString());

  const leadStatus = (params.DialCallStatus || "failed").toLowerCase();
  const seconds = Math.max(0, parseInt(params.DialCallDuration || "0", 10) || 0);
  const answered = leadStatus === "completed" || leadStatus === "answered";
  const CONTACT_MIN_SECONDS = (await getSettings()).contactMinSeconds;
  const verified = answered && seconds >= CONTACT_MIN_SECONDS;

  const admin = createAdminClient();
  // Claim it: only the first delivery has lead_status still empty.
  const { data: call } = await admin
    .from("calls")
    .update({ lead_status: answered ? "answered" : leadStatus, lead_duration_seconds: answered ? seconds : 0, verified, auto_verified: verified })
    .eq("id", callId)
    .is("lead_status", null)
    .select("business_id, salesperson_id")
    .maybeSingle();
  if (!call) return xml(done.toString());

  const { data: business } = await admin.from("businesses").select("status, call_attempts").eq("id", call.business_id).maybeSingle();
  if (business) {
    const patch: Record<string, unknown> = { call_attempts: (business.call_attempts || 0) + 1 };
    if (answered) patch.last_contacted = new Date().toISOString();
    if (verified && (business.status === "new_lead" || business.status === "no_response")) patch.status = "contacted";
    await admin.from("businesses").update(patch).eq("id", call.business_id);

    const what = verified
      ? `Talked ${dur(seconds)} through HavnLine. Verified call.`
      : answered
        ? `Answered, but the call lasted ${dur(seconds)}. Under ${CONTACT_MIN_SECONDS} seconds doesn't count as contacted.`
        : leadStatus === "no-answer" ? "Called through HavnLine: no answer."
        : leadStatus === "busy" ? "Called through HavnLine: line busy."
        : "Called through HavnLine: the call didn't go through.";
    await admin.from("activity_log").insert({ business_id: call.business_id, salesperson_id: call.salesperson_id, type: "call", content: what });
    if (patch.status === "contacted") {
      await admin.from("activity_log").insert({ business_id: call.business_id, salesperson_id: call.salesperson_id, type: "status_change", content: "Status changed to contacted after a verified call" });
    }
  }

  return xml(done.toString());
}
