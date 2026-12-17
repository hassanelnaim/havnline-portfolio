"use client";

import { useState, useTransition } from "react";
import { Phone, Loader2, PhoneOutgoing } from "lucide-react";
import { startCallAction } from "@/app/actions/calls";
import { cn } from "@/lib/utils";

/**
 * Rings the salesperson's own phone, then connects them to the lead through the team's HavnLine number, so the call is tracked.
 * "large" sits in a lead's header; "compact" fits a row in a list.
 */
export function CallButton({ businessId, size = "large", className }: { businessId: string; size?: "large" | "compact"; className?: string }) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [started, setStarted] = useState(false);

  function handleClick(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setError(null);
    startTransition(async () => {
      const result = await startCallAction(businessId);
      if (!result.success) {
        setError(result.error || "Could not start the call.");
        return;
      }
      setStarted(true);
    });
  }

  const label = started ? "Calling: check your phone" : isPending ? "Starting call…" : "Call";
  const icon = isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : started ? <PhoneOutgoing className="h-4 w-4" /> : <Phone className="h-4 w-4" />;

  if (size === "compact") {
    return (
      <div className={cn("flex flex-col items-end", className)}>
        <button
          data-testid="call-button"
          onClick={handleClick}
          disabled={isPending || started}
          title={started ? "Your phone should ring any second" : "Call through HavnLine"}
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-medium transition-colors disabled:cursor-default",
            started ? "bg-success-soft text-success" : "bg-brand text-white hover:bg-brand-dark disabled:opacity-60"
          )}
        >
          {icon}
          {started ? "Ringing you" : isPending ? "Starting…" : "Call"}
        </button>
        {error && <p className="mt-1 max-w-[220px] text-right text-[11.5px] text-danger">{error}</p>}
      </div>
    );
  }

  return (
    <div className={className}>
      <button
        data-testid="call-button"
        onClick={handleClick}
        disabled={isPending || started}
        className={cn(
          "inline-flex h-11 items-center gap-2 rounded-xl px-5 text-[14px] font-semibold shadow-card transition-colors disabled:cursor-default",
          started ? "bg-success-soft text-success" : "bg-brand text-white hover:bg-brand-dark disabled:opacity-60"
        )}
      >
        {icon}
        {label}
      </button>
      {error && <p className="mt-2 max-w-xs text-[12.5px] text-danger">{error}</p>}
      {started && <p className="mt-2 max-w-xs text-[12.5px] text-text-muted">Your phone will ring in a moment. Answer it and you&apos;ll be connected to the lead.</p>}
    </div>
  );
}
