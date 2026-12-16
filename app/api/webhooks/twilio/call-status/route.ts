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
 * Tracks the salesperson's leg of a click-to-call. Updates arrive out
 * of order sometimes, so a finished call is never moved back to
 * "ringing". When a call finishes it's counted on the business once
 * (call attempts, last contacted, the activity log), the same as a
 * call logged by hand.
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
    // Count it once: only the request that sets logged_at goes on.
    const { data: claimed } = await admin
      .from("calls")
      .update({ logged_at: new Date().toISOString() })
      .eq("id", callId)
      .is("logged_at", null)
      .select("business_id, salesperson_id, duration_seconds")
      .maybeSingle();
    if (claimed) {
      const { data: business } = await admin.from("businesses").select("call_attempts").eq("id", claimed.business_id).maybeSingle();
      if (business) {
        await admin
          .from("businesses")
          .update({ call_attempts: (business.call_attempts || 0) + 1, last_contacted: new Date().toISOString() })
          .eq("id", claimed.business_id);
      }
      const secs = claimed.duration_seconds || 0;
      const what = status === "completed" ? `Called through HavnLine (${Math.floor(secs / 60)}m ${secs % 60}s)` : `Called through HavnLine: ${status.replace("-", " ")}`;
      await admin.from("activity_log").insert({ business_id: claimed.business_id, salesperson_id: claimed.salesperson_id, type: "call", content: what });
    }
  }

  return new NextResponse("OK");
}
