/**
 * When a business is usually slow: the best time to call the owner.
 *
 * Each business can have its own window (slow_start, slow_end,
 * slow_days). Without one, a default for its type is used, so a fresh
 * import is already sorted sensibly. Times are in the business's own
 * time zone (from its state), so a Chicago lead's 2 PM is 3 PM in
 * Detroit and sorts that way.
 */

export interface SlowWindow {
  start: string; // "14:00"
  end: string; // "16:30"
  days: number[]; // 0 = Sunday … 6 = Saturday
  timezone: string;
  isDefault: boolean;
  /** Why this default, for the screen ("Restaurants: between lunch and dinner"). */
  reason: string;
}

/**
 * A best-time default for a type of business. Rules are tried in order and
 * the first whose keywords appear in the lead's "industry" wins; a rule with
 * no keywords catches everything else. Admins edit these in Settings.
 */
export interface SlowRule {
  label: string;
  keywords: string[];
  start: string;
  end: string;
  days: number[];
  reason: string;
}

const MON_FRI = [1, 2, 3, 4, 5];

export const DEFAULT_RULES: SlowRule[] = [
  { label: "Restaurants", keywords: ["restaurant", "food", "pizza", "coney", "diner", "cafe", "café", "grill", "bar", "pub", "bakery", "deli", "wings", "burger", "taco", "sushi", "chinese", "thai", "indian", "mexican", "bbq", "kitchen", "catering"], start: "14:00", end: "16:30", days: [1, 2, 3, 4], reason: "Restaurants: between lunch and dinner, Monday to Thursday" },
  { label: "Salons and barbers", keywords: ["salon", "barber", "spa", "nail", "beauty", "lash", "brow", "tattoo"], start: "10:00", end: "12:00", days: [2, 3, 4], reason: "Salons and barbers: weekday mornings, Tuesday to Thursday" },
  { label: "Auto shops", keywords: ["auto", "mechanic", "tire", "collision", "car wash", "oil change", "body shop"], start: "13:00", end: "15:00", days: MON_FRI, reason: "Auto shops: early afternoon on weekdays" },
  { label: "Offices", keywords: ["dental", "dentist", "medical", "clinic", "chiro", "doctor", "physio", "therapy", "vet", "optometr"], start: "13:00", end: "14:00", days: MON_FRI, reason: "Offices: right after lunch on weekdays" },
  { label: "Shops", keywords: ["retail", "store", "shop", "boutique", "florist", "gift"], start: "10:00", end: "11:30", days: MON_FRI, reason: "Shops: weekday mornings, before the lunch crowd" },
  { label: "Everything else", keywords: [], start: "10:00", end: "11:30", days: MON_FRI, reason: "Weekday mornings, after the morning rush" },
];

