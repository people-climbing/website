# ppl-checkout (Cloudflare Worker)

Creates Stripe Checkout Sessions for multi-item orders while keeping the Next.js site hosted on GitHub Pages.

## 1. Add your Stripe Price IDs
Edit `src/catalog.js` and replace each `price_PLACEHOLDER_...` string with the Stripe Price ID for that shirt and size.
When you are ready to sell items, flip `available: true` in both `src/catalog.js` and `src/config/shop.js`.

## 2. Test locally
1. Copy `.dev.vars.example` to `.dev.vars` and set your `sk_test_...` Stripe secret key.
2. Run the Worker locally (default `http://localhost:8787`):
   ```bash
   npx wrangler dev
   ```
3. Run the Next.js site (`npm run dev` in the project root) — `.env.development` already points `NEXT_PUBLIC_CHECKOUT_API_URL` to `http://localhost:8787`.

## 3. Deploy to Cloudflare
1. Set your live Stripe secret key on Cloudflare:
   ```bash
   npx wrangler secret put STRIPE_SECRET_KEY
   ```
2. Deploy the Worker:
   ```bash
   npx wrangler deploy
   ```
3. Copy the deployed Worker URL (`https://ppl-checkout.<your-subdomain>.workers.dev`) into `NEXT_PUBLIC_CHECKOUT_API_URL` in `.env.production` before pushing to `main`.
