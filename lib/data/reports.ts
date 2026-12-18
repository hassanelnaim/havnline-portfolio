import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "./fetchAll";
import { dayRange } from "./feed";

export interface ReportRow {
  salespersonId: string;
  name: string;
  active: boolean;
  calls: number;
  verified: number;
  contacted: number;
  demos: number;
  trials: number;
  sales: number;
  earned: number;
  paid: number;
}

/** Per-salesperson numbers for a date range (Detroit days, inclusive). */
export async function getReport(from: string, to: string): Promise<{ rows: ReportRow[]; totals: Omit<ReportRow, "salespersonId" | "name" | "active"> }> {
  const supabase = createClient();
  const { since, until } = dayRange(from, to);
  const [people, activity, calls, sales, commissions] = await Promise.all([
    supabase.from("profiles").select("id, full_name, is_active").eq("role", "salesperson").order("full_name"),
    fetchAll<{ salesperson_id: string | null; type: string; content: string | null }>((a, b) =>
      supabase.from("activity_log").select("salesperson_id, type, content").in("type", ["call", "status_change"]).gte("created_at", since!).lt("created_at", until!).order("id").range(a, b)
    ),
    fetchAll<{ salesperson_id: string | null }>((a, b) => supabase.from("calls").select("salesperson_id").eq("verified", true).gte("created_at", since!).lt("created_at", until!).order("id").range(a, b)),
    fetchAll<{ assigned_to: string | null }>((a, b) => supabase.from("businesses").select("assigned_to").gte("first_payment_date", from).lte("first_payment_date", to).order("id").range(a, b)),
    fetchAll<{ salesperson_id: string; amount: number; eligible_date: string | null; paid_date: string | null; status: string }>((a, b) =>
      supabase.from("commissions").select("salesperson_id, amount, eligible_date, paid_date, status").or(`and(eligible_date.gte.${from},eligible_date.lte.${to}),and(paid_date.gte.${from},paid_date.lte.${to})`).order("id").range(a, b)
    ),
  ]);

  const rows: ReportRow[] = (people.data || []).map((p) => {
    const mine = activity.filter((a) => a.salesperson_id === p.id);
    const changedTo = (s: string) => mine.filter((a) => a.type === "status_change" && new RegExp(`^Status changed to ${s}\\b`, "i").test(a.content || "")).length;
    const myComm = commissions.filter((c) => c.salesperson_id === p.id);
    return {
      salespersonId: p.id,
      name: p.full_name,
      active: p.is_active,
      calls: mine.filter((a) => a.type === "call").length,
      verified: calls.filter((c) => c.salesperson_id === p.id).length,
      contacted: changedTo("contacted"),
      demos: changedTo("demo"),
      trials: changedTo("trial"),
      sales: sales.filter((s) => s.assigned_to === p.id).length,
      earned: myComm.filter((c) => c.eligible_date && c.eligible_date >= from && c.eligible_date <= to).reduce((n, c) => n + Number(c.amount), 0),
      paid: myComm.filter((c) => c.status === "paid" && c.paid_date && c.paid_date >= from && c.paid_date <= to).reduce((n, c) => n + Number(c.amount), 0),
    };
  });
  const sum = (k: keyof Omit<ReportRow, "salespersonId" | "name" | "active">) => rows.reduce((n, r) => n + r[k], 0);
  return { rows, totals: { calls: sum("calls"), verified: sum("verified"), contacted: sum("contacted"), demos: sum("demos"), trials: sum("trials"), sales: sum("sales"), earned: sum("earned"), paid: sum("paid") } };
}
