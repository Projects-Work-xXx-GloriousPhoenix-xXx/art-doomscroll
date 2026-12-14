# Deployment

The site and the API run as **one free Render web service** built from the root `Dockerfile`:

```text
https://art-doomscroll.onrender.com/              → site (Angular, from wwwroot)
https://art-doomscroll.onrender.com/library       → site (index.html, Angular's router shows the page)
https://art-doomscroll.onrender.com/api/...       → API
https://art-doomscroll.onrender.com/api/health    → health check (no database call)
```

Why one service: the site's refresh cookie is `SameSite=Strict`, so the site and the API must be on the same site.
Free host names (`*.onrender.com`, `*.pages.dev`, ...) are separate sites each (they are on the Public Suffix
List), and there is no domain of our own. On one origin the cookie just works, and the site needs no CORS.
With a domain later, nothing changes but the address.

The database stays on Supabase. Development and production currently share the same database.

## Pieces in the repository

| File | Role |
|---|---|
| `Dockerfile` | node stage builds the site (`ng build`, production `environment.ts` with `apiUrl: '/api'`); sdk stage publishes the API; runtime image copies both, site into `wwwroot`. Listens on 8080, non-root |
| `.dockerignore` | keeps `node_modules`, `bin`/`obj`, `dist`, `.env` files, the extension and docs out of the build context |
| `render.yaml` | Render Blueprint: free web service, Docker, `main` branch, auto-deploy (only for changes in `site/`, `backend/ArtDoomscroll.API/`, `Dockerfile`, `.dockerignore`, `render.yaml`: `buildFilter`), health check `/api/health`, env vars |
| `extension/.env.production` | the extension's production `WXT_API_URL` / `WXT_SITE_URL` for `npm run build` |

How the API serves the site (`Program.cs`):

