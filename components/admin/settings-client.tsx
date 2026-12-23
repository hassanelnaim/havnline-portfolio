"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  PhoneCall, ShieldCheck, AlertTriangle, Search, Loader2, Check, Copy, RefreshCw, PhoneOutgoing, Timer, Wallet, Clock, Users, Plus, Trash2,
  UserPlus, KeyRound, Power, PowerOff, ListChecks, RotateCcw,
} from "lucide-react";
import type { AppSettings } from "@/lib/settings";
import type { AccountHealth, AvailableNumber, OwnedNumber } from "@/lib/integrations/twilio";
import type { SlowRule } from "@/lib/slowTimes";
import {
  checkTwilioAction, searchNumbersAction, buyTeamNumberAction, listAccountNumbersAction, useExistingNumberAction, testCallAction, saveCallingRulesAction,
  saveDefaultCommissionAction, saveSlowRulesAction, resetSlowRulesAction, createAdminAction, setAdminActiveAction, resetAdminPasswordAction,
} from "@/app/actions/settings";
import { Section } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { formatPhone, initials } from "@/lib/format";
import { cn } from "@/lib/utils";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
type AdminRow = { id: string; full_name: string; email: string; is_active: boolean; phone: string | null };

function Pill({ tone, children }: { tone: "success" | "warning" | "danger" | "neutral"; children: React.ReactNode }) {
  const cls = { success: "bg-success-soft text-success", warning: "bg-warning-soft text-warning", danger: "bg-danger-soft text-danger", neutral: "bg-paper text-text-muted" }[tone];
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium", cls)}>{children}</span>;
}

// ---------------------------------------------------------------------------
// Calling
// ---------------------------------------------------------------------------

