/**
 * DemoBar — the thin Altruon strip above each storefront.
 *
 * Everything in this bar belongs to the demo, not to the merchant's site:
 * switching between the two flows, filling test data, inspecting API calls.
 * Everything below it is what a real merchant would build. Keeping the two
 * apart makes it obvious which parts you'd copy into your own store.
 *
 * Props:
 *   active    "subscription" | "onetime" — which flow is shown
 *   children  demo tools for this page (buttons), shown on the right
 */

import React from "react";
import { Link } from "react-router-dom";
import "./DemoBar.css";

const FLOWS = [
  { id: "subscription", label: "Subscription", to: "/", hint: "Recurring plan through your billing provider" },
  { id: "onetime", label: "One-time", to: "/ecom", hint: "Basket paid once by card, no billing provider" },
];

export default function DemoBar({ active, children }) {
  return (
    <div className="demo-bar" role="navigation" aria-label="Altruon demo">
      <div className="demo-bar-inner">
        <div className="demo-bar-left">
          <a className="demo-bar-logo" href="https://www.altruon.io" target="_blank" rel="noopener noreferrer">
            <img src="/altruon/logo-white.svg" alt="Altruon" />
          </a>
          <span className="demo-bar-tag">Demo</span>

          <div className="demo-switch" role="tablist" aria-label="Checkout flow">
            {FLOWS.map((flow) => (
              <Link
                key={flow.id}
                to={flow.to}
                role="tab"
                aria-selected={active === flow.id}
                className={`demo-switch-option${active === flow.id ? " active" : ""}`}
                title={flow.hint}
              >
                {flow.label}
              </Link>
            ))}
          </div>
        </div>

        {children && <div className="demo-bar-tools">{children}</div>}
      </div>
    </div>
  );
}
