import { supabase } from "./supabase";
import { SITE } from "./constants";
import {
  waLink,
  type CouponType,
  type OilChangeMode,
} from "./loyalty-logic";

export {
  normalizeNgPhone,
  isValidNgPhone,
} from "./loyalty-logic";

// Absolute base for card/referral/booking links shared on WhatsApp and the
// printed counter QR. Set NEXT_PUBLIC_SITE_URL in Vercel/.env.local; the
// default is the production Vercel domain. Regenerate the QR (npm run qr)
// whenever this changes.
export const SITE_URL: string = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://gboksautos.vercel.app"
).replace(/\/+$/, "");

export function loyaltyUrl(path = "/loyalty"): string {
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

export function bookingUrl(): string {
  return loyaltyUrl("/booking");
}

export function cardUrl(token: string): string {
  return loyaltyUrl(`/loyalty/card/${token}`);
}

export function referralUrl(code: string): string {
  return loyaltyUrl(`/loyalty?ref=${encodeURIComponent(code)}`);
}

export type LoyaltyCoupon = {
  id: string;
  customer_id: string;
  type: CouponType;
  code: string;
  status: "available" | "redeemed" | "expired";
  issued_at: string;
  expires_at: string;
  redeemed_at: string | null;
  cycle_number: number | null;
  referral_id: string | null;
  oil_change_mode: OilChangeMode | null;
};

export type LoyaltyStamp = {
  id?: string;
  service_type: string;
  payment_method: "cash" | "transfer";
  created_at: string;
  cycle_number?: number;
  override_reason?: string | null;
};

export type LoyaltyCustomerSummary = {
  id: string;
  name: string;
  phone: string;
  plate_number: string | null;
  referral_code: string;
  whatsapp_opt_out: boolean;
  created_at: string;
  stamps_total: number;
  stamps_in_cycle: number;
  pending_rewards: number;
  last_visit_at: string | null;
  referrals_made: number;
  card_token?: string;
  referred_by?: string | null;
};

export type LoyaltyCardView = {
  customer: {
    id: string;
    name: string;
    phone: string;
    plate_number: string | null;
    referral_code: string;
    whatsapp_opt_out: boolean;
    created_at: string;
    referred_by?: string | null;
  };
  card_token: string;
  cycle_number: number;
  stamps_in_cycle: number;
  stamps_total: number;
  last_visit_at: string | null;
  stamps: LoyaltyStamp[];
  coupons: LoyaltyCoupon[];
  pending_rewards: number;
  referrals_made: number;
  referrals_rewarded: number;
  oil_change_mode: OilChangeMode;
};

export type LoyaltyCustomerDetail = LoyaltyCardView & {
  referrals_out: {
    id: string;
    status: "pending" | "rewarded";
    rewarded_at: string | null;
    friend_name: string;
    friend_phone: string;
  }[];
  referrer: { name: string; phone: string } | null;
  messages: { id: string; kind: string; channel: string; sent_at: string }[];
  audit: { action: string; metadata: Record<string, unknown>; created_at: string }[];
  stamps: LoyaltyStamp[];
};

export type EnrollResult = {
  customer_id: string;
  card_token: string;
  referral_code: string;
  name: string;
  existing: boolean;
};

function required() {
  if (!supabase) throw new Error("Loyalty is not live yet — please ask at the counter.");
  return supabase;
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const sb = required();
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new Error(prettyRpcError(error.message));
  return data as T;
}

export function prettyRpcError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("already_stamped_today")) return "already_stamped_today";
  if (m.includes("already_redeemed")) return "This coupon was already redeemed.";
  if (m.includes("coupon_expired")) return "This coupon has expired.";
  if (m.includes("coupon_not_found")) return "Coupon code not found. Type it exactly (e.g. LOY-AB12CD34).";
  if (m.includes("invalid_phone")) return "Enter a valid Nigerian WhatsApp number, e.g. 0803 123 4567.";
  if (m.includes("invalid_name")) return "Enter your full name.";
  if (m.includes("rate_limited")) return "Too many tries with this number. Please try again later or ask at the counter.";
  if (m.includes("forbidden")) return "Staff only — sign in with an admin account.";
  if (m.includes("not_eligible")) return "This customer is not due for a win-back right now.";
  if (m.includes("already_sent_recently")) return "A win-back was already sent to this customer recently.";
  if (m.includes("opted_out")) return "This customer has opted out of WhatsApp reminders.";
  if (m.includes("customer_not_found") || m.includes("card_not_found")) return "Customer not found.";
  if (m.includes("could not find the function") || m.includes("schema cache"))
    return "Loyalty database is not set up yet. Ask GB to run supabase/loyalty-schema.sql in Supabase.";
  return message;
}

