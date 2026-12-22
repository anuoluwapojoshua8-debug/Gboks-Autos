// Pure loyalty rules (no IO) — unit-tested in loyalty-logic.test.ts.
// Mirrored by the Postgres RPCs in supabase/loyalty-schema.sql.

export type CouponType =
  | "labour_10pct"
  | "free_car_wash"
  | "free_oil_change"
  | "free_wiper_blades"
  | "free_inspection";

export type CouponStatus = "available" | "redeemed" | "expired";

export type OilChangeMode = "labour_only" | "full_free";

export const COUPON_LABELS: Record<CouponType, string> = {
  labour_10pct: "10% off labour",
  free_car_wash: "Free car wash",
  free_oil_change: "Free oil change",
  free_wiper_blades: "Free wiper blades",
  free_inspection: "Free inspection",
};

export function couponLabel(type: CouponType, oilMode?: OilChangeMode | null): string {
  if (type === "free_oil_change") {
    return oilMode === "full_free"
      ? "Free oil change (full)"
      : "Free oil change (labour only — bring oil & filter)";
  }
  return COUPON_LABELS[type];
}

export function couponDetail(type: CouponType, oilMode?: OilChangeMode | null): string {
  switch (type) {
    case "labour_10pct":
      return "10% off labour on your next service. Parts not included.";
    case "free_car_wash":
      return "A free car wash, on us.";
    case "free_oil_change":
      return oilMode === "full_free"
        ? "Oil change fully free."
        : "We fit the oil and filter free — just bring the oil and filter.";
    case "free_wiper_blades":
      return "A free pair of wiper blades, fitted by us.";
    case "free_inspection":
      return "Free inspection this week — booking link on your card.";
  }
}

/** Milestone at stamp 3 / 5 / 10 of a cycle, else null. */
export function couponForStampCount(stampsInCycle: number): CouponType | null {
  if (stampsInCycle === 3) return "labour_10pct";
  if (stampsInCycle === 5) return "free_car_wash";
  if (stampsInCycle === 10) return "free_oil_change";
  return null;
}

export const MILESTONE_SLOTS = [3, 5, 10] as const;

export function isMilestoneSlot(slot: number): boolean {
  return (MILESTONE_SLOTS as readonly number[]).includes(slot);
}

export type NextReward = {
  atStamp: number;
  type: CouponType;
  label: string;
  stampsRemaining: number;
};

/** Next reward still to earn in this cycle. Null when cycle is complete (10/10). */
export function nextReward(stampsInCycle: number): NextReward | null {
  for (const slot of MILESTONE_SLOTS) {
    if (stampsInCycle < slot) {
      return {
        atStamp: slot,
        type: couponForStampCount(slot) as CouponType,
        label: COUPON_LABELS[couponForStampCount(slot) as CouponType],
        stampsRemaining: slot - stampsInCycle,
      };
    }
  }
  return null;
}

/** Cycle a new stamp belongs to, given stamps already in the current cycle.
 * Once a cycle has 10 stamps, further stamps start the next cycle even if
 * the slot-10 coupon is still unredeemed (coupon stays valid independently). */
export function cycleForNewStamp(currentCycle: number, stampsInCurrentCycle: number): number {
  return stampsInCurrentCycle >= 10 ? currentCycle + 1 : currentCycle;
}

/** Referral rewards fire only on the friend's first completed paid service. */
export function shouldTriggerReferral(args: {
  stampsBefore: number;
  hasReferrer: boolean;
  alreadyRewarded: boolean;
}): boolean {
  return args.stampsBefore === 0 && args.hasReferrer && !args.alreadyRewarded;
}

export function couponExpiryDays(type: CouponType): number {
  return type === "free_inspection" ? 7 : 90;
}

export function couponExpiryDate(issuedAt: Date, type: CouponType): Date {
  // Exact elapsed days (mirrors SQL `interval '90 days'`), timezone-proof.
  return new Date(issuedAt.getTime() + couponExpiryDays(type) * 24 * 60 * 60 * 1000);
}

export function computedCouponStatus(
  storedStatus: string,
  redeemedAt: string | null,
  expiresAt: string,
  now: Date = new Date(),
): CouponStatus {
  if (storedStatus === "redeemed" || redeemedAt) return "redeemed";
  if (new Date(expiresAt).getTime() <= now.getTime()) return "expired";
  return "available";
}

export function addMonths(date: Date, months: number): Date {
  // UTC calendar months so eligibility boundaries don't shift with local TZ.
  const d = new Date(date);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d;
}

/** Win-back eligibility: had a completed service 6+ months ago, no win-back sent in the last 6 months, not opted out. */
export function isWinbackDue(args: {
  lastVisitAt: string | null;
  hasCompletedService: boolean;
  lastWinbackAt: string | null;
  whatsappOptOut: boolean;
  now?: Date;
}): boolean {
  const now = args.now ?? new Date();
  if (args.whatsappOptOut || !args.hasCompletedService || !args.lastVisitAt) return false;
  if (new Date(args.lastVisitAt).getTime() > addMonths(now, -6).getTime()) return false;
  if (args.lastWinbackAt && new Date(args.lastWinbackAt).getTime() > addMonths(now, -6).getTime()) {
    return false;
  }
  return true;
}

/** Normalize a Nigerian phone number to +234XXXXXXXXXX, or null if invalid. */
export function normalizeNgPhone(input: string): string | null {
  const v = input.replace(/[\s\-()]/g, "");
  if (/^\+234[789]\d{9}$/.test(v)) return v;
  if (/^234[789]\d{9}$/.test(v)) return `+${v}`;
  if (/^0[789]\d{9}$/.test(v)) return `+234${v.slice(1)}`;
  if (/^[789]\d{9}$/.test(v)) return `+234${v}`;
  return null;
}

export function isValidNgPhone(input: string): boolean {
  return normalizeNgPhone(input) !== null;
}

/** wa.me number: digits only, international format (no +). */
export function waNumber(e164: string): string {
  return e164.replace(/^\+/, "").replace(/\D/g, "");
}

export function waLink(phoneE164: string, text: string): string {
  return `https://wa.me/${waNumber(phoneE164)}?text=${encodeURIComponent(text)}`;
}
