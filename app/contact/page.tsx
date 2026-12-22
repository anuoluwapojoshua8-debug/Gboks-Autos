import { ContactBody } from "@/components/contact/ContactBody";
import { SITE } from "@/lib/constants";

export const metadata = {
  title: "Contact Us",
  description: `Visit ${SITE.name} at ${SITE.address}. Call, WhatsApp or send a message.`,
};

// Step 7: static info + WhatsApp handoff form. No backend needed.
export default function ContactPage() {
  return <ContactBody />;
}
