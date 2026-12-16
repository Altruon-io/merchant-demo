/**
 * Totals of a one-time basket, with the same arithmetic as Altruon's
 * BasketCalculator (and server/src/ecomBasket.js), so the storefront can
 * show an edited basket even before — or without — a session. Minor units.
 */
export function basketTotals(items, tax) {
  const list = Array.isArray(items) ? items : [];
  const subtotal = list.reduce(
    (sum, item) => sum + (Number(item?.unitAmount) || 0) * (Number(item?.quantity ?? 1) || 0),
    0
  );
  const rate = Number(tax?.rate);
  const mode = String(tax?.mode || "").toLowerCase();
  if (!tax || !Number.isFinite(rate) || (mode !== "included" && mode !== "excluded")) {
    return { subtotal, tax: 0, total: subtotal };
  }
  const divisor = mode === "included" ? 100 + rate : 100;
  const taxAmount = Math.round((subtotal * rate) / divisor);
  return { subtotal, tax: taxAmount, total: mode === "excluded" ? subtotal + taxAmount : subtotal };
}
