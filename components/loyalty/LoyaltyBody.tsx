"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Car,
  CheckCircle,
  Copy,
  Gift,
  Phone,
  ShareNetwork,
  Stamp,
  Wrench,
} from "@phosphor-icons/react";
import { supabase } from "@/lib/supabase";
import { SITE } from "@/lib/constants";
import {
  cardUrl,
  enrollLoyalty,
  lookupAssistLink,
  normalizeNgPhone,
  sendCardToMyWhatsAppLink,
  type EnrollResult,
} from "@/lib/loyalty";
import { COUPON_LABELS } from "@/lib/loyalty-logic";
import { StampGrid } from "./StampGrid";
import { cn } from "@/lib/cn";

const inputCls =
  "min-h-[48px] w-full rounded-xl border border-[#EAEAEA] bg-white px-4 py-3 text-[15px] text-[#111111] focus:border-[#111111] focus:outline-none dark:border-white/10 dark:bg-charcoal-900 dark:text-white";
const labelCls = "mb-1.5 block text-[13px] font-semibold text-[#111111] dark:text-white";

const REWARDS = [
  { stamp: 3, type: "labour_10pct" as const, blurb: "on your next service — parts not included" },
  { stamp: 5, type: "free_car_wash" as const, blurb: "a proper wash, on us" },
  { stamp: 10, type: "free_oil_change" as const, blurb: "labour free — bring your own oil & filter" },
];

