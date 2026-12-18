import { createClient } from "@/lib/supabase/server";

/** Admin: every call ever placed, most recent first, with the business and salesperson names joined in for display. */
/** Calls with their lead and salesperson, newest first, optionally filtered. Admins see all; a salesperson only their own. */
export async function getAllCallsWithDetails(filter: { salespersonId?: string; businessId?: string; since?: string; until?: string; limit?: number } = {}) {
  const supabase = createClient();
  let q = supabase
    .from("calls")
    .select("*, businesses(business_name, phone), profiles!calls_salesperson_id_fkey(full_name)")
    .order("created_at", { ascending: false })
    .limit(Math.min(1000, filter.limit || 300));
  if (filter.salespersonId) q = q.eq("salesperson_id", filter.salespersonId);
  if (filter.businessId) q = q.eq("business_id", filter.businessId);
  if (filter.since) q = q.gte("created_at", filter.since);
  if (filter.until) q = q.lt("created_at", filter.until);
  const { data } = await q;
  return data || [];
}

/** One business's calls, newest first (a salesperson sees only their own, by row-level security). */
export async function getCallsForBusiness(businessId: string) {
  const supabase = createClient();
  const { data } = await supabase.from("calls").select("id, status, duration_seconds, created_at, transcript_status, lead_status, lead_duration_seconds, verified, auto_verified, override_reason").eq("business_id", businessId).order("created_at", { ascending: false }).limit(20);
  return data || [];
}