/** Whole-word-ish match: "bar" matches "Bar & Grill" but not "barber". */
function hasKeyword(industry: string, keyword: string): boolean {
  const k = keyword.trim().toLowerCase();
  if (!k) return false;
  const esc = k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z])${esc}`, "i").test(industry);
}

/** The main time zone of each state. States split across zones get the one most of their people live in. */
const STATE_TZ: Record<string, string> = {
  AL: "America/Chicago", AK: "America/Anchorage", AZ: "America/Phoenix", AR: "America/Chicago", CA: "America/Los_Angeles",
  CO: "America/Denver", CT: "America/New_York", DE: "America/New_York", DC: "America/New_York", FL: "America/New_York",
  GA: "America/New_York", HI: "Pacific/Honolulu", ID: "America/Boise", IL: "America/Chicago", IN: "America/Indiana/Indianapolis",
  IA: "America/Chicago", KS: "America/Chicago", KY: "America/New_York", LA: "America/Chicago", ME: "America/New_York",
  MD: "America/New_York", MA: "America/New_York", MI: "America/Detroit", MN: "America/Chicago", MS: "America/Chicago",
  MO: "America/Chicago", MT: "America/Denver", NE: "America/Chicago", NV: "America/Los_Angeles", NH: "America/New_York",
  NJ: "America/New_York", NM: "America/Denver", NY: "America/New_York", NC: "America/New_York", ND: "America/Chicago",
  OH: "America/New_York", OK: "America/Chicago", OR: "America/Los_Angeles", PA: "America/New_York", RI: "America/New_York",
  SC: "America/New_York", SD: "America/Chicago", TN: "America/Chicago", TX: "America/Chicago", UT: "America/Denver",
  VT: "America/New_York", VA: "America/New_York", WA: "America/Los_Angeles", WV: "America/New_York", WI: "America/Chicago", WY: "America/Denver",
};

const STATE_NAMES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO", connecticut: "CT", delaware: "DE",
  florida: "FL", georgia: "GA", hawaii: "HI", idaho: "ID", illinois: "IL", indiana: "IN", iowa: "IA", kansas: "KS", kentucky: "KY",
  louisiana: "LA", maine: "ME", maryland: "MD", massachusetts: "MA", michigan: "MI", minnesota: "MN", mississippi: "MS", missouri: "MO",
  montana: "MT", nebraska: "NE", nevada: "NV", "new hampshire": "NH", "new jersey": "NJ", "new mexico": "NM", "new york": "NY",
  "north carolina": "NC", "north dakota": "ND", ohio: "OH", oklahoma: "OK", oregon: "OR", pennsylvania: "PA", "rhode island": "RI",
  "south carolina": "SC", "south dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT", vermont: "VT", virginia: "VA",
  washington: "WA", "west virginia": "WV", wisconsin: "WI", wyoming: "WY", "district of columbia": "DC",
};

export const HOME_TZ = "America/Detroit";

export function timezoneForState(state: string | null | undefined): string {
  const s = (state || "").trim();
  const code = s.length === 2 ? s.toUpperCase() : STATE_NAMES[s.toLowerCase()];
  return (code && STATE_TZ[code]) || HOME_TZ;
}

export function defaultSlowWindow(industry: string | null | undefined, rules: SlowRule[] = DEFAULT_RULES): { start: string; end: string; days: number[]; reason: string } {
  const text = industry || "";
  const rule = rules.find((r) => r.keywords.some((k) => hasKeyword(text, k))) || rules.find((r) => r.keywords.length === 0) || DEFAULT_RULES[DEFAULT_RULES.length - 1];
  return { start: rule.start, end: rule.end, days: rule.days, reason: rule.reason };
}

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)/;
const toMinutes = (t: string) => {
  const m = HHMM.exec(t);
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
};

export function slowWindowFor(b: {
  industry?: string | null;
  state?: string | null;
  timezone?: string | null;
  slow_start?: string | null;
  slow_end?: string | null;
  slow_days?: number[] | null;
}, rules?: SlowRule[]): SlowWindow {
  const timezone = b.timezone || timezoneForState(b.state);
  const own = b.slow_start && b.slow_end && HHMM.test(b.slow_start) && HHMM.test(b.slow_end) && toMinutes(b.slow_end) > toMinutes(b.slow_start);
  if (own) {
    const days = (b.slow_days && b.slow_days.length ? b.slow_days : MON_FRI).filter((d) => d >= 0 && d <= 6);
    return { start: b.slow_start!.slice(0, 5), end: b.slow_end!.slice(0, 5), days, timezone, isDefault: false, reason: "Set for this business" };
  }
  const d = defaultSlowWindow(b.industry, rules);
  return { ...d, timezone, isDefault: true };
}

/** The local day of week and minutes past midnight right now in a time zone. */
function localNow(timezone: string, now: Date): { day: number; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: timezone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  return { day, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

export interface SlowStatus {
  /** Slow right now: the best moment to call. */
  slowNow: boolean;
  /** Minutes from now until the window starts (0 when slow now). */
  minutesUntil: number;
  /** Minutes left in the window when slow now. */
  minutesLeft: number;
  /** For lists, on the office (Detroit) clock: "Slow now · until 4:30 PM", "Today 2–4:30 PM", "Tue 2–4:30 PM". */
  label: string;
  /** The window in the business's own time: "Mon–Thu 2–4:30 PM", "Mon–Fri 1–3 PM CST". */
  windowText: string;
}

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function clock(t: string): string {
  const mins = toMinutes(t);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}:${String(m).padStart(2, "0")} ${suffix}` : `${h12} ${suffix}`;
}

function rangeText(start: string, end: string): string {
  const a = clock(start);
  const b = clock(end);
  const sameHalf = a.slice(-2) === b.slice(-2);
  return `${sameHalf ? a.slice(0, -3) : a}–${b}`;
}

