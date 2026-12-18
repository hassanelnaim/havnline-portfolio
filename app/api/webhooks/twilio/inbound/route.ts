import { NextRequest, NextResponse } from "next/server";
import twilio from "twilio";
import { createAdminClient } from "@/lib/supabase/admin";
import { readTwilioWebhook } from "@/lib/integrations/twilio";
import { normalizePhone, toE164 } from "@/lib/format";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

/**
 * POST /api/webhooks/twilio/inbound
 *
 * Someone calls the team's shared HavnLine number. If it's a restaurant in
 * the portfolio, it rings the salesperson assigned to that restaurant and
 * notes the callback on the lead. Anyone else rings the backup phone from
 * Settings → Calling (or TWILIO_SALES_FALLBACK_PHONE), or hears a short message.
 */
export async function POST(request: NextRequest) {
  const params = await readTwilioWebhook(request);
  if (!params) return new NextResponse("Invalid signature", { status: 403 });

  const response = new twilio.twiml.VoiceResponse();
  const admin = createAdminClient();
  const from = normalizePhone(params.From || "");

  let ringPhone: string | null = null;
  if (from.length === 10) {
    const { data: lead } = await admin.from("businesses").select("id, assigned_to").or(`normalized_phone.eq.${from},phone.eq.+1${from}`).not("assigned_to", "is", null).limit(1).maybeSingle();
    if (lead?.assigned_to) {
      const { data: person } = await admin.from("profiles").select("phone, is_active").eq("id", lead.assigned_to).maybeSingle();
      if (person?.is_active && toE164(person.phone)) {
        ringPhone = toE164(person.phone);
        await admin.from("activity_log").insert({ business_id: lead.id, salesperson_id: lead.assigned_to, type: "note", content: "They called the HavnLine number back. Forwarded to your phone." });
      }
    }
  }
  ringPhone = ringPhone || toE164((await getSettings()).fallbackPhone) || toE164(process.env.TWILIO_SALES_FALLBACK_PHONE);

  if (!ringPhone) {
    response.say("Thanks for calling HavnLine. We'll call you back shortly.");
    return new NextResponse(response.toString(), { headers: { "Content-Type": "text/xml" } });
  }
  response.dial({ timeout: 25 }, ringPhone);
  return new NextResponse(response.toString(), { headers: { "Content-Type": "text/xml" } });
}
