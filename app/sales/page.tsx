import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/supabase/profile";
import { TodayView } from "@/components/sales/today-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "Today" };

export default async function SalesTodayPage() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");
  return <TodayView profile={profile} />;
}
