"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin, errorMessage, type Caller } from "@/lib/auth/guards";
import { getSettings, saveSetting, teamCallerNumber } from "@/lib/settings";
import { logAudit } from "@/lib/audit";
import { searchNumbers, buyNumber, listOwnedNumbers, pointNumberHere, releaseOwnedNumber, placeTestCall, getAccountHealth, type AvailableNumber, type OwnedNumber, type AccountHealth } from "@/lib/integrations/twilio";
import { formatPhone, toE164, formatCurrency } from "@/lib/format";
import type { SlowRule } from "@/lib/slowTimes";

type Result = { success: boolean; error?: string };

async function admin(): Promise<Caller | Result> {
  try {
    return await requireAdmin();
  } catch (err) {
    return { success: false, error: errorMessage(err, "Not authorized.") };
  }
}
const denied = (x: Caller | Result): x is Result => "success" in x;

function revalidateSettings() {
  revalidatePath("/admin/settings");
}

/** Area codes next to each other, offered when one runs out. */
const NEARBY: Record<string, string[]> = {
  "313": ["248", "586", "734", "947"],
  "248": ["947", "313", "586", "734"],
  "586": ["313", "248", "947", "810"],
  "734": ["313", "248", "517"],
  "947": ["248", "313", "586"],
  "810": ["586", "248", "989"],
};

// ---------------------------------------------------------------------------
// Calling number
// ---------------------------------------------------------------------------

export async function checkTwilioAction(): Promise<AccountHealth | Result> {
  const who = await admin();
  if (denied(who)) return who;
  return getAccountHealth();
}

/** Numbers for sale in an area code; if none, also the nearby codes that have some. */
export async function searchNumbersAction(areaCode: string): Promise<{ success: boolean; error?: string; numbers?: AvailableNumber[]; nearby?: { areaCode: string; numbers: AvailableNumber[] }[] }> {
  const who = await admin();
  if (denied(who)) return who;
  if (!/^[2-9]\d{2}$/.test(areaCode)) return { success: false, error: "Enter a 3-digit US area code, like 313." };
  const found = await searchNumbers(areaCode);
  if (found.error) return { success: false, error: found.error };
  if (found.numbers.length) return { success: true, numbers: found.numbers };
  const nearby: { areaCode: string; numbers: AvailableNumber[] }[] = [];
  for (const code of NEARBY[areaCode] || []) {
    const r = await searchNumbers(code, 3);
    if (r.numbers.length) nearby.push({ areaCode: code, numbers: r.numbers });
    if (nearby.length >= 3) break;
  }
  return { success: true, numbers: [], nearby };
}

/**
 * Buys a number and makes it the team's number. When there was one before,
 * the new one is saved first and only then is the old one released, so the
 * team is never left without a number. A number picked from the account
 * (not bought here) is never released, only no longer used.
 */
export async function buyTeamNumberAction(phoneNumber: string): Promise<Result & { phoneNumber?: string; warning?: string }> {
  const who = await admin();
  if (denied(who)) return who;
  if (!/^\+1[2-9]\d{9}$/.test(phoneNumber)) return { success: false, error: "That isn't a US number." };

  const before = (await getSettings()).teamNumber;
  const bought = await buyNumber(phoneNumber);
  if (bought.error || !bought.sid || !bought.phoneNumber) return { success: false, error: `${bought.error || "Couldn't buy that number."}${before ? " Your current number still works." : ""}` };

  await saveSetting("teamNumber", { phone: bought.phoneNumber, sid: bought.sid, boughtHere: true }, who.userId);
  let warning: string | undefined;
  if (before && before.sid !== bought.sid && before.boughtHere) {
    const released = await releaseOwnedNumber(before.sid);
    if (!released.ok) warning = `The new number works, but ${formatPhone(before.phone)} couldn't be released, so Twilio still bills it. Release it in the Twilio console.`;
  }
  await logAudit({ actorId: who.userId, action: "settings.number", summary: before ? `Changed the team number from ${formatPhone(before.phone)} to ${formatPhone(bought.phoneNumber)}` : `Got the team number ${formatPhone(bought.phoneNumber)}` });
  revalidateSettings();
  return { success: true, phoneNumber: bought.phoneNumber, warning };
}

export async function listAccountNumbersAction(): Promise<{ success: boolean; error?: string; numbers?: OwnedNumber[] }> {
  const who = await admin();
  if (denied(who)) return who;
  const r = await listOwnedNumbers();
  return r.error ? { success: false, error: r.error } : { success: true, numbers: r.numbers };
}

