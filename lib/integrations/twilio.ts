import twilio from "twilio";

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://portfolio.havnline.com").replace(/\/$/, "");

function getClient() {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !token) return null;
  return twilio(sid, token);
}

/** Pulls a US area code out of a phone number, defaulting to Michigan's 248 if the number is unparsable (better a Michigan fallback than a crash). */
function extractAreaCode(phone: string | null): string {
  const digits = (phone || "").replace(/\D/g, "");
  const tenDigit = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (tenDigit.length === 10) return tenDigit.slice(0, 3);
  return "248";
}

export interface ProvisionNumberResult {
  success: boolean;
  phoneNumber?: string;
  phoneSid?: string;
  error?: string;
}

/**
 * Buys a real Twilio number for a salesperson, matched to their own
 * area code so it looks local to the prospects near them — never a
 * fake/display-only number. Falls back to any available US number if
 * their exact area code has none available right now.
 */
export async function provisionNumberForSalesperson(salespersonPhone: string | null): Promise<ProvisionNumberResult> {
  const client = getClient();
  if (!client) return { success: false, error: "Twilio is not configured (missing TWILIO_ACCOUNT_SID/TWILIO_AUTH_TOKEN)." };

  const areaCode = extractAreaCode(salespersonPhone);

  try {
    let available = await client.availablePhoneNumbers("US").local.list({ areaCode: Number(areaCode), voiceEnabled: true, limit: 1 });

    if (available.length === 0) {
      // No numbers in that exact area code right now — better to get
      // them a working number in a nearby-ish area than none at all.
      available = await client.availablePhoneNumbers("US").local.list({ voiceEnabled: true, limit: 1 });
    }

    if (available.length === 0) {
      return { success: false, error: "No Twilio numbers are currently available to purchase." };
    }

    const purchased = await client.incomingPhoneNumbers.create({
      phoneNumber: available[0].phoneNumber,
      friendlyName: "HavnLine Sales Portfolio salesperson line",
      // A lead who calls this number back reaches the salesperson.
      voiceUrl: `${SITE_URL}/api/webhooks/twilio/inbound`,
      voiceMethod: "POST",
    });

    return { success: true, phoneNumber: purchased.phoneNumber, phoneSid: purchased.sid };
  } catch (err) {
    console.error("Twilio number provisioning failed:", err);
    return { success: false, error: err instanceof Error ? err.message : "Could not provision a number." };
  }
}

export interface StartCallResult {
  success: boolean;
  callSid?: string;
  error?: string;
}

/**
 * Bridges a real phone call: Twilio calls the salesperson's own cell
 * first; once they pick up, it dials the lead's number showing the
 * salesperson's assigned Twilio number as caller ID. Records the whole
 * bridged conversation for the transcript pipeline.
 */
export async function startBridgedCall(input: {
  callId: string;
  salespersonPhone: string;
  salespersonTwilioNumber: string;
  leadPhone: string;
}): Promise<StartCallResult> {
  const client = getClient();
  if (!client) return { success: false, error: "Twilio is not configured." };

  try {
    const call = await client.calls.create({
      to: input.salespersonPhone,
      from: input.salespersonTwilioNumber,
      url: `${SITE_URL}/api/webhooks/twilio/bridge?callId=${input.callId}&leadPhone=${encodeURIComponent(input.leadPhone)}&callerId=${encodeURIComponent(input.salespersonTwilioNumber)}`,
      statusCallback: `${SITE_URL}/api/webhooks/twilio/call-status?callId=${input.callId}`,
      statusCallbackEvent: ["initiated", "ringing", "answered", "completed"],
      statusCallbackMethod: "POST",
    });
    return { success: true, callSid: call.sid };
  } catch (err) {
    console.error("Twilio call failed to start:", err);
    return { success: false, error: err instanceof Error ? err.message : "Could not start the call." };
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
