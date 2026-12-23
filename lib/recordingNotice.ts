/**
 * Whether a restaurant should hear "This call may be recorded" before the
 * salesperson is connected.
 *
 * Most US states, including Michigan, are generally treated as one-party
 * consent: someone on the call may record it. A few require everyone on the
 * call to agree; restaurants there still hear the notice. This is a
 * practical default, not legal advice. Admins can switch to "always" in
 * Settings → Calling.
 */

export type RecordingNoticeMode = "required_states" | "always";

/** States commonly treated as requiring everyone on a phone call to consent to recording. */
export const ALL_PARTY_STATES = ["CA", "CT", "DE", "FL", "IL", "MD", "MA", "MT", "NV", "NH", "PA", "WA"];

/** Michigan area codes, for leads saved without a state. */
const MICHIGAN_AREA_CODES = ["231", "248", "269", "278", "313", "517", "586", "616", "679", "734", "810", "906", "947", "989"];

const STATE_NAMES: Record<string, string> = {
  CALIFORNIA: "CA", CONNECTICUT: "CT", DELAWARE: "DE", FLORIDA: "FL", ILLINOIS: "IL", MARYLAND: "MD", MASSACHUSETTS: "MA",
  MONTANA: "MT", NEVADA: "NV", "NEW HAMPSHIRE": "NH", PENNSYLVANIA: "PA", WASHINGTON: "WA", MICHIGAN: "MI",
};

function stateCode(state: string | null | undefined): string | null {
  const s = (state || "").trim().toUpperCase();
  if (!s) return null;
  if (s.length === 2) return s;
  return STATE_NAMES[s] || s;
}

export function needsRecordingNotice(lead: { state?: string | null; phone?: string | null }, mode: RecordingNoticeMode = "required_states"): boolean {
  if (mode === "always") return true;
  let code = stateCode(lead.state);
  if (!code) {
    const digits = (lead.phone || "").replace(/\D/g, "");
    const area = (digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits).slice(0, 3);
    if (MICHIGAN_AREA_CODES.includes(area)) code = "MI";
  }
  // Unknown state: play it, to be safe.
  if (!code) return true;
  return ALL_PARTY_STATES.includes(code);
}
