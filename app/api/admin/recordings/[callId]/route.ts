import { NextResponse } from "next/server";
import { currentCaller, isUuid } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * Plays a call recording for an admin. Twilio recordings need the account's
 * credentials, so the browser can't load them directly; this fetches the
 * MP3 with them and passes it through. Only api.twilio.com links are fetched.
 */
export async function GET(_req: Request, { params }: { params: { callId: string } }) {
  const caller = await currentCaller();
  if (!caller || caller.role !== "admin") return NextResponse.json({ error: "Only admins can play recordings." }, { status: 403 });
  if (!isUuid(params.callId)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { data: call } = await createAdminClient().from("calls").select("recording_url").eq("id", params.callId).maybeSingle();
  const url = call?.recording_url as string | undefined;
  if (!url || !/^https:\/\/api\.twilio\.com\/2010-04-01\/Accounts\/AC\w+\/Recordings\/RE\w+/.test(url)) return NextResponse.json({ error: "No recording" }, { status: 404 });

  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !token) return NextResponse.json({ error: "Twilio is not configured." }, { status: 503 });

  const upstream = await fetch(`${url.replace(/\.(mp3|wav|json)$/, "")}.mp3`, { headers: { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}` }, cache: "no-store" });
  if (!upstream.ok || !upstream.body) return NextResponse.json({ error: "Couldn't load the recording from Twilio." }, { status: 502 });

  return new Response(upstream.body, {
    headers: {
      "content-type": "audio/mpeg",
      "cache-control": "private, max-age=3600",
      ...(upstream.headers.get("content-length") ? { "content-length": upstream.headers.get("content-length")! } : {}),
    },
  });
}
