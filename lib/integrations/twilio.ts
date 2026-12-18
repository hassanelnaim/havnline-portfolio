import twilio from "twilio";

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://portfolio.havnline.com").replace(/\/$/, "");

function getClient() {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !token) return null;
  return twilio(sid, token);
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


// ---------------------------------------------------------------------------
// Settings → Calling: the team number, managed from the admin panel
// ---------------------------------------------------------------------------

export const INBOUND_WEBHOOK = () => `${SITE_URL}/api/webhooks/twilio/inbound`;

export interface AccountHealth {
  configured: boolean;
  ok: boolean;
  /** "active", "suspended", "closed", or why it couldn't be checked. */
  status: string;
  type?: string;
  name?: string;
  balance?: string;
  message: string;
}

/** Is the Twilio account behind the sales portfolio usable right now? */
export async function getAccountHealth(): Promise<AccountHealth> {
  const client = getClient();
  const sid = process.env.TWILIO_ACCOUNT_SID;
  if (!client || !sid) return { configured: false, ok: false, status: "not_configured", message: "TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN aren't set in Vercel for this project." };
  try {
    const acct = await client.api.v2010.accounts(sid).fetch();
    let balance: string | undefined;
    try {
      const b = await client.api.v2010.accounts(sid).balance.fetch();
      balance = `${Number(b.balance).toFixed(2)} ${b.currency}`;
    } catch { /* balance is a nice-to-have */ }
    const ok = acct.status === "active";
    return {
      configured: true,
      ok,
      status: acct.status,
      type: acct.type,
      name: acct.friendlyName,
      balance,
      message: ok
        ? acct.type === "Trial" ? "Active, but on a free trial: it can only call numbers you've verified in Twilio. Upgrade it before the team starts calling." : "Active."
        : `Twilio says this account is ${acct.status}. Calls can't go out until it's reactivated in the Twilio console.`,
    };
  } catch (err) {
    return { configured: true, ok: false, status: "error", message: explainTwilioError(err) };
  }
}

export interface AvailableNumber { phoneNumber: string; locality: string | null; region: string | null }

/** Local numbers for sale in an area code, that can take voice calls. */
export async function searchNumbers(areaCode: string, limit = 6): Promise<{ numbers: AvailableNumber[]; error?: string }> {
  const client = getClient();
  if (!client) return { numbers: [], error: "Twilio isn't set up for this project yet." };
  try {
    const found = await client.availablePhoneNumbers("US").local.list({ areaCode: parseInt(areaCode, 10), voiceEnabled: true, limit });
    return { numbers: found.map((n) => ({ phoneNumber: n.phoneNumber, locality: n.locality || null, region: n.region || null })) };
  } catch (err) {
    return { numbers: [], error: explainTwilioError(err) };
  }
}

/** Buys a number and points its incoming calls at the portfolio. */
export async function buyNumber(phoneNumber: string): Promise<{ sid?: string; phoneNumber?: string; error?: string }> {
  const client = getClient();
  if (!client) return { error: "Twilio isn't set up for this project yet." };
  try {
    const n = await client.incomingPhoneNumbers.create({ phoneNumber, voiceUrl: INBOUND_WEBHOOK(), voiceMethod: "POST", friendlyName: "HavnLine sales team" });
    return { sid: n.sid, phoneNumber: n.phoneNumber };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (/not available|no longer available/i.test(msg)) return { error: "Someone else just took that number. Search again." };
    return { error: explainTwilioError(err) };
  }
}

export interface OwnedNumber { sid: string; phoneNumber: string; friendlyName: string; voiceUrl: string | null; pointsHere: boolean }

/** Numbers already in the account (the main account only, not restaurant sub-accounts). */
export async function listOwnedNumbers(): Promise<{ numbers: OwnedNumber[]; error?: string }> {
  const client = getClient();
  if (!client) return { numbers: [], error: "Twilio isn't set up for this project yet." };
  try {
    const list = await client.incomingPhoneNumbers.list({ limit: 100 });
    return { numbers: list.map((n) => ({ sid: n.sid, phoneNumber: n.phoneNumber, friendlyName: n.friendlyName, voiceUrl: n.voiceUrl || null, pointsHere: (n.voiceUrl || "") === INBOUND_WEBHOOK() })) };
  } catch (err) {
    return { numbers: [], error: explainTwilioError(err) };
  }
}

/** Points an existing number's incoming calls at the portfolio. */
export async function pointNumberHere(sid: string): Promise<{ phoneNumber?: string; error?: string }> {
  const client = getClient();
  if (!client) return { error: "Twilio isn't set up for this project yet." };
  try {
    const n = await client.incomingPhoneNumbers(sid).update({ voiceUrl: INBOUND_WEBHOOK(), voiceMethod: "POST" });
    return { phoneNumber: n.phoneNumber };
  } catch (err) {
    return { error: explainTwilioError(err) };
  }
}

/** Gives a number back to Twilio so it stops being billed. */
export async function releaseOwnedNumber(sid: string): Promise<{ ok: boolean; error?: string }> {
  const client = getClient();
  if (!client) return { ok: false, error: "Twilio isn't set up for this project yet." };
  try {
    await client.incomingPhoneNumbers(sid).remove();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: explainTwilioError(err) };
  }
}

/** Rings a phone from the team number and reads a short message, to prove calling works. */
export async function placeTestCall(to: string, from: string): Promise<{ ok: boolean; error?: string }> {
  const client = getClient();
  if (!client) return { ok: false, error: "Twilio isn't set up for this project yet." };
  try {
    await client.calls.create({ to, from, twiml: "<Response><Pause length=\"1\"/><Say>This is a test call from HavnLine. Calling for your sales team is working.</Say></Response>" });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: explainTwilioError(err) };
  }
}
