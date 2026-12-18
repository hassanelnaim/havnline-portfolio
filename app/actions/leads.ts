"use server";

import { revalidatePath } from "next/cache";
import { logAudit } from "@/lib/audit";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin, errorMessage, isUuid } from "@/lib/auth/guards";
import { normalizePhone } from "@/lib/format";
import { timezoneForState } from "@/lib/slowTimes";
import type { ActionResult } from "./salespeople";

export interface ImportRow {
  business_name: string;
  phone?: string;
  website?: string;
  address?: string;
  city?: string;
  state?: string;
  industry?: string;
  contact_name?: string;
  priority?: string;
  source?: string;
  notes?: string;
  /** Best time to call, in the business's local time: "14:00" or "2:00 PM". */
  slow_start?: string;
  slow_end?: string;
  /** Days it applies: "Mon,Tue,Wed,Thu", "Mon-Thu" or "Weekdays". */
  slow_days?: string;
}

const DAY_INDEX: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

/** "14:00", "2 PM", "2:30pm" → "14:00"; anything else → null. */
function parseTime(v: unknown): string | null {
  const m = String(v ?? "").trim().toLowerCase().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] || 0);
  if (m[3]) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (m[3] === "pm" ? 12 : 0);
  }
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

/** "Mon,Tue,Thu", "Mon-Thu", "Weekdays", "Every day" → [1,2,4] etc.; nothing readable → null. */
function parseDays(v: unknown): number[] | null {
  const text = String(v ?? "").trim().toLowerCase();
  if (!text) return null;
  if (/every ?day|daily|all/.test(text)) return [0, 1, 2, 3, 4, 5, 6];
  if (/weekdays?/.test(text)) return [1, 2, 3, 4, 5];
  if (/weekends?/.test(text)) return [0, 6];
  const days = new Set<number>();
  for (const part of text.split(/[,;/ ]+/).filter(Boolean)) {
    const [a, b] = part.split(/[-–]/).map((x) => DAY_INDEX[x.slice(0, 3)]);
    if (a === undefined) continue;
    if (b === undefined) days.add(a);
    else for (let d = a; ; d = (d + 1) % 7) { days.add(d); if (d === b) break; }
  }
  return days.size ? [...days].sort((x, y) => x - y) : null;
}

export interface ImportLeadsResult extends ActionResult {
  imported?: number;
  skippedDuplicates?: number;
  skippedBlank?: number;
}

const MAX_IMPORT_ROWS = 5000;
const PAGE = 1000;

async function actor(): Promise<string> {
  return (await requireAdmin()).userId;
}

async function guard(): Promise<ActionResult | null> {
  try {
    await requireAdmin();
    return null;
  } catch (err) {
    return { success: false, error: errorMessage(err, "Not authorized.") };
  }
}

const clip = (v: unknown, n = 300): string | null => {
  const s = typeof v === "string" ? v.trim() : "";
  return s ? s.slice(0, n) : null;
};

/**
 * Imports a batch of leads with duplicate detection: a row is a
 * duplicate of an existing business if its phone number matches
 * (ignoring formatting and a leading 1), or, when it has no phone, its
 * name and city both match. Re-importing the same list never creates a
 * second copy.
 */
