"use client";

import Link from "next/link";
import { Gift, Stamp, Wrench } from "@phosphor-icons/react";
import { StampGrid } from "@/components/loyalty/StampGrid";

export function LoyaltySection() {
  return (
    <section className="pb-24 pt-4 sm:pb-28">
      <div className="container-x">
        <div className="grid items-center gap-8 overflow-hidden rounded-xl bg-[#1A1D21] p-6 text-white sm:p-10 lg:grid-cols-2">
          <div>
            <p className="tag tag-yellow">Loyalty card</p>
            <h2 className="serif-display mt-3 text-3xl text-white sm:text-4xl">
              Every paid service earns a stamp.
            </h2>
            <p className="mt-3 max-w-[52ch] text-[15px] leading-[1.6] text-neutral-300">
              Join free with your WhatsApp number — no app, no password. Stamp 3 gets you
              10% off labour, stamp 5 a free car wash, stamp 10 a free oil change. Refer a
              friend and you both get free wiper blades.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link href="/loyalty" className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-md bg-[#C9A227] px-6 py-3 text-base font-semibold text-[#1A1D21] transition hover:bg-[#dbb23a] active:scale-[0.98]">
                <Stamp size={18} weight="bold" /> Join the loyalty card
              </Link>
              <Link href="/booking" className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-md border border-white/30 px-6 py-3 text-base font-semibold text-white transition hover:bg-white/10 active:scale-[0.98]">
                Book a service
              </Link>
            </div>
            <p className="mt-4 flex items-start gap-2 text-sm text-neutral-400">
              <Gift size={18} weight="bold" className="mt-0.5 shrink-0 text-[#C9A227]" />
              Away for 6 months? We&apos;ll WhatsApp you a free-inspection coupon — valid that week.
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.04] p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#C9A227] text-[#1A1D21]">
                  <Wrench size={16} weight="bold" />
                </span>
                <span className="font-display font-bold tracking-tight">GBOKS AUTOS</span>
              </span>
              <span className="tnum text-sm font-semibold text-[#C9A227]">SERVICES 3/10</span>
            </div>
            <div className="mt-4">
              <StampGrid stampsInCycle={3} dark />
            </div>
            <p className="tnum mt-4 text-sm text-neutral-300">
              Stamp 3 unlocked: <span className="font-semibold text-[#C9A227]">10% off labour</span> — next stop, a free car wash at 5.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
