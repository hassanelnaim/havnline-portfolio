import { redirect } from "next/navigation";
import Link from "next/link";
import { Clock } from "lucide-react";
import { getCurrentProfile } from "@/lib/supabase/profile";
import { getMyBusinesses } from "@/lib/data/businesses";
import { inCallOrder } from "@/lib/data/callOrder";
import { Card } from "@/components/ui/card";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { StatusBadge } from "@/components/leads/status-badge";
import { formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

function SlowCell({ label, now }: { label: string; now: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px] ${now ? "font-semibold text-success" : "text-text-muted"}`} data-testid="slow-label">
      <Clock className="h-3.5 w-3.5 shrink-0" /> {label}
    </span>
  );
}

export default async function SalesLeadsPage() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");

  const businesses = inCallOrder(await getMyBusinesses(profile.id));
  const slowNow = businesses.filter((b) => b.slow.slowNow && !b.closed).length;

  return (
    <div>
      <h1 className="font-display text-[24px] font-semibold text-ink">My Leads</h1>
      <p className="mt-1 text-[13.5px] text-text-muted">
        In calling order: slow right now first, then by when their slow time starts. Times are Detroit time.
        {slowNow > 0 && <span className="font-medium text-success"> {slowNow} slow right now.</span>}
      </p>

      <Card className="mt-6 hidden md:block">
        <Table>
          <TableHeader><TableRow><TableHead>Business</TableHead><TableHead>Best time to call</TableHead><TableHead>Phone</TableHead><TableHead>City</TableHead><TableHead>Next follow-up</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
          <TableBody>
            {businesses.map((b) => (
              <TableRow key={b.id} data-testid="lead-row" className={b.closed ? "opacity-60" : ""}>
                <TableCell><Link href={`/sales/businesses/${b.id}`} className="font-medium text-brand hover:underline">{b.business_name}</Link></TableCell>
                <TableCell><SlowCell label={b.slow.label} now={b.slow.slowNow && !b.closed} /></TableCell>
                <TableCell className="font-mono">
                  {b.phone ? <a href={`tel:${b.phone}`} className="text-brand hover:underline">{b.phone}</a> : "—"}
                </TableCell>
                <TableCell>{b.city || "—"}</TableCell>
                <TableCell>{formatDate(b.next_followup)}</TableCell>
                <TableCell><StatusBadge status={b.status} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {businesses.length === 0 && <div className="p-8 text-center text-[13px] text-text-muted">No leads assigned yet — check back soon.</div>}
      </Card>

      <div className="mt-6 space-y-2.5 md:hidden">
        {businesses.map((b) => (
          <Card key={b.id} className={`p-4 ${b.closed ? "opacity-60" : ""}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Link href={`/sales/businesses/${b.id}`} className="font-medium text-brand hover:underline">{b.business_name}</Link>
                <div className="mt-0.5 text-[12px] text-text-muted">{b.city || "—"}</div>
              </div>
              <StatusBadge status={b.status} />
            </div>
            <div className="mt-2"><SlowCell label={b.slow.label} now={b.slow.slowNow && !b.closed} /></div>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border-soft pt-2.5 text-[12px] text-text-muted">
              {b.phone ? <a href={`tel:${b.phone}`} className="font-mono text-brand hover:underline">{b.phone}</a> : <span className="font-mono">—</span>}
              <span>Next follow-up: {formatDate(b.next_followup)}</span>
            </div>
          </Card>
        ))}
        {businesses.length === 0 && <Card className="p-8 text-center text-[13px] text-text-muted">No leads assigned yet — check back soon.</Card>}
      </div>
    </div>
  );
}
