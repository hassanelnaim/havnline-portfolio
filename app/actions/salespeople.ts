"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin, errorMessage, isUuid } from "@/lib/auth/guards";
import { toE164 } from "@/lib/format";

export interface ActionResult {
  success: boolean;
  error?: string;
  tempPassword?: string;
}

/** A temporary password nobody can guess: 12 random characters, plus a digit and a symbol for Supabase's password rules. */
function temporaryPassword(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let out = "";
  for (const b of randomBytes(12)) out += alphabet[b % alphabet.length];
  return out + "-7a";
}

async function guard(): Promise<ActionResult | null> {
  try {
    await requireAdmin();
    return null;
  } catch (err) {
    return { success: false, error: errorMessage(err, "Not authorized.") };
  }
}

/**
 * Admins create salesperson accounts directly — no public signup for
 * this internal tool. The temporary password is shown once, for the
 * admin to pass on.
 */
export async function createSalespersonAction(input: { fullName: string; email: string; phone: string }): Promise<ActionResult> {
  const denied = await guard();
  if (denied) return denied;

  const email = (input.email || "").trim().toLowerCase();
  const fullName = (input.fullName || "").trim().slice(0, 120);
  if (!fullName || !email) return { success: false, error: "Name and email are required." };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { success: false, error: "That email doesn't look right." };
  const phone = toE164(input.phone);
  if ((input.phone || "").trim() && !phone) return { success: false, error: "Enter a 10-digit US phone number (their own cell, used for click-to-call)." };

  const tempPassword = temporaryPassword();
  const admin = createAdminClient();
  const { data: authUser, error: authError } = await admin.auth.admin.createUser({ email, password: tempPassword, email_confirm: true });
  if (authError || !authUser.user) return { success: false, error: authError?.message || "Could not create account." };

  const { error: profileError } = await admin.from("profiles").insert({ id: authUser.user.id, email, full_name: fullName, role: "salesperson", phone });
  if (profileError) {
    // Don't leave a login behind with no profile.
    await admin.auth.admin.deleteUser(authUser.user.id).catch(() => {});
    return { success: false, error: profileError.message };
  }

  revalidatePath("/admin/salespeople");
  return { success: true, tempPassword };
}

async function setActive(id: string, isActive: boolean): Promise<ActionResult> {
  const denied = await guard();
  if (denied) return denied;
  if (!isUuid(id)) return { success: false, error: "Salesperson not found." };

  const admin = createAdminClient();
  const { data, error } = await admin.from("profiles").update({ is_active: isActive }).eq("id", id).eq("role", "salesperson").select("id");
  if (error) return { success: false, error: error.message };
  if (!data?.length) return { success: false, error: "Salesperson not found." };

  // A deactivated user's next page load or action is refused (lib/auth/guards.ts,
  // the layouts and the database rules all check is_active).
  revalidatePath("/admin/salespeople");
  return { success: true };
}

/** Deactivated salespeople can't log in, see leads, or start calls. Their history and commissions stay. */
export async function deactivateSalespersonAction(id: string): Promise<ActionResult> {
  return setActive(id, false);
}

export async function reactivateSalespersonAction(id: string): Promise<ActionResult> {
  return setActive(id, true);
}

/** Name and phone. Their login email isn't changed here. */
export async function updateSalespersonAction(id: string, input: { fullName: string; phone: string }): Promise<ActionResult> {
  const denied = await guard();
  if (denied) return denied;
  if (!isUuid(id)) return { success: false, error: "Salesperson not found." };

  const fullName = (input.fullName || "").trim().slice(0, 120);
  if (!fullName) return { success: false, error: "Name is required." };
  const phone = toE164(input.phone);
  if ((input.phone || "").trim() && !phone) return { success: false, error: "Enter a 10-digit US phone number." };

  const admin = createAdminClient();
  const { data, error } = await admin.from("profiles").update({ full_name: fullName, phone }).eq("id", id).eq("role", "salesperson").select("id");
  if (error) return { success: false, error: error.message };
  if (!data?.length) return { success: false, error: "Salesperson not found." };

  revalidatePath("/admin/salespeople");
  return { success: true };
}

/** A fresh temporary password on their real login, shown once. */
export async function resetSalespersonPasswordAction(id: string): Promise<ActionResult> {
  const denied = await guard();
  if (denied) return denied;
  if (!isUuid(id)) return { success: false, error: "Salesperson not found." };

  const admin = createAdminClient();
  const { data: target } = await admin.from("profiles").select("role").eq("id", id).maybeSingle();
  if (target?.role !== "salesperson") return { success: false, error: "Salesperson not found." };

  const tempPassword = temporaryPassword();
  const { error } = await admin.auth.admin.updateUserById(id, { password: tempPassword });
  if (error) return { success: false, error: error.message };
  return { success: true, tempPassword };
}
