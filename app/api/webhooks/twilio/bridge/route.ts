import { NextRequest, NextResponse } from "next/server";
import twilio from "twilio";
import { createAdminClient } from "@/lib/supabase/admin";
import { readTwilioWebhook, SITE_URL } from "@/lib/integrations/twilio";
import { isUuid } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

const xml = (body: string) => new NextResponse(body, { headers: { "Content-Type": "text/xml" } });

/**
 * POST /api/webhooks/twilio/bridge
 *
 * Twilio hits this once the salesperson's own phone picks up. Dials the
 * lead (number taken from the call's own record, not the request),
 * showing the salesperson's Twilio number as caller ID, and records the
 * conversation for the transcript. The lead hears a short "this call
 * may be recorded" first: several states require everyone on a call to
 * be told before it's recorded.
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
    admin.from("businesses").select("phone").eq("id", call?.business_id || "00000000-0000-0000-0000-000000000000").maybeSingle(),
    admin.from("profiles").select("twilio_phone_number, is_active").eq("id", call?.salesperson_id || "00000000-0000-0000-0000-000000000000").maybeSingle(),
  ]);

  if (!call || !business?.phone || !profile?.twilio_phone_number || !profile.is_active) {
    response.say("Sorry, this call could not be connected. The lead's details are missing.");
    return xml(response.toString());
  }

  await admin.from("calls").update({ status: "in-progress" }).eq("id", call.id).in("status", ["queued", "ringing", "initiated"]);

  response.say("Connecting you now.");
  const dial = response.dial({
    callerId: profile.twilio_phone_number,
    record: "record-from-answer-dual",
    recordingStatusCallback: `${SITE_URL}/api/webhooks/twilio/recording-status?callId=${call.id}`,
    recordingStatusCallbackEvent: ["completed"],
  });
  dial.number({ url: `${SITE_URL}/api/webhooks/twilio/disclosure` }, business.phone);

  return xml(response.toString());
}
