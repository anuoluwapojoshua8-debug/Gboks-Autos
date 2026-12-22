import { NextResponse } from "next/server";

// Win-back automation stub (layer b).
//
// Today staff send win-backs manually from Admin -> Win-back (one-tap wa.me
// buttons). Automated sending needs a WhatsApp/SMS provider with an API key
// and a service-role Supabase key — neither is configured yet, so this
// endpoint deliberately sends NOTHING and just reports its configuration
// state. When a provider is chosen, implement the send loop here:
//   1. query admin_list_winback() service-side,
//   2. send winbackMessage() via the provider API,
//   3. call admin_mark_winback_sent() (or its service-role equivalent) so
//      each send is logged and issues the free-inspection coupon exactly once.
// Guarded by CRON_SECRET when set (Vercel Cron sends it as a Bearer token).

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = request.headers.get("authorization");
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
    }
  } else if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { ok: false, error: "CRON_SECRET is not set in production" },
      { status: 500 },
    );
  }

  const providerConfigured = Boolean(
    process.env.WHATSAPP_PROVIDER_API_URL && process.env.WHATSAPP_PROVIDER_API_TOKEN,
  );
  const serviceRoleConfigured = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);

  if (!providerConfigured || !serviceRoleConfigured) {
    return NextResponse.json({
      ok: true,
      skipped: "whatsapp_provider_not_configured",
      detail:
        "Manual win-back list is active in Admin. Set WHATSAPP_PROVIDER_API_URL, WHATSAPP_PROVIDER_API_TOKEN and SUPABASE_SERVICE_ROLE_KEY (server-only) to enable automated sending.",
    });
  }

  // Provider configured but sending not implemented yet — fail loud, not silent.
  return NextResponse.json(
    {
      ok: false,
      error: "provider_configured_but_sender_not_implemented",
      detail: "Wire the provider send loop in app/api/cron/loyalty-winback/route.ts.",
    },
    { status: 501 },
  );
}
