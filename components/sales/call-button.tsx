"use client";

import { useState, useTransition } from "react";
import { Phone, Loader2 } from "lucide-react";
import { startCallAction } from "@/app/actions/calls";

/** Rings the salesperson's phone, then connects them to the lead from their HavnLine number. */
export function CallButton({ businessId }: { businessId: string }) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [started, setStarted] = useState(false);

  function handleClick() {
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

  return (
    <div>
      <button
        data-testid="call-button"
        onClick={handleClick}
        disabled={isPending || started}
        className="flex items-center gap-2 rounded-lg bg-brand px-3.5 py-2 text-[13px] font-medium text-white hover:opacity-90 disabled:opacity-50"
      >
        {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Phone className="h-4 w-4" />}
        {started ? "Calling: check your phone" : isPending ? "Starting call…" : "Call"}
      </button>
      {error && <p className="mt-2 text-[12.5px] text-danger">{error}</p>}
      {started && <p className="mt-2 text-[12.5px] text-text-muted">Your phone should ring any second — answer it and you'll be connected to the lead.</p>}
    </div>
  );
}
