# AWANI website

The source for [awani.earth](https://awani.earth): alpaca ponchos, kimonos, pants and leather accessories, made to order in Peru and shipped from the US.

## How it works today

- **Website:** React 18, TypeScript and Vite. The build output is static files. awani.earth is served today by Firebase Hosting, from a deploy made on 15 December 2025 that differs from this repo in the landing intro and footer. At launch the site moves to a Render static site built from this repo.
- **Products:** the catalog lives in [`src/data/catalog.ts`](src/data/catalog.ts). To change a product, price or photo, edit that file and redeploy.
- **Homepage content:** [`src/data/json/home.json`](src/data/json/home.json). Terms and Privacy come from [`src/data/legalPageContent.ts`](src/data/legalPageContent.ts).
- **Images and video:** [`public/images/`](public/images/). The landing intro (the opening book) is [`StorybookHero`](src/components/ContentComponents/StorybookHero.tsx); leave its timing, styling and assets as they are.
- **Checkout and contact form:** still handled by Firebase Cloud Functions in [`functions/`](functions/), reached through `VITE_FIREBASE_FUNCTIONS`. A small AWANI server on Render replaces them, and Firebase is retired once it is live.

## Run it locally

You need Node 22 (see [`.node-version`](.node-version)).

```bash
npm ci
npm run dev
```

The site opens at http://localhost:3000.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Local development server with hot reload |
| `npm run build` | Production build into `dist/`, plus the static SEO pages and sitemap |
| `npm run preview` | Serves the production build locally |
| `npm run type-check` | TypeScript check |
| `npm run lint` | ESLint |
| `npm run test:rules` | Tests the Firestore and Storage security rules in the Firebase emulators (needs Java 21) |
| `npm run clean` | Deletes the build output and Vite cache |

## Deploying

On Render the site is built from GitHub with `npm ci --include=dev && npm run build`, which publishes `dist/`. [`render.yaml`](render.yaml) records those settings. It only takes effect once it is synced as a Render Blueprint.

Environment variables are set in the Render dashboard, never committed. `.env*` files are ignored by git.

| Variable | Used for |
| --- | --- |
| `VITE_FIREBASE_FUNCTIONS` | Base URL for checkout and the contact form |

## Layout

```
src/
  components/   UI, including the product cards and the storybook intro
  contexts/     Shopping bag and toast notifications
  data/         Catalog, homepage JSON, legal pages, navigation and SEO text
  pages/        Home, payment success, terms, privacy, 404
  services/     Checkout call
  styles/       SCSS
public/         Images, video, favicon, robots.txt, sitemap.xml
scripts/        Static SEO page generator (runs after the Vite build)
functions/      Firebase Cloud Functions (retired at launch)
tests/rules/    Security rules tests
```