export function LoyaltyBody({ initialRef = "" }: { initialRef?: string }) {
  const configured = supabase !== null;
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [plate, setPlate] = useState("");
  const [refCode, setRefCode] = useState(initialRef.toUpperCase());
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<EnrollResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [attempts, setAttempts] = useState(0);

  const [lookupPhone, setLookupPhone] = useState("");
  const [lookupError, setLookupError] = useState("");

  const normalizedPhone = normalizeNgPhone(phone);
  const normalizedLookup = normalizeNgPhone(lookupPhone);

  async function onEnroll(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!configured) return setError("Loyalty is not live yet — please ask at the counter.");
    if (name.trim().length < 2) return setError("Enter your full name.");
    if (!normalizedPhone) return setError("Enter a valid Nigerian WhatsApp number, e.g. 0803 123 4567.");
    if (!consent) return setError("Please tick the box so we can WhatsApp you about your card.");
    if (attempts >= 5) return setError("Too many tries — please ask us at the counter and we'll set you up.");
    setAttempts((a) => a + 1);
    setBusy(true);
    try {
      const r = await enrollLoyalty({
        name: name.trim(),
        phone: normalizedPhone,
        plate: plate.trim() || undefined,
        refCode: refCode.trim() || undefined,
      });
      setResult(r);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not enroll. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function copyLink(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  const resultLink = result ? cardUrl(result.card_token) : "";

  return (
    <section className="section-pad">
      <div className="container-x max-w-6xl">
        <div className="mx-auto max-w-2xl text-center">
          <p className="tag tag-yellow">GBOKS loyalty card</p>
          <h1 className="serif-display mt-3 text-4xl text-[#111111] dark:text-white">
            Every paid service earns a stamp.
          </h1>
          <p className="mt-3 text-[15px] leading-[1.6] text-[#787774] dark:text-neutral-400">
            No app, no password, no wallet apps. Join with your WhatsApp number, keep your
            card as a web link, and earn rewards as you go. A stamp is added after staff
            confirm your service is done and paid (cash or bank transfer).
          </p>
        </div>

        <div className="mt-10 grid gap-6 lg:grid-cols-2">
          {/* Card preview + rewards */}
          <div className="space-y-4">
            <div className="overflow-hidden rounded-xl bg-[#1A1D21] p-6 text-white sm:p-8" aria-label="Example loyalty card">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="grid h-9 w-9 place-items-center rounded-lg bg-[#C9A227] text-[#1A1D21]">
                    <Wrench size={18} weight="bold" />
                  </span>
                  <span className="font-display text-lg font-bold tracking-tight">GBOKS AUTOS</span>
                </div>
                <span className="tnum text-sm font-semibold text-[#C9A227]">SERVICES 4/10</span>
              </div>
              <p className="mt-1 text-xs text-neutral-400">Example card — yours looks like this</p>
              <div className="mt-5">
                <StampGrid stampsInCycle={4} dark />
              </div>
              <p className="tnum mt-5 text-sm text-neutral-300">
                Next up at stamp 5: <span className="font-semibold text-[#C9A227]">free car wash</span>
              </p>
            </div>

            <div className="card space-y-3">
              {REWARDS.map((r) => (
                <div key={r.stamp} className="flex items-start gap-3">
                  <span className="tnum grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-[#C9A227] bg-[#C9A227]/15 text-sm font-bold text-[#956400] dark:text-[#C9A227]">
                    {r.stamp}
                  </span>
                  <p className="text-sm leading-[1.5] text-[#2F3437] dark:text-neutral-300">
                    <span className="font-semibold text-[#111111] dark:text-white">{COUPON_LABELS[r.type]}</span>{" "}
                    — {r.blurb}
                  </p>
                </div>
              ))}
              <div className="flex items-start gap-3 border-t border-[#EAEAEA] pt-3 dark:border-white/10">
                <Gift size={20} weight="bold" className="mt-0.5 shrink-0 text-[#956400] dark:text-[#C9A227]" />
                <p className="text-sm leading-[1.5] text-[#2F3437] dark:text-neutral-300">
                  <span className="font-semibold text-[#111111] dark:text-white">Refer a friend:</span> when a
                  friend you referred completes their first paid service, you BOTH get free wiper blades.
                </p>
              </div>
              <div className="flex items-start gap-3">
                <Phone size={20} weight="bold" className="mt-0.5 shrink-0 text-[#956400] dark:text-[#C9A227]" />
                <p className="text-sm leading-[1.5] text-[#2F3437] dark:text-neutral-300">
                  <span className="font-semibold text-[#111111] dark:text-white">Away for 6 months?</span> We&apos;ll
                  WhatsApp you a free-inspection coupon — valid that week.
                </p>
              </div>
              <p className="tnum text-xs text-[#787774] dark:text-neutral-500">
                Coupons are valid 90 days (inspection 7 days). Show your card or coupon code at the counter.
              </p>
            </div>

            {/* Counter QR */}
            <div className="card flex items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/loyalty-qr.png" alt="QR code to join the GBOKS AUTOS loyalty card" width={96} height={96} className="h-24 w-24 shrink-0 rounded-lg border border-[#EAEAEA] bg-white p-1 dark:border-white/10" />
              <div>
                <p className="font-display font-semibold text-[#111111] dark:text-white">At the counter?</p>
                <p className="mt-1 text-sm leading-[1.5] text-[#787774] dark:text-neutral-400">
                  Scan this QR code to join. Staff: print <span className="tnum font-mono text-[13px]">public/loyalty-qr.png</span> and stand it at the counter.
                </p>
              </div>
            </div>
          </div>

          {/* Enroll / lookup */}
          <div className="space-y-4">
            {!result ? (
              <form className="card" onSubmit={onEnroll} noValidate>
                <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-[#111111] dark:text-white">
                  <Stamp size={22} weight="bold" /> Join the loyalty card
                </h2>
                <p className="mt-1 text-sm text-[#787774] dark:text-neutral-400">
                  Takes 30 seconds. Your card link appears right after.
                </p>
                {!configured && (
                  <p role="alert" className="mt-3 rounded-xl bg-[#FBF3DB] px-4 py-3 text-sm font-medium text-[#956400]">
                    Loyalty is being switched on — please ask at the counter and we&apos;ll add you.
                  </p>
                )}
                <div className="mt-4 space-y-3">
                  <div>
                    <label htmlFor="lo-name" className={labelCls}>Full name</label>
                    <input id="lo-name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Chidi Okafor" className={inputCls} aria-describedby={error ? "lo-error" : undefined} />
                  </div>
                  <div>
                    <label htmlFor="lo-phone" className={labelCls}>WhatsApp phone number</label>
                    <input id="lo-phone" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0803 123 4567" className={inputCls} aria-describedby="lo-phone-hint" />
                    <p id="lo-phone-hint" className="tnum mt-1 text-xs text-[#787774] dark:text-neutral-500">
                      Nigerian numbers only. This is how you&apos;ll get your card link back.
                      {normalizedPhone ? ` ✓ ${normalizedPhone}` : ""}
                    </p>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="lo-plate" className={labelCls}>Car plate <span className="font-normal text-[#787774]">(optional)</span></label>
                      <input id="lo-plate" value={plate} onChange={(e) => setPlate(e.target.value.toUpperCase())} placeholder="ABC-123-DEF" className={cn(inputCls, "tnum uppercase")} />
                    </div>
                    <div>
                      <label htmlFor="lo-ref" className={labelCls}>Referral code <span className="font-normal text-[#787774]">(optional)</span></label>
                      <input id="lo-ref" value={refCode} onChange={(e) => setRefCode(e.target.value.toUpperCase())} placeholder="From a friend" className={cn(inputCls, "tnum uppercase")} aria-describedby="lo-ref-hint" />
                      <p id="lo-ref-hint" className="mt-1 text-xs text-[#787774] dark:text-neutral-500">Both get free wiper blades after your first paid service.</p>
                    </div>
                  </div>
                  <label className="flex min-h-[44px] cursor-pointer items-start gap-2.5 text-sm leading-[1.5] text-[#2F3437] dark:text-neutral-300">
                    <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#111111] dark:accent-white" />
                    <span>WhatsApp me my card link, stamps and rewards — and a free-inspection reminder if I&apos;ve been away 6 months. I can opt out anytime.</span>
                  </label>
                </div>
                {error && <p id="lo-error" role="alert" className="mt-3 text-sm font-medium text-[#9F2F2D]">{error}</p>}
                <button type="submit" disabled={busy || !configured} className="btn-primary mt-4 w-full disabled:opacity-60">
                  <Stamp size={18} weight="bold" /> {busy ? "Joining…" : "Join & get my card"}
                </button>
                <p className="mt-3 text-xs leading-[1.5] text-[#787774] dark:text-neutral-500">
                  No password, no app. Your card is just a web link — save it to your home screen.
                </p>
              </form>
            ) : (
              <div className="card" role="status">
                <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-[#111111] dark:text-white">
                  <CheckCircle size={24} weight="fill" className="text-[#346538]" />
                  {result.existing ? `Welcome back, ${result.name.split(" ")[0]}!` : `You're in, ${result.name.split(" ")[0]}!`}
                </h2>
                <p className="mt-2 text-sm leading-[1.6] text-[#787774] dark:text-neutral-400">
                  {result.existing
                    ? "This number already has a card — here it is again. Save it now."
                    : "Here is your card link. Save it, and send it to your own WhatsApp so you can always find it."}
                </p>
                <div className="mt-3 flex items-stretch gap-2">
                  <input readOnly value={resultLink} aria-label="Your loyalty card link" className={cn(inputCls, "tnum text-[13px]")} onFocus={(e) => e.target.select()} />
                  <button type="button" onClick={() => copyLink(resultLink)} className="btn-outline shrink-0 !min-h-[48px] !px-3" aria-label="Copy card link">
                    <Copy size={18} weight="bold" /> <span className="hidden sm:inline">{copied ? "Copied" : "Copy"}</span>
                  </button>
                </div>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <a href={sendCardToMyWhatsAppLink(normalizedPhone ?? resultLink, result.name, resultLink)} target="_blank" rel="noreferrer" className="btn-primary flex-1">
                    <ShareNetwork size={18} weight="bold" /> Send to my WhatsApp
                  </a>
                  <Link href={`/loyalty/card/${result.card_token}`} className="btn-outline flex-1">
                    <Car size={18} weight="bold" /> Open my card
                  </Link>
                </div>
                <p className="tnum mt-3 text-xs text-[#787774] dark:text-neutral-500">
                  Your referral code is <span className="font-mono font-bold">{result.referral_code}</span> — share it from your card page and you both get free wiper blades.
                </p>
              </div>
            )}

            {/* Staff-assisted lookup */}
            <div className="card">
              <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-[#111111] dark:text-white">
                <Phone size={20} weight="bold" /> Lost your card link?
              </h2>
              <p className="mt-1 text-sm leading-[1.6] text-[#787774] dark:text-neutral-400">
                Enter your WhatsApp number and we&apos;ll prepare a message to the workshop —
                tap it and staff will send your card link straight back. (We never show your
                card to anyone who only types your number.)
              </p>
              <form
                className="mt-3 flex flex-col gap-2 sm:flex-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  setLookupError(normalizedLookup ? "" : "Enter a valid Nigerian WhatsApp number.");
                }}
              >
                <div className="flex-1">
                  <label htmlFor="lo-lookup" className="sr-only">WhatsApp number for card lookup</label>
                  <input id="lo-lookup" type="tel" inputMode="tel" value={lookupPhone} onChange={(e) => setLookupPhone(e.target.value)} placeholder="0803 123 4567" className={inputCls} />
                </div>
                {normalizedLookup ? (
                  <a href={lookupAssistLink(normalizedLookup)} target="_blank" rel="noreferrer" className="btn-primary shrink-0">
                    <ShareNetwork size={18} weight="bold" /> Message the workshop
                  </a>
                ) : (
                  <button type="submit" className="btn-outline shrink-0">Find my card</button>
                )}
              </form>
              {lookupError && <p role="alert" className="mt-2 text-sm font-medium text-[#9F2F2D]">{lookupError}</p>}
              <p className="mt-2 text-xs text-[#787774] dark:text-neutral-500">
                Prefer in person? Show your number at the counter — staff look it up in the admin panel and WhatsApp the link to you.
              </p>
            </div>

            <p className="text-center text-sm text-[#787774] dark:text-neutral-400">
              Ready for your next service?{" "}
              <Link href="/booking" className="link-more">Book an appointment</Link>
              {" "}· Questions?{" "}
              <a href={SITE.whatsappLink} target="_blank" rel="noreferrer" className="link-more">WhatsApp {SITE.name}</a>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