export async function importLeadsAction(rows: ImportRow[], batchLabel: string): Promise<ImportLeadsResult> {
  const denied = await guard();
  if (denied) return denied;
  if (!Array.isArray(rows)) return { success: false, error: "That file couldn't be read." };
  if (rows.length > MAX_IMPORT_ROWS) return { success: false, error: `That file has ${rows.length} rows. Import at most ${MAX_IMPORT_ROWS} at a time.` };

  const admin = createAdminClient();

  // Every existing business, a page at a time: the database hands back
  // at most 1,000 rows per request, so a single read would miss
  // duplicates once there are more than that.
  const existingPhones = new Set<string>();
  const existingNameCity = new Set<string>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin.from("businesses").select("normalized_phone, phone, business_name, city").order("id").range(from, from + PAGE - 1);
    if (error) return { success: false, error: error.message };
    for (const b of data || []) {
      const p = b.normalized_phone ? normalizePhone(b.normalized_phone) : b.phone ? normalizePhone(b.phone) : "";
      if (p) existingPhones.add(p);
      existingNameCity.add(`${(b.business_name || "").toLowerCase().trim()}|${(b.city || "").toLowerCase().trim()}`);
    }
    if (!data || data.length < PAGE) break;
  }

  let skipped = 0;
  let blank = 0;
  const toInsert = [];
  const label = clip(batchLabel, 80);

  for (const row of rows) {
    const name = clip(row?.business_name, 200);
    if (!name) {
      blank++;
      continue;
    }
    const phone = clip(row.phone, 40);
    const normalizedPhone = phone ? normalizePhone(phone) || null : null;
    const city = clip(row.city, 120);
    const nameKey = `${name.toLowerCase()}|${(city || "").toLowerCase()}`;

    const isDuplicate = (normalizedPhone && existingPhones.has(normalizedPhone)) || (!normalizedPhone && existingNameCity.has(nameKey));
    if (isDuplicate) {
      skipped++;
      continue;
    }

    const state = clip(row.state, 40);
    // Best time to call from the file; kept only when all three parts make sense, else the default by type applies.
    const slowStart = parseTime(row.slow_start);
    const slowEnd = parseTime(row.slow_end);
    const slowDays = parseDays(row.slow_days);
    const slow = slowStart && slowEnd && slowDays && slowStart < slowEnd ? { slow_start: slowStart, slow_end: slowEnd, slow_days: slowDays } : {};
    const priority = (clip(row.priority, 10) || "").toLowerCase();
    toInsert.push({
      business_name: name,
      phone,
      normalized_phone: normalizedPhone,
      website: clip(row.website, 300),
      address: clip(row.address, 300),
      city,
      state,
      timezone: timezoneForState(state),
      industry: clip(row.industry, 120),
      contact_name: clip(row.contact_name, 120),
      priority: ["low", "normal", "high"].includes(priority) ? priority : "normal",
      source: clip(row.source, 120),
      notes: clip(row.notes, 4000),
      status: "new_lead" as const,
      imported_batch: label,
      ...slow,
    });

    if (normalizedPhone) existingPhones.add(normalizedPhone);
    existingNameCity.add(nameKey);
  }

  for (let i = 0; i < toInsert.length; i += 500) {
    const { error } = await admin.from("businesses").insert(toInsert.slice(i, i + 500));
    if (error) return { success: false, error: `Imported ${i} before an error: ${error.message}` };
  }

  await logAudit({ actorId: await actor(), action: "leads.import", summary: `Imported ${toInsert.length} leads${label ? ` (${label})` : ""}; skipped ${skipped} duplicates${blank ? ` and ${blank} blank rows` : ""}` });
  revalidatePath("/admin/leads");
  revalidatePath("/admin");
  return { success: true, imported: toInsert.length, skippedDuplicates: skipped, skippedBlank: blank };
}

