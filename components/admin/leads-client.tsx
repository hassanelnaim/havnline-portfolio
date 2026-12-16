"use client";
import { useState, useMemo, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Papa from "papaparse";
import { Upload, Filter, Trash2, Clock } from "lucide-react";
import type { DbBusiness, DbProfile, PipelineStatus } from "@/lib/database/types";
import { PIPELINE_LABELS } from "@/lib/database/types";
import { importLeadsAction, assignLeadsAction, deleteLeadsAction, type ImportRow } from "@/app/actions/leads";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";

export type LeadRow = DbBusiness & { slowLabel: string; slowNow: boolean };

export function LeadsClient({ initialBusinesses, salespeople }: { initialBusinesses: LeadRow[]; salespeople: DbProfile[] }) {
  const router = useRouter();
  const [, startTransition] = useTransition();

  // Import
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState<string | null>(null);

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setImporting(true);
    setImportMsg(null);

    Papa.parse<ImportRow>(file, {
      header: true,
      skipEmptyLines: true,
      // "Business Name" or "business name" reads the same as business_name.
      transformHeader: (h) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""),
      complete: (results) => {
        startTransition(async () => {
          const batchLabel = `Imported ${new Date().toLocaleDateString()}`;
          const result = await importLeadsAction(results.data, batchLabel);
          setImporting(false);
          if (!result.success) {
            setImportMsg(result.error || "Import failed.");
            return;
          }
          const plural = (n: number | undefined = 0, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
          setImportMsg(`Imported ${plural(result.imported, "new lead", "new leads")}. Skipped ${plural(result.skippedDuplicates, "duplicate", "duplicates")}${result.skippedBlank ? ` and ${plural(result.skippedBlank, "row", "rows")} with no business name` : ""}.`);
          router.refresh();
        });
      },
    });
    e.target.value = "";
  }

  // Filters
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [salespersonFilter, setSalespersonFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [slowOnly, setSlowOnly] = useState(false);

  const filtered = useMemo(() => {
    return initialBusinesses.filter((b) => {
      if (statusFilter !== "all" && b.status !== statusFilter) return false;
      if (salespersonFilter === "unassigned" && b.assigned_to) return false;
      if (salespersonFilter !== "all" && salespersonFilter !== "unassigned" && b.assigned_to !== salespersonFilter) return false;
      if (slowOnly && !b.slowNow) return false;
      if (search && !b.business_name.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [initialBusinesses, statusFilter, salespersonFilter, search, slowOnly]);

  // Bulk assign
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [assignTo, setAssignTo] = useState("");

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  const allFilteredSelected = filtered.length > 0 && filtered.every((b) => selected.has(b.id));

  function toggleSelectAll() {
    if (allFilteredSelected) {
      // Deselect exactly the currently-visible/filtered rows, leaving
      // any selections outside the current filter untouched.
      setSelected((prev) => {
        const next = new Set(prev);
        filtered.forEach((b) => next.delete(b.id));
        return next;
      });
    } else {
      setSelected((prev) => {
        const next = new Set(prev);
        filtered.forEach((b) => next.add(b.id));
        return next;
      });
    }
  }

  const [assignError, setAssignError] = useState<string | null>(null);
  function handleBulkAssign() {
    if (!assignTo || selected.size === 0) return;
    setAssignError(null);
    startTransition(async () => {
      const r = await assignLeadsAction(Array.from(selected), assignTo === "__none" ? null : assignTo);
      if (!r.success) {
        setAssignError(r.error || "Couldn't assign those leads.");
        return;
      }
      setSelected(new Set());
      router.refresh();
    });
  }

  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  function handleConfirmDelete() {
    setDeleting(true);
    setDeleteError(null);
    startTransition(async () => {
      const result = await deleteLeadsAction(Array.from(selected));
      setDeleting(false);
      if (!result.success) {
        setDeleteError(result.error || "Could not delete these leads.");
        return;
      }
      setSelected(new Set());
      setConfirmingDelete(false);
      router.refresh();
    });
  }

  const salespersonName = (id: string | null) => salespeople.find((s) => s.id === id)?.full_name || "—";

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><Upload className="h-4 w-4 text-brand" /> Import leads</CardTitle><CardDescription>Upload a CSV with columns like business_name, phone, website, address, city, state, industry, contact_name, priority, source. Duplicates (by phone or name+city) are skipped automatically.</CardDescription></CardHeader>
        <CardContent>
          {importMsg && <div className="mb-3 rounded-lg border border-border bg-paper px-3.5 py-2.5 text-[12.5px] text-text-muted">{importMsg}</div>}
          <input type="file" accept=".csv" onChange={handleFileUpload} disabled={importing} className="text-[13px]" />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <Filter className="h-4 w-4 text-text-faint" />
          <Input placeholder="Search by name…" value={search} onChange={(e) => setSearch(e.target.value)} className="w-48" />
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 rounded-lg border border-border bg-card px-3 text-[13px]">
            <option value="all">All statuses</option>
            {Object.entries(PIPELINE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select value={salespersonFilter} onChange={(e) => setSalespersonFilter(e.target.value)} className="h-9 rounded-lg border border-border bg-card px-3 text-[13px]">
            <option value="all">All salespeople</option>
            <option value="unassigned">Unassigned</option>
            {salespeople.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
          </select>
          <label className="flex items-center gap-1.5 text-[12.5px] text-text-muted">
            <input type="checkbox" checked={slowOnly} onChange={(e) => setSlowOnly(e.target.checked)} data-testid="slow-only" /> Slow right now
          </label>

          {selected.size > 0 && (
            <div className="ml-auto flex items-center gap-2">
              <span className="text-[12.5px] text-text-muted">{selected.size} selected</span>
              <select value={assignTo} onChange={(e) => setAssignTo(e.target.value)} className="h-9 rounded-lg border border-border bg-card px-3 text-[13px]">
                <option value="">Assign to…</option>
                {salespeople.filter((s) => s.is_active).map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
                <option value="__none">Nobody (unassign)</option>
              </select>
              <Button size="sm" variant="brand" onClick={handleBulkAssign} disabled={!assignTo}>Assign</Button>
              <Button size="sm" variant="danger" onClick={() => setConfirmingDelete(true)}><Trash2 className="h-3.5 w-3.5" /> Delete</Button>
            </div>
          )}
          {assignError && <div className="w-full rounded-lg border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-[12.5px] text-danger">{assignError}</div>}
        </CardContent>
      </Card>

      {/* Desktop/tablet: real table. */}
      <Card className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead><input type="checkbox" checked={allFilteredSelected} onChange={toggleSelectAll} /></TableHead>
              <TableHead>Business name</TableHead>
              <TableHead>Best time to call</TableHead>
              <TableHead>Area</TableHead>
              <TableHead>Phone number</TableHead>
              <TableHead>Website</TableHead>
              <TableHead>Assigned to</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((b) => (
              <TableRow key={b.id}>
                <TableCell><input type="checkbox" checked={selected.has(b.id)} onChange={() => toggleSelect(b.id)} /></TableCell>
                <TableCell><Link href={`/admin/businesses/${b.id}`} className="font-medium text-brand hover:underline">{b.business_name}</Link></TableCell>
                <TableCell><span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px] ${b.slowNow ? "font-semibold text-success" : "text-text-muted"}`} data-testid="slow-label"><Clock className="h-3.5 w-3.5" /> {b.slowLabel}</span></TableCell>
                <TableCell>{b.city ? `${b.city}${b.state ? `, ${b.state}` : ""}` : "—"}</TableCell>
                <TableCell className="font-mono text-text-muted">
                  {b.phone ? <a href={`tel:${b.phone}`} className="text-brand hover:underline">{b.phone}</a> : "—"}
                </TableCell>
                <TableCell>{b.website || "—"}</TableCell>
                <TableCell>{salespersonName(b.assigned_to)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {filtered.length === 0 && <div className="p-8 text-center text-[13px] text-text-muted">No leads match these filters.</div>}
      </Card>

      {/* Mobile: same data and same selection state, stacked cards instead of a horizontally-scrolling table. */}
      <div className="space-y-2.5 md:hidden">
        {filtered.length > 0 && (
          <label className="flex items-center gap-2 px-1 text-[12.5px] font-medium text-text-muted">
            <input type="checkbox" checked={allFilteredSelected} onChange={toggleSelectAll} />
            Select all
          </label>
        )}
        {filtered.map((b) => (
          <Card key={b.id} className="p-4">
            <div className="flex items-start gap-3">
              <input type="checkbox" checked={selected.has(b.id)} onChange={() => toggleSelect(b.id)} className="mt-1" />
              <div className="min-w-0 flex-1">
                <Link href={`/admin/businesses/${b.id}`} className="font-medium text-brand hover:underline">{b.business_name}</Link>
                <div className="mt-0.5 text-[12px] text-text-muted">{b.city ? `${b.city}${b.state ? `, ${b.state}` : ""}` : "—"}</div>
                <div className={`mt-1 flex items-center gap-1.5 text-[12px] ${b.slowNow ? "font-semibold text-success" : "text-text-muted"}`}><Clock className="h-3 w-3" /> {b.slowLabel}</div>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border-soft pt-2 text-[12px] text-text-muted">
                  {b.phone ? <a href={`tel:${b.phone}`} className="font-mono text-brand hover:underline">{b.phone}</a> : <span className="font-mono">—</span>}
                  {b.website && <span className="truncate">{b.website}</span>}
                  <span>{salespersonName(b.assigned_to)}</span>
                </div>
              </div>
            </div>
          </Card>
        ))}
        {filtered.length === 0 && <Card className="p-8 text-center text-[13px] text-text-muted">No leads match these filters.</Card>}
      </div>

      <Dialog open={confirmingDelete} onOpenChange={(open) => !open && setConfirmingDelete(false)}>
        <DialogContent>
          <DialogTitle className="font-display text-[17px] font-semibold text-ink">Delete {selected.size} lead{selected.size === 1 ? "" : "s"}?</DialogTitle>
          <DialogDescription className="mt-2 text-[13px] text-text-muted">
            This permanently deletes the selected business{selected.size === 1 ? "" : "es"} — including all activity history and commission records tied to them. This cannot be undone.
          </DialogDescription>
          {deleteError && <div className="mt-3 rounded-lg border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-[12.5px] text-danger">{deleteError}</div>}
          <div className="mt-5 flex gap-2">
            <Button variant="danger" onClick={handleConfirmDelete} disabled={deleting}>{deleting ? "Deleting…" : "Yes, delete permanently"}</Button>
            <Button variant="outline" onClick={() => setConfirmingDelete(false)} disabled={deleting}>Cancel</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
