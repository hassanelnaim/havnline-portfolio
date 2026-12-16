"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { UserPlus, Pencil, KeyRound, Phone, PowerOff, Power, Copy, Check } from "lucide-react";
import type { DbProfile, DbRank } from "@/lib/database/types";
import {
  createSalespersonAction,
  updateSalespersonAction,
  deactivateSalespersonAction,
  reactivateSalespersonAction,
  resetSalespersonPasswordAction,
} from "@/app/actions/salespeople";
import { provisionSalespersonNumberAction } from "@/app/actions/twilio-numbers";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { RankBadge } from "@/components/progression/rank-badge";

export type SalespersonRow = DbProfile & { leadCount: number; customerCount: number; rank: DbRank | null };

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
      router.refresh();
    });
  }

  function rowAction(person: SalespersonRow, run: () => Promise<{ success: boolean; error?: string; tempPassword?: string }>) {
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
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button variant="brand" onClick={() => { setAdding(true); setCreated(null); setAddError(null); }} data-testid="add-salesperson">
          <UserPlus className="h-4 w-4" /> Add salesperson
        </Button>
      </div>

      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Salesperson</TableHead>
              <TableHead>Rank</TableHead>
              <TableHead>Leads</TableHead>
              <TableHead>Customers</TableHead>
              <TableHead>HavnLine number</TableHead>
              <TableHead>Status</TableHead>
              <TableHead></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {salespeople.map((s) => (
              <TableRow key={s.id} data-testid="salesperson-row" className={s.is_active ? "" : "opacity-60"}>
                <TableCell>
                  <div className="font-medium text-ink">{s.full_name}</div>
                  <div className="text-[12px] text-text-faint">{s.email}{s.phone ? ` · ${s.phone}` : ""}</div>
                  {rowError?.id === s.id && <div className="mt-1 text-[12px] text-danger" data-testid="row-error">{rowError.message}</div>}
                </TableCell>
                <TableCell><div className="flex items-center gap-2"><RankBadge rank={s.rank} size="sm" /><span className="text-[12.5px] text-text-muted">{s.rank?.name || "—"}</span></div></TableCell>
                <TableCell>{s.leadCount}</TableCell>
                <TableCell>{s.customerCount}</TableCell>
                <TableCell className="font-mono text-[12.5px]">
                  {s.twilio_phone_number ? (
                    s.twilio_phone_number
                  ) : (
                    <Button size="sm" variant="outline" disabled={pending || !s.is_active || !s.phone} title={s.phone ? "" : "Add their cell number first"} onClick={() => rowAction(s, () => provisionSalespersonNumberAction(s.id))}>
                      <Phone className="h-3.5 w-3.5" /> {busyId === s.id ? "Setting up…" : "Set up number"}
                    </Button>
                  )}
                </TableCell>
                <TableCell>{s.is_active ? <Badge variant="success">Active</Badge> : <Badge variant="neutral">Deactivated</Badge>}</TableCell>
                <TableCell>
                  <div className="flex flex-wrap justify-end gap-1.5">
                    <Button size="sm" variant="ghost" aria-label="Edit" onClick={() => { setEditing(s); setEditForm({ fullName: s.full_name, phone: s.phone || "" }); setEditError(null); }}><Pencil className="h-3.5 w-3.5" /></Button>
                    <Button size="sm" variant="ghost" aria-label="Reset password" disabled={pending || !s.is_active} onClick={() => rowAction(s, () => resetSalespersonPasswordAction(s.id))}><KeyRound className="h-3.5 w-3.5" /></Button>
                    {s.is_active ? (
                      <Button size="sm" variant="ghost" aria-label="Deactivate" data-testid="deactivate" disabled={pending} onClick={() => rowAction(s, () => deactivateSalespersonAction(s.id))}><PowerOff className="h-3.5 w-3.5" /></Button>
                    ) : (
                      <Button size="sm" variant="ghost" aria-label="Reactivate" data-testid="reactivate" disabled={pending} onClick={() => rowAction(s, () => reactivateSalespersonAction(s.id))}><Power className="h-3.5 w-3.5" /></Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {salespeople.length === 0 && <div className="p-8 text-center text-[13px] text-text-muted">No salespeople yet. Add your first one above.</div>}
      </Card>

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