/** Uses a number already in the Twilio account as the team number. */
export async function useExistingNumberAction(sid: string): Promise<Result & { phoneNumber?: string; warning?: string }> {
  const who = await admin();
  if (denied(who)) return who;
  if (!/^PN[0-9a-f]{32}$/i.test(sid)) return { success: false, error: "Pick a number from the list." };
  const before = (await getSettings()).teamNumber;
  const pointed = await pointNumberHere(sid);
  if (pointed.error || !pointed.phoneNumber) return { success: false, error: pointed.error || "Couldn't set up that number." };
  await saveSetting("teamNumber", { phone: pointed.phoneNumber, sid, boughtHere: false }, who.userId);
  let warning: string | undefined;
  if (before && before.sid !== sid && before.boughtHere) {
    const released = await releaseOwnedNumber(before.sid);
    if (!released.ok) warning = `${formatPhone(before.phone)} couldn't be released, so Twilio still bills it. Release it in the Twilio console.`;
  }
  await logAudit({ actorId: who.userId, action: "settings.number", summary: `Set the team number to ${formatPhone(pointed.phoneNumber)} (already in the account)${before ? `, replacing ${formatPhone(before.phone)}` : ""}` });
  revalidateSettings();
  return { success: true, phoneNumber: pointed.phoneNumber, warning };
}

/** Rings a phone (yours by default) from the team number. */
export async function testCallAction(to?: string): Promise<Result> {
  const who = await admin();
  if (denied(who)) return who;
  const from = await teamCallerNumber();
  if (!from) return { success: false, error: "Set up the team number first." };
  let target = toE164(to || "");
  if (!target) {
    const { data: me } = await createAdminClient().from("profiles").select("phone").eq("id", who.userId).maybeSingle();
    target = toE164(me?.phone || "");
  }
  if (!target) return { success: false, error: "Enter the phone number to ring." };
  const r = await placeTestCall(target, from);
  return r.ok ? { success: true } : { success: false, error: r.error };
}

export async function saveCallingRulesAction(input: { contactMinSeconds: number; fallbackPhone: string; recordingNotice?: "required_states" | "always" }): Promise<Result> {
  const who = await admin();
  if (denied(who)) return who;
  const secs = Math.round(Number(input.contactMinSeconds));
  if (!Number.isFinite(secs) || secs < 5 || secs > 600) return { success: false, error: "Pick between 5 and 600 seconds." };
  const fallback = input.fallbackPhone.trim() ? toE164(input.fallbackPhone) : null;
  if (input.fallbackPhone.trim() && !fallback) return { success: false, error: "The backup phone isn't a valid US number." };
  const before = await getSettings();
  await saveSetting("contactMinSeconds", secs, who.userId);
  await saveSetting("fallbackPhone", fallback, who.userId);
  const notice = input.recordingNotice === "always" ? "always" : "required_states";
  await saveSetting("recordingNotice", notice, who.userId);
  if (before.recordingNotice !== notice) await logAudit({ actorId: who.userId, action: "settings.notice", summary: notice === "always" ? "Recording notice now plays on every call" : "Recording notice now plays only in states that require it" });
  if (before.contactMinSeconds !== secs) await logAudit({ actorId: who.userId, action: "settings.rule", summary: `Verified calls now need ${secs} seconds (was ${before.contactMinSeconds})` });
  if ((before.fallbackPhone || null) !== fallback) await logAudit({ actorId: who.userId, action: "settings.fallback", summary: fallback ? `Backup phone set to ${formatPhone(fallback)}` : "Backup phone removed" });
  revalidateSettings();
  return { success: true };
}

// ---------------------------------------------------------------------------
// Money and best times
// ---------------------------------------------------------------------------

