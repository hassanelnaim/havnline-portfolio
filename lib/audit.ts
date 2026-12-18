import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Records an admin change for the Activity page. Never throws: a failed
 * log entry must not undo the change the admin just made.
 */
export async function logAudit(entry: { actorId: string; action: string; summary: string; businessId?: string | null; salespersonId?: string | null; details?: Record<string, unknown> }): Promise<void> {
  try {
    await createAdminClient().from("audit_log").insert({
      actor_id: entry.actorId,
      action: entry.action,
      summary: entry.summary.slice(0, 500),
      business_id: entry.businessId || null,
      salesperson_id: entry.salespersonId || null,
      details: entry.details || null,
    });
  } catch (err) {
    console.error("[audit] could not record:", entry.action, err);
  }
}
