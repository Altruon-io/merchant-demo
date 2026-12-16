/**
 * testFixtures.js — sandbox dummy data for faster checkout testing.
 *
 * Values align with PagBrasil sandbox documentation and the Blacknut demo.
 * Only surfaced in sandbox environments (see CheckoutPage).
 */

/** PagBrasil sandbox payment credentials (iframe fields — copy/paste only). */
export const PAGBRASIL_SANDBOX = {
  card: [
    { label: "Card number", value: "4984123412341234" },
    { label: "CVV", value: "123" },
    { label: "Expiration", value: "12/29" },
    { label: "CPF", value: "91051605962" },
  ],
  pix: [{ label: "CPF", value: "91051605962" }],
};

/** Merchant-side checkout form dummy data. */
export function getDummyCheckoutData({ brazilLocked, country }) {
  const isBrazil = brazilLocked || country === "BR";

  if (isBrazil) {
    return {
      customer: {
        firstName: "João",
        lastName: "Silva",
        email: "tester@example.com",
        phone: "11999999999",
      },
      billingAddress: {
        street: "Test Street 1",
        number: "123",
        city: "Sao Paulo",
        state: "São Paulo",
        zipCode: "01234567",
      },
      country: "BR",
    };
  }

  // One coherent address per country. Card issuers see these details during
  // 3-D Secure, and a mismatched set (a US state and ZIP under Spain, say) can
  // be refused, so the address always belongs to the selected country.
  const address = DUMMY_ADDRESSES[country] || DUMMY_ADDRESSES.US;
  return {
    customer: {
      firstName: "Ada",
      lastName: "Lovelace",
      email: "tester@example.com",
      phone: "",
    },
    billingAddress: { number: "", state: "", ...address.billingAddress },
    country: DUMMY_ADDRESSES[country] ? country : "US",
  };
}

/** Real-looking addresses per billing country (no state where the country has none in forms). */
const DUMMY_ADDRESSES = {
  US: { billingAddress: { street: "Market Street", number: "450", city: "San Francisco", state: "CA", zipCode: "94105" } },
  ES: { billingAddress: { street: "Calle de Alcalá", number: "42", city: "Madrid", zipCode: "28014" } },
  FR: { billingAddress: { street: "Rue de Rivoli", number: "10", city: "Paris", zipCode: "75001" } },
  DE: { billingAddress: { street: "Unter den Linden", number: "5", city: "Berlin", zipCode: "10117" } },
  IT: { billingAddress: { street: "Via del Corso", number: "12", city: "Roma", zipCode: "00186" } },
  NL: { billingAddress: { street: "Damrak", number: "1", city: "Amsterdam", zipCode: "1012 LG" } },
  GB: { billingAddress: { street: "Baker Street", number: "221B", city: "London", zipCode: "NW1 6XE" } },
  PT: { billingAddress: { street: "Rua Augusta", number: "100", city: "Lisboa", zipCode: "1100-053" } },
};

export function isSandboxEnvironment(serverConfig) {
  const pk = serverConfig?.publishableKey || "";
  if (pk.startsWith("pk_sandbox_") || pk.startsWith("pk_local_")) return true;
  const api = serverConfig?.apiBaseUrl || "";
  return api.includes("sandbox") || api.includes("localhost");
}
