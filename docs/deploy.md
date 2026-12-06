# Putting the project online

| Piece | Host | Cost |
|---|---|---|
| Web app (`apps/web`) | **Netlify** | free |
| API (`backend/`) | **Render**, web service | free (sleeps after 15 min without visitors; the first visit after that takes up to ~1 min) |
| Database | **Neon**, Postgres | free (0.5 GB) |
| Satellite updates every 12 h | **GitHub Actions** | free |

Everything is set up from files in the repository (`netlify.toml`, `render.yaml`,
`.github/workflows/satellite-update.yml`). You only create the accounts and copy a few
values between them. Do the steps in this order.

## 1. Database: Neon

1. Sign up at [neon.tech](https://neon.tech) (GitHub login is fine) and create a project,
   e.g. `agrimon`, region **Frankfurt** (closest to Uzbekistan).
2. On the project dashboard, click **Connect** and copy the **connection string**. It looks
   like `postgresql://user:password@ep-…neon.tech/neondb?sslmode=require`. This is a
   password: don't share it or commit it.

## 2. API: Render

1. Sign up at [render.com](https://render.com) with GitHub.
2. **New → Blueprint**, choose the **PassionProj** repository. Render reads `render.yaml`.
3. It asks for these values:
   - `DATABASE_URL`: the Neon connection string from step 1
   - `CORS_ORIGINS`: your Netlify address, e.g. `https://qashqasat.netlify.app`
   - `CDSE_CLIENT_ID`, `CDSE_CLIENT_SECRET`: your Copernicus OAuth client (make a new one;
     see `docs/setup.md` → Real satellite data)
4. **Apply**. The first build takes a few minutes. When it's live, open
   `https://agrimon-api.onrender.com/docs` (your name may differ). On the first start the
   database is created and filled with the demo data. About a minute later the server
   fetches the fields' real Sentinel-2 history.
5. In the service's **Environment** tab, copy the generated **ADMIN_TOKEN** (for step 4).

## 3. Web app: Netlify

1. Import the repository as described in `docs/setup.md` → Deploy the web app to Netlify.
2. **Site configuration → Environment variables → Add**: `VITE_API_URL` = your Render
   address, e.g. `https://agrimon-api.onrender.com` (no trailing slash).
3. **Deploys → Trigger deploy → Deploy site**. The address is built into the app, so the
   app must be rebuilt after changing it.
4. If the Netlify address changed, update `CORS_ORIGINS` on Render to match.

## 4. Satellite updates: GitHub Actions

On GitHub: repository → **Settings → Secrets and variables → Actions → New repository
secret**, twice:

- `API_URL` = your Render address, e.g. `https://agrimon-api.onrender.com`
- `ADMIN_TOKEN` = the value copied from Render

Then **Actions → Satellite update → Run workflow** to test it. After that it runs by itself
every 12 hours. It wakes the sleeping server and asks it for new images.

## Updating

`git push` to `main`, and both Netlify and Render rebuild automatically.

## Good to know

- **Sleeping server:** on Render's free plan the API sleeps after 15 minutes without
  requests. The first visit then waits up to a minute ("Loading data…"). A paid plan
  ($7/month) keeps it awake.
- **Data stays:** accounts, fields, reports, photos and satellite data are in Neon, not on
  Render's disk, so restarts and redeploys don't lose anything.
- **Secrets** (database URL, Copernicus secret, tokens) live only in Render's Environment
  settings and GitHub secrets, never in the repository.
- **Detectors:** register a real detector with `POST /api/devices` and the ADMIN_TOKEN
  (try it at `/docs`); the detector then sends readings with the INGEST_TOKEN.
