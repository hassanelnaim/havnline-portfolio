export function formatCurrency(amount: number): string {
  return `$${amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** "$1,250" without cents when it's a whole number, for stat tiles. */
export function formatMoneyShort(amount: number): string {
  return Number.isInteger(amount) ? `$${amount.toLocaleString("en-US")}` : formatCurrency(amount);
}

export function formatDate(iso: string | null): string {
  if (!iso) return "—";
  // A plain date is a calendar day: read it at noon UTC so no time zone shifts it a day.
  const d = new Date(iso.length === 10 ? iso + "T12:00:00Z" : iso);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: iso.length === 10 ? "UTC" : "America/Detroit" });
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Detroit" });
}

/**
 * Digits only, with a US leading 1 dropped, so "+1 (248) 555-0100" and
 * "248-555-0100" match as the same number when checking duplicates.
 */
export function normalizePhone(phone: string): string {
  const digits = (phone || "").replace(/\D/g, "");
  return digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
}

/** A US number as +1XXXXXXXXXX, or null if it isn't 10 digits. */
export function toE164(phone: string | null | undefined): string | null {
  const ten = normalizePhone(phone || "");
  return ten.length === 10 ? `+1${ten}` : null;
}

/** "(313) 555-0123" for US numbers; anything else is shown as given. */
export function formatPhone(phone: string | null | undefined): string {
  if (!phone) return "";
  const ten = normalizePhone(phone);
  return ten.length === 10 ? `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}` : phone;
}

/** "example.com" from "https://www.example.com/menu" for display. */
export function displayUrl(url: string | null | undefined): string {
  if (!url) return "";
  return url.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "");
}

/** A link that opens: adds https:// when the URL has no scheme. */
export function hrefUrl(url: string): string {
  return /^https?:\/\//i.test(url) ? url : `https://${url}`;
}

/** "1m 15s", "42s". */
export function formatDuration(seconds: number | null | undefined): string {
  if (!seconds) return "";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m ? `${m}m ${s}s` : `${s}s`;
}

/** "just now", "5 min ago", "3 hr ago", "Yesterday", "Dec 4". */
export function timeAgo(iso: string | null, now: Date = new Date()): string {
  if (!iso) return "—";
  const diff = (now.getTime() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} hr ago`;
  if (diff < 172800) return "Yesterday";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Detroit" });
}

/** Today's date on the office clock (Detroit) as YYYY-MM-DD. */
export function officeToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Detroit" }).format(now);
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
