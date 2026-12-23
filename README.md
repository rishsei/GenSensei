# GenSensei — Online Genshin Impact Build, DPS & Encounter Website

**GenSensei** is the web-ready edition built for online hosting and sharing with friends. Every visitor keeps their own private roster, artifacts, wishlists, and friend profiles directly in their browser (`IndexedDB`) — so sharing your link never leaks your UID or overwrites a friend's data.

## What Makes GenSensei Web-Ready
- **Private Browser Vault per Visitor:** Uses browser `IndexedDB` (`gensensei_vault_db`) with multi-profile switching (`Main Account`, plus Friend profiles) and local snapshot backups. Zero personal files or UIDs are stored in the repository.
- **Share with Friends (`#share=...` Links):**
  - Click **Share** in the sidebar, **Share Team** in the Boss Advisor / Team DPS Calculator, or **Share Build** inside any character modal to generate a compressed URL link.
  - Friends opening your link can inspect your Team DPS setup, view your Character Build, or load your Roster into a separate Friend Profile without touching their own Main Account.
- **Multi-Platform Live Enka UID Sync (`/api/enka`):**
  - Ready-to-run stateless CORS proxy routes included for **Vercel** (`api/enka.js`), **Netlify** (`netlify/functions/enka.js`), **Cloudflare Pages** (`functions/api/enka.js`), and **Node / Docker / Render** (`server/server.js`).
  - Also supports offline/static hosts (e.g. GitHub Pages) using **Import GOOD `.json`**.

## Run Locally
```bash
npm install
npm run build
npm start
```
Then open `http://localhost:3000`.

For live-reload frontend dev (`Vite`):
```bash
npm run dev
```
*(Optional: run `npm start` in another terminal to test `/api/enka` locally via Vite's `/api` proxy.)*

## Deploy Online & Share With Friends
Note: `public/data/game_data.json` (~12 MB) and `public/images/` (~110 MB across 1,693 compressed WebP/SVG/PNG assets) fit cleanly within all major static/edge limits.

### Optional AI Sensei Chatbot (Gemini API — `/api/chat`)
Open **AI Sensei Chat** in the sidebar (or click **Ask Sensei** in the bottom-right corner on any tab) to chat with Gemini using live context of your full roster, equipped builds, spare weapons/artifacts, materials, whitelist/blacklist/wishlist, pull budget, and relevant GenSensei boss/team guides.
- **Server-side (Recommended):** Copy `.env.example` to `.env` (or add `GEMINI_API_KEY` in Vercel/Netlify/Cloudflare/Render environment variables). Optional `GEMINI_MODEL` defaults to `gemini-helium`.
- **Visitor Bring-Your-Own-Key (Optional):** If no server key is set, visitors can paste their own free Google AI Studio key inside **AI Sensei Chat → Settings** (stored locally in their browser only).

### Optional Cloud Save Login (Username + PIN on Vercel)
Visitors automatically save locally in IndexedDB, **or** can click **Sign In** in the sidebar to save their Roster, Whitelist, Blacklist, and Wishlist under a personal **Username + PIN** across Incognito sessions & devices (`/api/cloud-auth` + `/api/cloud-profile`):
- **Vercel:** Connect an **Upstash Redis / Vercel KV** store in *Vercel Project -> Storage -> Connect Store* (`KV_REST_API_URL` and `KV_REST_API_TOKEN` are injected automatically — optional `GENSENSEI_AUTH_SECRET` supported).
- **Local / Self-hosted (`npm start`):** Cloud accounts work immediately out of the box using `.local-cloud/` storage (gitignored).

1. **Cloudflare Pages (Recommended — Unlimited Free Bandwidth + `/api/enka`):**
   - Push this folder to GitHub, connect to Cloudflare Pages.
   - Build command: `npm run build` · Build output directory: `dist`
   - `functions/api/enka.js` is picked up automatically so Live UID Sync works immediately.

2. **Vercel:**
   - Connect repo or run `vercel --prod`.
   - Uses `vercel.json` + `api/enka.js` automatically (SPA rewrites + `/api/enka` serverless proxy).

3. **Netlify:**
   - Connect repo; `netlify.toml` handles `npm run build`, `dist/`, `netlify/functions/enka.js`, and `/api/enka` redirects.

4. **Render / Railway / Fly.io / Docker:**
   - Uses `Dockerfile` / `render.yaml` (`npm ci && npm run build && npm start`), binding to `0.0.0.0:$PORT` with gzip compression enabled.
