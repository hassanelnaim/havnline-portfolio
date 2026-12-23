import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_RULES, type SlowRule } from "@/lib/slowTimes";
import type { RecordingNoticeMode } from "@/lib/recordingNotice";

/** The team's shared calling number, as stored by Settings → Calling. */
export interface TeamNumber {
  phone: string;
  sid: string;
  /** Bought from the Calling page (so HavnLine may release it), or an existing number picked there (never released). */
  boughtHere: boolean;
}

export interface AppSettings {
  teamNumber: TeamNumber | null;
  fallbackPhone: string | null;
  contactMinSeconds: number;
  /** When restaurants hear "This call may be recorded": only in all-party-consent states, or always. */
  recordingNotice: RecordingNoticeMode;
  defaultCommission: number;
  slowRules: SlowRule[];
}

export const SETTING_DEFAULTS: AppSettings = {
  teamNumber: null,
  fallbackPhone: null,
  contactMinSeconds: 30,
  recordingNotice: "required_states",
  defaultCommission: 150,
  slowRules: DEFAULT_RULES,
};

const KEYS: Record<keyof AppSettings, string> = {
  teamNumber: "team_number",
  fallbackPhone: "fallback_phone",
  contactMinSeconds: "contact_min_seconds",
  recordingNotice: "recording_notice",
  defaultCommission: "default_commission",
  slowRules: "slow_rules",
};

/** All settings, with defaults for anything not saved yet. Read with the service key, so salespeople's pages and Twilio webhooks get them too. */
export async function getSettings(): Promise<AppSettings> {
  const { data } = await createAdminClient().from("app_settings").select("key, value");
  const byKey = new Map((data || []).map((r: { key: string; value: unknown }) => [r.key, r.value]));
  const out = { ...SETTING_DEFAULTS };
  const tn = byKey.get(KEYS.teamNumber) as TeamNumber | null | undefined;
  if (tn && typeof tn.phone === "string" && typeof tn.sid === "string") out.teamNumber = { phone: tn.phone, sid: tn.sid, boughtHere: !!tn.boughtHere };
  const fb = byKey.get(KEYS.fallbackPhone);
  if (typeof fb === "string" && fb) out.fallbackPhone = fb;
  const cs = Number(byKey.get(KEYS.contactMinSeconds));
  if (Number.isFinite(cs) && cs >= 5 && cs <= 600) out.contactMinSeconds = Math.round(cs);
  const rn = byKey.get(KEYS.recordingNotice);
  if (rn === "always" || rn === "required_states") out.recordingNotice = rn;
  const dc = Number(byKey.get(KEYS.defaultCommission));
  if (Number.isFinite(dc) && dc >= 0) out.defaultCommission = dc;
  const sr = byKey.get(KEYS.slowRules);
  if (Array.isArray(sr) && sr.length) out.slowRules = sr as SlowRule[];
  return out;
}

export async function saveSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K], actorId: string): Promise<void> {
  const admin = createAdminClient();
  if (value === null) {
    await admin.from("app_settings").delete().eq("key", KEYS[key]);
    return;
  }
  const { error } = await admin.from("app_settings").upsert({ key: KEYS[key], value, updated_at: new Date().toISOString(), updated_by: actorId }, { onConflict: "key" });
  if (error) throw new Error(error.message);
}

/**
 * The number calls go out from: the one set on the Calling page, or
 * TWILIO_SALES_NUMBER from Vercel as a backup.
 */
export async function teamCallerNumber(settings?: AppSettings): Promise<string | null> {
  const s = settings || (await getSettings());
  if (s.teamNumber?.phone) return s.teamNumber.phone;
  const digits = (process.env.TWILIO_SALES_NUMBER || "").replace(/\D/g, "");
  const ten = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  return ten.length === 10 ? `+1${ten}` : null;
}
