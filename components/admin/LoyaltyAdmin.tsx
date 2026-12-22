"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle,
  DownloadSimple,
  Gift,
  MagnifyingGlass,
  Phone,
  ShareNetwork,
  Stamp,
  Ticket,
  Wrench,
} from "@phosphor-icons/react";
import { downloadCSV } from "@/lib/admin";
import {
  adminAddStamp,
  adminGetLoyaltyCustomer,
  adminGetOilMode,
  adminListWinback,
  adminMarkWinbackSent,
  adminRedeemCoupon,
  adminSearchLoyalty,
  adminSetOilMode,
  adminSetOptOut,
  cardUrl,
  enrollLoyalty,
  formatDate,
  normalizeNgPhone,
  winbackMessage,
  winbackWhatsAppLink,
  type LoyaltyCustomerDetail,
  type LoyaltyCustomerSummary,
  type WinbackDue,
} from "@/lib/loyalty";
import { couponLabel, type OilChangeMode } from "@/lib/loyalty-logic";
import { StampGrid } from "@/components/loyalty/StampGrid";
import { cn } from "@/lib/cn";

const inputCls =
  "min-h-[44px] rounded-xl border border-[#EAEAEA] bg-white px-3 py-2 text-sm text-[#111111] focus:border-[#111111] focus:outline-none dark:border-white/10 dark:bg-charcoal-900 dark:text-white";

