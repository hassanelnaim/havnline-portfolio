"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, KeyRound, PowerOff, Power, Phone, Mail, Copy, Check } from "lucide-react";
import { updateSalespersonAction, resetSalespersonPasswordAction, deactivateSalespersonAction, reactivateSalespersonAction } from "@/app/actions/salespeople";
import type { DbRank } from "@/lib/database/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { RankBadge } from "@/components/progression/rank-badge";
import { useToast } from "@/components/ui/toast";
import { formatPhone, formatCurrency, initials } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface PersonForHeader { id: string; full_name: string; email: string; phone: string | null; is_active: boolean; commission_override: number | null }

/** Top of a salesperson's admin page: who they are, and every control over their account. */
export function SalespersonHeader({ person, rank, rankAmount, defaultAmount }: { person: PersonForHeader; rank: DbRank | null; rankAmount: number | null; defaultAmount: number }) {
  const router = useRouter();
  const toast = useToast();
  const [, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ fullName: person.full_name, email: person.email, phone: person.phone ? formatPhone(person.phone) : "", custom: person.commission_override !== null, amount: person.commission_override !== null ? String(person.commission_override) : "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const effective = person.commission_override ?? rankAmount ?? defaultAmount;

  function save() {
    setBusy(true);
    setError(null);
    startTransition(async () => {
      const r = await updateSalespersonAction(person.id, { fullName: form.fullName, email: form.email, phone: form.phone, commissionOverride: form.custom ? Number(form.amount) : null });
      setBusy(false);
      if (!r.success) return setError(r.error || "Couldn't save.");
      toast.success("Saved");
      setEditing(false);
      router.refresh();
    });
  }
  function act(fn: () => Promise<{ success: boolean; error?: string; tempPassword?: string }>, done: string) {
    startTransition(async () => {
      const r = await fn();
      if (!r.success) return toast.error(r.error || "That didn't work.");
      if (r.tempPassword) setPassword(r.tempPassword);
      else toast.success(done);
      router.refresh();
    });
  }

  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-card sm:p-6" data-testid="person-header">
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[18px] font-semibold text-brand-dark">{initials(person.full_name)}</div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-[24px] font-semibold tracking-tight text-ink">{person.full_name}</h1>
            {person.is_active ? <span className="rounded-full bg-success-soft px-2.5 py-1 text-[11.5px] font-medium text-success">Active</span> : <span className="rounded-full bg-paper px-2.5 py-1 text-[11.5px] font-medium text-text-muted">Deactivated</span>}
            <span className="inline-flex items-center gap-1.5 rounded-full bg-paper py-0.5 pl-0.5 pr-2.5 text-[12px] font-medium text-text"><RankBadge rank={rank} size="sm" /> {rank?.name || "No rank"}</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-text-muted">
            <span className="inline-flex items-center gap-1.5"><Mail className="h-3.5 w-3.5 text-text-faint" /> {person.email}</span>
            <span className={cn("inline-flex items-center gap-1.5", !person.phone && "text-warning")}><Phone className="h-3.5 w-3.5" /> {person.phone ? `Calls ring ${formatPhone(person.phone)}` : "No cell number: they can't call"}</span>
            <span>{formatCurrency(effective)} per paid month{person.commission_override !== null ? " (custom)" : rankAmount !== null ? " (rank)" : " (default)"}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="outline" onClick={() => { setEditing(true); setError(null); }} data-testid="edit-person"><Pencil className="h-3.5 w-3.5" /> Edit</Button>
          <Button size="sm" variant="outline" disabled={!person.is_active} onClick={() => act(() => resetSalespersonPasswordAction(person.id), "")}><KeyRound className="h-3.5 w-3.5" /> Reset password</Button>
          {person.is_active
            ? <Button size="sm" variant="outline" className="text-danger" onClick={() => act(() => deactivateSalespersonAction(person.id), `${person.full_name} deactivated`)}><PowerOff className="h-3.5 w-3.5" /> Deactivate</Button>
            : <Button size="sm" variant="outline" className="text-success" onClick={() => act(() => reactivateSalespersonAction(person.id), `${person.full_name} reactivated`)}><Power className="h-3.5 w-3.5" /> Reactivate</Button>}
        </div>
      </div>

      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent>
          <DialogTitle className="font-display text-[17px] font-semibold text-ink">Edit {person.full_name}</DialogTitle>
          <div className="mt-4 space-y-3">
            <div><Label htmlFor="p-name">Name</Label><Input id="p-name" className="mt-1.5" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></div>
            <div><Label htmlFor="p-email">Login email</Label><Input id="p-email" type="email" className="mt-1.5" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} data-testid="person-email" /><p className="mt-1 text-[12px] text-text-faint">They log in with the new email right away. Their password stays the same.</p></div>
            <div><Label htmlFor="p-phone">Cell (the phone their calls ring)</Label><Input id="p-phone" inputMode="tel" className="mt-1.5" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            <div className="rounded-xl border border-border p-3.5">
              <label className="flex items-center gap-2 text-[13px] font-medium text-text"><input type="checkbox" checked={form.custom} onChange={(e) => setForm({ ...form, custom: e.target.checked })} data-testid="custom-commission" /> Custom commission per paid month</label>
              {form.custom ? (
                <Input type="number" min={0} step="0.01" className="mt-2 w-36" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="e.g. 200" aria-label="Custom amount" data-testid="custom-amount" />
              ) : (
                <p className="mt-1 text-[12px] text-text-faint">Uses {rankAmount !== null ? `their rank's ${formatCurrency(rankAmount)}` : `the default ${formatCurrency(defaultAmount)}`}.</p>
              )}
              <p className="mt-1.5 text-[12px] text-text-faint">Applies to new commissions only.</p>
            </div>
          </div>
          {error && <p className="mt-3 text-[12.5px] text-danger">{error}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditing(false)}>Cancel</Button>
            <Button variant="brand" onClick={save} disabled={busy} data-testid="save-person">{busy ? "Saving…" : "Save"}</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!password} onOpenChange={(o) => !o && setPassword(null)}>
        <DialogContent>
          <DialogTitle className="font-display text-[17px] font-semibold text-ink">New temporary password</DialogTitle>
          <DialogDescription className="mt-1 text-[13px] text-text-muted">Give this to {person.full_name}. It&apos;s shown only once.</DialogDescription>
          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-border bg-paper px-4 py-3 font-mono text-[15px] text-ink">
            {password}
            <button onClick={() => { navigator.clipboard?.writeText(password || ""); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="text-text-muted hover:text-ink" aria-label="Copy">{copied ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}</button>
          </div>
          <div className="mt-5 flex justify-end"><Button variant="brand" onClick={() => setPassword(null)}>Done</Button></div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
