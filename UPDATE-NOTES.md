# HavnLine Sales Portfolio: Dec 16, 2026 update

## Before you deploy

1. **Run the database update.** In Supabase, open SQL Editor and run
   `lib/database/migrations/004_calls_slowtimes_security.sql`.
   - Run it *after* `002_progression.sql` and `003_rank_commission.sql`. If you've already run those, just run 004.
   - It is safe to run more than once.
2. **Check these settings in Vercel** (Project → Settings → Environment Variables):
   - `NEXT_PUBLIC_SITE_URL`: the live address, e.g. `https://sales.havnline.com` (no slash at the end). Twilio's signature check and call links use it.
   - `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`: needed for the Call button and HavnLine numbers.
   - `TWILIO_INTELLIGENCE_SERVICE_SID`: only needed for call transcripts.
3. **If a salesperson already has a Twilio number** from before this update, set that number's "A call comes in" webhook in Twilio to
   `https://<your site>/api/webhooks/twilio/inbound` (HTTP POST), so leads calling back get through to them. New numbers set up from the Salespeople page get this automatically.

## What's new

- **Best time to call.** Every lead has a slow window: when the business is usually quiet.
  - It starts from a default for the type of business (restaurants Mon–Thu 2–4:30 PM, salons Tue–Thu 10 AM–12 PM, auto shops Mon–Fri 1–3 PM, dental/medical Mon–Fri 1–2 PM, retail and everything else Mon–Fri 10–11:30 AM).
  - It uses the business's own time zone, worked out from its state.
  - The salesperson or admin can change it on the lead page ("Best time to call" → Change), or go back to the default.
- **Calling order.** My Leads, the overview's "Call next" list and the admin Leads table are sorted by slow time:
  - Leads that are slow right now come first, the one closing soonest at the top.
  - The rest follow by when their slow window starts.
  - Closed leads go last.
  - Times in lists are on Detroit time. The admin list has a "Slow right now" filter.
- **Call button.** On a lead, the salesperson presses Call:
  1. Their own phone rings.
  2. When they answer, they're connected to the lead from their HavnLine number.
  3. The lead hears "This call may be recorded."
  4. The finished call is counted on the lead and in Activity automatically.
  5. A lead calling that number back is forwarded to the salesperson.
- **Paying customer step.** When a trial lead pays, the admin presses "They paid: mark as paying customer". That is the sale that counts toward the salesperson's rank and commissions.
- **Salespeople page.**
  - Add a salesperson; a strong temporary password is shown once, ready to copy.
  - Set up their HavnLine number, reset their password, or deactivate/reactivate them.

## Fixes

- **Salesperson access.**
  - A salesperson could change any field on their leads through the database directly, including the payment date that decides rank and commissions. Now they can only change contact and status fields, and only between sales stages.
  - Only an admin can mark a lead paying, and only an admin can create or pay commissions.
- **Deactivated accounts** lose access right away, even if they were still logged in.
- **Commissions.**
  - Pressing "first month complete" again no longer resets a paid commission to pending.
  - The second month needs the first month done first.
- **Long lists.**
  - Lists and the duplicate check on import no longer stop at 1,000 leads.
  - Import takes up to 5,000 rows and reports duplicates and blank rows.
- **Leads with payment history** can't be deleted, so commission records aren't lost.
- **Denied promotions** no longer come back by themselves.
- **Errors show up on the lead page** instead of failing silently.
- **Phones.**
  - Phone numbers are stored in one +1 format.
  - The lead page fits a phone screen.
- **Security headers** were added.
