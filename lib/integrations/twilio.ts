import twilio from "twilio";

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://portfolio.havnline.com").replace(/\/$/, "");

function getClient() {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !token) return null;
  return twilio(sid, token);
}

/**
 * The one HavnLine number the whole sales team calls from. Restaurants see it
 * on caller ID, and calls back to it are routed to the right salesperson.
 * Set TWILIO_SALES_NUMBER to a number in the same Twilio account, e.g. +13135550100.
 */
export function salesCallerNumber(): string | null {
  const digits = (process.env.TWILIO_SALES_NUMBER || "").replace(/\D/g, "");
  const ten = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  return ten.length === 10 ? `+1${ten}` : null;
}

/** Twilio's own wording is technical; say what to do instead. */
export function explainTwilioError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err || "");
  if (/not active|suspended|closed/i.test(msg)) return "The HavnLine Twilio account is suspended or closed, so calls can't go out. Your admin needs to check the Twilio account.";
  if (/authenticat/i.test(msg)) return "HavnLine couldn't log in to Twilio. Your admin needs to check the Twilio settings.";
  if (/not a valid phone number|invalid.*'To'/i.test(msg)) return "That phone number isn't valid.";
  if (/unverified|trial account/i.test(msg)) return "The Twilio account is on a trial and can only call verified numbers. Your admin needs to upgrade it.";
  return "The call couldn't be started. Try again in a minute.";
}

export interface StartCallResult {
  success: boolean;
  callSid?: string;
  error?: string;
}

/**
 * Bridges a real phone call: Twilio calls the salesperson's own cell
 * first (from the shared HavnLine number); once they pick up, it dials
 * the restaurant, showing the same HavnLine number. Twilio then reports
 * whether the restaurant answered and for how long.
 */
export async function startBridgedCall(input: {
  callId: string;
  salespersonPhone: string;
  callerNumber: string;
}): Promise<StartCallResult> {
  const client = getClient();
  if (!client) return { success: false, error: "Calling isn't set up yet. Your admin needs to add the Twilio settings." };

  try {
    const call = await client.calls.create({
      to: input.salespersonPhone,
      from: input.callerNumber,
      url: `${SITE_URL}/api/webhooks/twilio/bridge?callId=${input.callId}`,
      statusCallback: `${SITE_URL}/api/webhooks/twilio/call-status?callId=${input.callId}`,
      statusCallbackEvent: ["initiated", "ringing", "answered", "completed"],
      statusCallbackMethod: "POST",
    });
    return { success: true, callSid: call.sid };
  } catch (err) {
    console.error("Twilio call failed to start:", err);
    return { success: false, error: explainTwilioError(err) };
  }
}

export interface StartTranscriptResult {
  success: boolean;
  transcriptSid?: string;
  error?: string;
}

/** Submits a completed call recording to Twilio Voice Intelligence for transcription. */
export async function startTranscript(recordingSid: string): Promise<StartTranscriptResult> {
  const client = getClient();
  const serviceSid = process.env.TWILIO_INTELLIGENCE_SERVICE_SID;
  if (!client) return { success: false, error: "Twilio is not configured." };
  if (!serviceSid) return { success: false, error: "TWILIO_INTELLIGENCE_SERVICE_SID is not set." };

  try {
    const transcript = await client.intelligence.v2.transcripts.create({
      serviceSid,
      channel: { media_properties: { source_sid: recordingSid } },
    });
    return { success: true, transcriptSid: transcript.sid };
  } catch (err) {
    console.error("Failed to start Voice Intelligence transcript:", err);
    return { success: false, error: err instanceof Error ? err.message : "Could not start transcription." };
  }
}

export interface FetchTranscriptResult {
  status: "not_started" | "processing" | "completed" | "failed";
  text?: string;
  error?: string;
}

/** Checks a transcript's status and, once complete, stitches its sentences into readable text. */
export async function fetchTranscript(transcriptSid: string): Promise<FetchTranscriptResult> {
  const client = getClient();
  if (!client) return { status: "failed", error: "Twilio is not configured." };

  try {
    const transcript = await client.intelligence.v2.transcripts(transcriptSid).fetch();

    if (transcript.status === "completed") {
      const sentences = await client.intelligence.v2.transcripts(transcriptSid).sentences.list();
      const text = sentences
        .sort((a, b) => a.sentenceIndex - b.sentenceIndex)
        .map((s) => `${s.mediaChannel === 1 ? "Salesperson" : "Lead"}: ${s.transcript}`)
        .join("\n");
      return { status: "completed", text };
    }

    if (transcript.status === "failed") {
      return { status: "failed", error: "Twilio could not transcribe this recording." };
    }

    return { status: "processing" };
  } catch (err) {
    console.error("Failed to fetch transcript:", err);
    return { status: "failed", error: err instanceof Error ? err.message : "Could not check transcript status." };
  }
}

/**
 * Checks a webhook really came from Twilio. The URL is rebuilt from
 * SITE_URL (the address the webhooks were registered with) rather than
 * trusted from the request, which behind a proxy can differ.
 */
export function validateTwilioSignature(signature: string | null, requestUrl: string, params: Record<string, string>): boolean {
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!authToken || !signature) return false;
  const u = new URL(requestUrl);
  const url = `${SITE_URL}${u.pathname}${u.search}`;
  return twilio.validateRequest(authToken, signature, url, params) || twilio.validateRequest(authToken, signature, requestUrl, params);
}

/** Reads a Twilio webhook's form body and checks its signature. Null when it isn't from Twilio. */
export async function readTwilioWebhook(request: Request): Promise<Record<string, string> | null> {
  const formData = await request.formData();
  const params: Record<string, string> = {};
  formData.forEach((value, key) => (params[key] = String(value)));
  return validateTwilioSignature(request.headers.get("x-twilio-signature"), request.url, params) ? params : null;
}
