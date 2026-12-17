"use client";
import { useState } from "react";

export interface Bar {
  key: string;
  /** Axis label; leave empty to skip it on dense charts. */
  label: string;
  value: number;
  /** Tooltip lines, the first one bold. */
  tooltip: string[];
  /** Today / this month: drawn in the darker shade. */
  current?: boolean;
}

type Align = "left" | "center" | "right";
const alignOf = (i: number, n: number): Align => (i < 2 ? "left" : i >= n - 2 ? "right" : "center");
const ALIGN: Record<Align, string> = { left: "left-0", center: "left-1/2 -translate-x-1/2", right: "right-0" };

/** Small bar chart with a hover/tap tooltip on each bar and a screen-reader label. Same style as the main HavnLine admin. */
export function BarChart({ bars, height = 120, ariaLabel, color = "#93B4F5", currentColor = "#2563EB" }: { bars: Bar[]; height?: number; ariaLabel: string; color?: string; currentColor?: string }) {
  const [hover, setHover] = useState<string | null>(null);
  const max = Math.max(1, ...bars.map((b) => b.value));
  return (
    <div role="img" aria-label={ariaLabel}>
      <div className="relative flex items-end gap-[3px] border-b border-border" style={{ height }}>
        {bars.map((b, i) => {
          const pct = b.value === 0 ? 0 : Math.max(4, (b.value / max) * 100);
          return (
            <div
              key={b.key}
              className="relative flex h-full flex-1 cursor-default items-end justify-center"
              onMouseEnter={() => setHover(b.key)}
              onMouseLeave={() => setHover(null)}
              onClick={() => setHover((h) => (h === b.key ? null : b.key))}
            >
              <div className="w-full max-w-[34px] rounded-t-[4px] transition-[height] duration-500" style={{ height: `${pct}%`, background: b.current ? currentColor : color, opacity: hover && hover !== b.key ? 0.55 : 1 }} />
              {b.value === 0 && <div className="absolute bottom-0 h-[2px] w-full max-w-[34px] rounded bg-border" />}
              {hover === b.key && (
                <div className={`pointer-events-none absolute bottom-full z-10 mb-2 ${ALIGN[alignOf(i, bars.length)]} whitespace-nowrap rounded-lg bg-ink px-2.5 py-1.5 text-[11.5px] text-white shadow-popover`}>
                  <div className="font-semibold">{b.tooltip[0]}</div>
                  {b.tooltip.slice(1).map((l) => <div key={l} className="text-[#B8C0D0]">{l}</div>)}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex gap-[3px]">
        {bars.map((b) => <div key={b.key} className={`flex min-w-0 flex-1 justify-center whitespace-nowrap text-[10.5px] ${b.current ? "font-semibold text-text" : "text-text-faint"}`}><span>{b.label}</span></div>)}
      </div>
    </div>
  );
}

/** A ring showing progress toward a goal, with whatever you put in the middle. */
export function ProgressRing({ value, size = 96, stroke = 9, color = "#2563EB", track = "#EEF0F3", children }: { value: number; size?: number; stroke?: number; color?: string; track?: string; children?: React.ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} style={{ transition: "stroke-dashoffset .6s ease" }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}