export async function enrollLoyalty(input: {
  name: string;
  phone: string;
  plate?: string;
  refCode?: string;
}): Promise<EnrollResult> {
  return rpc<EnrollResult>("enroll_loyalty", {
    p_phone: input.phone,
    p_name: input.name,
    p_plate: input.plate?.trim() ? input.plate.trim().toUpperCase() : null,
    p_ref_code: input.refCode?.trim() ? input.refCode.trim() : null,
  });
}

export async function getCardByToken(token: string): Promise<LoyaltyCardView | null> {
  const data = await rpc<LoyaltyCardView | null>("get_loyalty_card", { p_token: token });
  return data ?? null;
}

export async function setCardOptOut(token: string, optOut: boolean): Promise<void> {
  await rpc("set_loyalty_opt_out", { p_token: token, p_opt_out: optOut });
}

// ---- Admin ----

export async function adminSearchLoyalty(query: string): Promise<LoyaltyCustomerSummary[]> {
  return rpc<LoyaltyCustomerSummary[]>("admin_search_loyalty", { p_query: query });
}

export async function adminGetLoyaltyCustomer(id: string): Promise<LoyaltyCustomerDetail> {
  return rpc<LoyaltyCustomerDetail>("admin_get_loyalty_customer", { p_customer_id: id });
}

export type AddStampResult = {
  stamp: { id: string; created_at: string; cycle_number: number; service_type: string; payment_method: string };
  cycle_number: number;
  stamps_in_cycle: number;
  issued_coupons: LoyaltyCoupon[];
  referral_rewarded: boolean;
};

export async function adminAddStamp(
  customerId: string,
  args: { paymentMethod: "cash" | "transfer"; serviceType: string; overrideReason?: string },
): Promise<AddStampResult> {
  return rpc<AddStampResult>("admin_add_stamp", {
    p_customer_id: customerId,
    p_payment_method: args.paymentMethod,
    p_service_type: args.serviceType,
    p_override_reason: args.overrideReason?.trim() ? args.overrideReason.trim() : null,
  });
}

export async function adminRedeemCoupon(code: string): Promise<{
  coupon: LoyaltyCoupon;
  customer_name: string;
  customer_phone: string;
}> {
  return rpc("admin_redeem_coupon", { p_code: code });
}

export type WinbackDue = {
  id: string;
  name: string;
  phone: string;
  plate_number: string | null;
  last_visit_at: string;
  days_since_visit: number;
  stamps_total: number;
};

export async function adminListWinback(): Promise<WinbackDue[]> {
  return rpc<WinbackDue[]>("admin_list_winback", {});
}

export async function adminMarkWinbackSent(customerId: string): Promise<{
  message_id: string;
  coupon: LoyaltyCoupon;
}> {
  return rpc("admin_mark_winback_sent", { p_customer_id: customerId });
}

export async function adminGetOilMode(): Promise<OilChangeMode> {
  const d = await rpc<{ oil_change_mode: OilChangeMode }>("admin_get_loyalty_settings", {});
  return d.oil_change_mode;
}

export async function adminSetOilMode(mode: OilChangeMode): Promise<void> {
  await rpc("admin_set_oil_mode", { p_mode: mode });
}

export async function adminSetOptOut(customerId: string, optOut: boolean): Promise<void> {
  await rpc("admin_set_loyalty_opt_out", { p_customer_id: customerId, p_opt_out: optOut });
}

// ---- WhatsApp message builders ----

export function cardWhatsAppText(name: string, link: string): string {
  return `Hi ${name}, here is your GBOKS AUTOS loyalty card: ${link}`;
}

export function sendCardToMyWhatsAppLink(phoneE164: string, name: string, link: string): string {
  return waLink(phoneE164, cardWhatsAppText(name, link));
}

export function referralShareText(name: string, link: string): string {
  return `Join the GBOKS AUTOS loyalty card via my link and we BOTH get free wiper blades after your first paid service: ${link} — ${name}`;
}

export function referralShareLink(name: string, link: string): string {
  return `https://wa.me/?text=${encodeURIComponent(referralShareText(name, link))}`;
}

export function winbackMessage(name: string): string {
  const first = name.trim().split(/\s+/)[0] || name;
  return `Hi ${first}, time for a checkup! Come in this week, and the inspection is on us. Book here: ${bookingUrl()}`;
}

export function winbackWhatsAppLink(phoneE164: string, name: string): string {
  return waLink(phoneE164, winbackMessage(name));
}

/** Staff-assisted card retrieval: customer messages the workshop on WhatsApp. */
export function lookupAssistLink(phoneE164: string): string {
  return waLink(
    SITE.whatsapp,
    `Hello GBOKS AUTOS, please send me my loyalty card link. My number is ${phoneE164}.`,
  );
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" });
}
