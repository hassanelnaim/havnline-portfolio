"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, Hourglass, Receipt, Loader2 } from "lucide-react";
import type { DbCommission } from "@/lib/database/types";
import { markCommissionPaidAction } from "@/app/actions/commissions";
import { Button } from "@/components/ui/button";
import { FilterChips } from "@/components/ui/page";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { formatCurrency, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

type View = "pending" | "paid" | "all";

export function CommissionsClient({ commissions, businessNames, salespeople }: { commissions: DbCommission[]; businessNames: Record<string, string>; salespeople: Record<string, string> }) {
  const router = useRouter();
  const toast = useToast();
  const [, startTransition] = useTransition();
  const [view, setView] = useState<View>(commissions.some((c) => c.status === "pending") ? "pending" : "all");
  const [person, setPerson] = useState("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const shown = useMemo(() => commissions.filter((c) => (view === "all" || c.status === view) && (person === "all" || c.salesperson_id === person)), [commissions, view, person]);
  const pendingShown = shown.filter((c) => c.status === "pending");
  const selectedTotal = commissions.filter((c) => selected.has(c.id)).reduce((n, c) => n + Number(c.amount), 0);

  function markPaid(ids: string[]) {
    setBusy(true);
    startTransition(async () => {
      let ok = 0;
      let failed = "";
      for (const id of ids) {
        const r = await markCommissionPaidAction(id);
        if (r.success) ok++;
        else failed = r.error || "Couldn't mark one as paid.";
      }
      setBusy(false);
      setSelected(new Set());
      if (ok) toast.success(`Marked ${ok} ${ok === 1 ? "commission" : "commissions"} paid`);
      if (failed) toast.error(failed);
      router.refresh();
    });
  }

  if (commissions.length === 0) {
    return <EmptyState icon={Receipt} title="No commissions yet" description="When a customer finishes a paid month, mark it on their lead page and the commission shows up here." />;
  }

  const toggle = (id: string) => setSelected((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allPendingSelected = pendingShown.length > 0 && pendingShown.every((c) => selected.has(c.id));

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterChips
          value={view}
          onChange={(v) => { setView(v); setSelected(new Set()); }}
          options={[
            { value: "pending", label: "Owed", count: commissions.filter((c) => c.status === "pending").length },
            { value: "paid", label: "Paid", count: commissions.filter((c) => c.status === "paid").length },
            { value: "all", label: "All", count: commissions.length },
          ]}
        />
        <select value={person} onChange={(e) => setPerson(e.target.value)} aria-label="Salesperson" className="h-9 rounded-lg border border-border bg-card px-3 text-[13px]">
          <option value="all">All salespeople</option>
          {Object.entries(salespeople).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </div>

      {selected.size > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand/20 bg-brand-50 px-4 py-2.5 text-[13px]">
          <span><span className="font-semibold text-ink">{selected.size} selected</span> · <span className="tabular">{formatCurrency(selectedTotal)}</span></span>
          <Button size="sm" variant="brand" onClick={() => markPaid(Array.from(selected))} disabled={busy}>{busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Mark {selected.size} paid</Button>
        </div>
      )}

      <div className="mt-3 overflow-hidden rounded-2xl border border-border bg-card shadow-card">
        {shown.length === 0 ? (
          <div className="p-10 text-center text-[13.5px] text-text-muted">Nothing here.</div>
        ) : (
          <>
          {/* Phones: one card per commission. */}
          <ul className="divide-y divide-border-soft md:hidden" data-testid="commission-cards">
            {pendingShown.length > 0 && (
              <li className="flex items-center gap-2 bg-paper/60 px-4 py-2.5 text-[12.5px] font-medium text-text-muted">
                <input type="checkbox" checked={allPendingSelected} onChange={() => setSelected(allPendingSelected ? new Set() : new Set(pendingShown.map((c) => c.id)))} aria-label="Select all owed" /> Select all owed
              </li>
            )}
            {shown.map((c) => (
              <li key={c.id} className={cn("flex gap-3 px-4 py-3.5", selected.has(c.id) && "bg-brand-50")}>
                <div className="w-4 pt-0.5">{c.status === "pending" && <input type="checkbox" checked={selected.has(c.id)} onChange={() => toggle(c.id)} aria-label="Select" />}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <Link href={`/admin/businesses/${c.business_id}`} className="truncate text-[14px] font-semibold text-ink">{businessNames[c.business_id] || "—"}</Link>
                    <span className="tabular shrink-0 text-[14px] font-semibold text-ink">{formatCurrency(Number(c.amount))}</span>
                  </div>
                  <div className="mt-0.5 text-[12.5px] text-text-muted">{salespeople[c.salesperson_id] || "—"} · {c.commission_number === 1 ? "1st" : "2nd"} paid month · {formatDate(c.eligible_date)}</div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium", c.status === "paid" ? "bg-success-soft text-success" : "bg-warning-soft text-warning")}>
                      {c.status === "paid" ? <CheckCircle2 className="h-3 w-3" /> : <Hourglass className="h-3 w-3" />}{c.status === "paid" ? `Paid ${formatDate(c.paid_date)}` : "Owed"}
                    </span>
                    {c.status === "pending" && <Button size="sm" variant="outline" onClick={() => markPaid([c.id])} disabled={busy}>Mark paid</Button>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-[13.5px]">
              <thead>
                <tr className="border-b border-border bg-paper/60 text-left text-[11px] font-semibold uppercase tracking-wide text-text-faint">
                  <th className="w-10 py-3 pl-5">{pendingShown.length > 0 && <input type="checkbox" checked={allPendingSelected} onChange={() => setSelected(allPendingSelected ? new Set() : new Set(pendingShown.map((c) => c.id)))} aria-label="Select all owed" />}</th>
                  <th className="px-3 py-3">Business</th>
                  <th className="px-3 py-3">Salesperson</th>
                  <th className="px-3 py-3">For</th>
                  <th className="px-3 py-3">Earned</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3 text-right">Amount</th>
                  <th className="px-5 py-3"><span className="sr-only">Action</span></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((c) => (
                  <tr key={c.id} className={cn("border-b border-border-soft last:border-0", selected.has(c.id) && "bg-brand-50")}>
                    <td className="py-3.5 pl-5">{c.status === "pending" && <input type="checkbox" checked={selected.has(c.id)} onChange={() => toggle(c.id)} aria-label="Select" />}</td>
                    <td className="px-3 py-3.5"><Link href={`/admin/businesses/${c.business_id}`} className="font-semibold text-ink hover:text-brand">{businessNames[c.business_id] || "—"}</Link></td>
                    <td className="px-3 py-3.5 text-text">{salespeople[c.salesperson_id] || "—"}</td>
                    <td className="whitespace-nowrap px-3 py-3.5 text-text-muted">{c.commission_number === 1 ? "1st paid month" : "2nd paid month"}</td>
                    <td className="whitespace-nowrap px-3 py-3.5 text-text-muted">{formatDate(c.eligible_date)}</td>
                    <td className="px-3 py-3.5">
                      <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[11.5px] font-medium", c.status === "paid" ? "bg-success-soft text-success" : "bg-warning-soft text-warning")}>
                        {c.status === "paid" ? <CheckCircle2 className="h-3 w-3" /> : <Hourglass className="h-3 w-3" />}{c.status === "paid" ? `Paid ${formatDate(c.paid_date)}` : "Owed"}
                      </span>
                    </td>
                    <td className="tabular px-3 py-3.5 text-right font-semibold text-ink">{formatCurrency(Number(c.amount))}</td>
                    <td className="px-5 py-3.5 text-right">{c.status === "pending" && <Button size="sm" variant="outline" onClick={() => markPaid([c.id])} disabled={busy}>Mark paid</Button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>
    </div>
  );
}
