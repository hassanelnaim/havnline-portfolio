import { createClient } from "@/lib/supabase/server";
import { PIPELINE_LABELS } from "@/lib/database/types";

export type FeedKind = "call" | "note" | "status_change" | "followup_scheduled" | "admin";

export interface FeedItem {
  id: string;
  at: string;
  kind: FeedKind;
  text: string;
  /** Who did it: the salesperson for their own activity, the admin for admin changes, "HavnLine" for automatic entries. */
  actor: string;
  businessId: string | null;
  businessName: string | null;
  salespersonId: string | null;
}

export interface FeedFilter {
  salespersonId?: string;
  businessId?: string;
  kind?: FeedKind | "all";
  /** YYYY-MM-DD, Detroit days, inclusive. */
  from?: string;
  to?: string;
  /** Only entries older than this (for "Load more"). */
  before?: string;
  limit?: number;
}

/** Start of a Detroit calendar day as an ISO time. Detroit is UTC-5 or UTC-4; picking the offset from that date keeps it right across DST. */
function detroitDayStart(day: string): string {
  const noonUtc = new Date(`${day}T12:00:00Z`);
  const offset = new Intl.DateTimeFormat("en-US", { timeZone: "America/Detroit", timeZoneName: "shortOffset" }).formatToParts(noonUtc).find((p) => p.type === "timeZoneName")?.value || "GMT-5";
  const hours = Number(offset.replace("GMT", "")) || -5;
  return new Date(Date.parse(`${day}T00:00:00Z`) - hours * 3600000).toISOString();
}
export function dayRange(from?: string, to?: string): { since?: string; until?: string } {
  const ok = (d?: string) => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);
  return {
    since: ok(from) ? detroitDayStart(from!) : undefined,
    until: ok(to) ? new Date(Date.parse(detroitDayStart(to!)) + 86400000).toISOString() : undefined,
  };
}

const pretty = (text: string) => {
  let t = text || "";
  for (const [k, v] of Object.entries(PIPELINE_LABELS)) t = t.replace(new RegExp(`\\b${k}\\b`, "g"), v);
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/**
 * Everything that happened, newest first: salespeople's calls, notes,
 * status changes and follow-ups, plus every admin change. Admins only.
 */
export async function getFeed(filter: FeedFilter = {}): Promise<{ items: FeedItem[]; more: boolean }> {
  const supabase = createClient();
  const limit = Math.min(200, filter.limit || 60);
  const { since, until } = dayRange(filter.from, filter.to);
  const kind = filter.kind && filter.kind !== "all" ? filter.kind : null;

  const wantActivity = kind !== "admin";
  const wantAdmin = !kind || kind === "admin";

  const [act, aud] = await Promise.all([
    wantActivity
      ? (() => {
          let q = supabase.from("activity_log").select("id, created_at, type, content, business_id, salesperson_id, businesses(business_name), profiles(full_name)").order("created_at", { ascending: false }).limit(limit + 1);
          if (kind) q = q.eq("type", kind);
          if (filter.salespersonId) q = q.eq("salesperson_id", filter.salespersonId);
          if (filter.businessId) q = q.eq("business_id", filter.businessId);
          if (since) q = q.gte("created_at", since);
          if (until) q = q.lt("created_at", until);
          if (filter.before) q = q.lt("created_at", filter.before);
          return q;
        })()
      : Promise.resolve({ data: [] }),
    wantAdmin
      ? (() => {
          let q = supabase.from("audit_log").select("id, created_at, action, summary, business_id, salesperson_id, businesses(business_name), actor:profiles!audit_log_actor_id_fkey(full_name)").order("created_at", { ascending: false }).limit(limit + 1);
          if (filter.salespersonId) q = q.eq("salesperson_id", filter.salespersonId);
          if (filter.businessId) q = q.eq("business_id", filter.businessId);
          if (since) q = q.gte("created_at", since);
          if (until) q = q.lt("created_at", until);
          if (filter.before) q = q.lt("created_at", filter.before);
          return q;
        })()
      : Promise.resolve({ data: [] }),
  ]);

  type ActRow = { id: string; created_at: string; type: string; content: string | null; business_id: string; salesperson_id: string | null; businesses: { business_name: string } | null; profiles: { full_name: string } | null };
  type AudRow = { id: string; created_at: string; action: string; summary: string; business_id: string | null; salesperson_id: string | null; businesses: { business_name: string } | null; actor: { full_name: string } | null };

  const items: FeedItem[] = [
    ...((act.data || []) as unknown as ActRow[]).map((a) => ({
      id: `a-${a.id}`,
      at: a.created_at,
      kind: (["call", "note", "status_change", "followup_scheduled"].includes(a.type) ? a.type : "note") as FeedKind,
      text: pretty(a.content || a.type.replace(/_/g, " ")),
      actor: a.profiles?.full_name || "HavnLine",
      businessId: a.business_id,
      businessName: a.businesses?.business_name || null,
      salespersonId: a.salesperson_id,
    })),
    ...((aud.data || []) as unknown as AudRow[]).map((a) => ({
      id: `l-${a.id}`,
      at: a.created_at,
      kind: "admin" as FeedKind,
      text: a.summary,
      actor: a.actor?.full_name || "An admin",
      businessId: a.business_id,
      businessName: a.businesses?.business_name || null,
      salespersonId: a.salesperson_id,
    })),
  ].sort((x, y) => (x.at < y.at ? 1 : -1));

  return { items: items.slice(0, limit), more: items.length > limit };
}
