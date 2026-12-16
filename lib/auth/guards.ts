import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { UserRole } from "@/lib/database/types";

/**
 * One place that answers "who is calling this server action, and may
 * they?" Every action uses these instead of its own copy. A
 * deactivated account counts as signed out everywhere, not just in
 * the menu.
 */

export interface Caller {
  userId: string;
  role: UserRole;
}

export class NotAllowedError extends Error {}

export async function currentCaller(): Promise<Caller | null> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  // Read with the service key: the check must not depend on what the
  // user's own row-level permissions let them see.
  const { data: profile } = await createAdminClient().from("profiles").select("role, is_active").eq("id", user.id).maybeSingle();
  if (!profile || !profile.is_active) return null;
  return { userId: user.id, role: profile.role as UserRole };
}

export async function requireActiveUser(): Promise<Caller> {
  const caller = await currentCaller();
  if (!caller) throw new NotAllowedError("Please log in again.");
  return caller;
}

export async function requireAdmin(): Promise<Caller> {
  const caller = await requireActiveUser();
  if (caller.role !== "admin") throw new NotAllowedError("Only admins can do this.");
  return caller;
}

export async function requireSalesperson(): Promise<Caller> {
  const caller = await requireActiveUser();
  if (caller.role !== "salesperson") throw new NotAllowedError("Only salespeople can do this.");
  return caller;
}

export function errorMessage(err: unknown, fallback = "Something went wrong."): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