/** Assigns leads to an active salesperson, or unassigns them (salespersonId = null). */
export async function assignLeadsAction(businessIds: string[], salespersonId: string | null): Promise<ActionResult> {
  const denied = await guard();
  if (denied) return denied;
  const ids = (Array.isArray(businessIds) ? businessIds : []).filter(isUuid);
  if (ids.length === 0) return { success: false, error: "No leads selected." };

  const admin = createAdminClient();
  if (salespersonId !== null) {
    if (!isUuid(salespersonId)) return { success: false, error: "Pick a salesperson." };
    const { data: person } = await admin.from("profiles").select("role, is_active").eq("id", salespersonId).maybeSingle();
    if (person?.role !== "salesperson") return { success: false, error: "Salesperson not found." };
    if (!person.is_active) return { success: false, error: "That salesperson is deactivated. Reactivate them first." };
  }

  for (let i = 0; i < ids.length; i += 500) {
    const { error } = await admin.from("businesses").update({ assigned_to: salespersonId }).in("id", ids.slice(i, i + 500));
    if (error) return { success: false, error: error.message };
  }
  const { data: who } = salespersonId ? await admin.from("profiles").select("full_name").eq("id", salespersonId).maybeSingle() : { data: null };
  if (ids.length === 1) {
    await logAudit({ actorId: await actor(), action: "lead.assign", summary: salespersonId ? `Assigned to ${who?.full_name}` : "Unassigned", businessId: ids[0], salespersonId });
  } else {
    await logAudit({ actorId: await actor(), action: "leads.assign", summary: salespersonId ? `Assigned ${ids.length} leads to ${who?.full_name}` : `Unassigned ${ids.length} leads`, salespersonId });
  }

  revalidatePath("/admin/leads");
  revalidatePath("/admin");
  return { success: true };
}

/**
 * Permanent deletion. Activity and calls go with the business. A
 * business with commissions can't be deleted: that would erase what a
 * salesperson was owed or paid. Mark it Cancelled instead.
 */
export async function deleteLeadsAction(businessIds: string[]): Promise<ActionResult> {
  const denied = await guard();
  if (denied) return denied;
  const ids = (Array.isArray(businessIds) ? businessIds : []).filter(isUuid);
  if (ids.length === 0) return { success: false, error: "No leads selected." };

  const admin = createAdminClient();
  const { data: withCommissions, error: checkError } = await admin.from("commissions").select("business_id").in("business_id", ids).limit(1000);
  if (checkError) return { success: false, error: checkError.message };
  if (withCommissions && withCommissions.length) {
    const n = new Set(withCommissions.map((c) => c.business_id)).size;
    return { success: false, error: `${n} of these ${n === 1 ? "has" : "have"} commission records, so ${n === 1 ? "it" : "they"} can't be deleted. Unselect ${n === 1 ? "it" : "them"}, or mark ${n === 1 ? "it" : "them"} Cancelled instead.` };
  }

  const { data: gone } = await admin.from("businesses").select("business_name").in("id", ids).limit(3);
  const { error } = await admin.from("businesses").delete().in("id", ids);
  if (error) return { success: false, error: error.message };
  await logAudit({ actorId: await actor(), action: "leads.delete", summary: ids.length === 1 ? `Deleted lead ${gone?.[0]?.business_name || ""}` : `Deleted ${ids.length} leads (${(gone || []).map((g) => g.business_name).join(", ")}${ids.length > 3 ? ", …" : ""})` });

  revalidatePath("/admin/leads");
  revalidatePath("/admin");
  return { success: true };
}

export interface LeadDetailsInput {
  business_name: string;
  phone?: string;
  website?: string;
  address?: string;
  city?: string;
  state?: string;
  industry?: string;
  contact_name?: string;
  priority?: string;
  source?: string;
  notes?: string;
}

function cleanDetails(input: LeadDetailsInput): { error?: string; row?: Record<string, unknown> } {
  const name = clip(input.business_name, 200);
  if (!name) return { error: "The business needs a name." };
  const phone = clip(input.phone, 40);
  const normalized = phone ? normalizePhone(phone) : "";
  if (phone && normalized.length !== 10) return { error: "Enter a 10-digit US phone number, or leave it blank." };
  const state = clip(input.state, 40);
  const priority = (clip(input.priority, 10) || "normal").toLowerCase();
  return {
    row: {
      business_name: name,
      phone: normalized ? `+1${normalized}` : null,
      normalized_phone: normalized || null,
      website: clip(input.website, 300),
      address: clip(input.address, 300),
      city: clip(input.city, 120),
      state,
      timezone: timezoneForState(state),
      industry: clip(input.industry, 120),
      contact_name: clip(input.contact_name, 120),
      priority: ["low", "normal", "high"].includes(priority) ? priority : "normal",
      source: clip(input.source, 120),
      notes: clip(input.notes, 4000),
    },
  };
}

