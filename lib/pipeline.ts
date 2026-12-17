import type { PipelineStatus } from "@/lib/database/types";

/** Statuses a salesperson can set. The customer and commission stages are the admin's (also enforced in the database). */
export const SALESPERSON_STATUSES: PipelineStatus[] = ["new_lead", "contacted", "interested", "demo", "trial", "not_interested", "bad_fit", "no_response"];

/** Reached paying customer or further. */
export const CUSTOMER_STATUSES: PipelineStatus[] = ["paying_customer", "commission_1_pending", "commission_1_paid", "commission_2_pending", "commission_2_paid", "completed"];

/** Gave up or lost: these go to the bottom of calling lists. */
export const CLOSED_STATUSES: PipelineStatus[] = ["not_interested", "bad_fit", "cancelled", "no_response"];

/** Talking to them but not sold yet. */
export const IN_PROGRESS_STATUSES: PipelineStatus[] = ["contacted", "interested", "demo", "trial"];

export const isCustomer = (s: PipelineStatus) => CUSTOMER_STATUSES.includes(s);
export const isClosed = (s: PipelineStatus) => CLOSED_STATUSES.includes(s);

/** The funnel shown on the admin overview, in order. */
export const FUNNEL: { label: string; statuses: PipelineStatus[] }[] = [
  { label: "New", statuses: ["new_lead"] },
  { label: "Contacted", statuses: ["contacted"] },
  { label: "Interested", statuses: ["interested"] },
  { label: "Demo", statuses: ["demo"] },
  { label: "Trial", statuses: ["trial"] },
  { label: "Customer", statuses: CUSTOMER_STATUSES },
];

/** Seconds a call has to last, after the restaurant answers, to count as a real contact. Matches public.contact_min_seconds() in the database. */
export const CONTACT_MIN_SECONDS = 30;
