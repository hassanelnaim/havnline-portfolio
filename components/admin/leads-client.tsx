"use client";
import { useState, useMemo, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Papa from "papaparse";
import { Upload, Trash2, Clock, Search, FileSpreadsheet, X, ChevronLeft, ChevronRight, Users, Loader2, CheckCircle2, Plus, Download } from "lucide-react";
import type { DbBusiness, DbProfile } from "@/lib/database/types";
import { PIPELINE_LABELS } from "@/lib/database/types";
import { importLeadsAction, assignLeadsAction, deleteLeadsAction, createLeadAction, type ImportRow, type LeadDetailsInput } from "@/app/actions/leads";
import { LeadFields } from "@/components/admin/lead-admin-tools";
import { toCsv, downloadCsv } from "@/lib/csv";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { StatusBadge } from "@/components/leads/status-badge";
import { formatPhone, displayUrl, hrefUrl, formatDate, officeToday } from "@/lib/format";
import { cn } from "@/lib/utils";

export type LeadRow = DbBusiness & { slowLabel: string; slowNow: boolean };

const PAGE = 50;
const COLUMNS: [string, string][] = [
  ["business_name", "Required. The restaurant's name."],
  ["phone", "Used to catch duplicates."],
  ["website, address, city, state", "State sets the time zone."],
  ["industry", "e.g. Restaurant - Pizza. Picks the default best time."],
  ["slow_start, slow_end, slow_days", "Best time to call, e.g. 14:30, 16:30, Mon-Thu."],
  ["contact_name, priority, source, notes", "Optional."],
];
const selectCls = "h-9 rounded-lg border border-border bg-card px-3 text-[13px] text-text focus:outline-none focus:ring-2 focus:ring-brand/30";

export function LeadsClient({ initialBusinesses, salespeople }: { initialBusinesses: LeadRow[]; salespeople: DbProfile[] }) {
  const router = useRouter();
  const toast = useToast();
  const [, startTransition] = useTransition();

  // ---------- Import ----------
  const [importOpen, setImportOpen] = useState(false);
  const [parsed, setParsed] = useState<{ name: string; rows: ImportRow[] } | null>(null);
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState<{ ok: boolean; text: string } | null>(null);

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportMsg(null);
    Papa.parse<ImportRow>(file, {
      header: true,
      skipEmptyLines: true,
      // "Business Name" or "business name" reads the same as business_name.
      transformHeader: (h) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""),
      complete: (results) => setParsed({ name: file.name, rows: results.data }),
    });
    e.target.value = "";
  }

  function runImport() {
    if (!parsed) return;
    setImporting(true);
    startTransition(async () => {
      const result = await importLeadsAction(parsed.rows, `${parsed.name.replace(/\.csv$/i, "")} · ${new Date().toLocaleDateString("en-US")}`);
      setImporting(false);
      if (!result.success) {
        setImportMsg({ ok: false, text: result.error || "Import failed." });
        return;
      }
      const plural = (n: number | undefined = 0, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
      const text = `Imported ${plural(result.imported, "new lead", "new leads")}. Skipped ${plural(result.skippedDuplicates, "duplicate", "duplicates")}${result.skippedBlank ? ` and ${plural(result.skippedBlank, "row", "rows")} with no business name` : ""}.`;
      setImportMsg({ ok: true, text });
      setParsed(null);
      toast.success(`Imported ${plural(result.imported, "lead", "leads")}`);
      router.refresh();
    });
  }

  // ---------- Filters ----------
  const [statusFilter, setStatusFilter] = useState("all");
  const [salespersonFilter, setSalespersonFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [slowOnly, setSlowOnly] = useState(false);
  const [page, setPage] = useState(0);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const digits = needle.replace(/\D/g, "");
    return initialBusinesses.filter((b) => {
      if (statusFilter !== "all" && b.status !== statusFilter) return false;
      if (salespersonFilter === "unassigned" && b.assigned_to) return false;
      if (salespersonFilter !== "all" && salespersonFilter !== "unassigned" && b.assigned_to !== salespersonFilter) return false;
      if (slowOnly && !b.slowNow) return false;
      if (needle && !(b.business_name.toLowerCase().includes(needle) || (b.city || "").toLowerCase().includes(needle) || (digits.length >= 3 && (b.normalized_phone || "").includes(digits)))) return false;
      return true;
    });
  }, [initialBusinesses, statusFilter, salespersonFilter, search, slowOnly]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const safePage = Math.min(page, pages - 1);
  const visible = filtered.slice(safePage * PAGE, safePage * PAGE + PAGE);
  const setFilter = <T,>(fn: (v: T) => void) => (v: T) => { fn(v); setPage(0); };
  const filtersOn = statusFilter !== "all" || salespersonFilter !== "all" || slowOnly || !!search;

  // ---------- Selection ----------
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [assignTo, setAssignTo] = useState("");
  const toggle = (id: string) => setSelected((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allVisibleSelected = visible.length > 0 && visible.every((b) => selected.has(b.id));
  const toggleVisible = () => setSelected((prev) => { const n = new Set(prev); visible.forEach((b) => (allVisibleSelected ? n.delete(b.id) : n.add(b.id))); return n; });
  const selectAllFiltered = () => setSelected(new Set(filtered.map((b) => b.id)));

  const [assignError, setAssignError] = useState<string | null>(null);
  function handleBulkAssign() {
    if (!assignTo || selected.size === 0) return;
    setAssignError(null);
    const n = selected.size;
    startTransition(async () => {
      const r = await assignLeadsAction(Array.from(selected), assignTo === "__none" ? null : assignTo);
      if (!r.success) {
        setAssignError(r.error || "Couldn't assign those leads.");
        return;
      }
      toast.success(assignTo === "__none" ? `Unassigned ${n} ${n === 1 ? "lead" : "leads"}` : `Assigned ${n} ${n === 1 ? "lead" : "leads"} to ${salespeople.find((s) => s.id === assignTo)?.full_name}`);
      setSelected(new Set());
      setAssignTo("");
      router.refresh();
    });
  }

  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  function handleConfirmDelete() {
    setDeleting(true);
    setDeleteError(null);
    const n = selected.size;
    startTransition(async () => {
      const result = await deleteLeadsAction(Array.from(selected));
      setDeleting(false);
      if (!result.success) {
        setDeleteError(result.error || "Could not delete these leads.");
        return;
      }
      toast.success(`Deleted ${n} ${n === 1 ? "lead" : "leads"}`);
      setSelected(new Set());
      setConfirmingDelete(false);
      router.refresh();
    });
  }

  const salespersonName = (id: string | null) => salespeople.find((s) => s.id === id)?.full_name;

  // ---------- Add one lead ----------
  const blankLead: LeadDetailsInput = { business_name: "", phone: "", website: "", address: "", city: "", state: "MI", industry: "Restaurant", contact_name: "", priority: "normal", source: "", notes: "" };
  const [adding, setAdding] = useState(false);
  const [newLead, setNewLead] = useState<LeadDetailsInput>(blankLead);
  const [newAssign, setNewAssign] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [addBusy, setAddBusy] = useState(false);
  function addLead() {
    setAddBusy(true);
    setAddError(null);
    startTransition(async () => {
      const r = await createLeadAction({ ...newLead, assignTo: newAssign || null });
      setAddBusy(false);
      if (!r.success || !r.id) return setAddError(r.error || "Couldn't add the lead.");
      toast.success(`${newLead.business_name} added`);
      setAdding(false);
      setNewLead(blankLead);
      setNewAssign("");
      router.push(`/admin/businesses/${r.id}`);
    });
  }

  function exportCsv() {
    downloadCsv(`havnline-leads-${officeToday()}.csv`, toCsv(
      ["business_name", "phone", "website", "address", "city", "state", "industry", "status", "salesperson", "best_time_now", "slow_start", "slow_end", "slow_days", "call_attempts", "last_contacted", "next_followup", "priority", "source", "contact_name"],
      filtered.map((b) => [b.business_name, formatPhone(b.phone), b.website, b.address, b.city, b.state, b.industry, PIPELINE_LABELS[b.status], salespersonName(b.assigned_to) || "", b.slowLabel, b.slow_start?.slice(0, 5), b.slow_end?.slice(0, 5), (b.slow_days || []).map((d) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d]).join(","), b.call_attempts, b.last_contacted ? formatDate(b.last_contacted) : "", b.next_followup || "", b.priority, b.source, b.contact_name])
    ));
  }

  return (
    <div>
      {importMsg && (
        <div className={cn("mb-4 flex items-start gap-2 rounded-xl border px-4 py-3 text-[13px]", importMsg.ok ? "border-success/20 bg-success-soft text-success" : "border-danger/20 bg-danger-soft text-danger")} data-testid="import-result">
          {importMsg.ok && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
          <span className="flex-1">{importMsg.text}</span>
          <button onClick={() => setImportMsg(null)} aria-label="Dismiss"><X className="h-4 w-4" /></button>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-border bg-card p-3 shadow-card">
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-faint" />
          <input value={search} onChange={(e) => setFilter(setSearch)(e.target.value)} placeholder="Search name, city or phone" aria-label="Search leads" className="h-9 w-full rounded-lg border border-border bg-card pl-9 pr-3 text-[13.5px] placeholder:text-text-faint focus:outline-none focus:ring-2 focus:ring-brand/30" />
        </div>
        <select value={statusFilter} onChange={(e) => setFilter(setStatusFilter)(e.target.value)} className={selectCls} aria-label="Status">
          <option value="all">All statuses</option>
          {Object.entries(PIPELINE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select value={salespersonFilter} onChange={(e) => setFilter(setSalespersonFilter)(e.target.value)} className={selectCls} aria-label="Salesperson">
          <option value="all">All salespeople</option>
          <option value="unassigned">Unassigned</option>
          {salespeople.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
        </select>
        <label className={cn("inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 text-[13px] font-medium", slowOnly ? "border-success/30 bg-success-soft text-success" : "border-border text-text-muted")}>
          <input type="checkbox" className="accent-[#16A34A]" checked={slowOnly} onChange={(e) => setFilter(setSlowOnly)(e.target.checked)} data-testid="slow-only" /> Slow right now
        </label>
        {filtersOn && <button onClick={() => { setSearch(""); setStatusFilter("all"); setSalespersonFilter("all"); setSlowOnly(false); setPage(0); }} className="text-[12.5px] font-medium text-text-muted hover:text-ink">Clear</button>}
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="outline" onClick={exportCsv} disabled={filtered.length === 0} data-testid="export-leads"><Download className="h-4 w-4" /> Export</Button>
          <Button variant="outline" onClick={() => { setAdding(true); setAddError(null); }} data-testid="add-lead"><Plus className="h-4 w-4" /> Add lead</Button>
          <Button variant="brand" onClick={() => { setImportOpen(true); setParsed(null); }} data-testid="open-import"><Upload className="h-4 w-4" /> Import CSV</Button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1 text-[12.5px] text-text-muted">
        <span className="tabular">{filtered.length === initialBusinesses.length ? `${filtered.length.toLocaleString()} leads` : `${filtered.length.toLocaleString()} of ${initialBusinesses.length.toLocaleString()} leads`}</span>
        {selected.size > 0 && selected.size < filtered.length && allVisibleSelected && (
          <button onClick={selectAllFiltered} className="font-medium text-brand hover:underline">Select all {filtered.length.toLocaleString()} matching leads</button>
        )}
      </div>

      {initialBusinesses.length === 0 ? (
        <EmptyState className="mt-3" icon={Users} title="No leads yet" description="Import a CSV of restaurants to get started. Duplicates are skipped automatically." action={<Button variant="brand" onClick={() => setImportOpen(true)}><Upload className="h-4 w-4" /> Import CSV</Button>} />
      ) : (
        <>
          {/* Desktop table */}
          <div className="mt-2 hidden overflow-hidden rounded-2xl border border-border bg-card shadow-card md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-[13.5px]">
                <thead>
                  <tr className="border-b border-border bg-paper/60 text-left text-[11px] font-semibold uppercase tracking-wide text-text-faint">
                    <th className="w-10 py-3 pl-5"><input type="checkbox" checked={allVisibleSelected} onChange={toggleVisible} aria-label="Select this page" /></th>
                    <th className="px-3 py-3">Business</th>
                    <th className="px-3 py-3">Best time to call</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3">Phone</th>
                    <th className="hidden px-3 py-3 xl:table-cell">Website</th>
                    <th className="px-5 py-3">Salesperson</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((b) => (
                    <tr key={b.id} className={cn("group border-b border-border-soft last:border-0 hover:bg-paper/70", selected.has(b.id) && "bg-brand-50")} data-testid="admin-lead-row">
                      <td className="py-3 pl-5"><input type="checkbox" checked={selected.has(b.id)} onChange={() => toggle(b.id)} aria-label={`Select ${b.business_name}`} /></td>
                      <td className="px-3 py-3">
                        <Link href={`/admin/businesses/${b.id}`} className="font-semibold text-ink group-hover:text-brand">{b.business_name}</Link>
                        <div className="mt-0.5 text-[12.5px] text-text-faint">{[b.city && `${b.city}${b.state ? `, ${b.state}` : ""}`, b.industry].filter(Boolean).join(" · ") || "—"}</div>
                      </td>
                      <td className="px-3 py-3"><span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px]", b.slowNow ? "font-semibold text-success" : "text-text-muted")} data-testid="slow-label">{b.slowNow ? <span className="h-2 w-2 rounded-full bg-[#22C55E]" /> : <Clock className="h-3.5 w-3.5 text-text-faint" />} {b.slowLabel}</span></td>
                      <td className="px-3 py-3"><StatusBadge status={b.status} /></td>
                      <td className="whitespace-nowrap px-3 py-3">{b.phone ? <a href={`tel:${b.phone}`} className="text-text hover:text-brand">{formatPhone(b.phone)}</a> : <span className="text-text-faint">—</span>}</td>
                      <td className="hidden max-w-[180px] truncate px-3 py-3 xl:table-cell">{b.website ? <a href={hrefUrl(b.website)} target="_blank" rel="noopener noreferrer" className="text-brand hover:underline">{displayUrl(b.website)}</a> : <span className="text-text-faint">—</span>}</td>
                      <td className="whitespace-nowrap px-5 py-3">{salespersonName(b.assigned_to) || <span className="rounded-full bg-warning-soft px-2 py-0.5 text-[11.5px] font-medium text-warning">Unassigned</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {filtered.length === 0 && <div className="p-10 text-center text-[13.5px] text-text-muted">No leads match these filters.</div>}
          </div>

          {/* Phone cards */}
          <div className="mt-2 space-y-2.5 md:hidden">
            {visible.length > 0 && (
              <label className="flex items-center gap-2 px-1 text-[12.5px] font-medium text-text-muted"><input type="checkbox" checked={allVisibleSelected} onChange={toggleVisible} /> Select this page</label>
            )}
            {visible.map((b) => (
              <div key={b.id} className={cn("rounded-2xl border border-border bg-card p-4 shadow-card", selected.has(b.id) && "border-brand/30 bg-brand-50")}>
                <div className="flex items-start gap-3">
                  <input type="checkbox" checked={selected.has(b.id)} onChange={() => toggle(b.id)} className="mt-1" aria-label={`Select ${b.business_name}`} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <Link href={`/admin/businesses/${b.id}`} className="truncate text-[15px] font-semibold text-ink">{b.business_name}</Link>
                      <StatusBadge status={b.status} />
                    </div>
                    <div className="mt-0.5 text-[12.5px] text-text-faint">{[b.city, formatPhone(b.phone)].filter(Boolean).join(" · ")}</div>
                    <div className={cn("mt-2 flex items-center gap-1.5 text-[12.5px]", b.slowNow ? "font-semibold text-success" : "text-text-muted")}><Clock className="h-3.5 w-3.5" /> {b.slowLabel}</div>
                    <div className="mt-2 border-t border-border-soft pt-2 text-[12.5px] text-text-muted">{salespersonName(b.assigned_to) || "Unassigned"}</div>
                  </div>
                </div>
              </div>
            ))}
            {filtered.length === 0 && <div className="rounded-2xl border border-dashed border-border bg-card p-8 text-center text-[13.5px] text-text-muted">No leads match these filters.</div>}
          </div>

          {pages > 1 && (
            <div className="mt-4 flex items-center justify-between gap-3 text-[13px]" data-testid="pager">
              <span className="tabular text-text-muted">{(safePage * PAGE + 1).toLocaleString()}–{Math.min(filtered.length, (safePage + 1) * PAGE).toLocaleString()} of {filtered.length.toLocaleString()}</span>
              <div className="flex gap-1.5">
                <Button size="sm" variant="outline" onClick={() => setPage(safePage - 1)} disabled={safePage === 0}><ChevronLeft className="h-4 w-4" /> Previous</Button>
                <Button size="sm" variant="outline" onClick={() => setPage(safePage + 1)} disabled={safePage >= pages - 1} data-testid="next-page">Next <ChevronRight className="h-4 w-4" /></Button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Bulk action bar stays at the bottom of the screen while leads are selected. */}
      {selected.size > 0 && (
        <div className="fixed inset-x-0 bottom-4 z-30 flex justify-center px-4 lg:pl-64" data-testid="bulk-bar">
          <div className="flex w-full max-w-3xl flex-wrap items-center gap-2.5 rounded-2xl bg-ink px-4 py-3 text-white shadow-popover">
            <span className="tabular text-[13px] font-semibold">{selected.size.toLocaleString()} selected</span>
            <button onClick={() => setSelected(new Set())} className="text-[12.5px] text-[#9AA3B5] hover:text-white">Clear</button>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <select value={assignTo} onChange={(e) => setAssignTo(e.target.value)} className="h-9 rounded-lg border border-white/10 bg-ink-soft px-3 text-[13px] text-white" aria-label="Assign to">
                <option value="">Assign to…</option>
                {salespeople.filter((s) => s.is_active).map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
                <option value="__none">Nobody (unassign)</option>
              </select>
              <Button size="sm" variant="brand" onClick={handleBulkAssign} disabled={!assignTo} className="h-9">Assign</Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmingDelete(true)} className="h-9 text-[#F8A5A5] hover:bg-white/5 hover:text-white"><Trash2 className="h-4 w-4" /> Delete</Button>
            </div>
            {assignError && <div className="w-full text-[12.5px] text-[#F8A5A5]">{assignError}</div>}
          </div>
        </div>
      )}
      {selected.size > 0 && <div className="h-20" />}

      {/* Import */}
      <Dialog open={importOpen} onOpenChange={(open) => !importing && setImportOpen(open)}>
        <DialogContent className="max-w-xl">
          <DialogTitle className="font-display text-[18px] font-semibold text-ink">Import leads</DialogTitle>
          <DialogDescription className="mt-1 text-[13px] text-text-muted">Upload a CSV file. Leads already in the portfolio (same phone, or same name and city) are skipped.</DialogDescription>

          {!parsed ? (
            <>
              <label className="mt-5 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-paper px-6 py-9 text-center hover:border-brand/40 hover:bg-brand-50">
                <FileSpreadsheet className="h-8 w-8 text-brand" />
                <span className="mt-2 text-[14px] font-semibold text-ink">Choose a CSV file</span>
                <span className="mt-0.5 text-[12.5px] text-text-muted">Up to 5,000 rows</span>
                <input type="file" accept=".csv,text/csv" onChange={handleFile} className="sr-only" data-testid="import-file" />
              </label>
              <div className="mt-5">
                <div className="text-[12px] font-semibold uppercase tracking-wide text-text-faint">Columns it reads</div>
                <dl className="mt-2 divide-y divide-border-soft rounded-xl border border-border text-[12.5px]">
                  {COLUMNS.map(([k, v]) => (
                    <div key={k} className="flex gap-3 px-3.5 py-2"><dt className="w-[46%] shrink-0 font-mono text-[12px] text-ink">{k}</dt><dd className="text-text-muted">{v}</dd></div>
                  ))}
                </dl>
              </div>
            </>
          ) : (
            <div className="mt-5">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-paper px-4 py-3">
                <div className="flex min-w-0 items-center gap-2.5"><FileSpreadsheet className="h-5 w-5 shrink-0 text-brand" /><div className="min-w-0"><div className="truncate text-[13.5px] font-semibold text-ink">{parsed.name}</div><div className="tabular text-[12px] text-text-muted" data-testid="import-count">{parsed.rows.length.toLocaleString()} rows</div></div></div>
                <button onClick={() => setParsed(null)} className="text-[12.5px] font-medium text-text-muted hover:text-ink" disabled={importing}>Change file</button>
              </div>
              {parsed.rows.length > 0 && (
                <div className="mt-3 overflow-x-auto rounded-xl border border-border">
                  <table className="w-full text-[12.5px]">
                    <thead><tr className="bg-paper/60 text-left text-[10.5px] font-semibold uppercase tracking-wide text-text-faint"><th className="px-3 py-2">Business</th><th className="px-3 py-2">Phone</th><th className="hidden px-3 py-2 sm:table-cell">City</th><th className="px-3 py-2">Best time</th></tr></thead>
                    <tbody>
                      {parsed.rows.slice(0, 5).map((r, i) => (
                        <tr key={i} className="border-t border-border-soft">
                          <td className="px-3 py-2 font-medium text-ink">{r.business_name || <span className="text-danger">missing</span>}</td>
                          <td className="whitespace-nowrap px-3 py-2 text-text-muted">{formatPhone(r.phone) || "—"}</td>
                          <td className="hidden px-3 py-2 text-text-muted sm:table-cell">{r.city || "—"}</td>
                          <td className="px-3 py-2 text-text-muted">{r.slow_start && r.slow_end ? `${r.slow_start}–${r.slow_end} ${r.slow_days || ""}` : "Default"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {parsed.rows.length > 5 && <div className="border-t border-border-soft px-3 py-2 text-[12px] text-text-faint">and {(parsed.rows.length - 5).toLocaleString()} more</div>}
                </div>
              )}
              {importMsg && !importMsg.ok && <div className="mt-3 rounded-lg border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-[12.5px] text-danger">{importMsg.text}</div>}
              <div className="mt-5 flex justify-end gap-2">
                <Button variant="outline" onClick={() => setImportOpen(false)} disabled={importing}>Cancel</Button>
                <Button variant="brand" onClick={runImport} disabled={importing || parsed.rows.length === 0} data-testid="confirm-import">{importing && <Loader2 className="h-4 w-4 animate-spin" />}{importing ? "Importing…" : `Import ${parsed.rows.length.toLocaleString()} rows`}</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={adding} onOpenChange={(o) => !addBusy && setAdding(o)}>
        <DialogContent className="max-w-xl">
          <DialogTitle className="font-display text-[18px] font-semibold text-ink">Add a lead</DialogTitle>
          <DialogDescription className="mt-1 text-[13px] text-text-muted">For one restaurant. To add many at once, use Import CSV.</DialogDescription>
          <div className="mt-4"><LeadFields value={newLead} onChange={setNewLead} /></div>
          <div className="mt-3">
            <Label htmlFor="new-assign">Salesperson</Label>
            <select id="new-assign" value={newAssign} onChange={(e) => setNewAssign(e.target.value)} className="mt-1.5 h-9 w-full rounded-lg border border-border bg-card px-3 text-[13.5px]">
              <option value="">Nobody yet</option>
              {salespeople.filter((s) => s.is_active).map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
            </select>
          </div>
          {addError && <p className="mt-3 text-[12.5px] text-danger" role="alert">{addError}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAdding(false)} disabled={addBusy}>Cancel</Button>
            <Button variant="brand" onClick={addLead} disabled={addBusy || !newLead.business_name.trim()} data-testid="save-new-lead">{addBusy ? "Adding…" : "Add lead"}</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmingDelete} onOpenChange={(open) => !open && setConfirmingDelete(false)}>
        <DialogContent>
          <DialogTitle className="font-display text-[17px] font-semibold text-ink">Delete {selected.size} lead{selected.size === 1 ? "" : "s"}?</DialogTitle>
          <DialogDescription className="mt-2 text-[13px] text-text-muted">
            This permanently deletes the selected business{selected.size === 1 ? "" : "es"} and their activity. Leads with commissions can&apos;t be deleted. This can&apos;t be undone.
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
