"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Clock } from "lucide-react";
import { setSlowTimeAction } from "@/app/actions/business-updates";
import { daysText, clock, isHomeZone, type SlowWindow } from "@/lib/slowTimes";
import { Section } from "@/components/ui/page";
import { useToast } from "@/components/ui/toast";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function zoneName(tz: string): string {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "long" }).formatToParts(new Date()).find((p) => p.type === "timeZoneName")?.value || tz;
  return name.replace(/ (Standard|Daylight) Time$/, " time");
}

/** The business's best time to call: when it's usually slow. Editable by the salesperson and the admin. */
export function SlowTimeCard({ businessId, window, industry, bare = false, onSaved }: { businessId: string; window: SlowWindow; industry: string | null; bare?: boolean; onSaved?: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [start, setStart] = useState(window.start);
  const [end, setEnd] = useState(window.end);
  const [days, setDays] = useState<number[]>(window.days);
  const [error, setError] = useState<string | null>(null);

  function save(input: { start: string; end: string; days: number[] } | null) {
    setError(null);
    startTransition(async () => {
      const r = await setSlowTimeAction(businessId, input);
      if (!r.success) {
        setError(r.error || "Couldn't save that.");
        return;
      }
      setEditing(false);
      toast.success(input ? "Best time to call saved" : "Back to the default time");
      onSaved?.();
      router.refresh();
    });
  }

  const toggle = (d: number) => setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort()));
  const local = !isHomeZone(window.timezone) ? ` (${zoneName(window.timezone)})` : "";

  return (
    <Wrap bare={bare}>
        {!editing ? (
          <>
            <div className="font-display text-[17px] font-semibold text-ink" data-testid="slow-window">
              {daysText(window.days)}, {clock(window.start)} to {clock(window.end)}{local}
            </div>
            <div className="mt-1 text-[12.5px] leading-relaxed text-text-muted">
              {window.isDefault ? `Default for ${industry ? `"${industry}"` : "this business"}. ${window.reason}.` : "Set for this business."}
            </div>
            <div className="mt-3 flex gap-2">
              <Button size="sm" variant="outline" onClick={() => { setStart(window.start); setEnd(window.end); setDays(window.days); setError(null); setEditing(true); }} data-testid="edit-slow-time">Change</Button>
              {!window.isDefault && <Button size="sm" variant="ghost" onClick={() => save(null)} disabled={pending}>Use the default</Button>}
            </div>
          </>
        ) : (
          <div className="space-y-3">
            <div>
              <Label>Days</Label>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {DAYS.map((d, i) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => toggle(i)}
                    aria-pressed={days.includes(i)}
                    className={`h-9 min-w-[44px] rounded-lg border px-2 text-[12.5px] font-medium ${days.includes(i) ? "border-brand bg-brand-soft text-brand-dark" : "border-border bg-card text-text-muted"}`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label htmlFor="slow-start">From</Label><Input id="slow-start" type="time" className="mt-1.5" value={start} onChange={(e) => setStart(e.target.value)} /></div>
              <div><Label htmlFor="slow-end">To</Label><Input id="slow-end" type="time" className="mt-1.5" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
            </div>
            <div className="text-[11.5px] text-text-faint">Their local time{local || " (Eastern)"}.</div>
            {error && <div className="text-[12.5px] text-danger">{error}</div>}
            <div className="flex gap-2">
              <Button size="sm" variant="brand" onClick={() => save({ start, end, days })} disabled={pending} data-testid="save-slow-time">{pending ? "Saving…" : "Save"}</Button>
              <Button size="sm" variant="ghost" onClick={() => { setEditing(false); setError(null); }}>Cancel</Button>
            </div>
          </div>
        )}
    </Wrap>
  );
}

function Wrap({ bare, children }: { bare: boolean; children: React.ReactNode }) {
  if (bare) return <div data-testid="slow-time-card">{children}</div>;
  return <Section title="Best time to call" icon={Clock} testId="slow-time-card">{children}</Section>;
}
