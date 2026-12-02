# GenShensei — Online Genshin Impact Build, DPS & Encounter Website

**GenShensei** is the web-ready edition built for online hosting and sharing with friends. Every visitor keeps their own private roster, artifacts, wishlists, and friend profiles directly in their browser (`IndexedDB`) — so sharing your link never leaks your UID or overwrites a friend's data.

## What Makes GenShensei Web-Ready
- **Private Browser Vault per Visitor:** Uses browser `IndexedDB` (`genshensei_vault_db`) with multi-profile switching (`Main Account`, plus Friend profiles) and local snapshot backups. Zero personal files or UIDs are stored in the repository.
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
Note: `public/data/game_data.json` (~11.8 MB) and `public/images/` (~282 MB across 1,552 files, max 2.8 MB per image) fit cleanly within all major static/edge limits.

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
