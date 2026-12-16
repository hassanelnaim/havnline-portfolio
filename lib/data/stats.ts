import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "./fetchAll";
import type { Bar } from "@/components/ui/charts";

const TZ = "America/Detroit";
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);

export interface ActivityPoint { created_at: string; salesperson_id: string | null; type: string; business_id: string }

/** Calls (HavnLine and logged by hand) in the last `days` days, newest first. Salespeople only see their own leads' activity. */
export async function getRecentCallActivity(days: number, salespersonId?: string): Promise<ActivityPoint[]> {
  const supabase = createClient();
  const since = new Date(Date.now() - days * 86400000).toISOString();
  return fetchAll<ActivityPoint>((from, to) => {
    let q = supabase.from("activity_log").select("created_at, salesperson_id, type, business_id").eq("type", "call").gte("created_at", since);
    if (salespersonId) q = q.eq("salesperson_id", salespersonId);
    return q.order("created_at", { ascending: false }).order("id").range(from, to);
  });
}

/** One bar per day for the last `days` days on the office clock, today last and highlighted. */
export function barsByDay(points: { created_at: string }[], days: number, noun = "call", now: Date = new Date()): Bar[] {
  const counts = new Map<string, number>();
  for (const p of points) counts.set(dayKey(new Date(p.created_at)), (counts.get(dayKey(new Date(p.created_at))) || 0) + 1);
  const bars: Bar[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400000);
    const key = dayKey(d);
    const n = counts.get(key) || 0;
    const weekday = new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short" }).format(d);
    const long = new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "long", month: "short", day: "numeric" }).format(d);
    bars.push({
      key,
      label: days <= 7 ? weekday : i % 2 === 0 ? new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "numeric", day: "numeric" }).format(d) : "",
      value: n,
      tooltip: [`${n} ${n === 1 ? noun : noun + "s"}`, i === 0 ? `Today, ${long.split(", ").slice(1).join(", ")}` : long],
      current: i === 0,
    });
  }
  return bars;
}

/** Bars for money per month over the last `months` months, this month last. */
export function barsByMonth(items: { date: string | null; amount: number }[], months: number, now: Date = new Date()): Bar[] {
  const monthKey = (iso: string) => iso.slice(0, 7);
  const sums = new Map<string, number>();
  for (const it of items) if (it.date) sums.set(monthKey(it.date), (sums.get(monthKey(it.date)) || 0) + it.amount);
  const today = dayKey(now);
  const [y, m] = today.split("-").map(Number);
  const bars: Bar[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const dt = new Date(Date.UTC(y, m - 1 - i, 15));
    const key = dt.toISOString().slice(0, 7);
    const v = sums.get(key) || 0;
    const name = dt.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
    bars.push({ key, label: name, value: v, tooltip: [`$${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}`, dt.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })], current: i === 0 });
  }
  return bars;
}

export const isToday = (iso: string, now: Date = new Date()) => dayKey(new Date(iso)) === dayKey(now);
