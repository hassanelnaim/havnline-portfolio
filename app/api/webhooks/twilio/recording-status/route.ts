import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { readTwilioWebhook, startTranscript } from "@/lib/integrations/twilio";
import { isUuid } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

/**
 * POST /api/webhooks/twilio/recording-status
 *
 * The bridged call's recording is ready: store it and start the
 * transcript. The admin's "Check transcript" button is only a fallback.
 */
export async function POST(request: NextRequest) {
  const params = await readTwilioWebhook(request);
  if (!params) return new NextResponse("Invalid signature", { status: 403 });

  const callId = request.nextUrl.searchParams.get("callId");
  if (!isUuid(callId) || !params.RecordingSid) return new NextResponse("OK");

  const admin = createAdminClient();
  const { data: call } = await admin.from("calls").update({ recording_sid: params.RecordingSid, recording_url: params.RecordingUrl || null }).eq("id", callId).select("transcript_sid").maybeSingle();
  if (!call || call.transcript_sid) return new NextResponse("OK");

  const transcript = await startTranscript(params.RecordingSid);
  if (transcript.success) {
    await admin.from("calls").update({ transcript_sid: transcript.transcriptSid, transcript_status: "processing" }).eq("id", callId);
  }
  return new NextResponse("OK");
}
