import { LoginBody } from "@/components/login/LoginBody";
import { SITE } from "@/lib/constants";

export const metadata = {
  title: "Customer Login",
  description: `Passwordless sign-in for ${SITE.name} customers. Bookings track by reference without an account.`,
};

// Step 8: magic-link auth when Supabase is wired, graceful notice otherwise.
export default function LoginPage() {
  return <LoginBody />;
}
