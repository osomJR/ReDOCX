"use client";
import { useEffect, useId, useRef, useState } from "react";
import { getSeatChange, purchaseBillingSeats, getPaymentMethodUpdateUrl, retryBillingCollection, startBillingRenewal } from "@/lib/api_client";

import { localizeBillingCollectionMessage } from "@/lib/translations";

const COPY = {
  en: { title: "Organization seats", active: "Active seats", capacity: "Paid capacity this period", next: "Renewal charges use active members, including the owner. Pending invitations are not billed. Unused capacity expires at renewal.", add: "New total seat capacity", preview: "Review price", confirm: "Continue to secure payment", due: "Due now for the remaining paid period", per: "Per active seat at renewal", pending: "Payment confirmation is pending. Your current seats remain available.", paid: "Payment verified. Seat capacity has been updated.", resume: "Continue payment", method: "Update payment method", check: "Check payment", error: "Could not complete this request. Please retry.", review: "This payment needs support review. Please do not pay again.", retry: "Next automatic retry", help: "Added seats become available after verified payment. Remove members to reduce the next renewal; your plan stays the same." },
  fr: { title: "Places de l’organisation", active: "Places actives", capacity: "Capacité payée pour cette période", next: "Le renouvellement facture les membres actifs, propriétaire compris. Les invitations en attente ne sont pas facturées. La capacité inutilisée expire au renouvellement.", add: "Nouvelle capacité totale", preview: "Vérifier le prix", confirm: "Continuer vers le paiement sécurisé", due: "À payer pour le reste de la période", per: "Par place active au renouvellement", pending: "Confirmation du paiement en attente. Vos places actuelles restent disponibles.", paid: "Paiement vérifié. La capacité a été mise à jour.", resume: "Continuer le paiement", method: "Mettre à jour le moyen de paiement", check: "Vérifier le paiement", error: "Impossible de terminer cette demande. Réessayez.", review: "Ce paiement nécessite une vérification du support. Ne payez pas à nouveau.", retry: "Prochaine tentative automatique", help: "Les places sont disponibles après vérification du paiement. Retirez des membres pour réduire le prochain renouvellement ; votre offre reste inchangée." },
};

const money = value => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN" }).format(value / 100);

