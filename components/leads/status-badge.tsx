import { PIPELINE_LABELS, type PipelineStatus } from "@/lib/database/types";
import { cn } from "@/lib/utils";

/** Each stage gets its own color, so a list reads at a glance. */
const STYLE: Record<PipelineStatus, { bg: string; fg: string; dot: string }> = {
  new_lead: { bg: "bg-[#F1F3F6]", fg: "text-[#475063]", dot: "bg-[#8A93A6]" },
  contacted: { bg: "bg-[#E9F0FE]", fg: "text-[#1D4ED8]", dot: "bg-[#2563EB]" },
  interested: { bg: "bg-[#EEEBFF]", fg: "text-[#4C38C9]", dot: "bg-[#6D5AE6]" },
  demo: { bg: "bg-[#F5E9FD]", fg: "text-[#7E22CE]", dot: "bg-[#A855F7]" },
  trial: { bg: "bg-[#FEF3E2]", fg: "text-[#B45309]", dot: "bg-[#F59E0B]" },
  paying_customer: { bg: "bg-[#E5F6EA]", fg: "text-[#137A36]", dot: "bg-[#16A34A]" },
  commission_1_pending: { bg: "bg-[#E5F6EA]", fg: "text-[#137A36]", dot: "bg-[#16A34A]" },
  commission_1_paid: { bg: "bg-[#E5F6EA]", fg: "text-[#137A36]", dot: "bg-[#16A34A]" },
  commission_2_pending: { bg: "bg-[#E5F6EA]", fg: "text-[#137A36]", dot: "bg-[#16A34A]" },
  commission_2_paid: { bg: "bg-[#E5F6EA]", fg: "text-[#137A36]", dot: "bg-[#16A34A]" },
  completed: { bg: "bg-[#DDF3E4]", fg: "text-[#0F5F2A]", dot: "bg-[#137A36]" },
  not_interested: { bg: "bg-[#FBE9E8]", fg: "text-[#B42318]", dot: "bg-[#E5484D]" },
  bad_fit: { bg: "bg-[#FBE9E8]", fg: "text-[#B42318]", dot: "bg-[#E5484D]" },
  cancelled: { bg: "bg-[#FBE9E8]", fg: "text-[#B42318]", dot: "bg-[#E5484D]" },
  no_response: { bg: "bg-[#F1F3F6]", fg: "text-[#5B6472]", dot: "bg-[#B0B7C3]" },
};

export function StatusBadge({ status, className }: { status: PipelineStatus; className?: string }) {
  const s = STYLE[status] || STYLE.new_lead;
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11.5px] font-medium", s.bg, s.fg, className)} data-status={status}>
      <span className={cn("h-1.5 w-1.5 rounded-full", s.dot)} />
      {PIPELINE_LABELS[status]}
    </span>
  );
}

export function statusColor(status: PipelineStatus): string {
  return { new_lead: "#8A93A6", contacted: "#2563EB", interested: "#6D5AE6", demo: "#A855F7", trial: "#F59E0B", not_interested: "#E5484D", bad_fit: "#E5484D", cancelled: "#E5484D", no_response: "#B0B7C3" }[status as string] || "#16A34A";
}
