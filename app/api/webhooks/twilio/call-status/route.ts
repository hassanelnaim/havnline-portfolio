import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { readTwilioWebhook } from "@/lib/integrations/twilio";
import { isUuid } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

const FINAL = ["completed", "no-answer", "busy", "failed", "canceled"];
const KNOWN = ["queued", "initiated", "ringing", "in-progress", ...FINAL];

/**
 * POST /api/webhooks/twilio/call-status
 *
 * Tracks the salesperson's leg of a click-to-call (their own phone ringing).
 * Updates arrive out of order sometimes, so a finished call is never moved
 * back to "ringing". Counting the call on the lead happens in dial-result,
 * from the restaurant's side: if the salesperson never picks up their own
 * phone, the restaurant is never dialed and nothing is counted.
 */
export async function POST(request: NextRequest) {
  const params = await readTwilioWebhook(request);
  if (!params) return new NextResponse("Invalid signature", { status: 403 });

  const callId = request.nextUrl.searchParams.get("callId");
  const status = params.CallStatus;
  if (!isUuid(callId) || !KNOWN.includes(status)) return new NextResponse("OK");

  const admin = createAdminClient();
  const patch: Record<string, unknown> = { status };
  if (params.CallDuration) patch.duration_seconds = parseInt(params.CallDuration, 10) || 0;
  if (params.CallSid) patch.twilio_call_sid = params.CallSid;

  let query = admin.from("calls").update(patch).eq("id", callId);
  if (!FINAL.includes(status)) query = query.not("status", "in", `(${FINAL.join(",")})`);
  await query;

  if (FINAL.includes(status)) {
    await admin.from("calls").update({ logged_at: new Date().toISOString() }).eq("id", callId).is("logged_at", null);
  }

  return new NextResponse("OK");
}
