<p align="center">
  <a href="https://www.altruon.io">
    <img src="assets/readme-header.png" alt="Altruon Merchant Demo — SDK integration reference checkout" width="100%" />
  </a>
</p>

<p align="center">
  <a href="https://docs.altruon.io/docs/intro">Documentation</a> ·
  <a href="https://docs.altruon.io/docs/developers/altruon-js/quick-start">SDK quick start</a> ·
  <a href="https://docs.altruon.io/docs/developers/altruon-js/session-api">Session API</a> ·
  <a href="https://docs.altruon.io/docs/developers/altruon-js/callbacks">Callbacks</a> ·
  <a href="https://www.altruon.io">altruon.io</a>
</p>

> ⚠️ **This repository is for demo and educational purposes only.**  
> It shows a recommended SDK integration pattern with a minimal Express backend.
> Do not deploy it to production without adding authentication, CORS restrictions,
> and your own operational hardening. See [SECURITY.md](SECURITY.md).

---

## Two checkouts, one demo

| | **Subscription** — `/` | **One-time** — `/ecom` |
|---|---|---|
| Sells | A recurring plan (fictional SaaS brand, **MySaas**) | A basket of runner gear, paid once (fictional store, **RunLab**) |
| Needs | API keys, domain, currency, **billing connection and plan** | API keys, domain, currency, **one-time payments enabled** |
| Payment methods | Every method routed for the currency | Card, and Google Pay when routed |
| Read more | [Subscription checkout](#subscription-checkout) | [One-time checkout](#one-time-checkout-ecom) |

A dark Altruon bar sits at the top of every page. Everything in it belongs to the
demo: the **Subscription / One-time** switch, **Fill with dummy data** and **View
API call**. Everything below it is what a real merchant would build, so that's
the part to copy into your own store.

## Requirements

- **Node.js** ≥ 20.19
- An **Altruon sandbox account**, with a **payment gateway** routed for your
  currency (Dashboard → Routing)
- For the **subscription** checkout: a billing provider connected (Stripe,
  Chargebee, Recurly, Altruon Billing…) and a plan on it
- For the **one-time** checkout: one-time payments enabled for your site.
  Ask your Altruon contact to enable them.

## Quick start

```bash
# 1. Install everything (root + server + client)
npm run setup

# 2. Configure your credentials
cp server/.env.example server/.env
#    → always:              ALTRUON_SECRET_KEY, ALTRUON_PUBLISHABLE_KEY, ALTRUON_DOMAIN, CURRENCY
#    → subscription only:   BILLING_CONNECTION_ID, PLAN_ID

# 3. Run it (backend on :4242, frontend on :3030)
npm run dev
```

Then open the checkout you want:

- **Subscription:** <http://localhost:3030>. A setup check validates your
  configuration against the Altruon API first and tells you what to fix.
- **One-time:** <http://localhost:3030/ecom>. No setup check: if something is
  wrong, the page shows Altruon's error and what to do about it.

The server doesn't reload `.env` on its own: restart `npm run dev` after editing it.

### Where do the values come from?

| `.env` value | Needed for | Where to find it |
|---|---|---|
| `ALTRUON_SECRET_KEY` / `ALTRUON_PUBLISHABLE_KEY` | Both | Altruon Dashboard → Developers → API Keys |
| `ALTRUON_DOMAIN` | Both | Your tenant domain, e.g. `mycompany.sandbox.altruon.io` (bare tenant name works too) |
| `CURRENCY` | Both | ISO 4217 code. Subscription: must exist on the plan price. One-time: cards must be routed for it |
| `BILLING_CONNECTION_ID` | Subscription | Dashboard → Settings → Billing Platforms, "Connection ID" (Altruon Billing: also on Settings → Altruon Billing) |
| `PLAN_ID` | Subscription | The plan's item-price id at your billing provider (e.g. a Stripe price id) |
| `ADDON_IDS` | Subscription | Optional, comma-separated recurring addon item-price ids |
| `DEMO_PUBLIC_URL` | Both, optional | A public URL for the demo (tunnel). See [Running locally against the sandbox](#running-locally-against-the-sandbox) |

> **Naming note:** the session create API calls the billing connection
> `billingPlatformId`, while the estimate endpoint path calls it
> `billingConnectionId`. They are the same UUID; this demo uses one config value
> for both.

## Architecture

Two small pieces, mirroring how a real integration should be structured:

```
┌─────────────────────┐         ┌─────────────────────┐         ┌──────────────────┐
│  client/  (React)   │  /api   │  server/  (Express) │  HTTPS  │   Altruon API    │
│  publishable key    ├────────►│  SECRET key (.env)  ├────────►│  {tenant}.api.   │
│  + Altruon JS SDK   │         │  session/estimate/  │         │  sandbox.        │
│                     │         │  transaction proxy  │         │  altruon.io      │
└─────────────────────┘         └─────────────────────┘         └──────────────────┘
```

> **Why a backend?** Creating checkout sessions and reading transaction details
> require your **secret key**. A secret key in browser code is public — so it
> lives in `server/.env` and the browser only talks to the demo's own `/api/*`
> routes. The frontend uses only the **publishable key** (safe by design) for
> the Altruon JS SDK. Use the same separation in production.

Both checkouts use the same SDK pattern:

1. Your server creates a session with `POST /api/session/v1/create` and gets a
   single-use `session_id`.
2. The browser binds the SDK:
   `altruon.init(publishableKey, tenant).setSession(id).renderComponent('#container')`.
3. On pay, the shopper's details are synced (`setCustomer`, `setAddresses`) and
   `processPaymentAndSubscription()` runs.
4. The outcome arrives via [SDK callbacks](https://docs.altruon.io/docs/developers/altruon-js/callbacks):
   - `onSuccess` → navigate to the result page with `?trx_id=…`
   - `onFailure` → failure modal (retry creates a **new** session)
   - `onActionRequired` → `REDIRECT` (disclaimer modal) or `QR_CODE` (QR overlay)
5. Your server reads the transaction with `GET /api/v1/transaction/{id}/details`
   to show the result.

## Subscription checkout

| | |
|---|---|
| **Checkout page** | Customer form, billing-country-aware **tax & discount estimate**, coupon codes, and the embedded Altruon payment component |
| **Redirect flows** | Friendly disclaimer modal (with countdown) before 3-D Secure / bank redirects |
| **QR flows** | Scan-to-pay overlay popup for Pix / UPI style payment methods |
| **Result page** | Status hero + transaction report with **deep links into your payment gateway and billing provider dashboards** |
| **Setup check** | Validates your credentials against the Altruon API on startup and tells you exactly what to fix |
| **Config panel** | Change billing connection, plan, addons, currency, and storefront branding live — no restart |

`POST /api/session` creates the session with your plan, addons and coupons in
`billingData`. After off-site flows, Altruon redirects back to `/result?trx_id=…`,
where the demo shows the transaction report, including `urlAtGateway` and
`urlAtBilling` deep links.

## One-time checkout (`/ecom`)

**RunLab** sells a small basket of runner gear (running shoes, a GPS watch and two
fitness bands) as a **one-time payment**. There is no billing provider and no plan:
you send the basket, Altruon charges the card once.

Open <http://localhost:3030/ecom>.

### How it works

1. The basket is hard-coded in `server/src/ecomBasket.js`. The page loads it from
   `GET /api/ecom/basket` and displays it: as the merchant, you own the product UI.
2. `POST /api/ecom/session` sends **the same basket** to
   `POST /api/session/v1/create`:

   ```json
   {
     "type": "onetime",
     "paymentData": { "currency": "USD", "paymentMethod": "card" },
     "basketItems": [
       {
         "name": "Stride Pro running shoes",
         "unitAmount": 13900,
         "quantity": 1,
         "imageUrl": "https://images.unsplash.com/…",
         "sku": "RL-SHOE-STRIDE-42"
       }
     ],
     "tax": { "mode": "included", "rate": 20, "label": "VAT" }
   }
   ```

   - Amounts are in minor units (cents). Altruon calculates the total and tax
     from the basket, so the amount charged always matches the items.
   - `tax.mode` is `included` (the prices already contain tax) or `excluded`
     (tax is added on top). `rate` is a percentage.
   - `imageUrl` must be `https`.
   - There is no `billingPlatformId` and no `billingData`.
3. The first session is created without `paymentMethod`, so Altruon returns
   every method routed for one-time payments (card, Google Pay). With more than
   one, the page shows a selector, and each choice creates a session scoped to
   that method.
   - **Card:** on **Pay**, the shopper's name, email and addresses are sent with
     `setCustomer` and `setAddresses`, then `processPaymentAndSubscription()`
     charges the card.
   - **Google Pay:** the Google Pay button replaces **Pay**. It pays from inside
     the component and reads the shopper's details from the session, so the page
     pushes them with `updateSessionData()` as soon as the form is valid, and
     covers the button until then. The subscription checkout does the same.
4. `/ecom/result?trx_id=…` shows the outcome, the basket that was charged, the
   Altruon customer ID and what a real store does next.

### See and edit the API call

Click **View API call** in the demo bar. A side panel shows the exact request the
demo server sent to Altruon (secret key masked) and Altruon's response.

- Click **Edit request**, change anything (quantities, prices, tax mode or rate,
  currency, `customerId`…), then **Send & reload checkout**. The component is
  rebuilt from the new session, and the order summary follows the edited basket.
- If Altruon rejects the request, its error code and message appear in the
  **Response** tab, which is useful for showing validation.
- **Reset to default** returns to the hard-coded basket.

To change the basket permanently, edit `server/src/ecomBasket.js`.

### Fast checkout with a saved card

1. Pay once with **Save my card for faster checkout** ticked.
2. On the result page, click **Buy again as this customer**. This opens
   `/ecom?customerId=<Altruon customer ID>`.
3. The ID is sent as `customerId` in the session, and the component lists that
   customer's saved cards for a one-click payment.

Saved cards need the card route for your currency to store cards in the Altruon
vault. If none appear, check that route, or ask your Altruon contact.

### Before you go live

The demo stops at the result page. A real store also needs to:

- **Confirm every payment from your server.** Read
  `GET /api/v1/transaction/{id}/details` with your secret key. A shopper landing
  on your result page is not proof of payment.
- **Fulfil orders from webhooks.** Altruon sends `payment.succeeded` and
  `payment.failed` to your webhook endpoint, even if the shopper closes the tab.
  Handle each transaction once, because an event can arrive more than once.
- **Build the basket on your server.** Take prices from your catalogue, never
  from the browser. The demo's API panel lets the browser send a basket, which
  is fine for a demo and wrong for a store.
- **Store the Altruon customer ID** against your user, so returning shoppers get
  their saved cards.
- **Protect your routes** with your own user authentication, as for the
  subscription checkout.

## Running locally against the sandbox

The hosted sandbox API refuses any request that contains `localhost` or
`127.0.0.1` (HTTP 403 with an HTML page). So when the demo runs on localhost
against a hosted API, both checkouts leave out `redirectUrl`.

Normal card payments are not affected, but a payment that needs a 3-D Secure
redirect will not come back to the result page. To fix this, expose the demo
through a tunnel (ngrok, cloudflared…) and set its public URL in `server/.env`:

```bash
DEMO_PUBLIC_URL=https://your-tunnel.example.com
```

## Re-branding the storefront

Two ways:

- **Live (no restart):** click the gear button (bottom right) → *Storefront
  branding* → set display name, logo (URL or upload) and primary color. The
  header, order summary, buttons and the embedded Altruon component restyle
  instantly. Settings persist for the browser session.
- **Permanent:** set `MERCHANT_DISPLAY_NAME` and `MERCHANT_LOGO_URL` in
  `server/.env`.

## Project tour

```
server/
  src/altruonClient.js   ← the only code that talks to Altruon with the secret key
  src/routes.js          ← /api/config /api/validate /api/estimate /api/session /api/transactions/:id
                           /api/ecom/basket /api/ecom/session
  src/ecomBasket.js      ← the hard-coded one-time basket and tax settings
client/src/
  context/DemoConfigContext.jsx  ← .env defaults + config-panel overrides (merged)
  components/DemoBar.jsx         ← Altruon demo bar: flow switch + demo tools
  components/SetupGate.jsx       ← startup credential validation checklist
  components/ConfigPanel.jsx     ← Altruon settings + storefront branding editor
  components/OrderSummary.jsx    ← live estimate: line items, discount, tax, total
  components/RedirectModal.jsx   ← pre-redirect disclaimer (onActionRequired: REDIRECT)
  components/QrOverlay.jsx       ← scan-to-pay popup (onActionRequired: QR_CODE)
  components/ApiCallPanel.jsx    ← "View API call" panel: see, edit and resend the session request
  components/EcomNextSteps.jsx   ← "What a real store does next" on the one-time result
  pages/CheckoutPage.jsx         ← subscription checkout: the full SDK integration walkthrough
  pages/ResultPage.jsx           ← /result?trx_id=… transaction report
  pages/EcomCheckoutPage.jsx     ← /ecom one-time basket checkout (card, Google Pay)
  pages/EcomResultPage.jsx       ← /ecom/result?trx_id=… one-time payment report
```

Every file is heavily commented — the code is meant to be read.

## Production build

```bash
npm run build   # builds client/dist
npm start       # Express serves the API and the built frontend on :4242
```

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Setup check: *"Altruon rejected the secret key (401)"* | Wrong `ALTRUON_SECRET_KEY`, or the key belongs to a different tenant than `ALTRUON_DOMAIN` |
| Setup check: *"Billing connection found on this tenant"* fails | The key is fine, but `BILLING_CONNECTION_ID` belongs to another tenant (for example a local setup) or isn't active. Copy the Connection ID from this tenant's dashboard |
| Setup check: *"Could not reach the Altruon API"* | Typo in `ALTRUON_DOMAIN` (use `mycompany.sandbox.altruon.io`) |
| *"session creation failed (4xx)"* | `BILLING_CONNECTION_ID` / `PLAN_ID` don't exist, or `CURRENCY` isn't available on the plan price |
| Estimate loads but payment fails immediately | No payment gateway routed for the currency/method — check Dashboard → Routing |
| Payment form doesn't appear | The SDK script (`cdn.altruon.io`) may be blocked; check the browser console |
| `/ecom`: *"One-time payments are not enabled for this site"* | Ask your Altruon contact to enable one-time payments for your site |
| `/ecom`: *"No active payment routing configured for currency…"* | Route cards for `CURRENCY` in Dashboard → Routing |
| `/ecom`: saved cards don't show | The customer hasn't saved a card yet, or the card route for the currency doesn't store cards in the Altruon vault |
| HTML 403 from a hosted sandbox | The request contains `localhost`. See [Running locally against the sandbox](#running-locally-against-the-sandbox) |

## Security checklist (for your real integration)

- ✅ Secret key only in server-side environment config — never in the browser, never committed
- ✅ Sessions created server-side; the frontend receives only the `session_id`
- ✅ Transaction details fetched server-side
- ✅ Publishable key + tenant are the only Altruon values exposed to the client
- ⚠️ This demo's `/api/*` routes are unauthenticated for simplicity — in
  production, protect them with your app's user authentication.
- ⚠️ The one-time demo lets the browser edit the basket (for teaching). In
  production, build the basket on your server from your own prices.
- ⚠️ The demo has no webhook endpoint. In production, fulfil orders from
  webhooks, not from the shopper reaching your result page.

---

<p align="center">
  Built with the <a href="https://docs.altruon.io">Altruon</a> platform ·
  Questions? <a href="https://www.altruon.io">altruon.io</a> ·
  <a href="CONTRIBUTING.md">Contributing</a> ·
  <a href="SECURITY.md">Security</a>
</p>
