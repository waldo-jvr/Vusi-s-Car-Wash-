# Vusi's Car Wash – booking app

Static front end (`index.html`) + Vercel serverless API (`api/`) + Upstash Redis for shared bookings.

## Rules
- Open **Mondays & Fridays**, **07:00–17:00**, **45-minute** slots (13 per day, last starts 16:00).
- Services: Express Wash R125 · Engine Wash & Dry R180 · Valet R300 (full foam & leather). Flat price for all vehicles.
- One car per slot. The server claims a slot atomically, so two people can never book the same one.

## Deploy
1. Push this folder to GitHub (or run `npx vercel` in it).
2. In Vercel: **Add New → Project** → import it (no build settings needed).
3. In the project: **Storage → Create / Connect Database → Upstash Redis** (free plan is plenty). This adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` automatically.
4. **Settings → Environment Variables** → add `ADMIN_USERS`, formatted `name:pin:role,name:pin:role` (role = `manager` or `staff`). The ready-to-paste value is in `ADMIN-LOGINS.txt` (local only, git-ignored; delete after saving the PINs).
   - **manager**: view, cancel, and **block out dates/times** (Management, Executives, closures).
   - **staff**: view and cancel only.
   - Blocked times vanish for customers; a customer booking can never be overwritten by a block.
   - 10 wrong PIN tries from one IP locks sign-in for 15 minutes.
5. **Redeploy**. Open the link, book a slot, then check it on the "Vusi" tab.

## Confirmation e-mails
Each booking e-mails the customer (if they gave an address) **and** Noelee (`noelee@spesnet.co.za`), with a calendar file attached. Vusi's number (076 580 7715) is shown on the site and in the customer e-mail.
1. Create a free account at [resend.com](https://resend.com), verify the spesnet.co.za domain, and make an API key.
2. In Vercel add: `RESEND_API_KEY`, `MAIL_FROM` (e.g. `Vusi's Car Wash <bookings@spesnet.co.za>`). Optional: `MANAGER_EMAIL` to change who gets every booking.
3. Redeploy. Without `RESEND_API_KEY` bookings still work, just no e-mails. (Resend's test sender only delivers to your own account address until the domain is verified.)

If the page shows "Demo mode – not connected to server", the API or database isn't reachable; bookings then only live in that browser.

## Changing things
- Hours/days/slot length: `CFG` in `index.html` **and** the constants at the top of `api/_lib.js`.
- Services/prices: `SERVICES` in `index.html` **and** `PRICES` in `api/_lib.js` (the server sets the price).
- Customers cancel from "My bookings" (needs reference + phone to match); Vusi can cancel any booking.