function CallingSection({ settings, health: initialHealth, envNumber, myPhone }: { settings: AppSettings; health: AccountHealth; envNumber: string | null; myPhone: string }) {
  const router = useRouter();
  const toast = useToast();
  const [, startTransition] = useTransition();
  const [health, setHealth] = useState(initialHealth);
  const [checking, setChecking] = useState(false);
  const [changing, setChanging] = useState(false);
  const [areaCode, setAreaCode] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<{ numbers: AvailableNumber[]; nearby: { areaCode: string; numbers: AvailableNumber[] }[] } | null>(null);
  const [buying, setBuying] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [owned, setOwned] = useState<OwnedNumber[] | null>(null);
  const [confirmBuy, setConfirmBuy] = useState<string | null>(null);
  const [testTo, setTestTo] = useState(myPhone ? formatPhone(myPhone) : "");
  const [testing, setTesting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [secs, setSecs] = useState(String(settings.contactMinSeconds));
  const [fallback, setFallback] = useState(settings.fallbackPhone ? formatPhone(settings.fallbackPhone) : "");
  const [notice, setNotice] = useState<"required_states" | "always">(settings.recordingNotice);
  const [savingRules, setSavingRules] = useState(false);

  const team = settings.teamNumber;
  const showPicker = !team || changing;

  function recheck() {
    setChecking(true);
    startTransition(async () => {
      const r = await checkTwilioAction();
      setChecking(false);
      if ("configured" in r) setHealth(r);
    });
  }
  function search() {
    if (!/^\d{3}$/.test(areaCode)) return setError("Enter a 3-digit area code first.");
    setError(null);
    setSearching(true);
    setResults(null);
    startTransition(async () => {
      const r = await searchNumbersAction(areaCode);
      setSearching(false);
      if (!r.success) return setError(r.error || "Search failed.");
      setResults({ numbers: r.numbers || [], nearby: r.nearby || [] });
    });
  }
  function buy(phone: string) {
    setConfirmBuy(null);
    setBuying(phone);
    setError(null);
    startTransition(async () => {
      const r = await buyTeamNumberAction(phone);
      setBuying(null);
      if (!r.success) return setError(r.error || "Couldn't get that number.");
      toast.success(`${formatPhone(r.phoneNumber)} is now the team number`);
      if (r.warning) toast.error(r.warning);
      setChanging(false);
      setResults(null);
      setAreaCode("");
      router.refresh();
    });
  }
  function loadOwned() {
    setError(null);
    startTransition(async () => {
      const r = await listAccountNumbersAction();
      if (!r.success) return setError(r.error || "Couldn't list the numbers.");
      setOwned(r.numbers || []);
    });
  }
  function useOwned(n: OwnedNumber) {
    setBuying(n.phoneNumber);
    startTransition(async () => {
      const r = await useExistingNumberAction(n.sid);
      setBuying(null);
      if (!r.success) return setError(r.error || "Couldn't use that number.");
      toast.success(`${formatPhone(r.phoneNumber)} is now the team number`);
      if (r.warning) toast.error(r.warning);
      setChanging(false);
      setOwned(null);
      router.refresh();
    });
  }
  function testCall() {
    setTesting(true);
    startTransition(async () => {
      const r = await testCallAction(testTo);
      setTesting(false);
      if (r.success) toast.success("Calling now. Your phone should ring in a few seconds.");
      else toast.error(r.error || "The test call didn't go out.");
    });
  }
  function saveRules() {
    setSavingRules(true);
    startTransition(async () => {
      const r = await saveCallingRulesAction({ contactMinSeconds: Number(secs), fallbackPhone: fallback, recordingNotice: notice });
      setSavingRules(false);
      if (r.success) { toast.success("Calling rules saved"); router.refresh(); }
      else toast.error(r.error || "Couldn't save.");
    });
  }

  const NumberRow = ({ n }: { n: AvailableNumber }) => (
    <li className="flex items-center justify-between gap-3 px-4 py-3">
      <div>
        <div className="tabular text-[15px] font-semibold text-ink">{formatPhone(n.phoneNumber)}</div>
        <div className="text-[12px] text-text-faint">{[n.locality, n.region].filter(Boolean).join(", ") || "Local number"}</div>
      </div>
      <Button size="sm" variant="brand" onClick={() => (team ? setConfirmBuy(n.phoneNumber) : buy(n.phoneNumber))} disabled={!!buying} data-testid="buy-number">
        {buying === n.phoneNumber ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Getting it…</> : "Get this number"}
      </Button>
    </li>
  );

  return (
    <div className="space-y-5" id="calling">
      <Section
        title="Twilio account"
        icon={ShieldCheck}
        description="The phone company behind HavnLine calls. Its login lives in Vercel, as a secret."
        action={<Button size="sm" variant="outline" onClick={recheck} disabled={checking}>{checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Check again</Button>}
        testId="twilio-health"
      >
        <div className="flex flex-wrap items-start gap-3">
          {health.ok ? <Pill tone={health.type === "Trial" ? "warning" : "success"}><Check className="h-3 w-3" /> {health.type === "Trial" ? "Active (trial)" : "Active"}</Pill> : <Pill tone={health.configured ? "danger" : "warning"}><AlertTriangle className="h-3 w-3" /> {health.configured ? (health.status === "error" ? "Can't connect" : `Account ${health.status}`) : "Not set up"}</Pill>}
          {health.name && <span className="text-[13px] text-text-muted">{health.name}</span>}
          {health.balance && <span className="text-[13px] text-text-muted">Balance: <span className="font-medium text-ink">{health.balance}</span></span>}
        </div>
        <p className={cn("mt-2.5 text-[13px]", health.ok && health.type !== "Trial" ? "text-text-muted" : "text-warning")}>{health.message}</p>
        {!health.ok && (
          <ol className="mt-3 list-decimal space-y-1 pl-5 text-[12.5px] text-text-muted">
            {health.configured ? (
              <>
                <li>Log in at twilio.com/console and check the account&apos;s status and billing, or</li>
                <li>Put the main HavnLine app&apos;s <code className="font-mono text-[12px]">TWILIO_ACCOUNT_SID</code> and <code className="font-mono text-[12px]">TWILIO_AUTH_TOKEN</code> in this project&apos;s Vercel settings and redeploy.</li>
              </>
            ) : (
              <li>In Vercel, add <code className="font-mono text-[12px]">TWILIO_ACCOUNT_SID</code> and <code className="font-mono text-[12px]">TWILIO_AUTH_TOKEN</code> to this project, then redeploy.</li>
            )}
          </ol>
        )}
      </Section>

      <Section title="Team calling number" icon={PhoneCall} description="Salespeople's calls go out from this number, and restaurants that call it back are put through to their salesperson." testId="team-number">
        {team ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="tabular font-display text-[26px] font-semibold tracking-tight text-ink" data-testid="team-number-value">{formatPhone(team.phone)}</span>
            <button onClick={() => { navigator.clipboard?.writeText(team.phone); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-paper px-2.5 py-1 text-[12px] font-medium text-text-muted hover:text-ink">
              {copied ? <><Check className="h-3.5 w-3.5 text-success" /> Copied</> : <><Copy className="h-3.5 w-3.5" /> Copy</>}
            </button>
            <Pill tone="success"><Check className="h-3 w-3" /> Connected</Pill>
          </div>
        ) : envNumber ? (
          <p className="text-[13.5px] text-text-muted">Using <span className="font-semibold text-ink">{formatPhone(envNumber)}</span> from the Vercel setting. Get or pick a number below to manage it here instead.</p>
        ) : (
          <p className="text-[13.5px] text-text-muted">No number yet, so salespeople can&apos;t call. Pick an area code and get one.</p>
        )}

        {showPicker && (
          <div className="mt-4 rounded-xl border border-border bg-paper p-4">
            {team && <p className="mb-3 text-[12.5px] text-warning">The new number is set up first. {team.boughtHere ? "Then the old one is given back to Twilio and stops working." : "The old one stays in your Twilio account but isn't used for the team anymore."}</p>}
            <Label htmlFor="area-code">Area code</Label>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <Input id="area-code" inputMode="numeric" placeholder="e.g. 313" className="w-28" value={areaCode} onChange={(e) => { setAreaCode(e.target.value.replace(/\D/g, "").slice(0, 3)); setError(null); }} onKeyDown={(e) => { if (e.key === "Enter") search(); }} data-testid="area-code" />
              <Button variant="brand" size="sm" className="h-9" onClick={search} disabled={searching || areaCode.length !== 3} data-testid="search-numbers">{searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Find numbers</Button>
              {team && <Button variant="ghost" size="sm" className="h-9" onClick={() => { setChanging(false); setResults(null); setOwned(null); setError(null); }}>Cancel</Button>}
            </div>

            {results && (
              <div className="mt-4" data-testid="number-results">
                {results.numbers.length > 0 ? (
                  <ul className="divide-y divide-border-soft overflow-hidden rounded-xl border border-border bg-card">{results.numbers.map((n) => <NumberRow key={n.phoneNumber} n={n} />)}</ul>
                ) : (
                  <div>
                    <p className="text-[13px] text-text">Twilio has no {areaCode} numbers right now.{results.nearby.length ? " These nearby area codes do:" : " Try another area code, or try again tomorrow."}</p>
                    {results.nearby.map((g) => (
                      <div key={g.areaCode} className="mt-3">
                        <div className="mb-1.5 text-[12px] font-semibold uppercase tracking-wide text-text-faint">{g.areaCode}</div>
                        <ul className="divide-y divide-border-soft overflow-hidden rounded-xl border border-border bg-card">{g.numbers.map((n) => <NumberRow key={n.phoneNumber} n={n} />)}</ul>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="mt-4 border-t border-border pt-3">
              {owned === null ? (
                <button onClick={loadOwned} className="text-[12.5px] font-medium text-brand hover:underline" data-testid="load-owned">Or use a number already in your Twilio account</button>
              ) : owned.length === 0 ? (
                <p className="text-[12.5px] text-text-muted">There are no numbers in this Twilio account yet.</p>
              ) : (
                <div>
                  <div className="mb-1.5 text-[12px] font-semibold uppercase tracking-wide text-text-faint">Numbers in your account</div>
                  <ul className="divide-y divide-border-soft overflow-hidden rounded-xl border border-border bg-card">
                    {owned.map((n) => (
                      <li key={n.sid} className="flex items-center justify-between gap-3 px-4 py-3">
                        <div className="min-w-0">
                          <div className="tabular text-[14px] font-semibold text-ink">{formatPhone(n.phoneNumber)}</div>
                          <div className="truncate text-[12px] text-text-faint">{n.pointsHere ? "Already points at the sales portfolio" : n.voiceUrl ? `Answers calls at ${n.voiceUrl.replace(/^https?:\/\//, "").slice(0, 48)}` : "Not used for calls yet"}</div>
                        </div>
                        <Button size="sm" variant="outline" disabled={!!buying || team?.sid === n.sid} onClick={() => useOwned(n)}>{team?.sid === n.sid ? "In use" : "Use this"}</Button>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-[12px] text-warning">Only pick a number nothing else answers. A number that answers somewhere else (like a restaurant&apos;s AI) will stop doing that.</p>
                </div>
              )}
            </div>
          </div>
        )}
        {error && <p className="mt-3 text-[13px] text-danger" role="alert" data-testid="number-error">{error}</p>}
        {team && !changing && <button onClick={() => setChanging(true)} className="mt-3 text-[12.5px] font-medium text-text-muted underline-offset-2 hover:text-ink hover:underline" data-testid="change-number">Change number</button>}
      </Section>

      <Section title="Test call" icon={PhoneOutgoing} description="Rings a phone from the team number and plays a short message.">
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-full sm:w-56"><Label htmlFor="test-to">Phone to ring</Label><Input id="test-to" inputMode="tel" className="mt-1.5" value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="(313) 555-0123" /></div>
          <Button variant="outline" className="h-9" onClick={testCall} disabled={testing || !(team || envNumber)} data-testid="test-call">{testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <PhoneOutgoing className="h-4 w-4" />} Ring it</Button>
        </div>
      </Section>

      <Section title="Calling rules" icon={Timer}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="secs">Seconds for a call to count as verified</Label>
            <Input id="secs" type="number" min={5} max={600} className="mt-1.5 w-32" value={secs} onChange={(e) => setSecs(e.target.value)} data-testid="contact-seconds" />
            <p className="mt-1.5 text-[12px] text-text-faint">The restaurant has to answer and stay on this long. Only verified calls move a lead to Contacted.</p>
          </div>
          <div>
            <Label htmlFor="fallback">Backup phone (optional)</Label>
            <Input id="fallback" inputMode="tel" className="mt-1.5" value={fallback} onChange={(e) => setFallback(e.target.value)} placeholder="Office phone" />
            <p className="mt-1.5 text-[12px] text-text-faint">Rings when someone who isn&apos;t a lead calls the team number. Blank plays a short &quot;we&apos;ll call you back&quot; message.</p>
          </div>
        </div>
        <fieldset className="mt-5" data-testid="recording-notice">
          <legend className="text-[13px] font-medium text-text">Recording notice</legend>
          <p className="mt-0.5 text-[12px] text-text-faint">Calls are recorded. A robot voice saying so the moment a restaurant answers makes the call sound like spam, so by default it only plays where the law requires everyone on the call to agree.</p>
          <div className="mt-2 space-y-2">
            <label className={cn("flex cursor-pointer items-start gap-2.5 rounded-xl border p-3", notice === "required_states" ? "border-brand bg-brand-50" : "border-border")}>
              <input type="radio" name="notice" className="mt-0.5" checked={notice === "required_states"} onChange={() => setNotice("required_states")} />
              <span><span className="block text-[13px] font-medium text-ink">Only in states that require it</span><span className="block text-[12px] text-text-muted">Michigan restaurants hear the salesperson the instant they pick up. Restaurants in all-party-consent states (CA, CT, DE, FL, IL, MD, MA, MT, NV, NH, PA, WA), or with no state on file, hear &quot;This call may be recorded&quot; first.</span></span>
            </label>
            <label className={cn("flex cursor-pointer items-start gap-2.5 rounded-xl border p-3", notice === "always" ? "border-brand bg-brand-50" : "border-border")}>
              <input type="radio" name="notice" className="mt-0.5" checked={notice === "always"} onChange={() => setNotice("always")} />
              <span><span className="block text-[13px] font-medium text-ink">On every call</span><span className="block text-[12px] text-text-muted">Every restaurant hears the notice before the salesperson is connected.</span></span>
            </label>
          </div>
          <p className="mt-2 text-[11.5px] text-text-faint">This is a practical default, not legal advice. Check with a lawyer if you call outside Michigan a lot.</p>
        </fieldset>
        <div className="mt-4"><Button variant="brand" size="sm" onClick={saveRules} disabled={savingRules} data-testid="save-calling-rules">Save</Button></div>
      </Section>

      <Dialog open={!!confirmBuy} onOpenChange={(o) => !o && setConfirmBuy(null)}>
        <DialogContent>
          <DialogTitle className="font-display text-[17px] font-semibold text-ink">Switch to {formatPhone(confirmBuy)}?</DialogTitle>
          <DialogDescription className="mt-2 text-[13px] text-text-muted">
            {team?.boughtHere ? `Once the new number works, ${formatPhone(team.phone)} is given back to Twilio. Restaurants who saved the old number won't reach the team.` : `${formatPhone(team?.phone)} stays in your Twilio account but stops being the team number.`}
          </DialogDescription>
          <div className="mt-5 flex gap-2">
            <Button variant="brand" onClick={() => confirmBuy && buy(confirmBuy)}>Switch numbers</Button>
            <Button variant="outline" onClick={() => setConfirmBuy(null)}>Cancel</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Commission default
// ---------------------------------------------------------------------------

function MoneySection({ defaultCommission }: { defaultCommission: number }) {
  const router = useRouter();
  const toast = useToast();
  const [, startTransition] = useTransition();
  const [amount, setAmount] = useState(String(defaultCommission));
  const [saving, setSaving] = useState(false);
  return (
    <Section title="Commission" icon={Wallet} description="What each of a customer's first two paid months earns the salesperson. A rank's own amount, or a salesperson's custom amount, wins over this.">
      <div className="flex flex-wrap items-end gap-2">
        <div><Label htmlFor="def-comm">Default per paid month ($)</Label><Input id="def-comm" type="number" min={0} step="0.01" className="mt-1.5 w-36" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
        <Button variant="brand" size="sm" className="h-9" disabled={saving} onClick={() => { setSaving(true); startTransition(async () => { const r = await saveDefaultCommissionAction(Number(amount)); setSaving(false); if (r.success) { toast.success("Default commission saved"); router.refresh(); } else toast.error(r.error || "Couldn't save."); }); }}>Save</Button>
      </div>
      <p className="mt-2 text-[12px] text-text-faint">Only new commissions use the new amount. Change existing ones on the Commissions page.</p>
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Best times to call
// ---------------------------------------------------------------------------

function SlowRulesSection({ rules: initial }: { rules: SlowRule[] }) {
  const router = useRouter();
  const toast = useToast();
  const [, startTransition] = useTransition();
  const [rules, setRules] = useState<(SlowRule & { words: string })[]>(initial.map((r) => ({ ...r, words: r.keywords.join(", ") })));
  const [saving, setSaving] = useState(false);
  const update = (i: number, patch: Partial<SlowRule & { words: string }>) => setRules((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const toggleDay = (i: number, d: number) => update(i, { days: rules[i].days.includes(d) ? rules[i].days.filter((x) => x !== d) : [...rules[i].days, d].sort() });

  function save() {
    setSaving(true);
    startTransition(async () => {
      const r = await saveSlowRulesAction(rules.map(({ words, ...rest }) => ({ ...rest, keywords: words.split(",").map((w) => w.trim()).filter(Boolean) })));
      setSaving(false);
      if (r.success) { toast.success("Best times saved. Lead lists use them now."); router.refresh(); }
      else toast.error(r.error || "Couldn't save.");
    });
  }

  return (
    <Section
      title="Default best times to call"
      icon={Clock}
      description="Used for every lead that doesn't have its own best time. A lead matches the first rule with a word found in its type (like “Restaurant - Pizza”). Times are in the lead's own time zone."
      action={<Button size="sm" variant="ghost" onClick={() => startTransition(async () => { const r = await resetSlowRulesAction(); if (r.success) { toast.success("Back to the original best times"); window.location.reload(); } })}><RotateCcw className="h-3.5 w-3.5" /> Reset</Button>}
      testId="slow-rules"
    >
      <div className="space-y-3">
        {rules.map((r, i) => {
          const catchAll = r.words.trim() === "";
          return (
            <div key={i} className="rounded-xl border border-border p-4" data-testid="slow-rule">
              <div className="flex flex-wrap items-center gap-2">
                <Input aria-label="Rule name" className="h-8 w-48 font-semibold" value={r.label} onChange={(e) => update(i, { label: e.target.value })} />
                {catchAll && <Pill tone="neutral">Everything else</Pill>}
                <button onClick={() => setRules((rs) => rs.filter((_, j) => j !== i))} className="ml-auto rounded-md p-1.5 text-text-faint hover:bg-paper hover:text-danger" aria-label={`Remove ${r.label}`}><Trash2 className="h-4 w-4" /></button>
              </div>
              <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto]">
                <div>
                  <Label>Words to match (comma separated)</Label>
                  <Input className="mt-1.5" value={r.words} onChange={(e) => update(i, { words: e.target.value })} placeholder="Leave empty for every other type" />
                </div>
                <div className="flex items-end gap-2">
                  <div><Label>From</Label><Input type="time" className="mt-1.5 w-[118px]" value={r.start} onChange={(e) => update(i, { start: e.target.value })} /></div>
                  <div><Label>To</Label><Input type="time" className="mt-1.5 w-[118px]" value={r.end} onChange={(e) => update(i, { end: e.target.value })} /></div>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {DAYS.map((d, k) => (
                  <button key={d} type="button" onClick={() => toggleDay(i, k)} aria-pressed={r.days.includes(k)} className={cn("h-8 min-w-[42px] rounded-lg border px-2 text-[12px] font-medium", r.days.includes(k) ? "border-brand bg-brand-soft text-brand-dark" : "border-border text-text-muted")}>{d}</button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => setRules((rs) => [...rs.filter((r) => r.words.trim()), { label: "New type", keywords: [], words: "", start: "14:00", end: "16:00", days: [1, 2, 3, 4, 5], reason: "" }, ...rs.filter((r) => !r.words.trim())])}><Plus className="h-4 w-4" /> Add a rule</Button>
        <Button variant="brand" size="sm" onClick={save} disabled={saving} data-testid="save-slow-rules">Save best times</Button>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Admins
// ---------------------------------------------------------------------------

function AdminsSection({ admins, meId }: { admins: AdminRow[]; meId: string }) {
  const router = useRouter();
  const toast = useToast();
  const [, startTransition] = useTransition();
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ fullName: "", email: "", phone: "" });
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState<{ email: string; password: string } | null>(null);
  const [busy, setBusy] = useState(false);

  function create() {
    setBusy(true);
    setError(null);
    startTransition(async () => {
      const r = await createAdminAction(form);
      setBusy(false);
      if (!r.success || !r.tempPassword) return setError(r.error || "Couldn't add them.");
      setShown({ email: form.email, password: r.tempPassword });
      setForm({ fullName: "", email: "", phone: "" });
      router.refresh();
    });
  }
  function act(fn: () => Promise<{ success: boolean; error?: string; tempPassword?: string }>, done: string, email?: string) {
    startTransition(async () => {
      const r = await fn();
      if (!r.success) return toast.error(r.error || "That didn't work.");
      if (r.tempPassword && email) setShown({ email, password: r.tempPassword });
      else toast.success(done);
      router.refresh();
    });
  }

  return (
    <Section title="Admins" icon={Users} description="Admins can see and change everything in the portfolio." action={<Button size="sm" variant="brand" onClick={() => { setAdding(true); setShown(null); setError(null); }} data-testid="add-admin"><UserPlus className="h-4 w-4" /> Add admin</Button>} testId="admins">
      <ul className="divide-y divide-border-soft">
        {admins.map((a) => (
          <li key={a.id} className={cn("flex flex-wrap items-center gap-3 py-3", !a.is_active && "opacity-60")} data-testid="admin-row">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[12px] font-semibold text-brand-dark">{initials(a.full_name)}</span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-[14px] font-medium text-ink">{a.full_name}{a.id === meId && <Pill tone="neutral">You</Pill>}{!a.is_active && <Pill tone="neutral">Deactivated</Pill>}</div>
              <div className="truncate text-[12.5px] text-text-muted">{a.email}</div>
            </div>
            {a.id !== meId && (
              <div className="flex gap-1">
                <Button size="sm" variant="ghost" title="Reset password" aria-label="Reset password" disabled={!a.is_active} onClick={() => act(() => resetAdminPasswordAction(a.id), "", a.email)}><KeyRound className="h-3.5 w-3.5" /></Button>
                {a.is_active
                  ? <Button size="sm" variant="ghost" title="Deactivate" aria-label="Deactivate" onClick={() => act(() => setAdminActiveAction(a.id, false), `${a.full_name} deactivated`)} data-testid="deactivate-admin"><PowerOff className="h-3.5 w-3.5 text-danger" /></Button>
                  : <Button size="sm" variant="ghost" title="Reactivate" aria-label="Reactivate" onClick={() => act(() => setAdminActiveAction(a.id, true), `${a.full_name} reactivated`)}><Power className="h-3.5 w-3.5 text-success" /></Button>}
              </div>
            )}
          </li>
        ))}
      </ul>

      <Dialog open={adding || !!shown} onOpenChange={(o) => { if (!o) { setAdding(false); setShown(null); } }}>
        <DialogContent>
          {shown ? (
            <>
              <DialogTitle className="font-display text-[17px] font-semibold text-ink">Temporary password</DialogTitle>
              <DialogDescription className="mt-1 text-[13px] text-text-muted">Give this to {shown.email}. It&apos;s shown only once.</DialogDescription>
              <div className="mt-4 rounded-xl border border-border bg-paper px-4 py-3 font-mono text-[15px] text-ink" data-testid="admin-temp-password">{shown.password}</div>
              <div className="mt-5 flex justify-end"><Button variant="brand" onClick={() => { setShown(null); setAdding(false); }}>Done</Button></div>
            </>
          ) : (
            <>
              <DialogTitle className="font-display text-[17px] font-semibold text-ink">Add an admin</DialogTitle>
              <DialogDescription className="mt-1 text-[13px] text-text-muted">They&apos;ll be able to do everything you can.</DialogDescription>
              <div className="mt-4 space-y-3">
                <div><Label htmlFor="a-name">Name</Label><Input id="a-name" className="mt-1.5" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></div>
                <div><Label htmlFor="a-email">Email</Label><Input id="a-email" type="email" className="mt-1.5" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
                <div><Label htmlFor="a-phone">Cell (optional)</Label><Input id="a-phone" inputMode="tel" className="mt-1.5" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
              </div>
              {error && <p className="mt-3 text-[12.5px] text-danger">{error}</p>}
              <div className="mt-5 flex justify-end gap-2">
                <Button variant="outline" onClick={() => setAdding(false)}>Cancel</Button>
                <Button variant="brand" onClick={create} disabled={busy || !form.fullName.trim() || !form.email.trim()} data-testid="create-admin">{busy ? "Adding…" : "Add admin"}</Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Section>
  );
}

export function SettingsClient({ settings, health, envNumber, admins, me }: { settings: AppSettings; health: AccountHealth; envNumber: string | null; admins: AdminRow[]; me: { id: string; phone: string } }) {
  const links: [string, string, typeof PhoneCall][] = [["#calling", "Calling", PhoneCall], ["#money", "Commission", Wallet], ["#best-times", "Best times", ListChecks], ["#admins", "Admins", Users]];
  return (
    <div>
      <nav className="mb-5 flex flex-wrap gap-1.5" aria-label="Settings sections">
        {links.map(([href, label, Icon]) => <a key={href} href={href} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-[12.5px] font-medium text-text-muted hover:text-ink"><Icon className="h-3.5 w-3.5" /> {label}</a>)}
      </nav>
      <CallingSection settings={settings} health={health} envNumber={envNumber} myPhone={me.phone} />
      <div className="mt-5" id="money"><MoneySection defaultCommission={settings.defaultCommission} /></div>
      <div className="mt-5" id="best-times"><SlowRulesSection rules={settings.slowRules} /></div>
      <div className="mt-5" id="admins"><AdminsSection admins={admins} meId={me.id} /></div>
    </div>
  );
}