function errMsg(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

export function LoyaltyAdmin({ mode }: { mode: "loyalty" | "winback" }) {
  return mode === "winback" ? <WinbackSection /> : <LoyaltyManager />;
}

// ------------------------------------------------------------ Loyalty tab

function LoyaltyManager() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<LoyaltyCustomerSummary[]>([]);
  const [selected, setSelected] = useState<LoyaltyCustomerDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [oilMode, setOilMode] = useState<OilChangeMode>("labour_only");
  const [oilBusy, setOilBusy] = useState(false);

  const [redeemCode, setRedeemCode] = useState("");
  const [confirmRedeem, setConfirmRedeem] = useState<string | null>(null);
  const [redeemBusy, setRedeemBusy] = useState(false);

  const [svcType, setSvcType] = useState("");
  const [payment, setPayment] = useState<"cash" | "transfer">("cash");
  const [paidConfirmed, setPaidConfirmed] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [needOverride, setNeedOverride] = useState(false);
  const [stampBusy, setStampBusy] = useState(false);

  const [walkin, setWalkin] = useState({ name: "", phone: "", plate: "" });
  const [walkinBusy, setWalkinBusy] = useState(false);

  const search = useCallback(async (q: string) => {
    setLoading(true);
    setError("");
    try {
      setResults(await adminSearchLoyalty(q));
    } catch (err) {
      setError(errMsg(err, "Could not load loyalty customers."));
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const openCustomer = useCallback(async (id: string) => {
    setError("");
    setNeedOverride(false);
    setOverrideReason("");
    setPaidConfirmed(false);
    setSvcType("");
    try {
      setSelected(await adminGetLoyaltyCustomer(id));
    } catch (err) {
      setError(errMsg(err, "Could not open customer."));
    }
  }, []);

  useEffect(() => {
    search("");
    adminGetOilMode().then(setOilMode).catch(() => undefined);
  }, [search]);

  async function refreshAll() {
    await search(query);
    if (selected) {
      try {
        setSelected(await adminGetLoyaltyCustomer(selected.customer.id));
      } catch {
        /* keep current detail on transient error */
      }
    }
  }

  async function doRedeem(code: string) {
    setRedeemBusy(true);
    setError("");
    setNotice("");
    try {
      const r = await adminRedeemCoupon(code);
      setNotice(
        `Redeemed ${r.coupon.code} (${couponLabel(r.coupon.type, r.coupon.oil_change_mode)}) for ${r.customer_name}.`,
      );
      setConfirmRedeem(null);
      setRedeemCode("");
      await refreshAll();
    } catch (err) {
      setError(errMsg(err, "Redemption failed."));
    } finally {
      setRedeemBusy(false);
    }
  }

  async function doAddStamp(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setError("");
    setNotice("");
    if (svcType.trim().length < 2) return setError("Enter the service type (e.g. Brake repair).");
    if (!paidConfirmed) return setError("Confirm the service is completed AND payment received before stamping.");
    if (needOverride && overrideReason.trim().length < 3)
      return setError("This customer already has a stamp today. Enter an override reason to add another.");
    setStampBusy(true);
    try {
      const r = await adminAddStamp(selected.customer.id, {
        paymentMethod: payment,
        serviceType: svcType.trim(),
        overrideReason: overrideReason.trim() || undefined,
      });
      const issued = r.issued_coupons
        .map((c) => `${couponLabel(c.type, c.oil_change_mode)} (${c.code})`)
        .join(", ");
      setNotice(
        `Stamp added — ${r.stamps_in_cycle}/10 in cycle ${r.cycle_number}.` +
          (issued ? ` New coupon: ${issued}.` : "") +
          (r.referral_rewarded ? " Referral rewarded: free wiper blades issued to BOTH customers." : ""),
      );
      setSvcType("");
      setPaidConfirmed(false);
      setOverrideReason("");
      setNeedOverride(false);
      await refreshAll();
    } catch (err) {
      const msg = errMsg(err, "Could not add stamp.");
      if (msg === "already_stamped_today") {
        setNeedOverride(true);
        setError("This customer already got a stamp today (anti-fraud: 1/day). Add an override reason below to stamp again — it is audit-logged.");
      } else {
        setError(msg);
      }
    } finally {
      setStampBusy(false);
    }
  }

  async function doWalkinEnroll(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    const phone = normalizeNgPhone(walkin.phone);
    if (walkin.name.trim().length < 2) return setError("Walk-in enroll: enter the customer's name.");
    if (!phone) return setError("Walk-in enroll: enter a valid Nigerian WhatsApp number.");
    setWalkinBusy(true);
    try {
      const r = await enrollLoyalty({ name: walkin.name.trim(), phone, plate: walkin.plate.trim() || undefined });
      setWalkin({ name: "", phone: "", plate: "" });
      setNotice(
        r.existing
          ? `${r.name} already has a card — opened below.`
          : `${r.name} enrolled. Card link: ${cardUrl(r.card_token)} — WhatsApp it to them from here or open it below.`,
      );
      await search(phone.slice(-4));
      await openCustomer(r.customer_id);
    } catch (err) {
      setError(errMsg(err, "Walk-in enroll failed."));
    } finally {
      setWalkinBusy(false);
    }
  }

  async function saveOilMode(mode: OilChangeMode) {
    setOilBusy(true);
    setError("");
    try {
      await adminSetOilMode(mode);
      setOilMode(mode);
      setNotice(
        mode === "labour_only"
          ? "Oil-change reward is now LABOUR ONLY (customer brings oil & filter). Already-issued coupons keep their original terms."
          : "Oil-change reward is now FULLY FREE. Already-issued coupons keep their original terms.",
      );
    } catch (err) {
      setError(errMsg(err, "Could not save the oil-change setting."));
    } finally {
      setOilBusy(false);
    }
  }

  return (
    <div className="mt-4 space-y-4">
      {error && <p role="alert" className="rounded-xl border border-[#9F2F2D]/20 bg-[#FDEBEC] px-4 py-3 text-sm font-medium text-[#9F2F2D]">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-[#EDF3EC] px-4 py-3 text-sm font-medium text-[#346538] dark:bg-white/10 dark:text-emerald-200">{notice}</p>}

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        {/* Search + list */}
        <div className="card p-0 overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 p-4">
            <h2 className="flex items-center gap-2 font-display font-semibold text-[#111111] dark:text-white">
              <Stamp size={18} weight="bold" /> Loyalty customers
            </h2>
            <span className="tnum text-xs text-[#787774]">{results.length} shown</span>
            <div className="ml-auto flex gap-2">
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); search(query); }}>
                <label htmlFor="loy-q" className="sr-only">Search by phone, plate or name</label>
                <input id="loy-q" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Phone, plate or name…" className={cn(inputCls, "w-[200px]")} />
                <button type="submit" className="btn-primary !min-h-[44px] !px-3 !py-2 !text-sm" aria-label="Search loyalty customers">
                  <MagnifyingGlass size={16} weight="bold" /> Search
                </button>
              </form>
              <button onClick={() => downloadCSV("loyalty-customers.csv", results)} className="inline-flex items-center gap-1.5 rounded-md border border-[#EAEAEA] px-3 py-1.5 text-xs font-semibold dark:border-white/10" aria-label="Download loyalty customers CSV">
                <DownloadSimple size={14} weight="bold" /> CSV
              </button>
            </div>
          </div>
          {loading ? (
            <div className="grid gap-3 p-4"><div className="skeleton h-16" /><div className="skeleton h-16" /></div>
          ) : results.length === 0 ? (
            <p className="px-4 pb-6 text-sm text-[#787774]">No customers found. Enroll a walk-in on the right, or send them /loyalty. (If this keeps showing, run supabase/loyalty-schema.sql in Supabase.)</p>
          ) : (
            <ul className="divide-y divide-[#EAEAEA] dark:divide-white/10">
              {results.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => openCustomer(c.id)}
                    aria-current={selected?.customer.id === c.id ? "true" : undefined}
                    className={cn(
                      "flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-left transition hover:bg-[#F9F9F8] dark:hover:bg-white/5",
                      selected?.customer.id === c.id && "bg-[#FBF3DB]/60 dark:bg-white/10",
                    )}
                  >
                    <span className="min-w-[160px]">
                      <span className="block text-sm font-semibold text-[#111111] dark:text-white">{c.name}</span>
                      <span className="tnum block text-xs text-[#787774]">{c.phone}{c.plate_number ? ` · ${c.plate_number}` : ""}</span>
                    </span>
                    <span className="tnum text-sm">{c.stamps_in_cycle}/10 stamps</span>
                    <span className="tnum text-xs text-[#787774]">last visit {formatDate(c.last_visit_at)}</span>
                    {c.pending_rewards > 0 && (
                      <span className="tnum rounded-full bg-[#FBF3DB] px-2 py-0.5 text-xs font-bold text-[#956400] dark:bg-white/10 dark:text-amber-200">
                        {c.pending_rewards} reward{c.pending_rewards > 1 ? "s" : ""} waiting
                      </span>
                    )}
                    {c.whatsapp_opt_out && <span className="rounded-full bg-[#FDEBEC] px-2 py-0.5 text-xs font-bold text-[#9F2F2D] dark:bg-white/10 dark:text-red-200">opted out</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Side tools: counter QR, redeem by code, oil setting, walk-in enroll */}
        <div className="space-y-4">
          <div className="card flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/loyalty-qr.png" alt="Counter QR code for loyalty enrollment" width={72} height={72} className="h-[72px] w-[72px] rounded-lg border border-[#EAEAEA] bg-white p-1 dark:border-white/10" />
            <div>
              <p className="text-sm font-semibold text-[#111111] dark:text-white">Counter QR</p>
              <a href="/loyalty-qr.png" download="gboks-loyalty-qr.png" className="link-more text-sm">Download PNG to print</a>
              <p className="tnum mt-0.5 text-xs text-[#787774]">Links to /loyalty</p>
            </div>
          </div>

          <form className="card" onSubmit={(e) => { e.preventDefault(); const code = redeemCode.trim(); if (code) setConfirmRedeem(code.toUpperCase()); }}>
            <h3 className="flex items-center gap-2 font-display font-semibold text-[#111111] dark:text-white">
              <Ticket size={18} weight="bold" /> Redeem a coupon code
            </h3>
            <label htmlFor="loy-redeem" className="sr-only">Coupon code</label>
            <input id="loy-redeem" value={redeemCode} onChange={(e) => setRedeemCode(e.target.value.toUpperCase())} placeholder="LOY-XXXXXXXX" className={cn(inputCls, "tnum mt-2 w-full font-mono uppercase")} />
            {confirmRedeem ? (
              <div className="tnum mt-2 flex items-center gap-2 text-sm">
                <span>Redeem <strong className="font-mono">{confirmRedeem}</strong> now?</span>
                <button type="button" disabled={redeemBusy} onClick={() => doRedeem(confirmRedeem)} className="rounded-md bg-[#111111] px-3 py-1.5 text-xs font-semibold text-white dark:bg-white dark:text-[#111111] disabled:opacity-60">
                  {redeemBusy ? "Redeeming…" : "Yes, redeem"}
                </button>
                <button type="button" onClick={() => setConfirmRedeem(null)} className="rounded-md border border-[#EAEAEA] px-3 py-1.5 text-xs font-semibold dark:border-white/10">Cancel</button>
              </div>
            ) : (
              <button type="submit" className="btn-primary mt-2 !min-h-[44px] !px-4 !py-2 !text-sm">Check code</button>
            )}
            <p className="mt-1 text-xs text-[#787774]">Each coupon redeems exactly once. Already-redeemed and expired codes are rejected.</p>
          </form>

          <div className="card">
            <h3 className="flex items-center gap-2 font-display font-semibold text-[#111111] dark:text-white">
              <Wrench size={18} weight="bold" /> Oil-change reward
            </h3>
            <label htmlFor="loy-oil" className="mt-2 block text-xs text-[#787774]">Stamp-10 coupon terms for NEW coupons</label>
            <div className="mt-1 flex gap-2">
              <select id="loy-oil" aria-label="Oil change reward mode" value={oilMode} onChange={(e) => saveOilMode(e.target.value as OilChangeMode)} disabled={oilBusy} className={cn(inputCls, "flex-1")}>
                <option value="labour_only">Labour only — customer brings oil &amp; filter</option>
                <option value="full_free">Fully free oil change</option>
              </select>
            </div>
            <p className="mt-1 text-xs text-[#787774]">Currently: <strong>{oilMode === "labour_only" ? "labour only (default)" : "fully free"}</strong>. Issued coupons keep their terms.</p>
          </div>

          <form className="card" onSubmit={doWalkinEnroll}>
            <h3 className="font-display font-semibold text-[#111111] dark:text-white">Enroll a walk-in (counter)</h3>
            <div className="mt-2 space-y-2">
              <input aria-label="Walk-in customer name" value={walkin.name} onChange={(e) => setWalkin({ ...walkin, name: e.target.value })} placeholder="Full name" className={cn(inputCls, "w-full")} />
              <input aria-label="Walk-in WhatsApp number" type="tel" inputMode="tel" value={walkin.phone} onChange={(e) => setWalkin({ ...walkin, phone: e.target.value })} placeholder="WhatsApp number e.g. 0803…" className={cn(inputCls, "tnum w-full")} />
              <input aria-label="Walk-in car plate (optional)" value={walkin.plate} onChange={(e) => setWalkin({ ...walkin, plate: e.target.value.toUpperCase() })} placeholder="Plate (optional)" className={cn(inputCls, "tnum w-full uppercase")} />
            </div>
            <button type="submit" disabled={walkinBusy} className="btn-primary mt-2 !min-h-[44px] !px-4 !py-2 !text-sm disabled:opacity-60">
              {walkinBusy ? "Enrolling…" : "Enroll & open card"}
            </button>
          </form>
        </div>
      </div>

      {/* Selected customer */}
      {selected && (
        <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
          <div className="space-y-4">
            <div className="overflow-hidden rounded-xl bg-[#1A1D21] p-5 text-white sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-display text-xl font-bold">{selected.customer.name}</p>
                  <p className="tnum text-sm text-neutral-400">
                    {selected.customer.phone}
                    {selected.customer.plate_number ? ` · ${selected.customer.plate_number}` : ""}
                  </p>
                </div>
                <span className="tnum text-sm font-semibold text-[#C9A227]">
                  SERVICES {selected.stamps_in_cycle}/10 · cycle {selected.cycle_number}
                </span>
              </div>
              <div className="mt-4">
                <StampGrid stampsInCycle={selected.stamps_in_cycle} dark compact />
              </div>
              <p className="tnum mt-3 text-xs text-neutral-500">
                Total stamps: {selected.stamps_total} · last visit: {formatDate(selected.last_visit_at)} ·
                referral code <span className="font-mono">{selected.customer.referral_code}</span>
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <a href={cardUrl(selected.card_token)} target="_blank" rel="noreferrer" className="rounded-md bg-white px-3 py-2 text-sm font-semibold text-[#111111]">Open customer card ↗</a>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await adminSetOptOut(selected.customer.id, !selected.customer.whatsapp_opt_out);
                      await openCustomer(selected.customer.id);
                    } catch (err) {
                      setError(errMsg(err, "Could not update opt-out."));
                    }
                  }}
                  aria-pressed={selected.customer.whatsapp_opt_out}
                  className="rounded-md border border-white/25 px-3 py-2 text-sm font-semibold text-white"
                >
                  {selected.customer.whatsapp_opt_out ? "Opted out — turn reminders on" : "Pause WhatsApp reminders"}
                </button>
              </div>
            </div>

            {/* Coupons */}
            <div className="card">
              <h3 className="flex items-center gap-2 font-display font-semibold text-[#111111] dark:text-white">
                <Ticket size={18} weight="bold" /> Coupons
              </h3>
              {selected.coupons.length === 0 ? (
                <p className="mt-2 text-sm text-[#787774]">No coupons yet — first reward at stamp 3.</p>
              ) : (
                <ul className="mt-2 divide-y divide-[#EAEAEA] dark:divide-white/10">
                  {selected.coupons.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                      <span className="tnum font-mono text-sm font-bold">{c.code}</span>
                      <span className="text-sm font-medium">{couponLabel(c.type, c.oil_change_mode)}</span>
                      <span className="tnum text-xs text-[#787774]">
                        {c.status === "redeemed" ? `redeemed ${formatDate(c.redeemed_at)}` : `until ${formatDate(c.expires_at)}`}
                      </span>
                      <span className={cn(
                        "rounded-full px-2 py-0.5 text-xs font-bold",
                        c.status === "available" ? "bg-[#EDF3EC] text-[#346538] dark:bg-white/10 dark:text-emerald-200"
                        : c.status === "redeemed" ? "bg-[#F1EFE9] text-[#787774] dark:bg-white/10"
                        : "bg-[#FDEBEC] text-[#9F2F2D] dark:bg-white/10 dark:text-red-200",
                      )}>{c.status}</span>
                      {c.status === "available" && (
                        confirmRedeem === c.code ? (
                          <span className="flex items-center gap-2 text-xs">
                            <button type="button" disabled={redeemBusy} onClick={() => doRedeem(c.code)} className="rounded-md bg-[#111111] px-2.5 py-1 font-semibold text-white dark:bg-white dark:text-[#111111] disabled:opacity-60">Confirm redeem</button>
                            <button type="button" onClick={() => setConfirmRedeem(null)} className="rounded-md border border-[#EAEAEA] px-2.5 py-1 font-semibold dark:border-white/10">Cancel</button>
                          </span>
                        ) : (
                          <button type="button" onClick={() => setConfirmRedeem(c.code)} className="text-xs font-semibold text-[#956400] underline underline-offset-4 dark:text-amber-200">Redeem</button>
                        )
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Referrals */}
            <div className="card">
              <h3 className="flex items-center gap-2 font-display font-semibold text-[#111111] dark:text-white">
                <Gift size={18} weight="bold" /> Referrals
              </h3>
              {selected.referrer && <p className="tnum mt-1 text-sm text-[#787774]">Referred by: {selected.referrer.name} ({selected.referrer.phone})</p>}
              {selected.referrals_out.length === 0 ? (
                <p className="mt-2 text-sm text-[#787774]">Hasn&apos;t referred anyone yet.</p>
              ) : (
                <ul className="mt-2 space-y-1 text-sm">
                  {selected.referrals_out.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center gap-2">
                      <span className="tnum">{r.friend_name} · {r.friend_phone}</span>
                      <span className={cn("rounded-full px-2 py-0.5 text-xs font-bold", r.status === "rewarded" ? "bg-[#EDF3EC] text-[#346538] dark:bg-white/10 dark:text-emerald-200" : "bg-[#FBF3DB] text-[#956400] dark:bg-white/10 dark:text-amber-200")}>
                        {r.status === "rewarded" ? `rewarded ${formatDate(r.rewarded_at)}` : "pending first paid service"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Stamp history + audit */}
            <div className="card">
              <h3 className="font-display font-semibold text-[#111111] dark:text-white">Stamp history &amp; audit trail</h3>
              {selected.stamps.length === 0 ? (
                <p className="mt-2 text-sm text-[#787774]">No stamps yet.</p>
              ) : (
                <ul className="tnum mt-2 space-y-1 text-sm text-[#2F3437] dark:text-neutral-300">
                  {selected.stamps.slice(0, 12).map((s, i) => (
                    <li key={s.id ?? i}>
                      {formatDate(s.created_at)} · {s.service_type} · paid by {s.payment_method}
                      {s.override_reason ? <span className="font-medium text-[#9F2F2D]"> · override: {s.override_reason}</span> : null}
                    </li>
                  ))}
                </ul>
              )}
              {selected.audit.length > 0 && (
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm font-semibold text-[#111111] dark:text-white">Recent audit entries ({selected.audit.length})</summary>
                  <ul className="tnum mt-1 space-y-1 text-xs text-[#787774]">
                    {selected.audit.map((a, i) => (
                      <li key={i}>{formatDate(a.created_at)} · {a.action}</li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          </div>

          {/* Add stamp */}
          <form className="card h-fit" onSubmit={doAddStamp}>
            <h3 className="flex items-center gap-2 font-display font-semibold text-[#111111] dark:text-white">
              <Stamp size={18} weight="bold" /> Add a stamp
            </h3>
            <p className="mt-1 text-sm leading-[1.5] text-[#787774]">Only after the service is <strong>completed</strong> and <strong>paid</strong> (cash or transfer received). Max 1 stamp/day unless you record an override reason.</p>
            <div className="mt-3 space-y-2">
              <div>
                <label htmlFor="loy-svc" className="mb-1 block text-[13px] font-semibold">Service completed</label>
                <input id="loy-svc" value={svcType} onChange={(e) => setSvcType(e.target.value)} placeholder="e.g. Brake repair" className={cn(inputCls, "w-full")} />
              </div>
              <div>
                <label htmlFor="loy-pay" className="mb-1 block text-[13px] font-semibold">How did they pay?</label>
                <select id="loy-pay" value={payment} onChange={(e) => setPayment(e.target.value as "cash" | "transfer")} className={cn(inputCls, "w-full")}>
                  <option value="cash">Cash</option>
                  <option value="transfer">Bank transfer</option>
                </select>
              </div>
              <label className="flex min-h-[44px] cursor-pointer items-start gap-2.5 text-sm">
                <input type="checkbox" checked={paidConfirmed} onChange={(e) => setPaidConfirmed(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#111111] dark:accent-white" />
                <span>I confirm this service is completed and payment has been received.</span>
              </label>
              {needOverride && (
                <div>
                  <label htmlFor="loy-override" className="mb-1 block text-[13px] font-semibold text-[#9F2F2D]">Override reason (required, audit-logged)</label>
                  <input id="loy-override" value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} placeholder="e.g. Second car serviced today" className={cn(inputCls, "w-full")} aria-describedby="loy-override-hint" />
                  <p id="loy-override-hint" className="mt-1 text-xs text-[#787774]">One stamp per customer per day is the anti-fraud rule. Overrides need a reason.</p>
                </div>
              )}
            </div>
            <button type="submit" disabled={stampBusy} className="btn-primary mt-3 w-full !min-h-[44px] disabled:opacity-60">
              {stampBusy ? "Adding…" : needOverride ? "Add stamp with override" : "Add 1 stamp"}
            </button>
            <p className="mt-2 text-xs text-[#787774]">Milestone check: stamp 3 → 10% off labour · 5 → free car wash · 10 → free oil change. First stamp of a referred friend also issues free wiper blades to both.</p>
          </form>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------ Win-back tab

function WinbackSection() {
  const [due, setDue] = useState<WinbackDue[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setDue(await adminListWinback());
    } catch (err) {
      setError(errMsg(err, "Could not load the win-back list."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function markSent(c: WinbackDue) {
    setBusyId(c.id);
    setError("");
    setNotice("");
    try {
      const r = await adminMarkWinbackSent(c.id);
      setNotice(
        `Win-back logged for ${c.name}. Free-inspection coupon ${r.coupon.code} issued (valid 7 days) — it now shows on their card.`,
      );
      setConfirmId(null);
      await load();
    } catch (err) {
      setError(errMsg(err, "Could not mark sent."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mt-4 space-y-4">
      <div className="card">
        <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-[#111111] dark:text-white">
          <Phone size={20} weight="bold" /> Win-back list — away 6+ months
        </h2>
        <p className="mt-1 text-sm leading-[1.6] text-[#787774] dark:text-neutral-400">
          Customers whose last completed paid service was 6+ months ago and who haven&apos;t had a win-back in
          6 months. Tap <strong>WhatsApp</strong> to send the message below from your phone, then{" "}
          <strong>Mark sent</strong> — that issues their free-inspection coupon (7-day validity) and logs it,
          so nobody gets messaged twice. Opted-out customers never appear here.
        </p>
        <p className="mt-2 rounded-xl bg-[#F9F9F8] px-4 py-3 text-sm text-[#2F3437] dark:bg-white/5 dark:text-neutral-300">
          <em>“Time for a checkup! Come in this week, and the inspection is on us.”</em>
          <span className="tnum block text-xs text-[#787774]">(+ booking link, sent per customer with their name)</span>
        </p>
        <button onClick={load} className="btn-outline mt-3 !min-h-[44px] !px-4 !py-2 !text-sm">Refresh list</button>
      </div>

      {error && <p role="alert" className="rounded-xl border border-[#9F2F2D]/20 bg-[#FDEBEC] px-4 py-3 text-sm font-medium text-[#9F2F2D]">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-[#EDF3EC] px-4 py-3 text-sm font-medium text-[#346538] dark:bg-white/10 dark:text-emerald-200">{notice}</p>}

      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2"><div className="skeleton h-28" /><div className="skeleton h-28" /></div>
      ) : due.length === 0 ? (
        <p className="card text-center text-sm text-[#787774]">Nobody is due a win-back right now. 🎉</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {due.map((c) => (
            <li key={c.id} className="card">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-display font-semibold text-[#111111] dark:text-white">{c.name}</p>
                  <p className="tnum text-sm text-[#787774]">
                    {c.phone}{c.plate_number ? ` · ${c.plate_number}` : ""}
                  </p>
                </div>
                <span className="tnum rounded-full bg-[#FBF3DB] px-2.5 py-1 text-xs font-bold text-[#956400] dark:bg-white/10 dark:text-amber-200">
                  {c.days_since_visit}d away
                </span>
              </div>
              <p className="tnum mt-1 text-xs text-[#787774]">
                Last visit {formatDate(c.last_visit_at)} · {c.stamps_total} stamps all time
              </p>
              <p className="mt-2 text-sm leading-[1.5] text-[#2F3437] dark:text-neutral-300">{winbackMessage(c.name)}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <a href={winbackWhatsAppLink(c.phone, c.name)} target="_blank" rel="noreferrer" className="btn-primary !min-h-[44px] !px-4 !py-2 !text-sm">
                  <ShareNetwork size={16} weight="bold" /> WhatsApp
                </a>
                {confirmId === c.id ? (
                  <span className="flex items-center gap-2">
                    <button type="button" disabled={busyId === c.id} onClick={() => markSent(c)} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md bg-[#346538] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
                      <CheckCircle size={16} weight="fill" /> {busyId === c.id ? "Logging…" : "Confirm sent + issue coupon"}
                    </button>
                    <button type="button" onClick={() => setConfirmId(null)} className="btn-outline !min-h-[44px] !px-3 !py-2 !text-sm">Cancel</button>
                  </span>
                ) : (
                  <button type="button" onClick={() => setConfirmId(c.id)} className="btn-outline !min-h-[44px] !px-4 !py-2 !text-sm">
                    Mark sent
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="tnum text-xs text-[#787774]">
        Automated sending comes later if a WhatsApp provider is connected (see README) — until then this list is the sending queue, one tap per customer.
      </p>
    </div>
  );
}
