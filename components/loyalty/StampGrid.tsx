"use client";

import { Wrench } from "@phosphor-icons/react";
import { cn } from "@/lib/cn";
import { COUPON_LABELS, couponForStampCount, isMilestoneSlot } from "@/lib/loyalty-logic";

export function StampGrid({
  stampsInCycle,
  dark = false,
  compact = false,
}: {
  stampsInCycle: number;
  dark?: boolean;
  compact?: boolean;
}) {
  const filled = Math.max(0, Math.min(10, stampsInCycle));
  return (
    <div>
      <div
        role="img"
        aria-label={`${filled} of 10 stamps`}
        className={cn("grid grid-cols-5", compact ? "gap-2 sm:gap-3" : "gap-3 sm:gap-4")}
      >
        {Array.from({ length: 10 }, (_, i) => i + 1).map((slot) => {
          const isFilled = slot <= filled;
          const milestone = isMilestoneSlot(slot);
          const reward = couponForStampCount(slot);
          return (
            <div key={slot} className="flex flex-col items-center gap-1">
              <span
                aria-hidden
                className={cn(
                  "grid place-items-center rounded-full border-2 transition-colors",
                  compact ? "h-10 w-10 sm:h-12 sm:w-12" : "h-12 w-12 sm:h-14 sm:w-14",
                  milestone
                    ? "border-[#C9A227] bg-[#C9A227]/15 text-[#C9A227]"
                    : dark
                      ? "border-white/25 bg-white/5 text-neutral-500"
                      : "border-[#E1DED6] bg-[#F9F9F8] text-neutral-400",
                  isFilled && milestone && "bg-[#C9A227] text-[#1A1D21]",
                  isFilled && !milestone && (dark ? "border-white bg-white text-[#1A1D21]" : "border-[#111111] bg-[#111111] text-white"),
                )}
              >
                {isFilled ? (
                  <Wrench size={compact ? 16 : 20} weight="bold" />
                ) : (
                  <span className="tnum text-xs font-bold">{slot}</span>
                )}
              </span>
              {milestone && reward && (
                <span
                  className={cn(
                    "tnum text-center text-[10px] font-semibold leading-tight",
                    dark ? "text-[#C9A227]" : "text-[#956400]",
                  )}
                >
                  {COUPON_LABELS[reward]}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
