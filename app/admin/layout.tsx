import { redirect } from "next/navigation";
import { LayoutGrid, Users, UserCog, Wallet, Trophy, Phone, History, BarChart3, Settings } from "lucide-react";
import { getCurrentProfile } from "@/lib/supabase/profile";
import { DashboardShell, type NavGroup } from "@/components/layout/shell";

export const dynamic = "force-dynamic";

const GROUPS: NavGroup[] = [
  {
    label: "Sales",
    items: [
      { href: "/admin", label: "Overview", icon: <LayoutGrid className="h-4 w-4" /> },
      { href: "/admin/leads", label: "Leads", icon: <Users className="h-4 w-4" /> },
      { href: "/admin/calls", label: "Calls", icon: <Phone className="h-4 w-4" /> },
    ],
  },
  {
    label: "Team",
    items: [
      { href: "/admin/salespeople", label: "Salespeople", icon: <UserCog className="h-4 w-4" /> },
      { href: "/admin/commissions", label: "Commissions", icon: <Wallet className="h-4 w-4" /> },
      { href: "/admin/progression", label: "Progression", icon: <Trophy className="h-4 w-4" /> },
    ],
  },
  {
    label: "Admin",
    items: [
      { href: "/admin/activity", label: "Activity", icon: <History className="h-4 w-4" /> },
      { href: "/admin/reports", label: "Reports", icon: <BarChart3 className="h-4 w-4" /> },
      { href: "/admin/settings", label: "Settings", icon: <Settings className="h-4 w-4" /> },
    ],
  },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");
  if (profile.role !== "admin") redirect("/sales");

  return <DashboardShell groups={GROUPS} roleLabel="Sales admin" userName={profile.full_name} userDetail="Admin">{children}</DashboardShell>;
}