- All endpoints are in `app.MapGroup("/api")`: the site's routes (`/artists`) would collide with the API's.
- A `GET` that matched no endpoint, is not under `/api` and has no file extension is rewritten to `/index.html`
  before the static files middleware. Not `MapFallbackToFile`: a fallback endpoint competes with real ones and
  wins for `POST /api/auth/refresh` without a `Content-Type` (the site's refresh sends no body).
- Cache: hashed bundles (`main-XXXXXXXX.js`) `immutable` for a year, everything else (`index.html`,
  `favicon.ico`) `no-cache`, so a deploy is picked up on the next load.
- No `UseHttpsRedirection`: Render terminates TLS and redirects HTTP itself. `ASPNETCORE_FORWARDEDHEADERS_ENABLED`
  makes the app see the original scheme and client IP from `X-Forwarded-*`.
- `ASPNETCORE_ENVIRONMENT` is not set, so it is `Production`: no `/api/auth/dev`, no OpenAPI / Scalar, no dev seed,
  no CORS origins (`Cors:Origins` is only in `appsettings.Development.json`). The extension's background requests
  are not subject to CORS (`host_permissions`).

## First deploy

### 1. Merge to `main`

The Blueprint deploys `main` (`branch` in `render.yaml`) and redeploys on every push to it.

### 2. Database connection string

Supabase → the project → **Connect** → **Session pooler**. Render has no outbound IPv6, and Supabase's direct
connection (`db.<ref>.supabase.co`) is IPv6 only on the free plan; the session pooler works over IPv4.
Convert it to the Npgsql format:

```text
Host=aws-0-<region>.pooler.supabase.com;Port=5432;Database=postgres;Username=postgres.<project-ref>;Password=<password>;SSL Mode=Require
```

Port 5432 is the session pooler. Avoid the transaction pooler (6543): it breaks prepared statements.

### 3. JWT signing key

Generate a new one for production (do not reuse the development key; tokens from one are then invalid in the other):

```powershell
node -e "console.log(require('crypto').randomBytes(64).toString('base64'))"
```

Keep it only in Render (and a password manager); never in the repository or `appsettings.json`.

### 4. Render

1. Sign up at render.com with GitHub and give it access to the repository.
2. **New → Blueprint** → the repository. Render reads `render.yaml` and asks for the `sync: false` values:
   - `ConnectionStrings__DefaultConnection`: the string from step 2;
   - `Jwt__SigningKey`: the key from step 3;
   - `Admin__Email`: the Google email of the admin (there is one). Optional; on a service created before it, add it
     in the dashboard (Environment). Changing it moves the admin role at the new admin's next sign-in. The admin makes
     moderators on the site (Users page).
3. The region is `frankfurt` in `render.yaml`: the closest Render region to the database (Supabase `eu-west-1`,
   Ireland); without it Render uses `oregon` and every query crosses the Atlantic. A region can be chosen only
   when the service is created.
4. Apply. The first build takes several minutes. The service name gives the address; if `art-doomscroll` is
   taken, Render adds a suffix: then update the address everywhere below and in `extension/.env.production`.
5. Check `https://art-doomscroll.onrender.com/api/health` → `200`.

### 5. Google

Google Cloud Console → Credentials → the **site's** OAuth client → Authorized JavaScript origins: add
`https://art-doomscroll.onrender.com`. Authorized redirect URIs (redirect sign-in on iPhone and iPad, see
[api.md](api.md)): `https://art-doomscroll.onrender.com/api/auth/google/redirect`, and for development
`http://localhost:5256/api/auth/google/redirect` (the API's port, not the site's: Google posts to the API). The extension's client needs nothing (its redirect is `*.chromiumapp.org`).
Changes take a few minutes.

**Publishing (Production).** In Testing mode only the app's test users can sign in. Production needs, on the
Branding page: app name, support email, home page `https://art-doomscroll.onrender.com/`, privacy policy
`https://art-doomscroll.onrender.com/privacy` (the site's public `/privacy` page, see [site.md](site.md)) and
`art-doomscroll.onrender.com` in Authorized domains (`onrender.com` itself is a shared hosting domain and cannot be
added). No logo: a logo requires brand verification. Then Audience → Publish app. The app asks only for
`openid email profile` (Data Access stays empty), so no Google verification is needed. Keep the policy in line with
what the app stores, and change the address everywhere if the service is renamed.

### 6. Extension

```powershell
cd extension
npm run build
```

`npm run build` (mode `production`) reads `.env` and then `.env.production`, so it targets Render; `npm run dev`
keeps using localhost. Load `extension/.output/chrome-mv3` with "Load unpacked" in `chrome://extensions`.
The extension id stays the same (the `key` in `wxt.config.ts`), so its Google client keeps working.

### 7. Check

Open the site, sign in, reload (the session must survive: the cookie works), open a Pixiv page with the
production extension.

## Later deploys

Push (merge) to `main`: Render builds and deploys, then switches traffic once `/api/health` answers.

Migrations are not applied on startup. Apply them before merging code that needs them, from your machine:
`dotnet ef database update` (the same database for now).

## Free plan limits

- The service **sleeps after about 15 minutes without requests**; the next request wakes it up in about a minute
  (the site and the extension wait). **Kept awake:** a cron-job.org job ("art-doomscroll keepalive", on the owner's
  account) requests `GET /api/health` every 10 minutes, timeout 30 s. 750 free hours a month cover one service around
  the clock, so a second free Render service would need the ping turned off. Not GitHub Actions: scheduled runs are
  often 10–30 minutes late (the service falls asleep anyway) and stop after 60 days without repository activity.
  `/api/health` does not touch the database, so the ping does not keep Supabase awake.
- Supabase's free database pauses after a week without activity; restore it from the dashboard.
- Render's free bandwidth is limited; the image proxy is the main consumer (images are cached by browsers for 7 days).

## Local check of the image

Docker Desktop must be running.

```powershell
docker build -t art-doomscroll .
```

```powershell
docker run --rm -p 8080:8080 --env-file deploy.env art-doomscroll
```

`deploy.env` (anywhere outside the repository, or at least never committed) holds
`ConnectionStrings__DefaultConnection=...` and `Jwt__SigningKey=...`. Then open `http://localhost:8080`.
Google sign-in needs `http://localhost:8080` in the site client's origins.
