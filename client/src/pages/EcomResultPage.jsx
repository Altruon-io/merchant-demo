/**
 * EcomResultPage — order confirmation for the one-time storefront
 * (/ecom/result?trx_id=...).
 *
 * Same data source as the subscription ResultPage (GET /api/transactions/:id),
 * but a one-time payment never opens a subscription, so we don't wait for
 * one. Instead we show the basket Altruon stored on the transaction — proof
 * that the items sent at session creation travelled with the payment.
 */

import React, { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useDemoConfig } from "../context/DemoConfigContext.jsx";
import { fetchTransaction } from "../services/api.js";
import { formatDisplayAmount, formatMoney } from "../utils/money.js";
import { isValidTransactionId } from "../utils/transactionId.js";
import TransactionDetails from "../components/TransactionDetails.jsx";
import ProcessingOverlay from "../components/ProcessingOverlay.jsx";
import DemoBar from "../components/DemoBar.jsx";
import EcomNextSteps from "../components/EcomNextSteps.jsx";
import { EcomBrand, ECOM_ACCENT } from "./EcomCheckoutPage.jsx";
import "./CheckoutPage.css";
import "./ResultPage.css";
import "../components/OrderSummary.css";
import "./EcomCheckoutPage.css";

/** The customer is linked just after the payment returns: re-read briefly. */
const CUSTOMER_POLL_ATTEMPTS = 4;
const CUSTOMER_POLL_INTERVAL_MS = 1500;

function statusVariant(status) {
  const s = String(status || "").toLowerCase();
  if (s === "success" || s === "succeeded") return "success";
  if (s === "failed" || s === "failure" || s === "declined") return "failed";
  return "pending";
}

const HERO_COPY = {
  success: { title: "Thank you for your order", text: "Your payment was successful. A confirmation has been sent to your email." },
  failed: { title: "Payment unsuccessful", text: "The payment could not be completed. You have not been charged." },
  pending: { title: "Payment processing", text: "Your payment is being confirmed. This usually takes just a moment." },
};

export default function EcomResultPage() {
  const [searchParams] = useSearchParams();
  const { brand } = useDemoConfig();
  const accent = brand.isCustomized ? brand.primaryColor : ECOM_ACCENT;

  const trxId = searchParams.get("trx_id");
  const validTrxId = isValidTransactionId(trxId) ? trxId.trim() : null;

  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(Boolean(validTrxId));
  const [error, setError] = useState(() =>
    validTrxId ? null : "No valid transaction reference found in the URL."
  );

  useEffect(() => {
    if (!validTrxId) return;
    let cancelled = false;
    let timer = null;
    let attempts = 0;

    const load = (first) =>
      fetchTransaction(validTrxId)
        .then((data) => {
          if (cancelled) return;
          setDetails(data);
          const waiting = statusVariant(data?.transaction?.status) === "success" && !data?.customer;
          if (waiting && ++attempts < CUSTOMER_POLL_ATTEMPTS) {
            timer = setTimeout(() => load(false), CUSTOMER_POLL_INTERVAL_MS);
          }
        })
        .catch((err) => first && !cancelled && setError(err.message || "Could not load the transaction."))
        .finally(() => first && !cancelled && setLoading(false));

    load(true);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [validTrxId]);

  const variant = statusVariant(details?.transaction?.status);
  const copy = HERO_COPY[variant];
  const basket = details?.basket;

  return (
    <div className="result-page ecom-page" style={{ "--sf-primary": accent }}>
      <DemoBar active="onetime" />

      <header className="checkout-header">
        <div className="checkout-header-inner">
          <EcomBrand brand={brand} />
        </div>
      </header>

      <main className="result-main">
        {loading ? (
          <ProcessingOverlay label="Confirming your payment…" hint="Retrieving your order. This usually takes just a moment." />
        ) : error ? (
          <div className="result-hero failed card fade-up">
            <h1>Something went wrong</h1>
            <p>{error}</p>
            <Link to="/ecom" className="sf-button result-cta">
              Back to the store
            </Link>
          </div>
        ) : (
          <>
            <div className={`result-hero ${variant} card fade-up`}>
              <h1>{copy.title}</h1>
              <p>{copy.text}</p>
              {details?.transaction && (
                <div className="result-amount">{formatDisplayAmount(details.transaction)}</div>
              )}
            </div>

            {basket?.items?.length > 0 && (
              <section className="order-summary ecom-summary card fade-up" style={{ position: "static" }}>
                <h3>Order summary</h3>
                <ul className="ecom-items">
                  {basket.items.map((item, i) => (
                    <li key={item.sku || i} className="ecom-item">
                      <div className="ecom-thumb">
                        {item.imageUrl && <img src={item.imageUrl} alt="" referrerPolicy="no-referrer" />}
                        {item.quantity > 1 && <span className="ecom-qty-badge">{item.quantity}</span>}
                      </div>
                      <div className="ecom-item-body">
                        <span className="ecom-item-name">{item.name}</span>
                        {item.metadata && (
                          <span className="ecom-item-meta">
                            {Object.entries(item.metadata).map(([k, v]) => `${k}: ${v}`).join(" · ")}
                          </span>
                        )}
                      </div>
                      <span className="ecom-item-amount">{formatMoney(item.amount, basket.currency)}</span>
                    </li>
                  ))}
                </ul>
                <dl className="order-totals">
                  {basket.tax && (
                    <div>
                      <dt>
                        {basket.tax.label || "Tax"} ({basket.tax.rate}%{basket.tax.mode === "included" ? ", included" : ""})
                      </dt>
                      <dd>{formatMoney(basket.tax.amount, basket.currency)}</dd>
                    </div>
                  )}
                  <div className="order-total">
                    <dt>Total</dt>
                    <dd>{formatMoney(basket.total, basket.currency)}</dd>
                  </div>
                </dl>
              </section>
            )}

            <TransactionDetails details={details} oneTime />

            <EcomNextSteps
              transactionId={details?.transaction?.id || validTrxId}
              customerId={details?.customer?.id}
              variant={variant}
            />

            <div className="result-actions fade-up">
              <Link to="/ecom" className="sf-button">
                {variant === "failed" ? "Try again" : "Back to the store"}
              </Link>
              {/* Demo shortcut: shop again as this customer to see saved cards. */}
              {details?.customer?.id && (
                <Link
                  to={`/ecom?customerId=${encodeURIComponent(details.customer.id)}`}
                  className="sf-button secondary"
                >
                  Buy again as this customer
                </Link>
              )}
            </div>
          </>
        )}
      </main>

      <footer className="checkout-footer">
        Powered by{" "}
        <a href="https://www.altruon.io" target="_blank" rel="noopener noreferrer">
          <img src="/altruon/logo.svg" alt="Altruon" />
        </a>
      </footer>
    </div>
  );
}
