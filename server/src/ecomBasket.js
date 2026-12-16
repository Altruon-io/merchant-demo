/**
 * ecomBasket.js — the hard-coded basket for the /ecom one-time payment demo.
 *
 * One-time sessions (type "onetime") carry the basket itself instead of a
 * billing connection and plan: Altruon computes the amount from these items,
 * shows them on the checkout and stores them on the transaction.
 *
 * This file is the SINGLE source of truth: the storefront renders it (via
 * GET /api/ecom/basket) and the session is created from it (POST
 * /api/ecom/session), so what the shopper sees is exactly what is charged.
 *
 * Basket item contract (POST /api/session/v1/create, type "onetime"):
 *   name        required, 1–200 characters
 *   unitAmount  required, MINOR units of the session currency (13900 = €139.00)
 *   quantity    1–9999, defaults to 1
 *   imageUrl    optional, MUST be https (localhost images are rejected)
 *   sku         optional merchant reference, returned in webhooks
 *   description optional, shown under the name
 *   metadata    optional string pairs, shown as "Key: Value"
 *
 * Tax: Altruon applies `rate` (a percent) to the subtotal.
 *   included → prices already contain tax; total = subtotal
 *   excluded → prices are net;              total = subtotal + tax
 */

const IMAGE = (id) => `https://images.unsplash.com/${id}?w=320&h=320&fit=crop&q=80`;

export const ECOM_STORE = {
  name: "RunLab",
  tagline: "Gear for runners",
};

export const ECOM_BASKET_ITEMS = [
  {
    sku: "RL-SHOE-STRIDE-42",
    name: "Stride Pro running shoes",
    description: "Lightweight daily trainer with a responsive foam midsole.",
    unitAmount: 13900,
    quantity: 1,
    imageUrl: IMAGE("photo-1560769629-975ec94e6a86"),
    metadata: { Color: "Sunset", Size: "EU 42" },
  },
  {
    sku: "RL-WATCH-PACE-GRAPHITE",
    name: "Pace GPS running watch",
    description: "GPS, heart rate and interval training. 7-day battery.",
    unitAmount: 24900,
    quantity: 1,
    imageUrl: IMAGE("photo-1579586337278-3befd40fd17a"),
    metadata: { Color: "Graphite", Band: "Sport loop" },
  },
  {
    sku: "RL-BAND-PULSE-BLK",
    name: "Pulse fitness band",
    description: "Step, sleep and heart-rate tracking.",
    unitAmount: 3900,
    quantity: 2,
    imageUrl: IMAGE("photo-1575311373937-040b8e1fd5b6"),
    metadata: { Color: "Black" },
  },
];

/** Prices include 20% VAT, as a European store would show them. */
export const ECOM_TAX = { mode: "included", rate: 20, label: "VAT" };

/**
 * Same arithmetic as Altruon's BasketCalculator, so the storefront can show
 * totals before the session exists. The session-create response returns the
 * authoritative `amount`, which the storefront uses once it arrives.
 */
export function computeTotals(items = ECOM_BASKET_ITEMS, tax = ECOM_TAX) {
  const subtotal = items.reduce((sum, item) => sum + item.unitAmount * (item.quantity ?? 1), 0);
  if (!tax) return { subtotal, tax: 0, total: subtotal };
  const divisor = tax.mode === "included" ? 100 + tax.rate : 100;
  const taxAmount = Math.round((subtotal * tax.rate) / divisor);
  const total = tax.mode === "excluded" ? subtotal + taxAmount : subtotal;
  return { subtotal, tax: taxAmount, total };
}
