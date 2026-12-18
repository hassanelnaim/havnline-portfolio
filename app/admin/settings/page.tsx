import { getSettings } from "@/lib/settings";
import { getAccountHealth } from "@/lib/integrations/twilio";
import { getAllAdmins } from "@/lib/data/profiles";
import { getCurrentProfile } from "@/lib/supabase/profile";
import { PageHeader } from "@/components/ui/page";
import { SettingsClient } from "@/components/admin/settings-client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const [settings, health, admins, me] = await Promise.all([getSettings(), getAccountHealth(), getAllAdmins(), getCurrentProfile()]);
  const envNumber = !settings.teamNumber && process.env.TWILIO_SALES_NUMBER ? process.env.TWILIO_SALES_NUMBER : null;
  return (
    <div>
      <PageHeader title="Settings" description="The team's calling number, how calls are counted, commission defaults, best times to call, and who the admins are." />
      <SettingsClient
        settings={settings}
        health={health}
        envNumber={envNumber}
        admins={admins.map((a) => ({ id: a.id, full_name: a.full_name, email: a.email, is_active: a.is_active, phone: a.phone }))}
        me={{ id: me?.id || "", phone: me?.phone || "" }}
      />
    </div>
  );
}
