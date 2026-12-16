/**
 * EcomCheckoutPage — a one-time purchase storefront (/ecom).
 *
 * The subscription demo at / is untouched. This page sells a fixed basket
 * (running shoes, a GPS watch, fitness bands) ONCE: no billing connection,
 * no plan, no subscription.
 *
 * Integration walkthrough:
 *
 *   1. We own the UI: the basket, images, prices and totals below come from
 *      our backend (GET /api/ecom/basket — see server/src/ecomBasket.js).
 *   2. Our backend creates a ONE-TIME session with the SAME basket
 *      POST /api/ecom/session → POST /api/session/v1/create
 *        { type: "onetime", basketItems, tax, paymentData: { currency, paymentMethod: "card" } }
 *      Altruon computes the amount from the basket and returns it.
 *   3. The Altruon JS SDK mounts the card form       altruon.init(pk, tenant)
 *                                                    .setSession(id)
 *                                                    .renderComponent('#...')
 *   4. Pay button: sync shopper details, then        altruon.setCustomer(...)
 *      process. (The SDK method keeps its            altruon.setAddresses(...)
 *      historical name; on a one-time session        altruon.processPaymentAndSubscription()
 *      it charges the basket and opens no
 *      subscription.)
 *   Returning shopper: open /ecom?customerId=<Altruon customer id> and the
 *   session is created for that customer, so the card form lists the cards
 *   they saved ("Save my card for faster checkout") on earlier purchases.
 *   "View API call" (header): shows the exact session body our backend sent
 *   and Altruon's answer; edit it and the checkout is rebuilt from it.
 *   5. Callbacks: onSuccess → /ecom/result, onFailure → retry with a new
 *      session, onActionRequired (3-D Secure redirect) → RedirectModal.
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useDemoConfig } from "../context/DemoConfigContext.jsx";
import { createEcomSession, fetchEcomBasket } from "../services/api.js";
import { formatMoney } from "../utils/money.js";
import { basketTotals } from "../utils/basketTotals.js";
import { extractTransactionId } from "../utils/transactionId.js";
import { isSandboxEnvironment } from "../utils/testFixtures.js";
import DemoBar from "../components/DemoBar.jsx";
import {
  postalRuleFor,
  toSdkBillingAddress,
  validateCheckoutForm,
} from "../utils/addressValidation.js";
import BrandMark from "../components/BrandMark.jsx";
import RedirectModal from "../components/RedirectModal.jsx";
import FailureModal from "../components/FailureModal.jsx";
import ProcessingOverlay from "../components/ProcessingOverlay.jsx";
import ApiCallPanel from "../components/ApiCallPanel.jsx";
import "../components/ApiCallPanel.css";
import "./CheckoutPage.css";
import "../components/OrderSummary.css";
import "./EcomCheckoutPage.css";

/** RunLab's accent, used unless a brand color is set in the config panel. */
export const ECOM_ACCENT = "#F97316";

const COUNTRIES = [
  { code: "ES", name: "Spain" },
  { code: "FR", name: "France" },
  { code: "DE", name: "Germany" },
  { code: "IT", name: "Italy" },
  { code: "NL", name: "Netherlands" },
  { code: "PT", name: "Portugal" },
  { code: "GB", name: "United Kingdom" },
  { code: "US", name: "United States" },
];

/** How each method Altruon returns is named in our selector. */
const METHOD_LABELS = { card: "Card", googlepay: "Google Pay" };
const methodLabel = (method) =>
  METHOD_LABELS[method] || String(method).replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

const EMPTY_ADDRESS = { street: "", number: "", city: "", state: "", zipCode: "" };

/** Store header brand: RunLab by default, the merchant's brand when customized. */
export function EcomBrand({ brand, store }) {
  if (brand.isCustomized) return <BrandMark brand={brand} />;
  return (
    <div className="checkout-brand ecom-brand">
      <span className="ecom-brand-icon" aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <path d="M13 4l-2 6h5l-6 10 2-7H7l6-9z" fill="currentColor" />
        </svg>
      </span>
      <strong>{store?.name || "RunLab"}</strong>
      {store?.tagline && <span className="ecom-brand-tagline">{store.tagline}</span>}
    </div>
  );
}

