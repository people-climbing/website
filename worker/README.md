# ppl-checkout cloudflare worker

handles dynamic stripe checkout sessions (with free us shipping), printful order submission, atomic d1 stock tracking for self-fulfilled runs (`og run`, future patches), and optional resend shipping/packing emails.

works out of the box on cloudflare's free `*.workers.dev` subdomain — no need to move dns off porkbun.

## endpoints

- `GET /health` — status check (`printfulConfirmOrders`, `hasDb`)
- `GET /stock` — live remaining stock for self-fulfilled items
- `POST /create-checkout-session` — verifies printful prices + d1 stock server-side and returns a stripe checkout url
- `POST /webhooks/stripe` — verifies `stripe-signature`, submits printful orders on `checkout.session.completed`, decrements d1 stock, and emails you for self-fulfilled items
- `POST /webhooks/printful` — listens for `package_shipped` and emails the buyer their tracking link

## 1. install & log in

```bash
cd worker
npm install
npx wrangler login
```

## 2. create the d1 database

```bash
npx wrangler d1 create ppl-shop
```

paste the returned `database_id` into `worker/wrangler.toml`, then initialize the tables & seed the 9 `og run` larges:

```bash
npm run db:init:remote
```

*(for local dev testing with `npm run dev`, also run `npm run db:init:local`.)*

## 3. deploy & grab your worker url

```bash
npm run deploy
```

copy your deployed worker url (e.g. `https://ppl-checkout.<your-subdomain>.workers.dev`).

## 4. add secrets to the worker

start with your stripe **test** keys while `PRINTFUL_CONFIRM_ORDERS = "false"` in `wrangler.toml`:

```bash
npx wrangler secret put STRIPE_SECRET_KEY        # sk_test_... (swap to sk_live_... when ready)
npx wrangler secret put PRINTFUL_API_KEY         # your account-level printful token
```

then create a stripe webhook endpoint in **stripe dashboard -> developers -> webhooks**:
- **url:** `https://ppl-checkout.<your-subdomain>.workers.dev/webhooks/stripe`
- **events:** `checkout.session.completed`

copy the signing secret (`whsec_...`) and save it:

```bash
npx wrangler secret put STRIPE_WEBHOOK_SECRET    # whsec_...
```

### optional: email notifications (resend)

if you want packing-slip emails for `og run` sales and automated tracking emails when printful ships:

```bash
npx wrangler secret put RESEND_API_KEY           # re_...
npx wrangler secret put OWNER_EMAIL              # your email for og run / self-fulfilled packing alerts
npx wrangler secret put PRINTFUL_WEBHOOK_SECRET  # any random string to protect /webhooks/printful
```

then register the printful shipping webhook once (replacing `<url>`, `<secret>`, and `<token>`):

```bash
curl -X POST https://api.printful.com/webhooks \
  -H "Authorization: Bearer <PRINTFUL_API_KEY>" \
  -H "X-PF-Store-Id: 19208112" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://ppl-checkout.<your-subdomain>.workers.dev/webhooks/printful?secret=<PRINTFUL_WEBHOOK_SECRET>","types":["package_shipped"]}'
```

## 5. point the frontend at the worker

- **local dev:** add to `.env.local` in the repo root (and restart `npm run dev`):
  ```env
  NEXT_PUBLIC_CHECKOUT_API_URL=https://ppl-checkout.<your-subdomain>.workers.dev
  ```
- **production (github pages):** add `NEXT_PUBLIC_CHECKOUT_API_URL` to your github repo secrets (`.github/workflows/deploy.yml` already passes it into `npm run build`).

## 6. test end-to-end, then go live

1. add a printful shirt and/or an `og run` large to your cart and check out using stripe's test card (`4242 4242 4242 4242`).
2. confirm:
   - a **draft** order appears in printful (not charged/printed because `PRINTFUL_CONFIRM_ORDERS = "false"`) with the exact shirt, size, and address.
   - `npm run db:stock:remote` shows `og run (L)` decremented cleanly.
3. when ready to accept real orders:
   - reset any test decrements in d1 if needed (`npx wrangler d1 execute ppl-shop --remote --command="UPDATE inventory SET stock = 9 WHERE sku = 'find-your-own-line::og-run::l';"`).
   - set `PRINTFUL_CONFIRM_ORDERS = "true"` in `worker/wrangler.toml` and run `npm run deploy`.
   - swap `STRIPE_SECRET_KEY` to `sk_live_...`, add the live webhook endpoint in stripe, and update `STRIPE_WEBHOOK_SECRET`.
