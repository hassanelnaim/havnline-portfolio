import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { DbProfile } from "@/lib/database/types";

/** The signed-in user's profile, or null when signed out or deactivated. */
export async function getCurrentProfile(): Promise<DbProfile | null> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await createAdminClient().from("profiles").select("*").eq("id", user.id).maybeSingle();
  if (!data || !data.is_active) return null;
  return data as DbProfile;
}
