import { describe, expect, it } from "vitest";
import {
  addMonths,
  computedCouponStatus,
  couponExpiryDate,
  couponExpiryDays,
  couponForStampCount,
  cycleForNewStamp,
  isWinbackDue,
  nextReward,
  normalizeNgPhone,
  shouldTriggerReferral,
} from "./loyalty-logic";

describe("normalizeNgPhone", () => {
  it("normalizes local 0-prefixed numbers", () => {
    expect(normalizeNgPhone("0803 123 4567")).toBe("+2348031234567");
  });
  it("normalizes +234 numbers", () => {
    expect(normalizeNgPhone("+234 703 123 4567")).toBe("+2347031234567");
  });
  it("normalizes 234-prefixed numbers", () => {
    expect(normalizeNgPhone("2349061234567")).toBe("+2349061234567");
  });
  it("normalizes bare 10-digit numbers", () => {
    expect(normalizeNgPhone("8131234567")).toBe("+2348131234567");
  });
  it("rejects invalid numbers", () => {
    expect(normalizeNgPhone("12345")).toBeNull();
    expect(normalizeNgPhone("+2341031234567")).toBeNull();
    expect(normalizeNgPhone("080312345678")).toBeNull(); // too long
    expect(normalizeNgPhone("")).toBeNull();
  });
});

describe("couponForStampCount (milestones 3/5/10)", () => {
  it("maps milestones", () => {
    expect(couponForStampCount(3)).toBe("labour_10pct");
    expect(couponForStampCount(5)).toBe("free_car_wash");
    expect(couponForStampCount(10)).toBe("free_oil_change");
  });
  it("maps non-milestones to null", () => {
    for (const n of [0, 1, 2, 4, 6, 7, 8, 9, 11]) {
      expect(couponForStampCount(n)).toBeNull();
    }
  });
});

describe("nextReward", () => {
  it("points at stamp 3 first", () => {
    expect(nextReward(0)).toMatchObject({ atStamp: 3, type: "labour_10pct", stampsRemaining: 3 });
    expect(nextReward(2)).toMatchObject({ atStamp: 3, stampsRemaining: 1 });
  });
  it("points at 5, then 10", () => {
    expect(nextReward(3)?.atStamp).toBe(5);
    expect(nextReward(5)?.atStamp).toBe(10);
    expect(nextReward(9)).toMatchObject({ atStamp: 10, stampsRemaining: 1 });
  });
  it("is null at 10/10", () => {
    expect(nextReward(10)).toBeNull();
  });
});

describe("cycleForNewStamp", () => {
  it("stays in cycle below 10", () => {
    expect(cycleForNewStamp(1, 0)).toBe(1);
    expect(cycleForNewStamp(1, 9)).toBe(1);
    expect(cycleForNewStamp(2, 4)).toBe(2);
  });
  it("rolls to next cycle at 10", () => {
    expect(cycleForNewStamp(1, 10)).toBe(2);
  });
});

describe("shouldTriggerReferral", () => {
  it("fires only on first stamp with referrer and not already rewarded", () => {
    expect(shouldTriggerReferral({ stampsBefore: 0, hasReferrer: true, alreadyRewarded: false })).toBe(true);
    expect(shouldTriggerReferral({ stampsBefore: 1, hasReferrer: true, alreadyRewarded: false })).toBe(false);
    expect(shouldTriggerReferral({ stampsBefore: 0, hasReferrer: false, alreadyRewarded: false })).toBe(false);
    expect(shouldTriggerReferral({ stampsBefore: 0, hasReferrer: true, alreadyRewarded: true })).toBe(false);
  });
});

describe("coupon expiry", () => {
  it("90 days standard, 7 days inspection", () => {
    expect(couponExpiryDays("labour_10pct")).toBe(90);
    expect(couponExpiryDays("free_inspection")).toBe(7);
    const issued = new Date("2026-01-01T12:00:00Z");
    expect(couponExpiryDate(issued, "free_car_wash").toISOString()).toBe("2026-04-01T12:00:00.000Z");
    expect(couponExpiryDate(issued, "free_inspection").toISOString()).toBe("2026-01-08T12:00:00.000Z");
  });
  it("computes status", () => {
    const now = new Date("2026-06-01T00:00:00Z");
    expect(computedCouponStatus("redeemed", "2026-01-05T00:00:00Z", "2026-01-10T00:00:00Z", now)).toBe("redeemed");
    expect(computedCouponStatus("available", null, "2026-05-01T00:00:00Z", now)).toBe("expired");
    expect(computedCouponStatus("available", null, "2026-07-01T00:00:00Z", now)).toBe("available");
  });
});

describe("isWinbackDue", () => {
  const now = new Date("2026-12-21T12:00:00Z");
  it("due after 6 months inactive", () => {
    expect(isWinbackDue({
      lastVisitAt: "2026-06-01T00:00:00Z", hasCompletedService: true,
      lastWinbackAt: null, whatsappOptOut: false, now,
    })).toBe(true);
  });
  it("not due when visited recently", () => {
    expect(isWinbackDue({
      lastVisitAt: "2026-10-01T00:00:00Z", hasCompletedService: true,
      lastWinbackAt: null, whatsappOptOut: false, now,
    })).toBe(false);
  });
  it("not due twice within 6 months", () => {
    expect(isWinbackDue({
      lastVisitAt: "2026-01-01T00:00:00Z", hasCompletedService: true,
      lastWinbackAt: "2026-11-01T00:00:00Z", whatsappOptOut: false, now,
    })).toBe(false);
  });
  it("not due without a completed service or when opted out", () => {
    expect(isWinbackDue({
      lastVisitAt: null, hasCompletedService: false,
      lastWinbackAt: null, whatsappOptOut: false, now,
    })).toBe(false);
    expect(isWinbackDue({
      lastVisitAt: "2026-01-01T00:00:00Z", hasCompletedService: true,
      lastWinbackAt: null, whatsappOptOut: true, now,
    })).toBe(false);
  });
  it("6-month boundary via addMonths", () => {
    expect(addMonths(new Date("2026-12-21T00:00:00Z"), -6).toISOString()).toBe("2026-06-21T00:00:00.000Z");
  });
});
