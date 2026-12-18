import type { DbBusiness } from "@/lib/database/types";
import { slowWindowFor, sortBySlowTime, type SlowStatus, type SlowWindow, type SlowRule } from "@/lib/slowTimes";

/** Leads that are finished one way or another go to the bottom of the calling list. */
const CLOSED = new Set(["not_interested", "bad_fit", "cancelled", "completed", "commission_2_paid"]);

export type LeadInCallOrder = DbBusiness & { slow: SlowStatus; window: SlowWindow; closed: boolean };

/**
 * Leads in the order to call them: open leads that are slow right now,
 * then open leads by how soon their slow time starts, then closed ones.
 */
export function inCallOrder(businesses: DbBusiness[], now: Date = new Date(), rules?: SlowRule[]): LeadInCallOrder[] {
  const sorted = sortBySlowTime(businesses, (b) => slowWindowFor(b, rules), now).map((b) => ({ ...b, closed: CLOSED.has(b.status) }));
  return [...sorted.filter((b) => !b.closed), ...sorted.filter((b) => b.closed)];
}
