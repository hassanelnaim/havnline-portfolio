/** Shown while a page loads, shaped like the real page so nothing jumps. */
export function PageSkeleton() {
  const bar = "animate-pulse rounded-lg bg-border-soft";
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className={`${bar} h-8 w-56`} />
      <div className={`${bar} mt-3 h-4 w-80 max-w-full`} />
      <div className="mt-7 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-[118px] rounded-2xl border border-border bg-card p-5"><div className={`${bar} h-3.5 w-24`} /><div className={`${bar} mt-5 h-7 w-16`} /></div>)}
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-[1.45fr_1fr]">
        <div className="h-72 rounded-2xl border border-border bg-card p-5"><div className={`${bar} h-4 w-32`} />{[0, 1, 2, 3].map((i) => <div key={i} className={`${bar} mt-5 h-9 w-full`} />)}</div>
        <div className="h-72 rounded-2xl border border-border bg-card p-5"><div className={`${bar} h-4 w-28`} /><div className={`${bar} mt-6 h-40 w-full`} /></div>
      </div>
    </div>
  );
}
