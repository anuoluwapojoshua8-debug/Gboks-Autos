"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  CalendarCheck,
  CheckCircle,
  Copy,
  Gift,
  Phone,
  ShareNetwork,
  Ticket,
  Wrench,
  XCircle,
} from "@phosphor-icons/react";
import {
  cardUrl,
  formatDate,
  getCardByToken,
  referralShareLink,
  referralUrl,
  sendCardToMyWhatsAppLink,
  setCardOptOut,
  type LoyaltyCardView,
} from "@/lib/loyalty";
import {
  couponDetail,
  couponLabel,
  nextReward,
} from "@/lib/loyalty-logic";
import { StampGrid } from "./StampGrid";
import { cn } from "@/lib/cn";

export function LoyaltyCardBody({ token }: { token: string }) {
  const [card, setCard] = useState<LoyaltyCardView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const [optBusy, setOptBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const c = await getCardByToken(token);
      if (!c) setError("not_found");
      else setCard(c);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your card.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopied(null);
    }
  }

  async function toggleOptOut() {
    if (!card) return;
    setOptBusy(true);
    try {
      await setCardOptOut(token, !card.customer.whatsapp_opt_out);
      setCard({ ...card, customer: { ...card.customer, whatsapp_opt_out: !card.customer.whatsapp_opt_out } });
    } catch {
      setError("Could not update — please ask at the counter or WhatsApp us.");
    } finally {
      setOptBusy(false);
    }
  }

  if (loading) {
    return (
      <section className="section-pad"><div className="container-x max-w-2xl">
        <div className="skeleton h-56" />
        <div className="skeleton mt-4 h-40" />
      </div></section>
    );
  }

  if (error || !card) {
    return (
      <section className="section-pad"><div className="container-x max-w-xl text-center">
        <p className="tag tag-red">Card not found</p>
        <h1 className="serif-display mt-3 text-4xl text-[#111111] dark:text-white">We can&apos;t find this card.</h1>
        <p className="mt-3 text-[15px] leading-[1.6] text-[#787774] dark:text-neutral-400">
          {error === "not_found"
            ? "The link may be incomplete — open it from the WhatsApp message we sent you, numbers and letters exactly as copied."
            : error}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <Link href="/loyalty" className="btn-primary">Get my card link</Link>
          <Link href="/booking" className="btn-outline">Book a service</Link>
        </div>
      </div></section>
    );
  }

  const nr = nextReward(card.stamps_in_cycle);
  const link = cardUrl(token);
  const refLink = referralUrl(card.customer.referral_code);
  const available = card.coupons.filter((c) => c.status === "available");
  const past = card.coupons.filter((c) => c.status !== "available");

  return (
    <section className="section-pad">
      <div className="container-x max-w-2xl">
        {/* The card */}
        <div className="overflow-hidden rounded-xl bg-[#1A1D21] p-6 text-white sm:p-8">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="grid h-9 w-9 place-items-center rounded-lg bg-[#C9A227] text-[#1A1D21]">
                <Wrench size={18} weight="bold" />
              </span>
              <span className="font-display text-lg font-bold tracking-tight">GBOKS AUTOS</span>
            </div>
            <span className="tnum shrink-0 text-sm font-semibold text-[#C9A227]">
              SERVICES {card.stamps_in_cycle}/10
            </span>
          </div>
          <p className="mt-4 font-display text-2xl font-bold">{card.customer.name}</p>
          <p className="tnum mt-1 text-sm text-neutral-400">
            {card.customer.plate_number ? `${card.customer.plate_number} · ` : ""}
            {card.customer.whatsapp_opt_out ? "Reminders paused" : "WhatsApp reminders on"}
          </p>
          <div className="mt-5">
            <StampGrid stampsInCycle={card.stamps_in_cycle} dark />
          </div>
          <p className="tnum mt-5 text-sm text-neutral-300" role="status">
            {nr ? (
              <>
                Next reward at stamp {nr.atStamp}:{" "}
                <span className="font-semibold text-[#C9A227]">{nr.label}</span> — {nr.stampsRemaining}{" "}
                more paid {nr.stampsRemaining === 1 ? "service" : "services"} to go.
              </>
            ) : (
              <>Cycle complete — redeem your oil-change coupon below, then stamps start again.</>
            )}
          </p>
          <p className="tnum mt-1 text-xs text-neutral-500">
            Last visit: {formatDate(card.last_visit_at)} · {card.stamps_total} stamps all time
            {card.cycle_number > 1 ? ` · cycle ${card.cycle_number}` : ""}
          </p>
        </div>

        {/* Actions */}
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <a href={sendCardToMyWhatsAppLink(card.customer.phone, card.customer.name.split(" ")[0], link)} target="_blank" rel="noreferrer" className="btn-primary flex-1">
            <ShareNetwork size={18} weight="bold" /> Send to my WhatsApp
          </a>
          <Link href="/booking" className="btn-outline flex-1">
            <CalendarCheck size={18} weight="bold" /> Book a service
          </Link>
        </div>

        {/* Coupons */}
        <div className="card mt-4">
          <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-[#111111] dark:text-white">
            <Ticket size={22} weight="bold" /> Your coupons
            {available.length > 0 && (
              <span className="tnum rounded-full bg-[#FBF3DB] px-2.5 py-1 text-xs font-bold text-[#956400] dark:bg-white/10 dark:text-amber-200">
                {available.length} available
              </span>
            )}
          </h2>
          {card.coupons.length === 0 ? (
            <p className="mt-2 text-sm leading-[1.6] text-[#787774] dark:text-neutral-400">
              No coupons yet. Your first reward lands at stamp 3 (10% off labour) — show this card at the counter after every paid service so staff can add your stamp.
            </p>
          ) : (
            <ul className="mt-3 space-y-3">
              {[...available, ...past].map((c) => (
                <li
                  key={c.id}
                  className={cn(
                    "rounded-xl border p-4",
                    c.status === "available"
                      ? "border-[#C9A227]/60 bg-[#C9A227]/[0.06] dark:border-[#C9A227]/40"
                      : "border-[#EAEAEA] dark:border-white/10",
                  )}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className={cn("font-display font-bold", c.status === "available" ? "text-[#111111] dark:text-white" : "text-[#787774]")}>
                        {couponLabel(c.type, c.oil_change_mode)}
                      </p>
                      <p className="mt-0.5 text-sm text-[#787774] dark:text-neutral-400">{couponDetail(c.type, c.oil_change_mode)}</p>
                    </div>
                    {c.status === "available" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#EDF3EC] px-2.5 py-1 text-xs font-bold text-[#346538] dark:bg-white/10 dark:text-emerald-200">
                        <CheckCircle size={13} weight="fill" /> Available
                      </span>
                    ) : c.status === "redeemed" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#F1EFE9] px-2.5 py-1 text-xs font-bold text-[#787774] dark:bg-white/10">
                        <CheckCircle size={13} weight="fill" /> Redeemed
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#FDEBEC] px-2.5 py-1 text-xs font-bold text-[#9F2F2D] dark:bg-white/10 dark:text-red-200">
                        <XCircle size={13} weight="fill" /> Expired
                      </span>
                    )}
                  </div>
                  <div className="tnum mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                    <span className="font-mono font-bold tracking-wide text-[#111111] dark:text-white">{c.code}</span>
                    <span className="text-[#787774] dark:text-neutral-500">
                      {c.status === "redeemed" && c.redeemed_at
                        ? `Redeemed ${formatDate(c.redeemed_at)}`
                        : `Valid until ${formatDate(c.expires_at)}`}
                    </span>
                    {c.status === "available" && (
                      <button type="button" onClick={() => copyText(c.id, c.code)} className="inline-flex items-center gap-1 text-sm font-semibold text-[#956400] underline underline-offset-4 dark:text-amber-200" aria-label={`Copy coupon code ${c.code}`}>
                        <Copy size={14} weight="bold" /> {copied === c.id ? "Copied" : "Copy code"}
                      </button>
                    )}
                  </div>
                  {c.status === "available" && (
                    <p className="mt-1 text-xs text-[#787774] dark:text-neutral-500">Show this code at the counter — staff redeem it in the admin panel.</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Referral */}
        <div className="card mt-4">
          <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-[#111111] dark:text-white">
            <Gift size={22} weight="bold" /> Refer a friend, both win
          </h2>
          <p className="mt-2 text-sm leading-[1.6] text-[#787774] dark:text-neutral-400">
            Share your link. When your friend joins <em>and</em> completes their first paid service at GBOKS,
            you <strong className="text-[#111111] dark:text-white">both</strong> get free wiper blades.
          </p>
          <div className="mt-3 flex items-stretch gap-2">
            <input readOnly value={refLink} aria-label="Your referral link" className="tnum min-h-[48px] w-full rounded-xl border border-[#EAEAEA] bg-white px-4 py-3 text-[13px] dark:border-white/10 dark:bg-charcoal-900 dark:text-white" onFocus={(e) => e.target.select()} />
            <button type="button" onClick={() => copyText("ref", refLink)} className="btn-outline shrink-0 !px-3" aria-label="Copy referral link">
              <Copy size={18} weight="bold" /> <span className="hidden sm:inline">{copied === "ref" ? "Copied" : "Copy"}</span>
            </button>
          </div>
          <a href={referralShareLink(card.customer.name.split(" ")[0], refLink)} target="_blank" rel="noreferrer" className="btn-primary mt-3 w-full sm:w-auto">
            <ShareNetwork size={18} weight="bold" /> Share on WhatsApp
          </a>
          <p className="tnum mt-2 text-xs text-[#787774] dark:text-neutral-500">
            Your code: <span className="font-mono font-bold">{card.customer.referral_code}</span> · referred {card.referrals_made} · rewarded {card.referrals_rewarded}
          </p>
        </div>

        {/* Reminders opt-out */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#EAEAEA] bg-white p-4 dark:border-white/10 dark:bg-charcoal-900">
          <p className="flex items-center gap-2 text-sm text-[#2F3437] dark:text-neutral-300">
            <Phone size={18} weight="bold" />
            {card.customer.whatsapp_opt_out
              ? "WhatsApp reminders are paused."
              : "WhatsApp reminders on (win-back coupon after 6 months away)."}
          </p>
          <button type="button" onClick={toggleOptOut} disabled={optBusy} aria-pressed={card.customer.whatsapp_opt_out} className="btn-outline !min-h-[44px] !px-4 !py-2 !text-sm">
            {optBusy ? "Saving…" : card.customer.whatsapp_opt_out ? "Turn reminders on" : "Pause reminders"}
          </button>
        </div>
      </div>
    </section>
  );
}
