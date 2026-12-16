"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function signInAction(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  if (!email || !password) redirect(`/login?error=${encodeURIComponent("Enter your email and password.")}`);

  const supabase = createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error || !data.user) {
    redirect(`/login?error=${encodeURIComponent("That email and password don't match.")}`);
  }

  const { data: profile, error: profileError } = await createAdminClient().from("profiles").select("role, is_active").eq("id", data.user.id).maybeSingle();

  if (profileError || !profile) {
    await supabase.auth.signOut();
    redirect(`/login?error=${encodeURIComponent("Your login worked, but no profile was found for this account. Contact your admin.")}`);
  }
  if (!profile.is_active) {
    await supabase.auth.signOut();
    redirect(`/login?error=${encodeURIComponent("This account has been deactivated. Contact your admin.")}`);
  }

  redirect(profile.role === "admin" ? "/admin" : "/sales");
}

export async function signOutAction() {
  const supabase = createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
