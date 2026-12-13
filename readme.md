# pplclimb.ing

ps2 menu-inspired climbing site & shop

## stack

next.js (static export), react, three.js, react-three-fiber, photoswipe, stripe, printful api

## pages

- `/` — 3d ascii starry menu
- `/videos` — interactive 3d model grid linking to climbing videos
- `/shop` — moonboard 2016 ascii hold grid with color auras
- `/shop/[slug]` — product pages with inertia-scrolled gallery, zoom lightbox, and multi-item cart

## running

```bash
npm i
npm run dev
```

dev server runs on `http://localhost:1337`. build static output to `out/` with `npm run build`.

## shop & printful

- self-fulfilled items and printful overrides (descriptions, art credits, etc.) live in `src/config/shop.js`
- to pull synced products from printful, add `PRINTFUL_API_KEY` to `.env.local` (gitignored)
- transparent front/back mockups are generated via printful's mockup generator api and cached under `public/shirts/printful/`

## deploying

uses github actions. see `.github/workflows/deploy.yml`

## attributions

### models

all license files are in their respective directories within `public/models`. thanks to those who provided the models for free on sketchfab

### fonts

minima, emotion engine
