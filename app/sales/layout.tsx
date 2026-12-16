import { redirect } from "next/navigation";
import { Sun, Users, Trophy, Wallet } from "lucide-react";
import { getCurrentProfile } from "@/lib/supabase/profile";
import { DashboardShell, type NavGroup } from "@/components/layout/shell";

export const dynamic = "force-dynamic";

const GROUPS: NavGroup[] = [
  {
    label: "Selling",
    items: [
      { href: "/sales", label: "Today", icon: <Sun className="h-4 w-4" /> },
      { href: "/sales/leads", label: "My Leads", icon: <Users className="h-4 w-4" /> },
    ],
  },
  {
    label: "You",
    items: [
      { href: "/sales/progression", label: "Progression", icon: <Trophy className="h-4 w-4" /> },
      { href: "/sales/earnings", label: "Earnings", icon: <Wallet className="h-4 w-4" /> },
    ],
  },
];

export default async function SalesLayout({ children }: { children: React.ReactNode }) {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");
  if (profile.role !== "salesperson") redirect("/admin");

  return <DashboardShell groups={GROUPS} roleLabel="Sales portfolio" userName={profile.full_name} userDetail="Salesperson">{children}</DashboardShell>;
}
