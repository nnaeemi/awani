# AWANI server

A small Node server that will run on Render as `awani-server`. It handles
the contact form and Stripe checkout. Stripe is the order record; there is no
database.

## Run it locally

```bash
cd server
npm install
cp .env.example .env   # print-only email, no passwords needed
npm run dev            # http://localhost:8790/health
```

Then run the site with `VITE_API_URL=http://localhost:8790 npm run dev` from
the repo root (the site dev server runs on port 3000 or 5173; both are in
`ALLOWED_ORIGINS` in `.env.example`).

With `MAIL_MODE=console`, emails are printed in the terminal instead of sent.

## Tests

```bash
npm test
```

## Settings

All settings come from environment variables; see `.env.example`. The server
refuses to start, and lists every problem, if a setting is missing or wrong.
In production it also refuses print-only email and non-https sites.

## Endpoints

| Method | Path       | What it does                                                 |
| ------ | ---------- | ------------------------------------------------------------ |
| GET    | `/health`  | Render's health check. Returns `{"ok":true}`.                |
| POST   | `/contact` | Contact form. JSON `{name, email, message}`. 5 per 15 min per visitor. |
| POST   | `/checkout` | Starts Stripe Checkout. JSON `{items: [{sku, size, quantity}]}`; prices come from the catalog. Returns `{url}`. |
| GET    | `/checkout/session/:id` | Thank-you page summary: paid, total, item names. No personal details. |
| POST   | `/stripe/webhook` | Stripe's payment notifications (signature checked). Sends the order alert and the customer confirmation, once, even if Stripe delivers the same notification twice at the same time (the second gets 409 and Stripe retries). Logs a delayed payment that failed. |

## Stripe catalog

`src/data/catalog.ts` (in the site) is the single source of truth. After
changing it, or the first time with a new Stripe account:

```bash
npm run sync-catalog              # lists what would change
npm run sync-catalog -- --apply   # makes the changes in Stripe
```

This creates one Stripe Product per SKU (ID = SKU in lowercase) with one
Price, and writes the Price IDs into `src/catalog.generated.ts` (test and live
kept apart; commit that file). Live keys also need `--live`. A made-to-order
garment (Poncho, Kimono) is one SKU, and the customer's color is kept in the
order's metadata (AWANI pairs the shalina itself) (`line_1`, `line_2`, ...); other
garments are sold one option at a time. AWANI products no longer in the
catalog are archived. A test checks that the generated file still matches the
site catalog.

Live checkout refuses a made-to-order garment until its colors are confirmed
(`colorsConfirmed` in `src/data/catalog.ts`; set true on 2026-12-08). After any
change to the color list, run the sync script.

## Full test payment on your Mac

1. Put your Stripe **test** secret key in `server/.env` (`STRIPE_SECRET_KEY=sk_test_...`).
2. `npm run sync-catalog -- --apply`
3. Install the Stripe CLI (`brew install stripe/stripe-cli/stripe`), run
   `stripe login`, then `stripe listen --forward-to localhost:8790/stripe/webhook`
   and copy the `whsec_...` it prints into `STRIPE_WEBHOOK_SECRET`.
4. `npm run dev` here, and the site with `VITE_API_URL=http://localhost:8790`.
5. Check out with card 4242 4242 4242 4242 (any future date, any CVC). Try
   4000 0000 0000 0002 for a declined card, and the back arrow to cancel.
6. The order alert and the confirmation email are printed in the server terminal.

Customer-facing words (Stripe page note, confirmation email, update emails)
are in `src/copy.ts`.

## Order tools (for Neema)

The Stripe account is shared with Neema's books; these only touch AWANI
orders. With a test key they use test orders; real orders need a live key
and `--live`.

```bash
npm run orders:export                        # CSV list in server/exports/, one row per garment line
npm run orders:export -- --since 2027-01-01
npm run orders:email -- cs_... --stage production          # shows the email
npm run orders:email -- cs_... --stage production --send   # sends it
npm run orders:email -- cs_... --stage shipped --carrier usps --tracking 9400... --send
```

Carriers: usps, ups, fedex, dhl, canadapost. Each email is noted on the order
in Stripe and won't send twice unless you add `--again`. `server/exports/`
holds customer details and is never committed.

## Safety

- Only the sites in `ALLOWED_ORIGINS` can call it from a browser.
- Requests over 16 KB are refused. Security headers on every response.
- Everything a visitor types is escaped before it goes into an email.
- A hidden `website` field catches spam bots; their messages are dropped.
- SMTP must use an encrypted port (465 or 587) with the certificate checked.
- Logs never include a visitor's message or address.
