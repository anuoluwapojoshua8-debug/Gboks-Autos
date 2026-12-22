# GBOKS Auto Resources — Lagos Auto Repair & Servicing

Modern, mobile-first site. **Next.js 14 (App Router) + Tailwind + Supabase.**
Payment is **local only** (cash / bank transfer on pickup) — no gateway.

## Quick start

```powershell
npm install
Copy-Item .env.example .env.local   # add Supabase URL + anon key (optional for Step 1)
npm run dev                          # http://localhost:3000
```

Without Supabase keys the site runs on built-in demo data (Step 1).

## Scripts

- `npm run dev` — local dev
- `npm run build` / `npm run start` — production
- `npm run typecheck` — TypeScript check

## Structure

```
app/            layout, page (Home), about, services, booking, track-booking,
                complaints, gallery, contact, faq, blog, quote, login, emergency, admin
components/     Navbar, Footer, WhatsAppFloat, ThemeToggle, Providers,
                home/ (Hero, ServicesGrid, WhyChooseUs, Testimonials, Sections)
lib/            constants, supabase, demo-data
supabase/       schema.sql (run in Supabase SQL editor)
public/         logo.svg, images/ (drop real workshop photos here)
```

## Brand

- Deep charcoal `#1A1D21`, safety orange `#FF5C00`, white
- Light/dark via `next-themes` (`class` strategy)
- System font stack = fast on slow 3G; `next/image` lazy for photos

## Deploy

Vercel (recommended): import repo → set `NEXT_PUBLIC_SUPABASE_URL` /
`NEXT_PUBLIC_SUPABASE_ANON_KEY` → Deploy. Or any Node host with `npm run build`.

## Loyalty card (customers)

Digital stamp card at `/loyalty` — **no Apple/Google Wallet, no app, no customer password.**
Customers join with their WhatsApp number and keep their card as a web link
(`/loyalty/card/<token>`) they can save or receive on WhatsApp. Payment stays
cash / bank transfer at the workshop; loyalty never processes payment.

**Rewards (coupons, each redeemable exactly once in Admin → Loyalty):**

| Trigger | Reward | Validity |
|---|---|---|
| 3rd completed paid service in a cycle | 10% off labour (not parts) | 90 days |
| 5th | Free car wash | 90 days |
| 10th | Free oil change — **labour only** by default (customer brings oil & filter); Admin → Loyalty can switch new coupons to fully free | 90 days |
| Referred friend's 1st paid service | Free wiper blades for **both** people | 90 days |
| 6 months since last visit (win-back) | Free inspection | 7 days |

### One-time setup (GB / dev)

1. In Supabase SQL editor run, in order: `supabase/schema.sql`, `supabase/rls-policies.sql`, then **`supabase/loyalty-schema.sql`**.
2. Confirm production domain (`NEXT_PUBLIC_SITE_URL` on Vercel, default
   `https://gboksautos.vercel.app`). If it changes: `npm run qr` to regenerate
   `public/loyalty-qr.png`, then redeploy.
3. (Optional, later) Automated win-back sending needs a WhatsApp/SMS provider:
   set `CRON_SECRET`, `WHATSAPP_PROVIDER_API_URL`, `WHATSAPP_PROVIDER_API_TOKEN`,
   `SUPABASE_SERVICE_ROLE_KEY` (server-only) and implement the send loop in
   `app/api/cron/loyalty-winback/route.ts`. Until then staff send manually from
   the Admin Win-back tab — the cron endpoint safely no-ops.

### Daily staff routine

1. **Customer joins:** scan the counter QR (or `/loyalty` link) → form (name,
   WhatsApp number, optional plate + referral code, consent) → card link shown
   on screen with a "Send to my WhatsApp" button. Same phone number again
   returns the existing card — nobody gets duplicates.
2. **Service completed & paid:** Admin → **Loyalty** tab → search by phone /
   plate / name → open customer → **Add a stamp**: pick service type, payment
   method (cash/transfer), tick "completed and paid". Milestone coupons
   (3/5/10) appear automatically; a referred friend's first stamp issues free
   wiper blades to both people. Anti-fraud: max 1 stamp/customer/day — a second
   stamp needs an override reason and is audit-logged. Every stamp, redemption,
   override and win-back is in the audit log on the customer record.
3. **Coupon redemption:** customer shows their card/code → Admin → Loyalty →
   **Redeem** (per coupon or by `LOY-…` code) → confirm once. Already-redeemed
   or expired codes are rejected. After the 10th-stamp oil coupon, stamps start
   a fresh cycle automatically (history kept).
4. **Referrals:** each card page has a shareable `wa.me` referral link
   (`/loyalty?ref=CODE`). Rewards only fire after the friend's first *completed
   paid* service is stamped — enrollment alone earns nothing.
5. **Win-back:** Admin → **Win-back** tab lists only customers 6+ months since
   their last paid service with no win-back in 6 months and no opt-out. Tap
   **WhatsApp** (message + booking link prefilled) → send from your phone →
   **Mark sent**, which issues the free-inspection coupon (7 days) and logs it.
6. **Lost card link:** customer enters their number on `/loyalty` → one-tap
   WhatsApp request to the workshop → staff open Admin → Loyalty, search the
   number, and WhatsApp them their card link (button on the customer detail).
   Cards are never shown to someone who only types a phone number.

### Printing the counter QR

`public/loyalty-qr.png` (1024px) is committed. Print it A5, stand it at the
counter, and also grab the **Download PNG** button in Admin → Loyalty. It points
at `<NEXT_PUBLIC_SITE_URL>/loyalty`. Regenerate with `npm run qr` after any
domain change — a wrong-domain QR is useless.

## Roadmap (step by step)

1. ✅ Structure + Home
2. ✅ About (story, CEO, team, counters)
3. ✅ Services catalogue (Supabase-driven)
4. ✅ Booking + track/reschedule (slots, ref-no, uploads)
5. ✅ Complaints + reviews
6. ✅ Gallery  7. ✅ Contact  8. ✅ Extras (FAQ/blog/quote/login/newsletter/emergency)
9. ✅ Admin dashboard + CSV export
