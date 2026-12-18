# HavnLine Sales Portfolio: Dec 18, 2026 update (full admin)

## Before you deploy
- Run `lib/database/migrations/006_admin_controls.sql` in the Supabase SQL Editor, after 005. It's safe to run more than once.
- No new Vercel settings. `TWILIO_SALES_NUMBER` and `TWILIO_SALES_FALLBACK_PHONE` are now optional backups: set the number and backup phone in **Settings → Calling** instead.

## New in the admin
- **Settings → Calling**
  - See whether the Twilio account is active, and its balance.
  - Get a number by area code. If that area code is sold out, nearby codes are offered.
  - Change the number: the new one is set up first, then the old one is released.
  - Use a number already in the Twilio account.
  - Ring any phone with a test call.
  - Set how many seconds a call needs to count as verified, and a backup phone for callers who aren't leads.
- **Settings → Commission:** the default amount per paid month.
- **Settings → Best times:** edit the default best time to call for each type of business.
- **Settings → Admins:** add admins (same powers as you), reset their passwords, deactivate them. You can't deactivate yourself or the last admin.
- **Salesperson pages:** their Today page as they see it (read-only), their leads, calls, commissions and activity. Edit their name, cell and login email, give them a custom commission amount, reset their password, deactivate them.
- **Leads:** add one by hand, edit any detail, delete from the lead's page, export the list to CSV.
- **Calls:** filter by salesperson and dates, and export to CSV. Change a call's verified result with a reason. Marking it verified moves a New lead to Contacted.
- **Commissions:** change an amount, undo "paid", delete, add a one-off bonus, export to CSV.
- **Progression:** edit milestones and promotions. A new Rewards tab is where you approve and pay milestone rewards.
- **Activity:** every call, status change, note and follow-up, plus every change an admin made, with filters.
- **Reports:** calls, verified calls, new contacts, demos, trials, sales and commission per salesperson for any date range, with CSV.

---

# HavnLine Sales Portfolio: Dec 17, 2026 update (verified calls)

## What changed
- **One shared HavnLine number for the whole team.** No more buying a Twilio number per salesperson.
- **How a call works.** A salesperson presses Call, their own cell rings from the HavnLine number, and when they answer they're connected to the restaurant. The restaurant sees the HavnLine number.
- **Contacted needs a real call.** A lead becomes Contacted only after a tracked call that the restaurant answered and that lasted at least 30 seconds. It moves there on its own.
  - Salespeople can't mark Contacted (or Interested, Demo, Trial, Not interested) by hand on a lead nobody has talked to.
  - They also can't log calls or change call counts. The database refuses it.
- **Callbacks.** When a restaurant calls the HavnLine number back, it rings the salesperson assigned to that restaurant. Callers not in the portfolio go to `TWILIO_SALES_FALLBACK_PHONE` if you set it.
- **Calls page.** Shows what happened with the restaurant: verified (and how long), answered but too short, no answer, or busy.

## Setup
1. **Fix the Twilio account.** The error "account ... is not active" means the Twilio account in Vercel is suspended or closed. Either reactivate it in the Twilio console, or put the main HavnLine app's `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN` into the sales portfolio's Vercel settings.
2. **Pick the team's calling number.**
   - In that Twilio account, buy one local number, or use a spare one. Don't use a number a restaurant's AI receptionist answers.
   - Under the number's Voice settings, set "A call comes in" to Webhook `https://<your sales site>/api/webhooks/twilio/inbound`, HTTP POST.
3. **Set these in Vercel** (sales portfolio project → Settings → Environment Variables):
   - `TWILIO_SALES_NUMBER`: that number, like `+13135550100`.
   - `TWILIO_SALES_FALLBACK_PHONE` (optional): where calls from unknown numbers ring, like the office phone.
   - `NEXT_PUBLIC_SITE_URL`: should already be set.

   Then redeploy.
4. **Run `lib/database/migrations/005_verified_calls.sql`** in the Supabase SQL Editor. It's safe to run more than once.
5. **Check each salesperson's cell number.** Make sure each one has theirs on the Salespeople page, since that's the phone that rings.

---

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
