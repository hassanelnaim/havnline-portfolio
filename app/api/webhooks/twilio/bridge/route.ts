import { NextRequest, NextResponse } from "next/server";
import twilio from "twilio";
import { createAdminClient } from "@/lib/supabase/admin";
import { readTwilioWebhook, SITE_URL } from "@/lib/integrations/twilio";
import { teamCallerNumber, getSettings } from "@/lib/settings";
import { needsRecordingNotice } from "@/lib/recordingNotice";
import { isUuid } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

const xml = (body: string) => new NextResponse(body, { headers: { "Content-Type": "text/xml" } });

/**
 * POST /api/webhooks/twilio/bridge
 *
 * Twilio hits this once the salesperson's own phone picks up. Dials the
 * lead (number taken from the call's own record, not the request),
 * showing the team's shared HavnLine number, and records the
 * conversation for the transcript. In states that require everyone on a
 * call to agree to recording, the lead first hears a short "this call may
 * be recorded"; everywhere else (Michigan included) they're connected to
 * the salesperson the moment they answer, so it never sounds like a
 * robocall. Settings → Calling can make the notice play on every call. When the lead's side ends, Twilio posts
 * the result (answered? how long?) to dial-result, which decides whether
 * the call counts as a real contact.
 */
export async function POST(request: NextRequest) {
  const params = await readTwilioWebhook(request);
  if (!params) return new NextResponse("Invalid signature", { status: 403 });

  const response = new twilio.twiml.VoiceResponse();
  const callId = request.nextUrl.searchParams.get("callId");
  if (!isUuid(callId)) {
    response.say("Sorry, this call could not be connected.");
    return xml(response.toString());
  }

  const admin = createAdminClient();
  const { data: call } = await admin.from("calls").select("id, business_id, salesperson_id, status").eq("id", callId).maybeSingle();
  const [{ data: business }, { data: profile }] = await Promise.all([
    admin.from("businesses").select("phone, state").eq("id", call?.business_id || "00000000-0000-0000-0000-000000000000").maybeSingle(),
    admin.from("profiles").select("is_active").eq("id", call?.salesperson_id || "00000000-0000-0000-0000-000000000000").maybeSingle(),
  ]);

  const settings = await getSettings();
  const callerId = await teamCallerNumber(settings);
  if (!call || !business?.phone || !profile?.is_active || !callerId) {
    response.say("Sorry, this call could not be connected. The lead's details are missing.");
    return xml(response.toString());
  }

  await admin.from("calls").update({ status: "in-progress" }).eq("id", call.id).in("status", ["queued", "ringing", "initiated"]);

  response.say("Connecting.");
  const dial = response.dial({
    callerId,
    timeout: 30,
    action: `${SITE_URL}/api/webhooks/twilio/dial-result?callId=${call.id}`,
    method: "POST",
    record: "record-from-answer-dual",
    recordingStatusCallback: `${SITE_URL}/api/webhooks/twilio/recording-status?callId=${call.id}`,
    recordingStatusCallbackEvent: ["completed"],
  });
  if (needsRecordingNotice(business, settings.recordingNotice)) {
    dial.number({ url: `${SITE_URL}/api/webhooks/twilio/disclosure` }, business.phone);
  } else {
    dial.number(business.phone);
  }

  return xml(response.toString());
}