/**
 * Turn a failed session-create into a next step the developer can act on.
 * Altruon's own message is shown as well; this adds where to fix it.
 */
function explainSessionError(err, serverConfig, currency) {
  const code = err?.body?.response?.code || err?.body?.details?.code;
  const status = err?.body?.upstreamStatus ?? err?.status;
  const site = serverConfig?.tenant ? `the "${serverConfig.tenant}" site` : "your site";
  if (code === "ONE_TIME_PAYMENTS_DISABLED") {
    return `One-time payments aren't enabled for ${site} yet. Ask your Altruon contact to enable them.`;
  }
  if (status === 422 && /routing/i.test(err?.message || "")) {
    return `Route card payments in ${currency || "this currency"} to a gateway in the Altruon dashboard (Routing), then retry.`;
  }
  if (status === 401) {
    return "Check ALTRUON_SECRET_KEY and ALTRUON_DOMAIN in server/.env, then restart the demo server.";
  }
  if (err?.body?.request) {
    return "Open View API call to see the exact request and Altruon's response.";
  }
  return null;
}

export default function EcomCheckoutPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // Returning shopper (?customerId=...): Altruon offers their saved cards.
  const customerId = searchParams.get("customerId")?.trim() || null;
  const { brand, checkout, checkoutOverrides, serverConfig, configError } = useDemoConfig();
  const accent = brand.isCustomized ? brand.primaryColor : ECOM_ACCENT;
  const isSandbox = isSandboxEnvironment(serverConfig);

  /* ── Basket (what we display AND what the session is created with) ──── */
  const [basket, setBasket] = useState(null);
  const [basketError, setBasketError] = useState(null);

  /* ── Shopper form ───────────────────────────────────────────────────── */
  const [customer, setCustomer] = useState({ firstName: "", lastName: "", email: "", phone: "" });
  const [address, setAddress] = useState(EMPTY_ADDRESS);
  const [country, setCountry] = useState("ES");
  const [fieldErrors, setFieldErrors] = useState({});

  /* ── Session / SDK ──────────────────────────────────────────────────── */
  const [sessionId, setSessionId] = useState(null);
  const [chargedAmount, setChargedAmount] = useState(null); // { amount, currency } from Altruon
  const [sessionHelp, setSessionHelp] = useState(null); // what to do when the session fails
  // Payment methods routed for this basket (learnt from a first, unscoped session) and the
  // shopper's choice. Each choice gets its own session, so the component shows only that method.
  const [availableMethods, setAvailableMethods] = useState(null);
  const [selectedMethod, setSelectedMethod] = useState(null);
  const methodsRef = useRef(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [sessionError, setSessionError] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [redirectAction, setRedirectAction] = useState(null);
  const [failure, setFailure] = useState(null);
  const runIdRef = useRef(0);

  /* ── "View API call" panel ──────────────────────────────────────────── */
  const [apiOpen, setApiOpen] = useState(false);
  const [apiCall, setApiCall] = useState({ request: null, response: null, failed: false });
  // An edited session body from the panel (null = the default built by our backend).
  const [customPayload, setCustomPayload] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetchEcomBasket({ currency: checkoutOverrides.currency })
      .then((data) => !cancelled && setBasket(data))
      .catch((err) => !cancelled && setBasketError(err.message || "Could not load the basket."));
    return () => {
      cancelled = true;
    };
  }, [checkoutOverrides.currency]);

  /* ────────────────────────────────────────────────────────────────────
   * Session creation + SDK mounting
   * ──────────────────────────────────────────────────────────────────── */

  const initializeCheckout = useCallback(async () => {
    if (!serverConfig) return;
    const runId = ++runIdRef.current;
    const isCurrent = () => runId === runIdRef.current;

    setSessionLoading(true);
    setSessionError(null);
    setSessionHelp(null);
    setSessionId(null);
    setChargedAmount(null);

    try {
      // Step 2 — our backend creates the one-time session (secret key).
      const session = await createEcomSession({
        customerId: customerId || undefined,
        paymentMethod: selectedMethod || undefined,
        branding: { primaryColor: accent },
        overrides: checkoutOverrides,
        payload: customPayload || undefined,
      });
      if (!isCurrent()) return;
      setApiCall({ request: session.request, response: session.response, failed: false });

      // Method discovery (first session only, and not for an edited body): learn what is
      // routed. With 2+ methods, pre-select Card and stop here: the effect re-runs and
      // creates a session scoped to it.
      if (methodsRef.current === null && !customPayload) {
        const unique = [
          ...new Set((session.availablePaymentMethods || []).map((m) => m.payment_method).filter(Boolean)),
        ];
        methodsRef.current = unique;
        setAvailableMethods(unique);
        if (!selectedMethod && unique.length > 1) {
          setSelectedMethod(unique.includes("card") ? "card" : unique[0]);
          return;
        }
      }

      setSessionId(session.sessionId);
      setChargedAmount({ amount: session.amount, currency: session.currency });

      // Step 3 — bind the SDK and mount the card form.
      const altruon = window.altruon;
      if (!altruon) {
        throw new Error("The Altruon SDK failed to load. Check your network and refresh the page.");
      }
      altruon
        .init(serverConfig.publishableKey, serverConfig.tenant)
        .on("onSuccess", handleSuccess)
        .on("onFailure", handleFailure)
        .on("onActionRequired", handleActionRequired)
        .on("onDataRequired", handleDataRequired);
      altruon.setSession(session.sessionId);

      const container = document.querySelector("#altruon-payment-container");
      if (container) container.innerHTML = "";
      await altruon.renderComponent("#altruon-payment-container");
    } catch (err) {
      if (!isCurrent()) return;
      setSessionError(err.message || "Could not initialize the checkout.");
      setSessionHelp(explainSessionError(err, serverConfig, checkout.currency));
      // Altruon refused the (possibly edited) body: show the call and its error in the panel.
      if (err.body?.request) {
        setApiCall({ request: err.body.request, response: err.body.response ?? err.body, failed: true });
      }
    } finally {
      if (isCurrent()) setSessionLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverConfig, accent, customerId, customPayload, selectedMethod, JSON.stringify(checkoutOverrides)]);

  useEffect(() => {
    initializeCheckout();
  }, [initializeCheckout]);

  /* ── SDK callbacks ──────────────────────────────────────────────────── */

  function handleSuccess(data) {
    setIsProcessing(false);
    const trxId = extractTransactionId(data);
    if (trxId) {
      navigate(`/ecom/result?trx_id=${encodeURIComponent(trxId)}`);
      return;
    }
    console.warn("Success callback without a valid transaction id:", data);
    navigate("/ecom/result");
  }

  function handleFailure(error) {
    setIsProcessing(false);
    setFailure(error?.message || "The payment could not be completed.");
  }

  function handleActionRequired(action) {
    setIsProcessing(false);
    const url = action?.redirectUrl || action?.url || action?.data?.url;
    if (url) {
      setRedirectAction({ url, message: action?.message });
      return;
    }
    setFailure("The payment requires an unsupported additional step.");
    console.warn("Unhandled onActionRequired payload:", action);
  }

  function handleDataRequired(info) {
    setIsProcessing(false);
    setFailure(info?.message || "Additional customer data is required for this payment.");
    console.warn("onDataRequired:", info);
  }

  /* ── Pay ────────────────────────────────────────────────────────────── */

  const validation = validateCheckoutForm({
    customer,
    billingAddress: address,
    country,
    brazilLocked: false,
  });
  const canPay = Boolean(sessionId) && !sessionLoading && !isProcessing && validation.ok;

  const handlePay = () => {
    setFieldErrors(validation.errors);
    if (!validation.ok || !sessionId || sessionLoading || isProcessing) return;

    const altruon = window.altruon;
    // Step 4 — sync the shopper onto the session, then charge.
    giveDetailsToSdk();

    setIsProcessing(true);
    try {
      altruon.processPaymentAndSubscription();
    } catch (err) {
      setIsProcessing(false);
      setFailure(err.message || "Failed to start the payment.");
    }
  };

  /** Hand the shopper's details to the SDK (kept in the browser until the next session update). */
  function giveDetailsToSdk() {
    const sdkAddress = toSdkBillingAddress(country, address);
    window.altruon.setCustomer({
      firstName: customer.firstName.trim(),
      lastName: customer.lastName.trim(),
      email: customer.email.trim(),
      phone: customer.phone.trim() || undefined,
    });
    window.altruon.setAddresses({ billing: sdkAddress, shipping: sdkAddress });
  }

  /* ── Google Pay: the wallet button IS the pay button ───────────────────
   * Same pattern as the subscription checkout (see CheckoutPage.jsx). The
   * button lives in the Altruon iframe and pays from there, reading the
   * shopper's details from the session. So our Pay button is hidden, a
   * cover sits on the wallet button until the form is valid, and the
   * details are pushed with updateSessionData() before it can be clicked. */

  const activeMethod =
    customPayload?.paymentData?.paymentMethod ||
    selectedMethod ||
    (availableMethods?.length === 1 ? availableMethods[0] : null);
  const isWallet = activeMethod === "googlepay";
  const [walletSyncing, setWalletSyncing] = useState(false);
  const walletRunRef = useRef(0);
  const walletDetailsKey = JSON.stringify({ customer, address, country });

  useEffect(() => {
    if (!isWallet || !sessionId || sessionLoading || !validation.ok) return undefined;
    const run = ++walletRunRef.current;
    setWalletSyncing(true);
    const timer = setTimeout(async () => {
      try {
        giveDetailsToSdk();
        await window.altruon.updateSessionData();
      } catch (err) {
        if (run === walletRunRef.current) {
          setSessionError(err?.message || "Could not save your details. Please try again.");
        }
      } finally {
        if (run === walletRunRef.current) setWalletSyncing(false);
      }
    }, 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isWallet, sessionId, sessionLoading, validation.ok, walletDetailsKey]);

  const walletLocked = isWallet && !sessionLoading && (!validation.ok || walletSyncing);

  /** Click on the cover: show the shopper what is missing. */
  const revealMissingFields = () => {
    setFieldErrors(validation.errors);
    document.getElementById(Object.keys(validation.errors)[0])?.focus();
  };

  /** Sessions are single-use: a retry needs a fresh one. */
  const handleRetry = () => {
    setFailure(null);
    setRedirectAction(null);
    initializeCheckout();
  };

  const setField = (name) => (e) => setCustomer((c) => ({ ...c, [name]: e.target.value }));
  const setAddressField = (name) => (e) => {
    setAddress((a) => ({ ...a, [name]: e.target.value }));
    if (fieldErrors[name]) {
      setFieldErrors(({ [name]: _removed, ...rest }) => rest);
    }
  };

  /** Sandbox helper: a complete European shopper in one click. */
  function fillWithDummyData() {
    setCustomer({ firstName: "Ada", lastName: "Lovelace", email: "tester@example.com", phone: "" });
    setAddress({ ...EMPTY_ADDRESS, street: "Calle de Alcalá 42", city: "Madrid", zipCode: "28014" });
    setCountry("ES");
    setFieldErrors({});
  }

  /* ── Render ─────────────────────────────────────────────────────────── */

  // The basket shown is the one in the session body actually sent (it may have
  // been edited in the API panel); before the first call, the server's basket.
  const sent = apiCall.request;
  const shown = basket && {
    store: basket.store,
    items: Array.isArray(sent?.basketItems) ? sent.basketItems : basket.items,
    tax: sent ? sent.tax ?? null : basket.tax,
  };
  if (shown) shown.totals = basketTotals(shown.items, shown.tax);
  const currency =
    chargedAmount?.currency || sent?.paymentData?.currency || basket?.currency || checkout.currency;
  // Altruon's amount once the session exists; our own arithmetic otherwise.
  const total = chargedAmount?.amount ?? shown?.totals?.total;
  const postalRule = postalRuleFor(country);
  const itemCount = shown?.items?.reduce((n, item) => n + (Number(item?.quantity ?? 1) || 0), 0) ?? 0;

  return (
    <div className="checkout-page ecom-page" style={{ "--sf-primary": accent }}>
      <DemoBar active="onetime">
        {isSandbox && (
          <button
            type="button"
            className="sandbox-fill-btn"
            onClick={fillWithDummyData}
            disabled={isProcessing}
          >
            Fill with dummy data
          </button>
        )}
        <button
          type="button"
          className="api-call-btn"
          onClick={() => setApiOpen(true)}
          title="See the session creation call sent to Altruon"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M8 7l-5 5 5 5M16 7l5 5-5 5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          View API call
          {customPayload && <span className="api-pill">edited</span>}
        </button>
      </DemoBar>

      <header className="checkout-header">
        <div className="checkout-header-inner">
          <div className="checkout-header-left">
            <EcomBrand brand={brand} store={basket?.store} />
          </div>
          <span className="checkout-secure">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
              <rect x="5" y="11" width="14" height="9" rx="2" stroke="currentColor" strokeWidth="2" />
              <path d="M8 11V8a4 4 0 1 1 8 0v3" stroke="currentColor" strokeWidth="2" />
            </svg>
            Secure checkout
          </span>
        </div>
      </header>

      <main className="checkout-main">
        <div className="checkout-grid">
          {/* ── Left: shopper details + card form ─────────────────────── */}
          <section className="checkout-form card fade-up">
            <h2>Checkout</h2>
            {customerId && (
              <p className="ecom-returning">
                Welcome back. Your saved cards are shown below for a faster checkout.
              </p>
            )}

            <div className="checkout-section">
              <h4>Contact</h4>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="firstName">First name</label>
                  <input id="firstName" value={customer.firstName} onChange={setField("firstName")} placeholder="Ada" autoComplete="given-name" />
                </div>
                <div className="field">
                  <label htmlFor="lastName">Last name</label>
                  <input id="lastName" value={customer.lastName} onChange={setField("lastName")} placeholder="Lovelace" autoComplete="family-name" />
                </div>
              </div>
              <div className="field">
                <label htmlFor="email">
                  Email <span className="required-mark">*</span>
                </label>
                <input
                  id="email"
                  type="email"
                  value={customer.email}
                  onChange={setField("email")}
                  placeholder="ada@example.com"
                  autoComplete="email"
                  aria-invalid={Boolean(fieldErrors.email)}
                />
                {fieldErrors.email ? (
                  <span className="field-error">{fieldErrors.email}</span>
                ) : (
                  <span className="hint">Your order confirmation goes here.</span>
                )}
              </div>
            </div>

            <div className="checkout-section">
              <h4>Shipping address</h4>
              <div className="field">
                <label htmlFor="street">
                  Address <span className="required-mark">*</span>
                </label>
                <input
                  id="street"
                  value={address.street}
                  onChange={setAddressField("street")}
                  placeholder="123 Main Street"
                  autoComplete="address-line1"
                  aria-invalid={Boolean(fieldErrors.street)}
                />
                {fieldErrors.street && <span className="field-error">{fieldErrors.street}</span>}
              </div>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="city">
                    City <span className="required-mark">*</span>
                  </label>
                  <input
                    id="city"
                    value={address.city}
                    onChange={setAddressField("city")}
                    placeholder="Madrid"
                    autoComplete="address-level2"
                    aria-invalid={Boolean(fieldErrors.city)}
                  />
                  {fieldErrors.city && <span className="field-error">{fieldErrors.city}</span>}
                </div>
                <div className="field">
                  <label htmlFor="zipCode">
                    {postalRule.label} <span className="required-mark">*</span>
                  </label>
                  <input
                    id="zipCode"
                    value={address.zipCode}
                    onChange={setAddressField("zipCode")}
                    placeholder={postalRule.placeholder}
                    autoComplete="postal-code"
                    aria-invalid={Boolean(fieldErrors.zipCode)}
                  />
                  {fieldErrors.zipCode && <span className="field-error">{fieldErrors.zipCode}</span>}
                </div>
              </div>
              <div className="field">
                <label htmlFor="country">Country</label>
                <select
                  id="country"
                  value={country}
                  onChange={(e) => {
                    setCountry(e.target.value);
                    setFieldErrors(({ zipCode: _removed, ...rest }) => rest);
                  }}
                >
                  {COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="checkout-section">
              <h4>Payment</h4>
              {/* Our own method selector (2+ methods routed). Each choice creates a
                  session scoped to that method. Hidden while an edited body from the
                  API panel is in use: that body names its own method. */}
              {!customPayload && availableMethods && availableMethods.length > 1 && (
                <div className="method-selector" role="radiogroup" aria-label="Payment method">
                  {availableMethods.map((method) => (
                    <button
                      key={method}
                      type="button"
                      role="radio"
                      aria-checked={selectedMethod === method}
                      className={`method-option${selectedMethod === method ? " selected" : ""}`}
                      onClick={() => selectedMethod !== method && setSelectedMethod(method)}
                      disabled={sessionLoading || isProcessing}
                    >
                      <span className="method-radio" />
                      {methodLabel(method)}
                    </button>
                  ))}
                </div>
              )}

              {/* The SDK owns this div's children — keep it empty in React
                  (see CheckoutPage.jsx for why the spinner is a sibling). */}
              <div className={`altruon-container${isWallet && !sessionLoading ? " is-wallet" : ""}`}>
                <div id="altruon-payment-container" />
                {sessionLoading && !configError && (
                  <div className="altruon-loading" style={{ color: "var(--sf-primary)" }}>
                    <div className="spinner spinner-lg" />
                    <span>Loading secure payment form…</span>
                  </div>
                )}
                {walletLocked && (
                  <button
                    type="button"
                    className="wallet-cover"
                    onClick={validation.ok ? undefined : revealMissingFields}
                    aria-live="polite"
                  >
                    {validation.ok ? (
                      <>
                        <span className="spinner small" />
                        <span>Saving your details…</span>
                      </>
                    ) : (
                      <>
                        <strong>Fill in your details to pay with Google Pay</strong>
                        <span>Email and shipping address are needed for your order.</span>
                      </>
                    )}
                  </button>
                )}
              </div>
              {(sessionError || configError) && (
                <div className="error-banner">
                  <span>
                    {sessionError || configError}
                    {sessionHelp && <span className="ecom-error-help">{sessionHelp}</span>}
                  </span>
                  <button className="sf-button secondary retry-inline" onClick={initializeCheckout}>
                    Retry
                  </button>
                </div>
              )}
            </div>

            {!isWallet && (
              <button className="sf-button checkout-pay" onClick={handlePay} disabled={!canPay}>
                {isProcessing ? (
                  <span className="spinner small" />
                ) : (
                  <>
                    Pay
                    {total != null && (
                      <span className="checkout-pay-amount"> · {formatMoney(total, currency)}</span>
                    )}
                  </>
                )}
              </button>
            )}
            <p className="checkout-terms">
              {isWallet
                ? `One-time payment of ${total != null ? formatMoney(total, currency) : "your order"}. You're charged once; no subscription is created.`
                : "One-time payment. Your card is charged once; no subscription is created."}
            </p>
          </section>

          {/* ── Right: the basket (we own this UI) ────────────────────── */}
          <aside className="order-summary ecom-summary card fade-up">
            <h3>
              Your order
              {itemCount > 0 && <span className="ecom-count">{itemCount} items</span>}
            </h3>

            {basketError && <div className="error-banner">{basketError}</div>}
            {!basket && !basketError && (
              <div className="ecom-summary-loading">
                <div className="spinner" />
              </div>
            )}

            {shown && (
              <>
                <ul className="ecom-items">
                  {shown.items.map((item, i) => (
                    <li key={item.sku || i} className="ecom-item">
                      <div className="ecom-thumb">
                        <img src={item.imageUrl} alt="" referrerPolicy="no-referrer" />
                        {(item.quantity ?? 1) > 1 && <span className="ecom-qty-badge">{item.quantity}</span>}
                      </div>
                      <div className="ecom-item-body">
                        <span className="ecom-item-name">{item.name}</span>
                        {item.metadata && (
                          <span className="ecom-item-meta">
                            {Object.entries(item.metadata)
                              .map(([k, v]) => `${k}: ${v}`)
                              .join(" · ")}
                          </span>
                        )}
                        {(item.quantity ?? 1) > 1 && (
                          <span className="ecom-item-meta">
                            {item.quantity} × {formatMoney(item.unitAmount, currency)}
                          </span>
                        )}
                      </div>
                      <span className="ecom-item-amount">
                        {formatMoney(item.unitAmount * (item.quantity ?? 1), currency)}
                      </span>
                    </li>
                  ))}
                </ul>

                <dl className="order-totals">
                  <div>
                    <dt>Subtotal</dt>
                    <dd>{formatMoney(shown.totals.subtotal, currency)}</dd>
                  </div>
                  <div>
                    <dt>Shipping</dt>
                    <dd className="ecom-free">Free</dd>
                  </div>
                  {shown.tax?.mode === "excluded" && (
                    <div>
                      <dt>
                        {shown.tax.label || "Tax"} ({shown.tax.rate}%)
                      </dt>
                      <dd>{formatMoney(shown.totals.tax, currency)}</dd>
                    </div>
                  )}
                  <div className="order-total">
                    <dt>Total</dt>
                    <dd>{formatMoney(total, currency)}</dd>
                  </div>
                </dl>
                {shown.tax?.mode === "included" && (
                  <p className="order-note">
                    Includes {formatMoney(shown.totals.tax, currency)} {shown.tax.label || "tax"} (
                    {shown.tax.rate}%)
                  </p>
                )}
              </>
            )}
          </aside>
        </div>
      </main>

      <footer className="checkout-footer">
        Powered by{" "}
        <a href="https://www.altruon.io" target="_blank" rel="noopener noreferrer">
          <img src="/altruon/logo.svg" alt="Altruon" />
        </a>
      </footer>

      {isProcessing && (
        <ProcessingOverlay label="Processing your payment…" hint="Please don't close or refresh this page." />
      )}
      {redirectAction && (
        <RedirectModal
          url={redirectAction.url}
          message={redirectAction.message}
          onCancel={() => {
            setRedirectAction(null);
            handleRetry();
          }}
        />
      )}
      {failure && <FailureModal error={failure} onRetry={handleRetry} onClose={() => setFailure(null)} />}
      <ApiCallPanel
        open={apiOpen}
        onClose={() => setApiOpen(false)}
        apiBaseUrl={serverConfig?.apiBaseUrl}
        request={apiCall.request}
        response={apiCall.response}
        failed={apiCall.failed}
        edited={Boolean(customPayload)}
        busy={sessionLoading}
        onSend={(payload) => {
          // Same body again (e.g. after an error): the state doesn't change, so re-run directly.
          if (JSON.stringify(payload) === JSON.stringify(customPayload)) initializeCheckout();
          else setCustomPayload(payload);
        }}
        onReset={() => setCustomPayload(null)}
      />
    </div>
  );
}