export async function saveDefaultCommissionAction(amount: number): Promise<Result> {
  const who = await admin();
  if (denied(who)) return who;
  if (!Number.isFinite(amount) || amount < 0 || amount > 100000) return { success: false, error: "Enter an amount between $0 and $100,000." };
  const before = (await getSettings()).defaultCommission;
  await saveSetting("defaultCommission", Math.round(amount * 100) / 100, who.userId);
  await logAudit({ actorId: who.userId, action: "settings.commission", summary: `Default commission per paid month: ${formatCurrency(amount)} (was ${formatCurrency(before)})` });
  revalidateSettings();
  return { success: true };
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export async function saveSlowRulesAction(rules: SlowRule[]): Promise<Result> {
  const who = await admin();
  if (denied(who)) return who;
  if (!Array.isArray(rules) || rules.length === 0 || rules.length > 30) return { success: false, error: "Keep between 1 and 30 rules." };
  const clean: SlowRule[] = [];
  for (const r of rules) {
    const label = String(r.label || "").trim().slice(0, 60);
    if (!label) return { success: false, error: "Every rule needs a name." };
    if (!HHMM.test(r.start) || !HHMM.test(r.end) || r.start >= r.end) return { success: false, error: `${label}: the end time has to be after the start time.` };
    const days = Array.from(new Set((r.days || []).map(Number).filter((d) => d >= 0 && d <= 6))).sort();
    if (!days.length) return { success: false, error: `${label}: pick at least one day.` };
    const keywords = (r.keywords || []).map((k) => String(k).trim().toLowerCase().slice(0, 40)).filter(Boolean).slice(0, 60);
    clean.push({ label, keywords, start: r.start, end: r.end, days, reason: String(r.reason || label).trim().slice(0, 140) || label });
  }
  if (!clean.some((r) => r.keywords.length === 0)) return { success: false, error: "Keep one rule with no words, for every other type of business." };
  // The catch-all goes last so specific rules are tried first.
  clean.sort((a, b) => Number(a.keywords.length === 0) - Number(b.keywords.length === 0));
  await saveSetting("slowRules", clean, who.userId);
  await logAudit({ actorId: who.userId, action: "settings.slow", summary: `Updated the default best times to call (${clean.length} rules)` });
  revalidatePath("/", "layout");
  return { success: true };
}

export async function resetSlowRulesAction(): Promise<Result> {
  const who = await admin();
  if (denied(who)) return who;
  await saveSetting("slowRules", null as unknown as SlowRule[], who.userId);
  await logAudit({ actorId: who.userId, action: "settings.slow", summary: "Reset the default best times to call" });
  revalidatePath("/", "layout");
  return { success: true };
}

// ---------------------------------------------------------------------------
// Admins
// ---------------------------------------------------------------------------

function temporaryPassword(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let out = "";
  for (const b of randomBytes(12)) out += alphabet[b % alphabet.length];
  return out + "-7a";
}

/** Another admin, with the same powers. The temporary password is shown once. */
export async function createAdminAction(input: { fullName: string; email: string; phone?: string }): Promise<Result & { tempPassword?: string }> {
  const who = await admin();
  if (denied(who)) return who;
  const fullName = input.fullName.trim().slice(0, 120);
  const email = input.email.trim().toLowerCase();
  if (!fullName) return { success: false, error: "Enter their name." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { success: false, error: "Enter a valid email." };
  const phone = input.phone?.trim() ? toE164(input.phone) : null;
  if (input.phone?.trim() && !phone) return { success: false, error: "Enter a valid US phone number, or leave it blank." };

  const db = createAdminClient();
  const password = temporaryPassword();
  const { data: created, error } = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: fullName } });
  if (error || !created.user) return { success: false, error: /already|registered|exists/i.test(error?.message || "") ? "Someone already has an account with that email." : error?.message || "Couldn't create the account." };
  const { error: profileError } = await db.from("profiles").upsert({ id: created.user.id, email, full_name: fullName, role: "admin", phone, is_active: true });
  if (profileError) {
    await db.auth.admin.deleteUser(created.user.id);
    return { success: false, error: profileError.message };
  }
  await logAudit({ actorId: who.userId, action: "admin.create", summary: `Added admin ${fullName} (${email})` });
  revalidateSettings();
  return { success: true, tempPassword: password };
}

/** Turns an admin off or back on. You can't turn yourself off, or the last active admin. */
export async function setAdminActiveAction(adminId: string, active: boolean): Promise<Result> {
  const who = await admin();
  if (denied(who)) return who;
  if (adminId === who.userId && !active) return { success: false, error: "You can't deactivate yourself." };
  const db = createAdminClient();
  const { data: target } = await db.from("profiles").select("full_name, role").eq("id", adminId).maybeSingle();
  if (!target || target.role !== "admin") return { success: false, error: "Admin not found." };
  if (!active) {
    const { count } = await db.from("profiles").select("id", { count: "exact", head: true }).eq("role", "admin").eq("is_active", true);
    if ((count || 0) <= 1) return { success: false, error: "There has to be at least one active admin." };
  }
  const { error } = await db.from("profiles").update({ is_active: active }).eq("id", adminId);
  if (error) return { success: false, error: error.message };
  await logAudit({ actorId: who.userId, action: active ? "admin.reactivate" : "admin.deactivate", summary: `${active ? "Reactivated" : "Deactivated"} admin ${target.full_name}` });
  revalidateSettings();
  return { success: true };
}

/** A new temporary password for another admin. */
export async function resetAdminPasswordAction(adminId: string): Promise<Result & { tempPassword?: string }> {
  const who = await admin();
  if (denied(who)) return who;
  const db = createAdminClient();
  const { data: target } = await db.from("profiles").select("full_name, role").eq("id", adminId).maybeSingle();
  if (!target || target.role !== "admin") return { success: false, error: "Admin not found." };
  const password = temporaryPassword();
  const { error } = await db.auth.admin.updateUserById(adminId, { password });
  if (error) return { success: false, error: error.message };
  await logAudit({ actorId: who.userId, action: "admin.password", summary: `Reset the password for admin ${target.full_name}` });
  return { success: true, tempPassword: password };
}
