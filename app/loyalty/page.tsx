import type { Metadata } from "next";
import { LoyaltyBody } from "@/components/loyalty/LoyaltyBody";

export const metadata: Metadata = {
  title: "Loyalty Card — Earn Stamps & Rewards",
  description:
    "GBOKS AUTOS loyalty card: earn a stamp for every completed paid service. Stamp 3 = 10% off labour, 5 = free car wash, 10 = free oil change. Refer a friend and you both get free wiper blades.",
};

export default function LoyaltyPage({
  searchParams,
}: {
  searchParams: { ref?: string };
}) {
  return <LoyaltyBody initialRef={searchParams.ref ?? ""} />;
}
