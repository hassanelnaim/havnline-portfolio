import Link from "next/link";
import { PhoneCall, BadgeCheck, Handshake, Wallet } from "lucide-react";
import { getReport } from "@/lib/data/reports";
import { officeToday, formatMoneyShort, formatDate } from "@/lib/format";
import { PageHeader, StatTile } from "@/components/ui/page";
import { ReportDownload } from "@/components/admin/report-download";

export const dynamic = "force-dynamic";
export const metadata = { title: "Reports" };

const sel = "h-9 rounded-lg border border-border bg-card px-3 text-[13px] text-text";
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Quick ranges on the office calendar. */
function ranges(today: string): [string, string, string][] {
  const t = new Date(`${today}T12:00:00Z`);
  const day = t.getUTCDay();
  const monday = new Date(t); monday.setUTCDate(t.getUTCDate() - ((day + 6) % 7));
  const lastMonday = new Date(monday); lastMonday.setUTCDate(monday.getUTCDate() - 7);
  const lastSunday = new Date(monday); lastSunday.setUTCDate(monday.getUTCDate() - 1);
  const monthStart = `${today.slice(0, 7)}-01`;
  const prevMonthEnd = new Date(`${monthStart}T12:00:00Z`); prevMonthEnd.setUTCDate(0);
  const prevMonthStart = `${ymd(prevMonthEnd).slice(0, 7)}-01`;
  return [["Today", today, today], ["This week", ymd(monday), today], ["Last week", ymd(lastMonday), ymd(lastSunday)], ["This month", monthStart, today], ["Last month", prevMonthStart, ymd(prevMonthEnd)], ["This year", `${today.slice(0, 4)}-01-01`, today]];
}

export default async function ReportsPage({ searchParams }: { searchParams: { from?: string; to?: string } }) {
  const today = officeToday();
  const ok = (d?: string) => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);
  let from = ok(searchParams.from) ? searchParams.from! : `${today.slice(0, 7)}-01`;
  let to = ok(searchParams.to) ? searchParams.to! : today;
  if (from > to) [from, to] = [to, from];
  const { rows, totals } = await getReport(from, to);
  const shown = rows.filter((r) => r.active || r.calls || r.sales || r.earned || r.paid);

  return (
    <div>
      <PageHeader title="Reports" description={`What the team did from ${formatDate(from)} to ${formatDate(to)}.`} actions={<ReportDownload rows={shown} from={from} to={to} />} />

      <div className="mb-5 flex flex-wrap items-end gap-2.5 rounded-2xl border border-border bg-card p-3 shadow-card">
        <div className="flex flex-wrap gap-1.5">
          {ranges(today).map(([label, f, t]) => (
            <Link key={label} href={`/admin/reports?from=${f}&to=${t}`} className={`inline-flex h-8 items-center rounded-full border px-3 text-[12.5px] font-medium ${f === from && t === to ? "border-ink bg-ink text-white" : "border-border text-text-muted hover:text-ink"}`}>{label}</Link>
          ))}
        </div>
        <form method="get" className="flex flex-wrap items-end gap-2">
          <label className="text-[12px] font-medium text-text-muted">From<br /><input type="date" name="from" defaultValue={from} className={sel} /></label>
          <label className="text-[12px] font-medium text-text-muted">To<br /><input type="date" name="to" defaultValue={to} className={sel} /></label>
          <button type="submit" className="h-9 rounded-lg bg-brand px-4 text-[13px] font-medium text-white hover:bg-brand-dark">Show</button>
        </form>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile label="Calls" value={totals.calls.toLocaleString()} sub={`${totals.verified.toLocaleString()} verified`} icon={PhoneCall} />
        <StatTile label="New contacts" value={totals.contacted.toLocaleString()} sub={`${totals.demos} demos · ${totals.trials} trials`} icon={BadgeCheck} tone="success" />
        <StatTile label="Sales" value={totals.sales.toLocaleString()} sub="First payment in range" icon={Handshake} tone="achievement" />
        <StatTile label="Commission" value={formatMoneyShort(totals.earned)} sub={`${formatMoneyShort(totals.paid)} paid out`} icon={Wallet} tone="warning" />
      </div>

      <div className="mt-5 overflow-hidden rounded-2xl border border-border bg-card shadow-card" data-testid="report-table">
        {shown.length === 0 ? (
          <p className="p-10 text-center text-[13.5px] text-text-muted">No salespeople yet.</p>
        ) : (
          <>
            <ul className="divide-y divide-border-soft md:hidden">
              {shown.map((r) => (
                <li key={r.salespersonId} className="px-4 py-3.5">
                  <Link href={`/admin/salespeople/${r.salespersonId}`} className="text-[14.5px] font-semibold text-ink">{r.name}</Link>
                  <div className="mt-2 grid grid-cols-4 gap-2 text-center">
                    {[["Calls", r.calls], ["Verified", r.verified], ["Contacts", r.contacted], ["Sales", r.sales]].map(([l, v]) => (
                      <div key={l as string} className="rounded-lg bg-paper py-1.5"><div className="tabular text-[15px] font-semibold text-ink">{v}</div><div className="text-[10.5px] text-text-faint">{l}</div></div>
                    ))}
                  </div>
                  <div className="mt-2 text-[12.5px] text-text-muted">{r.demos} demos · {r.trials} trials · {formatMoneyShort(r.earned)} earned · {formatMoneyShort(r.paid)} paid</div>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-[13.5px]">
                <thead>
                  <tr className="border-b border-border bg-paper/60 text-right text-[11px] font-semibold uppercase tracking-wide text-text-faint">
                    <th className="px-5 py-3 text-left">Salesperson</th><th className="px-3 py-3">Calls</th><th className="px-3 py-3">Verified</th><th className="px-3 py-3">Contacts</th><th className="px-3 py-3">Demos</th><th className="px-3 py-3">Trials</th><th className="px-3 py-3">Sales</th><th className="px-3 py-3">Earned</th><th className="px-5 py-3">Paid</th>
                  </tr>
                </thead>
                <tbody className="tabular text-right">
                  {shown.map((r) => (
                    <tr key={r.salespersonId} className="border-b border-border-soft">
                      <td className="px-5 py-3 text-left"><Link href={`/admin/salespeople/${r.salespersonId}`} className="font-semibold text-ink hover:text-brand">{r.name}</Link>{!r.active && <span className="ml-2 text-[11.5px] text-text-faint">deactivated</span>}</td>
                      <td className="px-3 py-3">{r.calls}</td><td className="px-3 py-3">{r.verified}</td><td className="px-3 py-3">{r.contacted}</td><td className="px-3 py-3">{r.demos}</td><td className="px-3 py-3">{r.trials}</td><td className="px-3 py-3 font-semibold text-ink">{r.sales}</td><td className="px-3 py-3">{formatMoneyShort(r.earned)}</td><td className="px-5 py-3">{formatMoneyShort(r.paid)}</td>
                    </tr>
                  ))}
                  <tr className="bg-paper/60 font-semibold text-ink">
                    <td className="px-5 py-3 text-left">Total</td><td className="px-3 py-3">{totals.calls}</td><td className="px-3 py-3">{totals.verified}</td><td className="px-3 py-3">{totals.contacted}</td><td className="px-3 py-3">{totals.demos}</td><td className="px-3 py-3">{totals.trials}</td><td className="px-3 py-3">{totals.sales}</td><td className="px-3 py-3">{formatMoneyShort(totals.earned)}</td><td className="px-5 py-3">{formatMoneyShort(totals.paid)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
