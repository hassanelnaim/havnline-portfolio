"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Pencil, Trash2, History } from "lucide-react";
import type { DbBusiness } from "@/lib/database/types";
import { updateLeadDetailsAction, deleteLeadsAction, type LeadDetailsInput } from "@/app/actions/leads";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { formatPhone } from "@/lib/format";

/** The lead form used to add a lead by hand and to edit one. */
export function LeadFields({ value, onChange }: { value: LeadDetailsInput; onChange: (v: LeadDetailsInput) => void }) {
  const f = (k: keyof LeadDetailsInput) => ({ value: (value[k] as string) || "", onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange({ ...value, [k]: e.target.value }) });
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2"><Label htmlFor="l-name">Business name</Label><Input id="l-name" className="mt-1.5" {...f("business_name")} data-testid="lead-name" /></div>
      <div><Label htmlFor="l-phone">Phone</Label><Input id="l-phone" inputMode="tel" className="mt-1.5" {...f("phone")} data-testid="lead-phone" /></div>
      <div><Label htmlFor="l-web">Website</Label><Input id="l-web" className="mt-1.5" {...f("website")} /></div>
      <div className="sm:col-span-2"><Label htmlFor="l-addr">Street address</Label><Input id="l-addr" className="mt-1.5" {...f("address")} /></div>
      <div><Label htmlFor="l-city">City</Label><Input id="l-city" className="mt-1.5" {...f("city")} /></div>
      <div><Label htmlFor="l-state">State</Label><Input id="l-state" className="mt-1.5" maxLength={2} placeholder="MI" {...f("state")} /></div>
      <div><Label htmlFor="l-type">Type</Label><Input id="l-type" className="mt-1.5" placeholder="Restaurant - Pizza" {...f("industry")} /></div>
      <div><Label htmlFor="l-contact">Contact name</Label><Input id="l-contact" className="mt-1.5" {...f("contact_name")} /></div>
      <div>
        <Label htmlFor="l-pri">Priority</Label>
        <select id="l-pri" value={value.priority || "normal"} onChange={(e) => onChange({ ...value, priority: e.target.value })} className="mt-1.5 h-9 w-full rounded-lg border border-border bg-card px-3 text-[13.5px]">
          <option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option>
        </select>
      </div>
      <div><Label htmlFor="l-src">Source</Label><Input id="l-src" className="mt-1.5" placeholder="Google Maps" {...f("source")} /></div>
      <div className="sm:col-span-2"><Label htmlFor="l-notes">Notes</Label><Textarea id="l-notes" rows={3} className="mt-1.5" {...f("notes")} /></div>
    </div>
  );
}

export function LeadAdminTools({ business }: { business: DbBusiness }) {
  const router = useRouter();
  const toast = useToast();
  const [, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const initial: LeadDetailsInput = {
    business_name: business.business_name, phone: business.phone ? formatPhone(business.phone) : "", website: business.website || "", address: business.address || "",
    city: business.city || "", state: business.state || "", industry: business.industry || "", contact_name: business.contact_name || "", priority: business.priority, source: business.source || "", notes: business.notes || "",
  };
  const [form, setForm] = useState(initial);

  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" onClick={() => { setForm(initial); setError(null); setEditing(true); }} data-testid="edit-lead"><Pencil className="h-3.5 w-3.5" /> Edit details</Button>
      <Link href={`/admin/activity?lead=${business.id}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-[12.5px] font-medium text-text hover:bg-paper"><History className="h-3.5 w-3.5" /> Full history</Link>
      <Button size="sm" variant="outline" className="text-danger" onClick={() => { setError(null); setDeleting(true); }} data-testid="delete-lead"><Trash2 className="h-3.5 w-3.5" /> Delete lead</Button>

      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent className="max-w-xl">
          <DialogTitle className="font-display text-[17px] font-semibold text-ink">Edit lead</DialogTitle>
          <div className="mt-4"><LeadFields value={form} onChange={setForm} /></div>
          {error && <p className="mt-3 text-[12.5px] text-danger">{error}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditing(false)}>Cancel</Button>
            <Button variant="brand" disabled={busy} data-testid="save-lead" onClick={() => { setBusy(true); setError(null); startTransition(async () => { const r = await updateLeadDetailsAction(business.id, form); setBusy(false); if (!r.success) return setError(r.error || "Couldn't save."); toast.success("Lead saved"); setEditing(false); router.refresh(); }); }}>{busy ? "Saving…" : "Save"}</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={deleting} onOpenChange={setDeleting}>
        <DialogContent>
          <DialogTitle className="font-display text-[17px] font-semibold text-ink">Delete {business.business_name}?</DialogTitle>
          <DialogDescription className="mt-2 text-[13px] text-text-muted">This permanently deletes the lead, its activity and its calls. A lead with commissions can&apos;t be deleted. This can&apos;t be undone.</DialogDescription>
          {error && <p className="mt-3 text-[12.5px] text-danger">{error}</p>}
          <div className="mt-5 flex gap-2">
            <Button variant="danger" disabled={busy} data-testid="confirm-delete-lead" onClick={() => { setBusy(true); setError(null); startTransition(async () => { const r = await deleteLeadsAction([business.id]); setBusy(false); if (!r.success) return setError(r.error || "Couldn't delete."); toast.success("Lead deleted"); router.push("/admin/leads"); }); }}>Delete permanently</Button>
            <Button variant="outline" onClick={() => setDeleting(false)}>Cancel</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
