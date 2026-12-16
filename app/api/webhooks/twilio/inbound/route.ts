import { NextRequest, NextResponse } from "next/server";
import twilio from "twilio";
import { createAdminClient } from "@/lib/supabase/admin";
import { readTwilioWebhook } from "@/lib/integrations/twilio";
import { normalizePhone } from "@/lib/format";

export const dynamic = "force-dynamic";

/**
 * POST /api/webhooks/twilio/inbound
 *
 * A lead calls a salesperson's HavnLine number back (it's the number
 * that showed on their caller ID). Rings the salesperson's own phone,
 * and notes the call-back on the lead if we know who it is.
 */
export async function POST(request: NextRequest) {
  const params = await readTwilioWebhook(request);
  if (!params) return new NextResponse("Invalid signature", { status: 403 });

  const response = new twilio.twiml.VoiceResponse();
  const admin = createAdminClient();
  const { data: profile } = await admin.from("profiles").select("id, phone, is_active").eq("twilio_phone_number", params.To || "").maybeSingle();

  if (!profile?.phone || !profile.is_active) {
    response.say("Thanks for calling HavnLine. The person you're trying to reach isn't available. Please try again later.");
    return new NextResponse(response.toString(), { headers: { "Content-Type": "text/xml" } });
  }

  const from = normalizePhone(params.From || "");
  if (from) {
    const { data: lead } = await admin.from("businesses").select("id").eq("assigned_to", profile.id).eq("normalized_phone", from).limit(1).maybeSingle();
    if (lead) await admin.from("activity_log").insert({ business_id: lead.id, salesperson_id: profile.id, type: "call", content: "The lead called back" });
  }

  response.dial({ timeout: 25 }, profile.phone);
  return new NextResponse(response.toString(), { headers: { "Content-Type": "text/xml" } });
}