export function daysText(days: number[]): string {
  const sorted = [...new Set(days)].sort((x, y) => x - y);
  if (sorted.length === 7) return "Every day";
  // Consecutive run → "Mon–Thu"
  const run = sorted.every((d, i) => i === 0 || d === sorted[i - 1] + 1);
  if (run && sorted.length >= 3) return `${DAY[sorted[0]]}–${DAY[sorted[sorted.length - 1]]}`;
  return sorted.map((d) => DAY[d]).join(", ");
}

function zoneAbbrev(timezone: string, now: Date): string {
  const part = new Intl.DateTimeFormat("en-US", { timeZone: timezone, timeZoneName: "short" }).formatToParts(now).find((p) => p.type === "timeZoneName");
  return part?.value || "";
}

/** Same clock as the office (Detroit): no need to say the zone. */
export function isHomeZone(timezone: string, now: Date = new Date()): boolean {
  return zoneAbbrev(timezone, now) === zoneAbbrev(HOME_TZ, now);
}

/** Clock time of an instant on the office clock (Detroit), e.g. "4:30 PM". */
function officeClock(at: Date): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: HOME_TZ, hour: "numeric", minute: "2-digit" }).format(at).replace(":00", "");
}
function officeRange(from: Date, to: Date): string {
  const a = officeClock(from);
  const b = officeClock(to);
  return a.slice(-2) === b.slice(-2) ? `${a.slice(0, -3)}–${b}` : `${a}–${b}`;
}
function officeDayLabel(at: Date, now: Date): string {
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: HOME_TZ }).format(d);
  if (day(at) === day(now)) return "Today";
  if (day(at) === day(new Date(now.getTime() + 86400000))) return "Tomorrow";
  return new Intl.DateTimeFormat("en-US", { timeZone: HOME_TZ, weekday: "short" }).format(at);
}

/**
 * Where a business stands against its slow window right now. The window is
 * kept in the business's own time zone; the label is on the office clock
 * (Detroit), so every lead in a list reads on the same clock the caller has.
 */
export function slowStatus(w: SlowWindow, now: Date = new Date()): SlowStatus {
  const { day, minutes } = localNow(w.timezone, now);
  const start = toMinutes(w.start);
  const end = toMinutes(w.end);
  const zone = isHomeZone(w.timezone, now) ? "" : ` ${zoneAbbrev(w.timezone, now)}`;
  const windowText = `${daysText(w.days)} ${rangeText(w.start, w.end)}${zone}`;
  const at = (minsFromNow: number) => new Date(Math.floor(now.getTime() / 60000) * 60000 + minsFromNow * 60000);

  if (w.days.includes(day) && minutes >= start && minutes < end) {
    const left = end - minutes;
    return { slowNow: true, minutesUntil: 0, minutesLeft: left, label: `Slow now · until ${officeClock(at(left))}`, windowText };
  }
  for (let ahead = 0; ahead <= 7; ahead++) {
    const d = (day + ahead) % 7;
    if (!w.days.includes(d)) continue;
    if (ahead === 0 && minutes >= start) continue;
    const minutesUntil = ahead * 1440 + start - minutes;
    const from = at(minutesUntil);
    return { slowNow: false, minutesUntil, minutesLeft: 0, label: `${officeDayLabel(from, now)} ${officeRange(from, at(minutesUntil + end - start))}`, windowText };
  }
  return { slowNow: false, minutesUntil: Number.MAX_SAFE_INTEGER, minutesLeft: 0, label: "No slow time set", windowText };
}

/**
 * Leads in calling order: the ones slow right now first (the window
 * closing soonest first, so nobody's missed), then the rest by how soon
 * their slow time starts.
 */
export function sortBySlowTime<T>(items: T[], windowOf: (item: T) => SlowWindow, now: Date = new Date()): (T & { slow: SlowStatus; window: SlowWindow })[] {
  return items
    .map((item) => {
      const window = windowOf(item);
      return { ...item, window, slow: slowStatus(window, now) };
    })
    .sort((a, b) => {
      if (a.slow.slowNow !== b.slow.slowNow) return a.slow.slowNow ? -1 : 1;
      if (a.slow.slowNow) return a.slow.minutesLeft - b.slow.minutesLeft;
      return a.slow.minutesUntil - b.slow.minutesUntil;
    });
}