/** Adds one lead by hand. Refused if a lead with the same phone already exists. */
export async function createLeadAction(input: LeadDetailsInput & { assignTo?: string | null }): Promise<ActionResult & { id?: string }> {
  const denied = await guard();
  if (denied) return denied;
  const { error: invalid, row } = cleanDetails(input);
  if (invalid || !row) return { success: false, error: invalid };
  const admin = createAdminClient();
  if (row.normalized_phone) {
    const { data: dup } = await admin.from("businesses").select("id, business_name").or(`normalized_phone.eq.${row.normalized_phone},phone.eq.${row.phone}`).limit(1).maybeSingle();
    if (dup) return { success: false, error: `${dup.business_name} already has that phone number.` };
  }
  let assignedTo: string | null = null;
  if (input.assignTo) {
    if (!isUuid(input.assignTo)) return { success: false, error: "Pick a salesperson." };
    const { data: person } = await admin.from("profiles").select("role, is_active").eq("id", input.assignTo).maybeSingle();
    if (person?.role !== "salesperson" || !person.is_active) return { success: false, error: "That salesperson isn't active." };
    assignedTo = input.assignTo;
  }
  const { data, error } = await admin.from("businesses").insert({ ...row, status: "new_lead", assigned_to: assignedTo, imported_batch: "Added by hand" }).select("id").single();
  if (error || !data) return { success: false, error: error?.message || "Couldn't add the lead." };
  await logAudit({ actorId: await actor(), action: "lead.create", summary: `Added lead ${row.business_name} by hand`, businessId: data.id, salespersonId: assignedTo });
  revalidatePath("/admin/leads");
  revalidatePath("/admin");
  return { success: true, id: data.id };
}

/** Edits a lead's details (not its status or calls). */
export async function updateLeadDetailsAction(id: string, input: LeadDetailsInput): Promise<ActionResult> {
  const denied = await guard();
  if (denied) return denied;
  if (!isUuid(id)) return { success: false, error: "Lead not found." };
  const { error: invalid, row } = cleanDetails(input);
  if (invalid || !row) return { success: false, error: invalid };
  const admin = createAdminClient();
  const { data: before } = await admin.from("businesses").select("*").eq("id", id).maybeSingle();
  if (!before) return { success: false, error: "Lead not found." };
  if (row.normalized_phone && row.normalized_phone !== before.normalized_phone) {
    const { data: dup } = await admin.from("businesses").select("id, business_name").or(`normalized_phone.eq.${row.normalized_phone},phone.eq.${row.phone}`).neq("id", id).limit(1).maybeSingle();
    if (dup) return { success: false, error: `${dup.business_name} already has that phone number.` };
  }
  const { error } = await admin.from("businesses").update(row).eq("id", id);
  if (error) return { success: false, error: error.message };
  const LABELS: Record<string, string> = { business_name: "name", phone: "phone", website: "website", address: "address", city: "city", state: "state", industry: "type", contact_name: "contact", priority: "priority", source: "source", notes: "notes" };
  const changed = Object.keys(LABELS).filter((k) => (before[k] ?? null) !== (row[k] ?? null)).map((k) => LABELS[k]);
  if (changed.length) await logAudit({ actorId: await actor(), action: "lead.edit", summary: `Edited ${changed.join(", ")}`, businessId: id, details: Object.fromEntries(Object.keys(LABELS).filter((k) => (before[k] ?? null) !== (row[k] ?? null)).map((k) => [k, { from: before[k], to: row[k] }])) });
  revalidatePath(`/admin/businesses/${id}`);
  revalidatePath("/admin/leads");
  return { success: true };
}
