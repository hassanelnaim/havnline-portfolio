import type { PipelineStatus } from "@/lib/database/types";

/** Statuses a salesperson can set. The customer and commission stages are the admin's (also enforced in the database). */
export const SALESPERSON_STATUSES: PipelineStatus[] = ["new_lead", "contacted", "interested", "demo", "trial", "not_interested", "bad_fit", "no_response"];

/** Reached paying customer or further. */
export const CUSTOMER_STATUSES: PipelineStatus[] = ["paying_customer", "commission_1_pending", "commission_1_paid", "commission_2_pending", "commission_2_paid", "completed"];
