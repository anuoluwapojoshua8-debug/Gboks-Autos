import type { Metadata } from "next";
import { LoyaltyCardBody } from "@/components/loyalty/LoyaltyCardBody";

export const metadata: Metadata = {
  title: "My Loyalty Card",
  robots: { index: false, follow: false },
};

export default function LoyaltyCardPage({ params }: { params: { id: string } }) {
  return <LoyaltyCardBody token={params.id} />;
}
