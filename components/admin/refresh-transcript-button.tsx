"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { refreshTranscriptAction } from "@/app/actions/calls";

export function RefreshTranscriptButton({ callId }: { callId: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleClick() {
    setError(null);
    startTransition(async () => {
      const result = await refreshTranscriptAction(callId);
      if (!result.success) setError(result.error || "Could not refresh.");
      else router.refresh();
    });
  }

  return (
    <div>
      <button onClick={handleClick} disabled={isPending} className="flex items-center gap-1.5 text-[12px] font-medium text-brand hover:underline disabled:opacity-50">
        <RefreshCw className={`h-3 w-3 ${isPending ? "animate-spin" : ""}`} /> {isPending ? "Checking…" : "Check transcript"}
      </button>
      {error && <p className="mt-1 text-[11.5px] text-danger">{error}</p>}
    </div>
  );
}
