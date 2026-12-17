import { createClient } from "@/lib/supabase/server";

/** Admin: every call ever placed, most recent first, with the business and salesperson names joined in for display. */
export async function getAllCallsWithDetails() {
  const supabase = createClient();
  const { data } = await supabase
    .from("calls")
    .select("*, businesses(business_name, phone), profiles(full_name)")
    .order("created_at", { ascending: false })
    .limit(200);
  return data || [];
}

/** One business's calls, newest first (a salesperson sees only their own, by row-level security). */
export async function getCallsForBusiness(businessId: string) {
  const supabase = createClient();
  const { data } = await supabase.from("calls").select("id, status, duration_seconds, created_at, transcript_status, lead_status, lead_duration_seconds, verified").eq("business_id", businessId).order("created_at", { ascending: false }).limit(20);
  return data || [];
}
