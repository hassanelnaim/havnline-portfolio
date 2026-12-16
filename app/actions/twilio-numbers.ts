"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin, errorMessage, isUuid } from "@/lib/auth/guards";
import { provisionNumberForSalesperson } from "@/lib/integrations/twilio";
import type { ActionResult } from "./salespeople";

/**
 * Buys a Twilio number for this salesperson in their own area code, so
 * prospects see a local number. Each number costs money every month,
 * so a salesperson who already has one isn't given a second: release
 * the old one in Twilio and clear it here first if it needs replacing.
 */
export async function provisionSalespersonNumberAction(salespersonId: string): Promise<ActionResult> {
  try {
    await requireAdmin();
  } catch (err) {
    return { success: false, error: errorMessage(err, "Not authorized.") };
  }
  if (!isUuid(salespersonId)) return { success: false, error: "Salesperson not found." };

  const admin = createAdminClient();
  const { data: profile } = await admin.from("profiles").select("phone, role, is_active, twilio_phone_number").eq("id", salespersonId).maybeSingle();
  if (!profile || profile.role !== "salesperson") return { success: false, error: "Salesperson not found." };
  if (!profile.is_active) return { success: false, error: "Reactivate this salesperson first." };
  if (profile.twilio_phone_number) return { success: false, error: `They already have ${profile.twilio_phone_number}.` };

  const result = await provisionNumberForSalesperson(profile.phone);
  if (!result.success) return { success: false, error: result.error };

  const { error } = await admin.from("profiles").update({ twilio_phone_number: result.phoneNumber, twilio_phone_sid: result.phoneSid }).eq("id", salespersonId).is("twilio_phone_number", null);
  if (error) return { success: false, error: error.message };

  revalidatePath("/admin/salespeople");
  return { success: true };
}
