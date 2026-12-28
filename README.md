# Backyard Weather

A personal weather dashboard for a SainLogic station that reports to Weather Underground.

```
SainLogic console ──▶ Weather Underground ──▶ Supabase Edge Function (every 5 min, pg_cron)
                                                   │ upsert
                                                   ▼
                                     Postgres table `observations` (RLS: public read-only)
                                                   │ supabase-js (anon key)
                                                   ▼
                                     React dashboard on GitHub Pages
```

Everything runs on free tiers.

## Folder layout

| Path | What it is |
|---|---|
| `supabase/migrations/001_observations.sql` | The table, index and read-only security policy |
| `supabase/functions/ingest-wu/index.ts` | Pulls from Weather Underground, writes to the table |
| `supabase/migrations/002_schedule_ingest.sql` | Runs the function every 5 minutes |
| `web/` | The React + TypeScript dashboard (Vite) |
| `.github/workflows/deploy.yml` | Publishes `web/` to GitHub Pages |

## Setup

### 1. Get a Weather Underground API key
wunderground.com → Member Settings → **API Keys** → generate one. Station owners who upload data get it free.
Keep it out of chat, code and git: it only goes into Supabase secrets (step 3).

> The **Key** on the Devices tab is your station's *upload* password, not the API key. Don't use it here.

### 2. Create the table
Supabase dashboard → SQL Editor → paste `supabase/migrations/001_observations.sql` → Run.

Then run `supabase/migrations/003_hide_station_location.sql` the same way. It stops the public key from reading
the station's coordinates.

### 3. Deploy the ingest function
Supabase dashboard → Edge Functions → **Deploy a new function** → "Via editor", name it `ingest-wu`,
paste `supabase/functions/ingest-wu/index.ts`, deploy.

Then Edge Functions → **Secrets** → add:
- `WU_API_KEY` = your key from step 1
- `WU_STATION_ID` = `KTNOOLTE104`
- `CRON_SECRET` = a long random password you make up (save it; step 4 needs it)

In the function's settings, turn **Verify JWT** off. `CRON_SECRET` protects the function instead.

Test it: on the function page, use **Test** with an `x-cron-secret` header (or run the curl below) and `?mode=backfill` once to load today's history.

```bash
curl -X POST "https://<PROJECT_REF>.supabase.co/functions/v1/ingest-wu?mode=backfill" -H "x-cron-secret: <CRON_SECRET>"
```

You should get `{"inserted": N, ...}` and see rows in Table Editor → observations.

To load past days, call it with `?mode=history&from=YYYY-MM-DD&to=YYYY-MM-DD` (up to 31 days).
Times that already have a reading are skipped, so re-running is safe.

### 4. Schedule it
Open `supabase/migrations/002_schedule_ingest.sql`, replace `<PROJECT_REF>` and `<CRON_SECRET>`, run it in the SQL Editor.

Then run `supabase/migrations/004_daily_summary.sql`, which keeps one summary row per day for the 1-year view.
`005_import_past_year.sql` is an optional one-time import of the past year (about 35 minutes); afterwards run
`006_finish_import.sql`. Then run `009_fix_rain_totals.sql`, which stops rain being counted twice when the station's
counter resets an hour off after a clock change.

### Private Station Health page (optional)
`?page=health` shows interruptions, outdoor sensor dropouts and failed fetches to signed-in people only.
1. Put your email address in `supabase/migrations/007_station_health.sql` and run it (don't commit the address).
   Then run `008_battery_tracker.sql`, which stores battery changes and blank-screen sightings.
2. Authentication → Users → add that address. Supabase's built-in email only delivers to members of your Supabase organization.
3. Authentication → turn off new sign-ups, set the Site URL to the published site, and add its `?page=health` address
   to the redirect URLs.

### 5. Run the dashboard locally
```bash
cd web
cp .env.example .env.local   # fill in URL + anon key
npm install
npm run dev
```
With no keys set, the app runs on generated demo data, so you can work on the UI before the backend exists.

### 6. Publish
Push to a GitHub repo, then in the repo: Settings → Pages → Source **GitHub Actions**, and add the
`VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` repository secrets. Every push to `main` redeploys.

## Free-tier notes
- **Supabase pauses** free projects after ~7 days with no activity. The 5-minute cron job counts as activity.
- **Storage:** ~105k rows/year at 5-minute readings — far under 500 MB. A nightly job deletes rows older than a year.
- **GitHub Pages** on a free account needs a **public** repo. The anon key in the built site is safe; RLS only allows reads.
  The WU key never reaches the browser.

## Ideas for next steps
- Daily rollups table (high/low/rain per day) + a monthly view
- Alerts (freeze warning, heavy rain) via a second Edge Function
- Log in with Supabase Auth and add a private settings page
