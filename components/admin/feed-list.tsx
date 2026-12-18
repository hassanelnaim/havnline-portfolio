import Link from "next/link";
import { PhoneCall, StickyNote, ArrowRightLeft, CalendarClock, ShieldCheck } from "lucide-react";
import type { FeedItem, FeedKind } from "@/lib/data/feed";
import { formatDateTime, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

const KIND: Record<FeedKind, { icon: typeof PhoneCall; tone: string; label: string }> = {
  call: { icon: PhoneCall, tone: "bg-brand-soft text-brand", label: "Call" },
  note: { icon: StickyNote, tone: "bg-warning-soft text-warning", label: "Note" },
  status_change: { icon: ArrowRightLeft, tone: "bg-[#EEEBFF] text-[#4C38C9]", label: "Status" },
  followup_scheduled: { icon: CalendarClock, tone: "bg-success-soft text-success", label: "Follow-up" },
  admin: { icon: ShieldCheck, tone: "bg-ink text-white", label: "Admin" },
};

/** One list of what happened, for the Activity page and a salesperson's page. */
export function FeedList({ items, showLead = true }: { items: FeedItem[]; showLead?: boolean }) {
  if (items.length === 0) return <p className="px-5 py-10 text-center text-[13.5px] text-text-muted">Nothing here for these filters.</p>;
  return (
    <ul className="divide-y divide-border-soft" data-testid="feed">
      {items.map((it) => {
        const k = KIND[it.kind];
        return (
          <li key={it.id} className="flex gap-3 px-5 py-3.5" data-kind={it.kind}>
            <span className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full", k.tone)}><k.icon className="h-3.5 w-3.5" /></span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <span className="text-[13px] text-text-muted">
                  <span className="font-semibold text-ink">{it.actor}</span>
                  {showLead && it.businessId && it.businessName && <> · <Link href={`/admin/businesses/${it.businessId}`} className="font-medium text-brand hover:underline">{it.businessName}</Link></>}
                </span>
                <time className="shrink-0 text-[12px] text-text-faint" title={formatDateTime(it.at)}>{timeAgo(it.at)}</time>
              </div>
              <div className="mt-0.5 whitespace-pre-wrap break-words text-[13.5px] text-text">{it.text}</div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
