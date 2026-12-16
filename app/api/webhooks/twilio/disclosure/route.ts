import { NextRequest, NextResponse } from "next/server";
import twilio from "twilio";
import { readTwilioWebhook } from "@/lib/integrations/twilio";

export const dynamic = "force-dynamic";

/**
 * POST /api/webhooks/twilio/disclosure
 *
 * Played to the lead the moment they answer, before they're connected
 * to the salesperson: the recording notice.
 */
export async function POST(request: NextRequest) {
  const params = await readTwilioWebhook(request);
  if (!params) return new NextResponse("Invalid signature", { status: 403 });
  const response = new twilio.twiml.VoiceResponse();
  response.say("This call may be recorded.");
  return new NextResponse(response.toString(), { headers: { "Content-Type": "text/xml" } });
}
