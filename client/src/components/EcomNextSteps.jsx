/**
 * EcomNextSteps — "what a real store does next", under the one-time result.
 *
 * The demo stops at this page; a real store doesn't. This card lists the
 * server-side steps a merchant needs after a one-time payment, using the
 * real values from this payment so the link between them is concrete.
 */

import React from "react";
import "./EcomNextSteps.css";

export default function EcomNextSteps({ transactionId, customerId, variant }) {
  const steps = [
    {
      title: "Confirm the payment from your server",
      body: (
        <>
          This page asked the demo server, which read{" "}
          <code>GET /api/v1/transaction/{transactionId ? shortId(transactionId) : "{id}"}/details</code> with the
          secret key. The shopper landing on your result page is not proof of payment: always check the status
          server-side.
        </>
      ),
    },
    {
      title: "Fulfil the order from the webhook",
      body: (
        <>
          Altruon sends <code>payment.succeeded</code> or <code>payment.failed</code> to your webhook endpoint,
          even if the shopper closes the tab. Ship once per transaction ID, because an event can arrive more than
          once.
        </>
      ),
    },
    {
      title: "Keep the customer for next time",
      body: customerId ? (
        <>
          Save <code>{shortId(customerId)}</code> against your user. Send it as <code>customerId</code> in the
          next session and their saved cards appear for a one-click checkout.
        </>
      ) : (
        <>
          Pass your shopper&apos;s Altruon <code>customerId</code> when creating the session, and cards they
          saved before appear for a one-click checkout.
        </>
      ),
    },
  ];

  return (
    <section className="ecom-next card fade-up" aria-labelledby="ecom-next-title">
      <div className="ecom-next-head">
        <span className="ecom-next-tag">For developers</span>
        <h3 id="ecom-next-title">
          {variant === "failed" ? "What a real store does after a failed payment" : "What a real store does next"}
        </h3>
      </div>
      <ol className="ecom-next-steps">
        {steps.map((step, i) => (
          <li key={step.title}>
            <span className="ecom-next-num">{i + 1}</span>
            <div>
              <strong>{step.title}</strong>
              <p>{step.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Keep long UUIDs readable inside a sentence. */
function shortId(id) {
  const s = String(id);
  return s.length > 13 ? `${s.slice(0, 8)}…` : s;
}
