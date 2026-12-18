"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { UserPlus, Pencil, KeyRound, Phone, PowerOff, Power, Copy, Check, Users } from "lucide-react";
import type { DbProfile, DbRank } from "@/lib/database/types";
import {
  createSalespersonAction,
  updateSalespersonAction,
  deactivateSalespersonAction,
  reactivateSalespersonAction,
  resetSalespersonPasswordAction,
} from "@/app/actions/salespeople";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { RankBadge } from "@/components/progression/rank-badge";
import { PageHeader } from "@/components/ui/page";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { formatPhone, initials, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

export type SalespersonRow = DbProfile & { leadCount: number; customerCount: number; rank: DbRank | null; callsWeek: number; verifiedWeek: number; soldMonth: number; lastActive: string | null };

function TempPassword({ email, password }: { email: string; password: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-4 rounded-lg border border-border bg-paper p-3.5" data-testid="temp-password">
      <div className="text-[12px] text-text-muted">Give them these details. The password is shown only once.</div>
      <div className="mt-2 font-mono text-[13px] text-ink">{email}</div>
      <div className="mt-1 flex items-center gap-2 font-mono text-[15px] font-semibold text-ink">
        <span data-testid="temp-password-value">{password}</span>
        <button
          type="button"
          className="text-text-faint hover:text-text"
          onClick={() => navigator.clipboard?.writeText(password).then(() => setCopied(true)).catch(() => {})}
          aria-label="Copy password"
        >
          {copied ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
}

export function SalespeopleClient({ salespeople }: { salespeople: SalespersonRow[] }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();

  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ fullName: "", email: "", phone: "" });
  const [addError, setAddError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);

  const [editing, setEditing] = useState<SalespersonRow | null>(null);
  const [editForm, setEditForm] = useState({ fullName: "", phone: "" });
  const [editError, setEditError] = useState<string | null>(null);

  const [reset, setReset] = useState<{ email: string; password: string } | null>(null);
  const [rowError, setRowError] = useState<{ id: string; message: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  function add() {
    setAddError(null);
    startTransition(async () => {
      const r = await createSalespersonAction(form);
      if (!r.success || !r.tempPassword) {
        setAddError(r.error || "Could not create the account.");
        return;
      }
      setCreated({ email: form.email.trim().toLowerCase(), password: r.tempPassword });
      setForm({ fullName: "", email: "", phone: "" });
      router.refresh();
    });
  }

  function saveEdit() {
    if (!editing) return;
    setEditError(null);
    startTransition(async () => {
      const r = await updateSalespersonAction(editing.id, editForm);
      if (!r.success) {
        setEditError(r.error || "Could not save.");
        return;
      }
      setEditing(null);
      toast.success("Saved");
      router.refresh();
    });
  }

  function rowAction(person: SalespersonRow, run: () => Promise<{ success: boolean; error?: string; tempPassword?: string }>, done?: string) {
    setRowError(null);
    setBusyId(person.id);
    startTransition(async () => {
      const r = await run();
      setBusyId(null);
      if (!r.success) {
        setRowError({ id: person.id, message: r.error || "That didn't work." });
        return;
      }
      if (r.tempPassword) setReset({ email: person.email, password: r.tempPassword });
      else if (done) toast.success(done);
      router.refresh();
    });
  }

  const active = salespeople.filter((s) => s.is_active).length;
  return (
    <div>
      <PageHeader
        title="Salespeople"
        description={salespeople.length ? `${active} active${salespeople.length > active ? `, ${salespeople.length - active} deactivated` : ""}. Each person calls from their own cell through the team's HavnLine number, so every call is tracked.` : "Add your sales team here."}
        actions={<Button variant="brand" onClick={() => { setAdding(true); setCreated(null); setAddError(null); }} data-testid="add-salesperson"><UserPlus className="h-4 w-4" /> Add salesperson</Button>}
      />

      {salespeople.length === 0 ? (
        <EmptyState icon={Users} title="No salespeople yet" description="Add your first salesperson. They get a temporary password to log in with." action={<Button variant="brand" onClick={() => setAdding(true)}><UserPlus className="h-4 w-4" /> Add salesperson</Button>} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {salespeople.map((s) => (
            <div key={s.id} data-testid="salesperson-row" className={cn("rounded-2xl border border-border bg-card p-5 shadow-card", !s.is_active && "opacity-60")}>
              <div className="flex flex-wrap items-start gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[14px] font-semibold text-brand-dark">{initials(s.full_name)}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/admin/salespeople/${s.id}`} className="truncate text-[15.5px] font-semibold text-ink hover:text-brand" data-testid="open-person">{s.full_name}</Link>
                    {s.is_active ? <span className="rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-medium text-success">Active</span> : <span className="rounded-full bg-paper px-2 py-0.5 text-[11px] font-medium text-text-muted">Deactivated</span>}
                  </div>
                  <div className="mt-0.5 truncate text-[12.5px] text-text-muted">{s.email}{s.phone ? ` · ${formatPhone(s.phone)}` : ""}</div>
                </div>
                <div className="flex items-center gap-1.5 rounded-full bg-paper py-1 pl-1 pr-2.5" title={s.rank?.name || "No rank"}>
                  <RankBadge rank={s.rank} size="sm" />
                  <span className="text-[12px] font-medium text-text">{s.rank?.name || "—"}</span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border-soft bg-border-soft text-center sm:grid-cols-4">
                {[["Calls (7d)", s.callsWeek], ["Verified (7d)", s.verifiedWeek], ["Leads", s.leadCount], ["Sold (month)", s.soldMonth]].map(([label, v]) => (
                  <div key={label as string} className="bg-[#FAFBFC] px-2 py-2.5">
                    <div className="tabular font-display text-[18px] font-semibold text-ink">{(v as number).toLocaleString()}</div>
                    <div className="text-[11px] text-text-faint">{label}</div>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <div className="text-[12.5px]">
                  {s.phone ? (
                    <span className="inline-flex items-center gap-1.5 text-text-muted"><Phone className="h-3.5 w-3.5 text-success" /> Calls ring <span className="font-medium text-ink">{formatPhone(s.phone)}</span></span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-warning"><Phone className="h-3.5 w-3.5" /> Add their cell number so they can call</span>
                  )}
                  {s.lastActive && <div className="mt-1 text-[11.5px] text-text-faint">Last call {timeAgo(s.lastActive)}</div>}
                </div>
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" aria-label="Edit" title="Edit" onClick={() => { setEditing(s); setEditForm({ fullName: s.full_name, phone: s.phone || "" }); setEditError(null); }}><Pencil className="h-3.5 w-3.5" /></Button>
                  <Button size="sm" variant="ghost" aria-label="Reset password" title="Reset password" disabled={pending || !s.is_active} onClick={() => rowAction(s, () => resetSalespersonPasswordAction(s.id))}><KeyRound className="h-3.5 w-3.5" /></Button>
                  {s.is_active ? (
                    <Button size="sm" variant="ghost" aria-label="Deactivate" title="Deactivate" data-testid="deactivate" disabled={pending} onClick={() => rowAction(s, () => deactivateSalespersonAction(s.id), `${s.full_name} deactivated`)}><PowerOff className="h-3.5 w-3.5 text-danger" /></Button>
                  ) : (
                    <Button size="sm" variant="ghost" aria-label="Reactivate" title="Reactivate" data-testid="reactivate" disabled={pending} onClick={() => rowAction(s, () => reactivateSalespersonAction(s.id), `${s.full_name} reactivated`)}><Power className="h-3.5 w-3.5 text-success" /></Button>
                  )}
                </div>
              </div>
              <Link href={`/admin/salespeople/${s.id}`} className="mt-3 flex items-center justify-center rounded-lg border border-border py-2 text-[12.5px] font-medium text-text hover:bg-paper">Open {s.full_name.split(" ")[0]}&apos;s page: leads, calls, commissions, their view</Link>
              {rowError?.id === s.id && <div className="mt-2 text-[12.5px] text-danger" data-testid="row-error">{rowError.message}</div>}
            </div>
          ))}
        </div>
      )}

      <Dialog open={adding} onOpenChange={(open) => !open && setAdding(false)}>
        <DialogContent>
          <DialogTitle className="font-display text-[17px] font-semibold text-ink">Add a salesperson</DialogTitle>
          <DialogDescription className="mt-1 text-[13px] text-text-muted">They log in with this email and a temporary password.</DialogDescription>
          {created ? (
            <>
              <TempPassword email={created.email} password={created.password} />
              <div className="mt-4 flex gap-2">
                <Button variant="outline" onClick={() => setCreated(null)}>Add another</Button>
                <Button variant="brand" onClick={() => setAdding(false)}>Done</Button>
              </div>
            </>
          ) : (
            <div className="mt-4 space-y-3">
              <div><Label htmlFor="sp-name">Full name</Label><Input id="sp-name" className="mt-1.5" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></div>
              <div><Label htmlFor="sp-email">Email</Label><Input id="sp-email" type="email" className="mt-1.5" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
              <div><Label htmlFor="sp-phone">Cell phone (for click-to-call)</Label><Input id="sp-phone" type="tel" className="mt-1.5" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="(248) 555-0100" /></div>
              {addError && <div className="rounded-lg border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-[12.5px] text-danger">{addError}</div>}
              <Button variant="brand" className="w-full" onClick={add} disabled={pending || !form.fullName.trim() || !form.email.trim()} data-testid="create-salesperson">
                {pending ? "Creating…" : "Create account"}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogTitle className="font-display text-[17px] font-semibold text-ink">Edit {editing?.full_name}</DialogTitle>
          <div className="mt-4 space-y-3">
            <div><Label htmlFor="ed-name">Full name</Label><Input id="ed-name" className="mt-1.5" value={editForm.fullName} onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })} /></div>
            <div><Label htmlFor="ed-phone">Cell phone</Label><Input id="ed-phone" type="tel" className="mt-1.5" value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} /></div>
            {editError && <div className="rounded-lg border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-[12.5px] text-danger">{editError}</div>}
            <Button variant="brand" className="w-full" onClick={saveEdit} disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!reset} onOpenChange={(open) => !open && setReset(null)}>
        <DialogContent>
          <DialogTitle className="font-display text-[17px] font-semibold text-ink">New temporary password</DialogTitle>
          {reset && <TempPassword email={reset.email} password={reset.password} />}
          <Button variant="brand" className="mt-4" onClick={() => setReset(null)}>Done</Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
