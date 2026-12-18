"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, Hourglass, Receipt, Loader2, Download, Gift, Pencil, Undo2, Trash2 } from "lucide-react";
import type { DbCommission } from "@/lib/database/types";
import { markCommissionPaidAction, editCommissionAmountAction, undoCommissionPaidAction, deleteCommissionAction, addBonusAction } from "@/app/actions/commissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { FilterChips } from "@/components/ui/page";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { formatCurrency, formatDate, officeToday } from "@/lib/format";
import { toCsv, downloadCsv } from "@/lib/csv";
import { cn } from "@/lib/utils";

type View = "pending" | "paid" | "all";
type Result = { success: boolean; error?: string };

function StatusPill({ c }: { c: DbCommission }) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[11.5px] font-medium", c.status === "paid" ? "bg-success-soft text-success" : "bg-warning-soft text-warning")}>
      {c.status === "paid" ? <CheckCircle2 className="h-3 w-3" /> : <Hourglass className="h-3 w-3" />}{c.status === "paid" ? `Paid ${formatDate(c.paid_date)}` : "Owed"}
    </span>
  );
}

export function CommissionsClient({ commissions, businessNames, salespeople, fixedSalesperson }: { commissions: DbCommission[]; businessNames: Record<string, string>; salespeople: Record<string, string>; fixedSalesperson?: string }) {
  const router = useRouter();
  const toast = useToast();
  const [, startTransition] = useTransition();
  const [view, setView] = useState<View>(commissions.some((c) => c.status === "pending") ? "pending" : "all");
  const [person, setPerson] = useState(fixedSalesperson || "all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<DbCommission | null>(null);
  const [editAmount, setEditAmount] = useState("");
  const [deleting, setDeleting] = useState<DbCommission | null>(null);
  const [bonusOpen, setBonusOpen] = useState(false);
  const [bonus, setBonus] = useState({ salespersonId: fixedSalesperson || "", amount: "", note: "" });
  const [dialogError, setDialogError] = useState<string | null>(null);

  const title = (c: DbCommission) => (c.business_id ? businessNames[c.business_id] || "—" : `Bonus${c.note ? `: ${c.note}` : ""}`);
  const forText = (c: DbCommission) => (c.commission_number === 0 ? "Bonus" : c.commission_number === 1 ? "1st paid month" : "2nd paid month");
  const shown = useMemo(() => commissions.filter((c) => (view === "all" || c.status === view) && (person === "all" || c.salesperson_id === person)), [commissions, view, person]);
  const pendingShown = shown.filter((c) => c.status === "pending");
  const selectedTotal = commissions.filter((c) => selected.has(c.id)).reduce((n, c) => n + Number(c.amount), 0);

  function run(fn: () => Promise<Result>, done: string, after?: () => void) {
    setBusy(true);
    setDialogError(null);
    startTransition(async () => {
      const r = await fn();
      setBusy(false);
      if (!r.success) {
        setDialogError(r.error || "That didn't work.");
        toast.error(r.error || "That didn't work.");
        return;
      }
      toast.success(done);
      after?.();
      router.refresh();
    });
  }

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

  function exportCsv() {
    const csv = toCsv(
      ["Business or bonus", "Salesperson", "For", "Amount", "Status", "Earned", "Paid"],
      shown.map((c) => [title(c), salespeople[c.salesperson_id] || "", forText(c), Number(c.amount).toFixed(2), c.status === "paid" ? "Paid" : "Owed", c.eligible_date, c.paid_date])
    );
    downloadCsv(`havnline-commissions-${officeToday()}.csv`, csv);
  }

  const toggle = (id: string) => setSelected((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allPendingSelected = pendingShown.length > 0 && pendingShown.every((c) => selected.has(c.id));

  /** Small icon buttons for the less common actions (a dropdown would be clipped by the scrolling table). */
  const RowMenu = ({ c }: { c: DbCommission }) => (
    <span className="inline-flex items-center">
      <button onClick={() => { setEditing(c); setEditAmount(String(Number(c.amount))); setDialogError(null); }} className="rounded-md p-1.5 text-text-faint hover:bg-paper hover:text-ink" title="Change amount" aria-label="Change amount" data-testid="edit-commission"><Pencil className="h-4 w-4" /></button>
      {c.status === "paid" && <button onClick={() => run(() => undoCommissionPaidAction(c.id), "Back to owed")} className="rounded-md p-1.5 text-text-faint hover:bg-paper hover:text-ink" title="Undo paid" aria-label="Undo paid" data-testid="undo-paid"><Undo2 className="h-4 w-4" /></button>}
      <button onClick={() => { setDeleting(c); setDialogError(null); }} className="rounded-md p-1.5 text-text-faint hover:bg-danger-soft hover:text-danger" title="Delete" aria-label="Delete" data-testid="delete-commission"><Trash2 className="h-4 w-4" /></button>
    </span>
  );

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterChips
          value={view}
          onChange={(v) => { setView(v); setSelected(new Set()); }}
          options={[
            { value: "pending", label: "Owed", count: commissions.filter((c) => c.status === "pending" && (person === "all" || c.salesperson_id === person)).length },
            { value: "paid", label: "Paid", count: commissions.filter((c) => c.status === "paid" && (person === "all" || c.salesperson_id === person)).length },
            { value: "all", label: "All", count: commissions.filter((c) => person === "all" || c.salesperson_id === person).length },
          ]}
        />
        <div className="flex flex-wrap gap-2">
          {!fixedSalesperson && (
            <select value={person} onChange={(e) => setPerson(e.target.value)} aria-label="Salesperson" className="h-9 rounded-lg border border-border bg-card px-3 text-[13px]">
              <option value="all">All salespeople</option>
              {Object.entries(salespeople).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          )}
          <Button variant="outline" size="sm" className="h-9" onClick={exportCsv} disabled={shown.length === 0} data-testid="export-commissions"><Download className="h-4 w-4" /> CSV</Button>
          <Button variant="brand" size="sm" className="h-9" onClick={() => { setBonusOpen(true); setDialogError(null); }} data-testid="add-bonus"><Gift className="h-4 w-4" /> Add bonus</Button>
        </div>
      </div>

      {selected.size > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand/20 bg-brand-50 px-4 py-2.5 text-[13px]">
          <span><span className="font-semibold text-ink">{selected.size} selected</span> · <span className="tabular">{formatCurrency(selectedTotal)}</span></span>
          <Button size="sm" variant="brand" onClick={() => markPaid(Array.from(selected))} disabled={busy}>{busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Mark {selected.size} paid</Button>
        </div>
      )}

      {commissions.length === 0 ? (
        <EmptyState className="mt-3" icon={Receipt} title="No commissions yet" description="When a customer finishes a paid month, mark it on their lead page and the commission shows up here. You can also add a bonus." />
      ) : (
        <div className="mt-3 overflow-hidden rounded-2xl border border-border bg-card shadow-card">
          {shown.length === 0 ? (
            <div className="p-10 text-center text-[13.5px] text-text-muted">Nothing here.</div>
          ) : (
            <>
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
                        {c.business_id ? <Link href={`/admin/businesses/${c.business_id}`} className="truncate text-[14px] font-semibold text-ink">{title(c)}</Link> : <span className="truncate text-[14px] font-semibold text-ink">{title(c)}</span>}
                        <span className="tabular shrink-0 text-[14px] font-semibold text-ink">{formatCurrency(Number(c.amount))}</span>
                      </div>
                      <div className="mt-0.5 text-[12.5px] text-text-muted">{salespeople[c.salesperson_id] || "—"} · {forText(c)} · {formatDate(c.eligible_date)}</div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <StatusPill c={c} />
                        <div className="flex items-center gap-1">
                          {c.status === "pending" && <Button size="sm" variant="outline" onClick={() => markPaid([c.id])} disabled={busy}>Mark paid</Button>}
                          <RowMenu c={c} />
                        </div>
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
                      {!fixedSalesperson && <th className="px-3 py-3">Salesperson</th>}
                      <th className="px-3 py-3">For</th>
                      <th className="px-3 py-3">Earned</th>
                      <th className="px-3 py-3">Status</th>
                      <th className="px-3 py-3 text-right">Amount</th>
                      <th className="px-5 py-3"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((c) => (
                      <tr key={c.id} className={cn("border-b border-border-soft last:border-0", selected.has(c.id) && "bg-brand-50")} data-testid="commission-row">
                        <td className="py-3.5 pl-5">{c.status === "pending" && <input type="checkbox" checked={selected.has(c.id)} onChange={() => toggle(c.id)} aria-label="Select" />}</td>
                        <td className="max-w-[260px] truncate px-3 py-3.5">{c.business_id ? <Link href={`/admin/businesses/${c.business_id}`} className="font-semibold text-ink hover:text-brand">{title(c)}</Link> : <span className="font-semibold text-ink">{title(c)}</span>}</td>
                        {!fixedSalesperson && <td className="px-3 py-3.5 text-text">{salespeople[c.salesperson_id] || "—"}</td>}
                        <td className="whitespace-nowrap px-3 py-3.5 text-text-muted">{forText(c)}</td>
                        <td className="whitespace-nowrap px-3 py-3.5 text-text-muted">{formatDate(c.eligible_date)}</td>
                        <td className="px-3 py-3.5"><StatusPill c={c} /></td>
                        <td className="tabular px-3 py-3.5 text-right font-semibold text-ink">{formatCurrency(Number(c.amount))}</td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-right">
                          {c.status === "pending" && <Button size="sm" variant="outline" onClick={() => markPaid([c.id])} disabled={busy}>Mark paid</Button>}
                          <RowMenu c={c} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogTitle className="font-display text-[17px] font-semibold text-ink">Change amount</DialogTitle>
          <DialogDescription className="mt-1 text-[13px] text-text-muted">{editing && `${title(editing)} · ${forText(editing)}`}</DialogDescription>
          <div className="mt-4"><Label htmlFor="c-amt">Amount ($)</Label><Input id="c-amt" type="number" min={0} step="0.01" className="mt-1.5" value={editAmount} onChange={(e) => setEditAmount(e.target.value)} /></div>
          {dialogError && <div className="mt-3 text-[12.5px] text-danger">{dialogError}</div>}
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button variant="brand" disabled={busy} onClick={() => editing && run(() => editCommissionAmountAction(editing.id, Number(editAmount)), "Amount saved", () => setEditing(null))}>Save</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent>
          <DialogTitle className="font-display text-[17px] font-semibold text-ink">Delete this {deleting?.commission_number === 0 ? "bonus" : "commission"}?</DialogTitle>
          <DialogDescription className="mt-1 text-[13px] text-text-muted">{deleting && `${title(deleting)}, ${formatCurrency(Number(deleting.amount))}, ${deleting.status === "paid" ? "already paid" : "owed"}. It disappears from the salesperson's Earnings. This can't be undone.`}</DialogDescription>
          {dialogError && <div className="mt-3 text-[12.5px] text-danger">{dialogError}</div>}
          <div className="mt-5 flex gap-2">
            <Button variant="danger" disabled={busy} onClick={() => deleting && run(() => deleteCommissionAction(deleting.id), "Deleted", () => setDeleting(null))}>Delete</Button>
            <Button variant="outline" onClick={() => setDeleting(null)}>Cancel</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={bonusOpen} onOpenChange={setBonusOpen}>
        <DialogContent>
          <DialogTitle className="font-display text-[17px] font-semibold text-ink">Add a bonus</DialogTitle>
          <DialogDescription className="mt-1 text-[13px] text-text-muted">It shows on their Earnings page as owed until you mark it paid.</DialogDescription>
          <div className="mt-4 space-y-3">
            {!fixedSalesperson && (
              <div>
                <Label htmlFor="b-person">Salesperson</Label>
                <select id="b-person" value={bonus.salespersonId} onChange={(e) => setBonus({ ...bonus, salespersonId: e.target.value })} className="mt-1.5 h-9 w-full rounded-lg border border-border bg-card px-3 text-[13.5px]">
                  <option value="">Choose…</option>
                  {Object.entries(salespeople).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
              </div>
            )}
            <div><Label htmlFor="b-amt">Amount ($)</Label><Input id="b-amt" type="number" min={1} step="0.01" className="mt-1.5" value={bonus.amount} onChange={(e) => setBonus({ ...bonus, amount: e.target.value })} /></div>
            <div><Label htmlFor="b-note">What it&apos;s for</Label><Input id="b-note" className="mt-1.5" maxLength={300} placeholder="e.g. Top caller in December" value={bonus.note} onChange={(e) => setBonus({ ...bonus, note: e.target.value })} /></div>
          </div>
          {dialogError && <div className="mt-3 text-[12.5px] text-danger">{dialogError}</div>}
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setBonusOpen(false)}>Cancel</Button>
            <Button variant="brand" disabled={busy || !bonus.salespersonId || !bonus.amount || !bonus.note.trim()} onClick={() => run(() => addBonusAction({ salespersonId: bonus.salespersonId, amount: Number(bonus.amount), note: bonus.note }), "Bonus added", () => { setBonusOpen(false); setBonus({ salespersonId: fixedSalesperson || "", amount: "", note: "" }); })} data-testid="save-bonus">Add bonus</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