export default function BillingSeats({ billingState, language, onPaid, scope = "current" }) {
  const t = COPY[language] || COPY.en;
  const localizeMessage = (message, fallback = t.error) => localizeBillingCollectionMessage(message, language, fallback);
  const collection = billingState?.collection;
  const orgId = collection?.organization_id || billingState?.entitlement?.organization_id;
  const [input, setInput] = useState("");
  const [quote, setQuote] = useState(null);
  const [job, setJob] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [returnJobId, setReturnJobId] = useState(null);
  const titleId = useId();
  const keyRef = useRef("");
  const paidRef = useRef(null);
  const onPaidRef = useRef(onPaid);
  useEffect(() => { onPaidRef.current = onPaid; }, [onPaid]);
  const initialJobId = collection?.job?.id;
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const jobId = params.get("seat_job");
    if (scope === "current" && /^[1-9]\d*$/u.test(jobId || "") && Number.isSafeInteger(Number(jobId))) {
      setReturnJobId(jobId);
    }
  }, [scope]);

  useEffect(() => {
    if (collection?.job) setJob(collection.job);
    // Only initialize a newly reported job, preserving an in-progress checkout.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialJobId]);

  function displayPaidJob(data) {
    setQuote(null);
    setInput("");
    setJob(data);
    if (returnJobId) {
      const url = new URL(window.location.href);
      ["seat_job", "reference", "trxref"].forEach(key => url.searchParams.delete(key));
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      setReturnJobId(null);
    }
    if (paidRef.current !== data.id) {
      paidRef.current = data.id;
      Promise.resolve(onPaidRef.current?.()).catch(() => {});
    }
  }

  useEffect(() => {
    const id = returnJobId || job?.id;
    if (!id || (!returnJobId && !["open", "pending"].includes(job?.status))) return undefined;
    const controller = new AbortController();
    let timer;
    let count = 0;
    async function poll() {
      if (document.visibilityState === "hidden") {
        timer = setTimeout(poll, 5000);
        return;
      }
      try {
        const data = returnJobId
          ? await retryBillingCollection(Number(id), "check", { signal: controller.signal })
          : await getSeatChange({ jobId: id, signal: controller.signal });
        if (controller.signal.aborted) return;
        setError("");
        if (data.status === "paid") {
          displayPaidJob(data);
          return;
        }
        setJob(data);
        if (!["open", "pending"].includes(data.status)) return;
      } catch (caught) {
        if (caught?.name === "AbortError") return;
        if (caught?.status === 404 || caught?.status === 403) { setError(t.error); return; }
      }
      if (!controller.signal.aborted) {
        if (++count < 12) timer = setTimeout(poll, 5000);
        else setError(t.pending);
      }
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [job?.id, job?.status, returnJobId, t.error, t.pending]);

  async function preview() {
    setBusy(true); setError(""); setQuote(null);
    try {
      const seats = Number(input);
      if (!Number.isSafeInteger(seats) || seats <= Number(collection?.paid_seats || 0)) throw new Error(t.help);
      const data = await getSeatChange({ organizationId: orgId, seatCount: seats });
      keyRef.current = crypto.randomUUID();
      setQuote(data);
    } catch (caught) { setError(localizeMessage(caught?.payload?.detail?.message || (typeof caught?.payload?.detail === "string" ? caught.payload.detail : null))); }
    finally { setBusy(false); }
  }

  async function pay() {
    setBusy(true); setError("");
    try {
      const data = await purchaseBillingSeats(quote, keyRef.current);
      setJob(data);
      if (data.checkout_url) window.location.assign(data.checkout_url);
    } catch (caught) { setError(localizeMessage(caught?.payload?.detail?.message || (typeof caught?.payload?.detail === "string" ? caught.payload.detail : null))); }
    finally { setBusy(false); }
  }

  const shownJob = job || collection?.job;
  const canRenew = collection?.can_pay_renewal && !shownJob?.checkout_url;
  if (!collection?.can_add_seats && !canRenew && !shownJob && !returnJobId) return null;
  const locked = busy || ["open", "pending", "review"].includes(shownJob?.status) ||
    (shownJob?.purpose === "seats" && shownJob.status === "requires_action");
  const button = "rounded-xl border border-[var(--app-border)] px-4 py-3 text-sm font-semibold disabled:opacity-50";
  async function renew() {
    setBusy(true);
    setError("");
    try {
      const data = await startBillingRenewal(scope);
      if (data.checkout_url) window.location.assign(data.checkout_url);
      else if (data.status === "paid") displayPaidJob(data);
      else if (data.id) setJob(data);
    } catch (caught) {
      const detail = caught?.payload?.detail;
      setError(localizeMessage(detail?.message || (typeof detail === "string" ? detail : null)));
    } finally {
      setBusy(false);
    }
  }
  async function checkPayment() {
    setBusy(true); setError("");
    try {
      const data = await retryBillingCollection(Number(returnJobId || shownJob.id), "check");
      if (data.status === "paid") displayPaidJob(data);
      else setJob(data);
    } catch { setError(t.error); }
    finally { setBusy(false); }
  }

  return <section className="mt-3 rounded-2xl border app-surface-strong p-3" aria-labelledby={titleId}>
    <h2 id={titleId} className="text-lg font-semibold">{orgId ? t.title : (language === "fr" ? "Paiement du renouvellement" : "Renewal payment")}</h2>
    {orgId ? <>
      <p className="mt-2 text-sm">{t.active}: {collection?.active_seats ?? "—"} · {t.capacity}: {collection?.paid_seats ?? "—"}</p>
      <p className="mt-2 text-sm app-text-muted">{t.help}</p>
      {collection?.renewal_basis === "active_members" ? <p className="mt-2 text-sm app-text-muted">{t.next}</p> : null}
    </> : null}
    {error ? <p role="alert" className="mt-3 text-red-300">{error}</p> : null}
    {returnJobId && !shownJob ? <button className={button} type="button" disabled={busy} onClick={checkPayment}>{t.check}</button> : null}
    {shownJob ? <div role="status" className="mt-4 text-sm">
      <p>{shownJob.status === "paid" ? (shownJob.purpose === "seats" ? t.paid : (language === "fr" ? "Renouvellement payé et vérifié." : "Renewal payment verified.")) : shownJob.status === "review" ? t.review : localizeMessage(shownJob.message, t.pending)}</p>
      {shownJob.status === "paid" && shownJob.message ? <p className="mt-2 app-text-muted">{language === "fr" ? "Un autre moyen de paiement pourra être nécessaire au prochain renouvellement." : "A different payment method may be needed for your next renewal."}</p> : null}
      {shownJob.purpose === "renewal" ? <p className="mt-2">
        {money(shownJob.amount)}{orgId ? ` · ${shownJob.quantity} ${language === "fr" ? "places" : "seats"}` : ""}
      </p> : null}
      {shownJob.next_attempt_at ? <p>{t.retry}: {new Date(shownJob.next_attempt_at).toLocaleString(language)}</p> : null}
      {shownJob.checkout_url ? <a className={`mt-3 inline-block ${button}`} href={shownJob.checkout_url}>{t.resume}</a> : null}
      <button className={`ml-2 ${button}`} disabled={busy} onClick={checkPayment}>{t.check}</button>
    </div> : null}
    {collection?.can_add_seats ? <div className="mt-5 flex flex-wrap items-end gap-3">
      <label className="text-sm" htmlFor="additional-seat-capacity">{t.add}
        <input id="additional-seat-capacity" type="number" min={Number(collection.paid_seats || 0) + 1}
          max={billingState?.current_plan === "business" ? 19 : undefined} step="1" value={input} disabled={locked}
          onChange={event => { setInput(event.target.value); setQuote(null); }}
          className="mt-2 block w-40 rounded-xl border border-[var(--app-border)] bg-transparent p-3" />
      </label>
      <button className={button} disabled={locked || !input} onClick={preview}>{t.preview}</button>
    </div> : null}
    {quote ? <div className="mt-4 rounded-xl border border-[var(--app-border)] p-4">
      <p>{t.due}: <strong>{money(quote.amount)}</strong></p>
      <p className="mt-2 text-sm">{t.per}: {money(quote.unit_amount)}</p>
      <p className="mt-2 text-sm app-text-muted">{t.next}</p>
      <button className={`mt-4 ${button}`} disabled={locked} onClick={pay}>{t.confirm}</button>
    </div> : null}
    {shownJob?.status === "requires_action" && !collection?.managed ? <button className={`mt-4 ${button}`} disabled={busy} onClick={async () => {
      try { const data = await getPaymentMethodUpdateUrl(scope); window.location.assign(data.url); }
      catch { setError(t.error); }
    }}>{t.method}</button> : null}
    {shownJob?.status === "requires_action" && !collection?.managed ? <button className={`ml-2 mt-4 ${button}`} disabled={busy} onClick={async () => {
      setBusy(true);
      try { setJob(await retryBillingCollection(shownJob.id)); }
      catch (caught) { setError(localizeMessage(caught?.payload?.detail?.message || (typeof caught?.payload?.detail === "string" ? caught.payload.detail : null))); }
      finally { setBusy(false); }
    }}>{language === "fr" ? "Réessayer après la mise à jour" : "Retry after updating"}</button> : null}
    {canRenew ? <button className={`mt-4 ${button}`} type="button" disabled={busy || Boolean(returnJobId)}
      onClick={renew}>{language === "fr" ? "Payer le renouvellement" : "Pay renewal"}</button> : null}
    {!collection?.can_pay_renewal && shownJob?.status === "requires_action" && collection?.managed && shownJob.purpose === "renewal" ? <div className="mt-4">
      <p className="text-sm app-text-muted">{language === "fr" ? "Une carte admissible pourra servir aux prochains renouvellements." : "An eligible card can be used for future renewals."}</p>
      <button className={`mt-3 ${button}`} disabled={busy} onClick={async () => {
        setBusy(true); setError("");
        try {
          const data = await retryBillingCollection(shownJob.id, "checkout");
          setJob(data);
          if (data.checkout_url) window.location.assign(data.checkout_url);
        } catch (caught) { setError(localizeMessage(caught?.payload?.detail?.message || (typeof caught?.payload?.detail === "string" ? caught.payload.detail : null))); }
        finally { setBusy(false); }
      }}>{t.confirm} · {money(shownJob.amount)}</button>
    </div> : null}
  </section>;
}
