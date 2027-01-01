# Site

Angular 22 web app for browsing and tidying my library: works and artists saved with the extension (change a
status, remove, artist notes). Triage (going through the queue, liking, bookmarking on Pixiv or X) stays in the
extension, on the platform itself; see [extension.md](extension.md).

Status: Google sign-in, the Library, Artists, Conflicts, Unavailable, Possible duplicates, Statistics and Settings pages are done,
with merges in my library; Moderation and Users for moderators and the admin ([duplicates.md](duplicates.md)).

## Setup

1. Run the backend with the `http` profile (`http://localhost:5256`). Its `Cors:Origins` must contain
   `http://localhost:4200` and its `Google:ClientIds` the site's client id (see [api.md](api.md)).
2. Install and run:

   ```powershell
   cd site
   npm install
   npm start
   ```

   `npm start` is `ng serve` on `http://localhost:4200`. In VS Code the `web` task runs it on folder open.
3. Open `http://localhost:4200` and sign in with Google (the Google app is in Production, so any account can).

Production build: `npm run build` (output in `site/dist/site/browser`). In production the API serves it from
`wwwroot` on the same origin: see [deployment.md](deployment.md).

### Environments

`src/environments/environment.ts` is what the code imports; `ng serve` and development builds replace it with
`environment.development.ts` (`fileReplacements` in `angular.json`).

| Field | Development | Meaning |
|---|---|---|
| `apiUrl` | `http://localhost:5256/api` | API base URL, no trailing slash. Production (`environment.ts`): `/api`, the same origin |
| `googleClientId` | the site's OAuth client | public, safe to commit |

- Always import `environments/environment`, never `environment.development`: a direct import skips the
  replacement and ships the development values to production.
- Both files must have the same fields: the code is type-checked against `environment.ts`.

### Google OAuth client

The site has its own client (the extension has another one), type *Web application*:

- **Authorized JavaScript origins:** `http://localhost:4200` and `http://localhost` (Google wants both for local
  development), and the production `https://art-doomscroll.onrender.com`.
- **Redirect URIs:** none. Google Identity Services returns the ID token to the page, without a redirect.
- Client secret: not used.
- Changes in the Google console can take several minutes to apply.

## Dev workflow

- Code changes are picked up by `ng serve` automatically.
- **Restart `ng serve`** after changing `angular.json` or anything in `src/environments/`: the dev server reads its
  configuration only on start. Symptom of a stale server: API requests go to `http://localhost:4200/...`.
- **Restart the API** after changing `Program.cs` (services, CORS, middleware): `dotnet watch` hot reload cannot
  apply them. Symptom: CORS errors in the browser console, `401` on an `OPTIONS` preflight.
- Generators use dot-suffixed names and create no tests (`schematics` in `angular.json`):
  `ng g component features/x` creates `x.component.ts` with class `XComponent`; services, pipes, guards,
  interceptors and directives get `.service.ts`, `.pipe.ts`, `.guard.ts`, `.interceptor.ts`, `.directive.ts`.
  There is no test setup.

## Structure

```text
src/app/
├── core/              auth: service, interceptor, guard, Google Identity Services loader
├── layout/
│   ├── shell/         top bar (navigation, account menu) around the pages
│   └── account-menu/  avatar button with the account panel: Settings, Privacy policy, Support, Sign out
├── features/
│   ├── sign-in/       Google sign-in button
│   ├── privacy/       privacy policy (public)
│   ├── settings/      account, sessions, export and import, clear library, delete account
│   ├── library/       my works
│   └── artists/       my artists
├── shared/            search box, paginator, refresh button, keyboard helpers, middle truncation, image proxy pipe, romaji → kana variants
├── app.routes.ts
└── app.config.ts      router, HttpClient with the auth interceptor
```

### Routes

| Path | Page | Guard |
|---|---|---|
| `/sign-in` | `SignInComponent`, no shell; links to the privacy policy | none |
| `/privacy` | `PrivacyComponent`, no shell: the privacy policy Google's consent screen links to; a header of its own with the logo and **Back to library** (signed in) or **Sign in** | none |
| `/settings` | `SettingsComponent` in the shell (from the account menu) | `authGuard` |
| `/users` | `UsersComponent` in the shell (account menu → Users, the admin only) | `authGuard`, `roleGuard('Admin')` |
| `/moderation` | `ModerationComponent` in the shell; **Moderation N** in the top bar for moderators and the admin | `authGuard`, `roleGuard('Moderator')` |
| `/` | redirects to `/library` | `authGuard` |
| `/library` | `LibraryComponent` in the shell | `authGuard` |
| `/artists` | `ArtistsComponent` in the shell | `authGuard` |
| `/statistics` | `StatsComponent` in the shell | `authGuard` |
| `/conflicts` | `ConflictsComponent` in the shell; linked in the top bar only while there are conflicts | `authGuard` |
| `/unavailable` | `UnavailableComponent` in the shell; linked in the top bar only while there are such works | `authGuard` |
| `/duplicates` | `DuplicatesComponent` in the shell; linked in the top bar only while there are possible duplicates | `authGuard` |
| anything else | redirects to `/` | |

- Pages are lazy (`loadComponent`): each is its own chunk, downloaded on first navigation. Their components are
  default exports, so `loadComponent: () => import('./features/x/x.component')` needs no `.then()`.
  A new page created with `ng g component` needs `export class` changed to `export default class`.
- The shell is on every page and is imported eagerly. A lazy page must not be imported eagerly anywhere, or it
  ends up in the main bundle.

## Authentication

The backend side is in the Authentication section of [api.md](api.md). The site uses its cookie mode.

```text
sign-in page ── Google Identity Services ── ID token ──> POST /auth/google { idToken, cookie: true }
                                                          │  access token in the body
                                                          └─ refresh token in the httpOnly cookie ad_refresh
every page load ── authGuard ── ensureSession ──> POST /auth/refresh (cookie) ──> GET /me
API requests ───── authInterceptor ── Authorization: Bearer <access token>
```

| File | Role |
|---|---|
| `core/google-identity.ts` | `loadGoogleIdentity()`: loads `https://accounts.google.com/gsi/client` once, only on the sign-in page |
| `core/auth.service.ts` | `AuthService`: sign in, restore the session, access token, refresh, sign out, `user` signal |
| `core/auth.interceptor.ts` | adds the bearer token to API requests, one refresh and retry on `401` |
| `core/auth.guard.ts` | `authGuard`: no session → `/sign-in` |

### Tokens

- **Access token:** in memory only (a field of `AuthService`), gone on reload. Refreshed in advance when it expires
  in under 30 seconds.
- **Refresh token:** in the httpOnly cookie `ad_refresh` (`Secure; SameSite=Strict; Path=/api/auth`), set and read by
  the backend. The site's JavaScript never sees it: not in a response body, not in `document.cookie`.
- Requests to `/auth/*` are sent with `withCredentials: true` (in development the cookie goes to another origin,
  port 5256; in production it is the same origin and the flag changes nothing) and marked with the `SKIP_AUTH`
  context token, so the interceptor leaves them alone. Other requests need no credentials: the cookie's path is
  `/api/auth`.

### Sign in

1. The sign-in page first calls `ensureSession()`: if the cookie still works, it goes straight to `/library`.
2. Otherwise it loads Google Identity Services and renders Google's button (`renderButton`). Google draws it;
   sign-in happens in Google's popup or FedCM dialog (Firefox has no FedCM and uses the popup).
   If the browser is signed in to Google, Google shows its personalized variant ("Continue as …" with the account's
   name and email); the button has a fixed width (300px), so both variants are the same size. A phone narrower
   than the card gets less padding (under 480px), and the button takes the card's width if 300px does not fit
   (Google's minimum is 200px), so the page never scrolls sideways.
   Its container has `color-scheme: light`: the button's iframe is light, and with the site's dark scheme Chrome
   would paint a white backdrop behind it.
3. The callback gets the ID token (`credential`) → `POST /auth/google { idToken, cookie: true }` → the access token
   is stored, `GET /me` fills `user` → `/library`.

**iPhone and iPad: redirect sign-in.** Safari's tracking prevention (every browser on iOS is Safari underneath)
breaks Google's popup: a blank page that never returns. There (`useRedirectSignIn()`: the user agent says iPhone,
iPad or iPod, or Macintosh with a touch screen, which is an iPad asking for the desktop site; or `?redirect=1`
anywhere, to try it on a computer) the button is initialized with `ux_mode: 'redirect'` and `login_uri`
`<apiUrl>/auth/google/redirect`: the page goes to Google, Google posts the ID token to the API, and the API sets the
session cookie and redirects to `/library`, where `ensureSession()` refreshes as after a reload
([api.md](api.md), Redirect sign-in). No automatic sign-in there, only the button. Coming back with
`?signInError=1` the page says "Couldn't sign in"; with `?deletionScheduled=<date>` it shows the restore offer, and
**Restore account** calls `POST /auth/google/restore` (`restoreAfterRedirect()`). The query is then dropped.

**Automatic sign-in.** Besides the button the page calls `google.accounts.id.prompt()` with `auto_select: true`
(through FedCM, `use_fedcm_for_prompt`):

- a returning user (signed in here before, one Google account in the browser) is signed in without a click: the
  browser shows a short "Signing in as …" notice and the same callback runs;
- otherwise Google offers the account in its One Tap dialog, or shows nothing; the button always stays;
- Chrome allows one automatic sign-in per 10 minutes, and the user can dismiss or turn off the prompt (Google then
  holds it back for a while: its own cooldown, kept in the `g_state` cookie).

After **Sign out** `signOut()` navigates to `/sign-in` with `state: { signedOut: true }`, and the page calls
`google.accounts.id.disableAutoSelect()` instead of `prompt()`: otherwise the user would be signed straight back in.
Automatic sign-in comes back after the next sign-in with the button. A session that merely expired (`expire()`)
does not set the flag, so the user is signed back in automatically.

### Session restore

Every navigation into the shell runs `authGuard` → `ensureSession()`: if `user` is set, it is signed in; otherwise
it redeems a handoff code if the page was opened with one (below), else refreshes from the cookie, and loads
`/me`. Concurrent calls share one promise, so one request goes out.

### Session from the extension (handoff)

The extension opens the site as `/library#handoff=<one-time code>` (see Session handoff in [api.md](api.md)), so
the user is signed in as the extension's account without the sign-in page, whatever the site's own state (signed
out, automatic sign-in off after Sign out).

- `core/handoff.ts` reads the code when the module is first loaded, before bootstrap and before the router parses
  the URL, and removes it from the address bar at once (`history.replaceState`). `takeHandoffCode()` hands it out once.
- `ensureSession()` redeems it first: `POST /auth/handoff/redeem` under the same Web Lock as refresh (it replaces the
  cookie). A failed code (expired, used) falls back to the cookie, then to the sign-in page.
- A code reaches the site only on a fresh page load: the extension always opens a new tab.

### Refresh across tabs

The cookie is shared by all tabs. Two tabs refreshing at once with the same cookie would present a revoked token
for the second one, and the backend's reuse detection would revoke every session. So:

- `refresh()` runs under a Web Lock (`navigator.locks.request('art-doomscroll-refresh', ...)`), shared by all tabs
  of the site. A tab that waited sends the cookie the previous tab has just replaced.
- Within one tab, concurrent callers share one promise (`refreshing`), as in the extension.
- A `401` from `/auth/refresh` clears the session; other errors (network, `5xx`) keep it.

### Interceptor

For requests to `environment.apiUrl` (others pass untouched, so the token never leaves for another host):

1. add `Authorization: Bearer <token>` from `getAccessToken()`;
2. on `401`, refresh once and retry once; a second `401` is a real error, not retried;
3. if the refresh fails, `expire()`: clear the session and go to `/sign-in`.

### Sign out

In the account menu (top right, `layout/account-menu/`): the avatar (the name's first letter if there is none or it
fails to load) opens a panel with the name, the email (both middle-truncated), the role if not User, links to
Settings, Users (the admin), the privacy policy and **♥ Support Art Doomscroll** (the donation jar, `SUPPORT_URL` in
`core/support.ts`, a new tab with no Referer: the jar's page sends it to monobank, which fails on a localhost one), and Sign out. The panel closes on a click outside it, on Esc (focus goes back to the avatar), on a link and
on Sign out.

Sign out clears the session, `POST /auth/logout` (revokes the token and clears the cookie), then `/sign-in`, even if
the request fails.

## Moderation page

`features/moderation/` (`/moderation`, moderators and the admin; `AdminApi.moderationGroups`, `decide`, `decidePairs`):
groups from `GET /moderation/groups` ([duplicates.md](duplicates.md#step-2-votes-and-the-catalog)), tabs **Queue**
(reported and disputed), **Waiting for votes**, **Decided**; artists first (few and small, they would be lost below the works), on the first
page in Queue and Waiting, then works.

- **Card:** Reported / Disputed or the decision (by whom, or "the votes", and when), the vote counts and the items
  (thumbnail or avatar, title or name, artist or handles, platform icons). Works stand side by side, the card as wide
  as they are; artists are narrow cards with a short row each.
- **Two:** **Merge** / **Not same**. **Three or more:** ticks, **Merge N selected** / **None are the same**, as on
  Possible duplicates (`shared/similar-groups.ts`). Ticked from the start: the largest set joined by pairs with more
  yes than no. Each item shows the most votes on one of its pairs. If the rest has a pair of its own, the card asks
  about it next. **Undo** takes the card's decisions back.
- **Decided:** a card per decision with **Undo merge** (merged) or **Reopen** (rejected). A merge someone split since is
  tagged "Disputed after merge", in the queue, with **Keep merged** too.

A decided card says what happened until the tab is loaded again. The top
bar's **Moderation** link (`ModerationCount` in `core/conflict-count.ts`, `GET /moderation/count`) shows for
moderators and the admin, with the number of groups in the queue when above 0; refreshed with the others (start, page changes, the
tab coming back) and after a decision.

Conflicts, too, uses the page's full width: as many cards in a row as fit, one on phones.

Moderation, Possible duplicates, Conflicts and Unavailable load their list again when you come back to the tab or the window (it gets the focus)
(`shared/on-tab-visible.ts`): what they show changes elsewhere (another tab, the extension, other moderators).

## Users page

`features/users/` (`/users`, the admin; `core/admin-api.ts`): every user with avatar, name, email, works and artists
saved and since when, staff first, 50 a page, search by name or email (300 ms after typing). The role is a select of
User and Moderator that saves at once (`PATCH /admin/users/{id}/role`); the admin's row shows "Admin" without one
(set by the server's `Admin:Email`). `roleGuard`
(`core/auth.guard.ts`, `AuthService.hasRole`) only keeps others out of the page: the server checks the role itself.

## Settings page

`/settings` (account menu → Settings), API side in [api.md](api.md) (Account data):

- **Account:** name, email, member since, a link to the privacy policy.
- **Support Art Doomscroll:** a few words and a **♥ Support** button to the donation jar on monobank
  (`core/support.ts`, a new tab), above Delete account.
- **Sessions:** `GET /me/sessions` as rows "Site · Chrome on Windows" (client and `describeUserAgent` from
  `shared/user-agent.ts`), signed-in date and last activity (`timeAgo`; "now" for this device, marked "This device").
  Sign out on another row → `DELETE /me/sessions/{id}`; on this device it is the normal Sign out. "Sign out of all
  other devices" (shown when there are others) asks in place, then `POST /me/sessions/end-others`; if the server
  could not keep the current session (`currentKept: false`), the site signs out too. The list shows this device
  and the 4 most recently active others; the rest behind **Show N more** (then **Show fewer**).
- **Ended elsewhere:** when `/auth/refresh` answers `401` with `reason: "signedOutRemotely"` or `"accountDeleted"`,
  `AuthService.endedReason` is set (`remotely` / `accountDeleted`); the sign-in page then says "You were signed out
  from another device." or "This account is scheduled for deletion." and keeps Google's automatic sign-in off, as
  after Sign out. A sign-in clears it.
- **Export:** "Download JSON" fetches `GET /me/export` as a blob (with the bearer token, so not a plain link) and
  saves it as `art-doomscroll-<date>.json`.
- **Import:** drop a file anywhere on the Export and import card (it is highlighted while a file is dragged
  over it), or click the drop zone to open a file picker; the file is parsed in the browser and sent to
  `POST /me/import?dryRun=true`, and the preview lists new, updated, already present and skipped works and artists.
  "Update statuses and notes that are newer in the file" (`preferNewer`) re-runs the preview. Import sends the same
  file without `dryRun`, then shows the result and reloads the counts. Not JSON, or not an export (`400`), shows an
  error instead of a preview.
- **Import from a site:** a button per platform under the drop zone (its icon and name, what is read in the tooltip;
  `IMPORT_SITES`). Pixiv's goes to `https://www.pixiv.net/#art-doomscroll-import` (new tab): the
  extension's dialog there does the rest (see [extension.md](extension.md#import-from-pixiv)). The same for X
  (`https://x.com/i/history/likes#…`), Danbooru (`https://danbooru.donmai.us/posts#…`), ArtStation
  (`https://www.artstation.com/?sort_by=community&dimension=all#…`) and DeviantArt (`https://www.deviantart.com/#…`).
- **Lists:** infinite scroll in Library and Artists instead of pages, on phones and on computers apart (see [Shared building blocks](#shared-building-blocks)).
- **Clear library:** checkboxes per work status and artist status with their counts, and **From**: the platforms,
  all ticked (sent as none: all, so a new platform is included). The counts come from
  `GET /me/library/clear/counts` for the ticked platforms (every entry, as the clear removes them); none ticked:
  zeros. A status with nothing to remove, and a platform with nothing of mine on it (`platforms` in the counts),
  is disabled and dimmed (a ticked status stays enabled, so it can be unticked); nothing is disabled while the
  counts load. **Select all** ticks every status that has something to remove (then **Select none**; the platforms
  stay as they are); disabled when there is none. "Clear selected…" asks in place ("Remove 7 works and 3 artists from Pixiv? You can undo it for a few
  seconds."). Remove starts a
  10-second countdown ("Removing … in 7 s…" with **Undo**); only then `POST /me/library/clear` is sent, the result
  shown and the counts reloaded. Undo drops it before anything is sent. The selection is copied when Remove is
  pressed and the checkboxes are disabled meanwhile. Leaving Settings inside the app sends the pending clear at once
  (it was confirmed); closing or reloading the tab asks first (`beforeunload`), and if the user leaves anyway
  nothing is removed. Disabled while the selection has nothing to remove. Pixiv and X (bookmarks, likes) are not touched.
- **Delete account:** enabled once the account's email is typed (any case). `DELETE /me { email }` schedules the
  deletion 30 days ahead (see [api.md](api.md), Account deletion), then `AuthService.accountDeleted(deletionAt)`:
  clears the session and goes to `/sign-in` with `state: { signedOut: true, deletionAt }`, so Google's automatic
  sign-in is off, as after Sign out, and the page says "Your account will be deleted on <date>. Sign in before then
  to restore it."
- **Restore:** a sign-in (button or automatic) to an account scheduled for deletion gets `403
  { reason: "deletionScheduled", deletionAt }`; `signInWithGoogle` throws `DeletionScheduledError` with the ID
  token, and the sign-in page replaces the Google button with "This account is scheduled for deletion on <date>.
  Restore it, with your whole library?" **Restore account** sends the same ID token with `restore: true`; Cancel
  brings the button back. A failed restore (the ID token lasts an hour) asks to sign in again.

**No account recreated by itself.** The sign-in page passes `createAccount: false` to `POST /auth/google` when
Google signed in without a click (`select_by` is `auto` or `fedcm_auto`); a failed automatic sign-in shows no error.
Only the button creates an account.

## Library page

`features/library/`: my works as a grid, filtered by status tabs, searched, paged.

- **Filters live in the URL** (`/library?status=Liked&q=night&page=2&artist=<id>`) and reach the component as inputs
  (`withComponentInputBinding()`), so reload and Back keep them. Changing a filter navigates; the inputs change and
  the data reloads. Unknown `status` values fall back to All, `page` to 1.
- **Data:** `GET /works` (40 per page) and `GET /me/stats` (tab counts) through `httpResource`, which refetches when
  the inputs change and cancels the previous request. While the next page loads, the previous one stays on screen
  (`linkedSignal`); "Loading…" shows only on the first load.
- **Tab hotkeys:** A (All), L (Liked), Q (Queued), D (Disliked) switch the tab like a click (the search and the artist
  filter stay). Same rules as the other hotkeys: physical key, any layout, not while typing, no modifiers, no repeat.
  The tab's tooltip shows its key.
- **Search:** the shared search box (below), then navigation.
- **Similar results:** when a search finds nothing exactly, the page asks `GET /works/similar` with the same search
  variants and filters and shows them under a "Similar results" header (`.similar-head` in `styles.scss`) (typos: `donovath` → donovanth).
  No request when there are exact results or no search; the refresh button reloads it too. The tile is an
  `ng-template` shared by the list and the similar block.
- **Artist filter:** `?artist=<id>` (from "N works ›" on the Artists page) is sent as `artistId`; a chip above the grid
  ("Works by …", the name taken from the results) removes it. Values that are not a GUID are ignored.
- **Romaji → kana** (`shared/search-variants.ts`, the `wanakana` package): a romaji query is also sent as hiragana and
  katakana, as repeated `?search=` (`mi` → `mi`, `み`, `ミ`); the API matches any of them. Kana variants are added only
  when the whole query converts (`rem` stays `rem`). Long vowels follow wanakana: `ra-men` → `ラーメン`,
  `raamen` → `ラアメン`. Kanji cannot be found from romaji.
- Thumbnails go through the image proxy (`proxiedImage` pipe, `loading="lazy"`); a tile links to the work on its platform (Pixiv, X),
  the artist name to their profile. Status badges use the extension panel's colors. A video or an animation has a
  badge in the top right corner (`app-media-badge`): "▶ Video" on red or "⟳ Animation" on violet (not the
  status colors), the icon alone in a circle on tiles
  narrower than 190px (a container query, so it does not run into the status badge; the name stays in the tooltip).
  Images have none. The Artists page's previews show the icon alone (`compact`).
- **Refresh button** (next to the search): `reload()` of the list and the tab counts with the same filters and page,
  for changes made in the extension while the tab was open; also the retry after an error. The list stays on screen
  while it reloads. **R** does the same (see Refresh button details).
- **Filter:** a **Filter** pill after Group ("Filter: Pixiv · Video" and highlighted while filtering). A click
  opens a panel under it with two rows of pills: Platform (Any, Pixiv, X, Danbooru, ArtStation, DeviantArt) and
  Kind (Any, Image, Animation, Video); it stays open while choosing, a click outside or Escape closes it. On phones
  (under 600px) the panel spans the toolbar's width, each row's label above its pills. In the URL
  (`?platform=`, `?type=`), back to page 1 on a change; combined with the tab, the search, the artist and the
  grouping (`platform` / `mediaType` on `GET /works`, `/works/similar` and `/me/stats`, so the tab counts follow it).
  Nothing matching: "No works match the filter. Show all".
- **Category** ([categories.md](categories.md)): a pill of its own after Filter ("Category: Frieren"), with a panel like Filter's
  (`category-menu.component.ts`): Any, No category, my own, characters, series, each with its number of works on this tab and
  with this Filter (`GET /categories`, asked when the panel opens); a search field from 10 categories on. In the URL
  (`?category=<id>` or `none`), sent as `categoryId` / `uncategorized` with the other filters.
  - On one of my own categories a line above the grid has **Rename** (a name I have already: a message) and **Delete** (asks in
    place; the works stay).
- **A work's categories** are a line under the artist ("+ Category" when it has none). A click opens the dialog
  (`category-dialog.component.ts`): × takes one off, the field adds one: my own ones are offered at once, typing asks
  `GET /categories/suggest`, Enter takes the category of that name or creates one. Every change is saved at once
  (`POST /works/categories`); **Undo** takes back the last one, only on the works it changed. The tiles stay in place until the
  next load, as with a status; grouped by category the list reloads when the dialog closes.
- **Grouping** (`features/library/grouping.ts`): a **Group** pill next to the tabs (styled like them; "Group:
  Artist" and highlighted while grouping); a click slides the options out to its right, pills too: None, Added (day
  added), Changed (day of the last status change: when liked, on the Liked tab), Artist, Platform (a merged work
  under its main source's), Category (a work with several under its first: my own, characters, series; by name; those
  without one last); hints in the tooltips.
  A choice, a click outside or Escape slides them back. On phones (under 600px) they open instead in a panel under
  the pill spanning the toolbar, like Filter's.
  - In `?group=` (so reload and Back keep it); without it, the last choice, kept with the account
    (`core/site-settings.ts`), else None. Changing it goes back to page 1.
  - The API sorts so a group's works come together (`sort=Newest`, `Updated`, `Artist`, `Platform`, `Category`); paging is
    unchanged (40 per page). The page splits its works into groups of consecutive works with the same local day,
    artist, platform or category; each group
    has a header (day – Today / Yesterday / `Wed, 10 Dec 2026` – or the artist: avatar → their profile on the platform (title "… on Pixiv / X"), name → their works
    in the Library; the count on this page) and its own grid.
  - Groups are framed boxes on one page-wide grid: as many columns as the plain grid would have (tiles of at least
    170px; `columns`, from a `ResizeObserver` on the page), a group of n works spans n of them, at most a row. So six
    groups of one work line up with a group of six, and small groups sit side by side. A group that does not fit the
    rest of a row starts the next one (the order stays). The header never widens a box: the name is cut with an
    ellipsis, whole in the tooltip. By artist, the tiles leave out the artist name.
  - From page 2, one more request (`pageSize=1`, `page` = the position of the previous page's last work) tells
    whether the first group began on the previous page: its header then says "continued".
  - Similar results are not grouped. Imported works share the import day.
- **Changing a work** (`core/library-api.ts`, the endpoints the extension uses): a bar over the bottom of the
  thumbnail, shown on hover or keyboard focus (always on touch screens, `hover: none`): ♥ Like, ⏱ Later, ✕ Dislike
  (the current one highlighted) and 🗑.
  - A status change is optimistic (`PATCH /works/{id}/status`): the tile gets the new badge at once and keeps its
    place even when it no longer fits the tab, so the grid does not jump under the cursor; it leaves on the next
    load (refresh, page, tab). The tab counts reload. A failure puts the old status back and shows a message above
    the grid (`.action-error` in `styles.scss`).
  - Removal has Undo (`shared/pending-removals.ts`): the tile dims (fading, 0.25 s), loses its status badge and
    shows **Undo** and a shrinking line; the
    `DELETE /works/{id}` goes after 8 s (`UNDO_MS`, as in the extension). Leaving the page sends pending removals
    at once; closing or reloading the tab asks first (`beforeunload`). The tile leaves after the DELETE.
  - **Ctrl/Cmd+Z** (not in a field) undoes the latest removal still waiting, on this page and on the Artists page;
    repeated, the one before. Status changes have no hotkeys: the letters are the tabs'.
  - The same applies to the similar results.
- **Select (bulk actions):** the **Select** button in the toolbar (shared: `shared/selection.ts`,
  `shared/bulk-bar/`, styles `.select-button` and `.select-check` in `styles.scss`). While it is on, a click on a
  tile picks it instead of opening it (a check in the corner, a blue outline), Shift+click picks the range from the
  last click on the page; the tile's hover buttons and ⧉ Duplicate? are hidden. The picks are kept by id across pages,
  tabs and searches. A bar sticks to the bottom: "N selected", **Select page** / **Unselect page**, **Clear**, ♥ Like,
  ⏱ Later, ✕ Dislike, **Category…** (Library only: the dialog above for all of them, each category with "2 of 5" when only some
  have it), **Remove**, **Done** (or Escape). A status changes the tiles at once and sends one
  `PATCH /works/status`; Remove dims the tiles and sends one `POST /works/delete` after the Undo time, with a notice
  "N works will be removed · Undo" (the picks may be on other pages); Undo on any of its tiles or Ctrl+Z undoes the
  whole batch (`PendingRemovals.scheduleMany`). The picks are cleared after an action; Select stays on.
- **Merged works** ([duplicates.md](duplicates.md#step-1-groups-in-my-library)): one tile per merged work (the
  main's thumbnail and title), with a small round icon per source at the end of the artist line (`app-source-icons`: P on
  Pixiv blue, the X logo on black, a box on Danbooru indigo, ArtStation's logo in cyan and DeviantArt's in green, both on near-black (Simple Icons, CC0); each opens that copy; the main, which the tile opens, comes first; more than 3
  sources: **+N** with a menu), so the tile keeps its two lines; a long artist name is cut instead.
  An icon's tooltip says the platform and status, and the copy's title when several are on one platform (`workLinks`).
  Differing statuses show a **Conflict** badge instead of the status and no status button highlighted; any status
  button settles it for all the sources. 🗑 removes the whole merged work (`?group=true`).
- **Report duplicate** (the ⧉ button in the tile's bar): first **picking** – a sticky notice "Click the other copy of
  …", the tile is outlined, a click on another tile picks it instead of opening it (search, tabs and pages keep
  working; Escape or Cancel stops). Then the dialog (`shared/merge-dialog/`) shows both and **Merge** sends
  `POST /me/merges/works`. **Paste a link** in the notice opens the dialog with a link field instead: **Find** asks
  `GET /works/find` (messages for a link that is not Pixiv or X, or a work not in my library); the dialog's "pick it
  in the library" goes back to picking. Then the list reloads and a notice above it offers
  **Undo** (`DELETE /me/merges/{id}`) and points to Conflicts if the statuses differ.
- **Split off:** ⧉ on a merged tile opens the dialog at once, titled "Copies of this work": each copy with its
  platform, status, "main" on the first and **Split off** (`POST /works/{id}/split`), above the usual way to add one
  more copy. After a split the same notice says "Split off" with **Undo**.

## Artists page

`features/artists/`: my artists as a list, built like the Library page (filters in the URL, `httpResource`,
`linkedSignal`, search box, romaji → kana, similar results (`GET /artists/similar`), paging, refresh button;
20 per page).

- **Tabs:** All, Watching, Queued, Seen, counts from `/me/stats` (`artists`). Hotkeys A, W, Q, S, as on the Library page
  (the label's first letter).
- **Row:** avatar (first profile's, through the image proxy; initial if none), name (middle-truncated) and handle,
  both linking to the profile on its platform; status badge; up to 4 latest works (links to the platform); "N works ›" opens the
  Library filtered to the artist.
- The previews and the count come with `GET /artists` (`workCount`, `recentWorks`), not as a request per artist.
- Rows are separate grids with fixed column widths, so the columns line up. Under 700px the previews and the count
  are hidden.
- **Row menu (⋯)**, last column: ★ Follow / ⏱ Later / ✓ Seen (current one marked), Add note / Edit note, Remove from
  artists. Closes on a click outside, Escape, or a choice. Status changes work as on the Library page
  (`PATCH /artists/{id}/status`, optimistic, counts reload).
- **Note:** shown under the handle on one line (the whole text in the tooltip) when there is one; a click on it, or
  the menu, opens an editor under the row (`PATCH /artists/{id}/note`, up to 1024 characters; empty removes the
  note). Ctrl/Cmd+Enter saves, Escape cancels. One editor at a time.
- **Remove from artists:** Undo as on the Library page (the avatar and name dim; the status, previews, count and menu
  give way to **Undo** in the same row, so its height stays; the time left runs along the bottom edge). `DELETE /artists/{id}` removes only the library entry for the artist: the works stay in the Library.
  A merged artist is removed whole (`?group=true`).
- **Select (bulk actions):** as on the Library page; a click anywhere on a row picks it (its links do not open), the
  check takes the ⋯ menu's place, a picked row gets a blue edge. The bar has ★ Follow, ⏱ Later, ✓ Seen and Remove
  (from artists: the works stay); `PATCH /artists/status`, `POST /artists/delete`.
- **Merged artists:** one row (the main's name and avatar), a round icon per profile on the handle's line (the
  main's first); the count
  and previews cover them all. A **Conflict** badge as on the Library page; a status from the menu settles it.
- **Merge with…** (row menu): a name search under the row (`GET /artists?search=`, 250 ms after typing, the
  artist's own group left out); a click merges (`POST /me/merges/artists`), then a notice with **Undo** as on the
  Library page. For a merged artist the item is "Merged artists…" and the box lists its artists first, each with
  **Split off** (`POST /artists/{id}/split`, Undo the same way).

## Conflicts page

`features/conflicts/`: merged works and artists whose statuses differ (`GET /me/conflicts`), each with its sources
and their statuses and buttons for every status (the ones present highlighted). A choice is the usual status PATCH,
which sets it on the whole item; the item leaves the list. The top bar's **Conflicts N** link
(`core/conflict-count.ts`) shows only while N > 0; the shell loads the count, merges, undo and settling a conflict
refresh it.

## Unavailable page

`features/unavailable/`: works whose picture is gone from its site ([unavailable.md](unavailable.md),
`GET /me/unavailable`), a compact card each: title, artist, an icon per copy, status, since when, **Open**, **Keep**,
**Remove**. With two or more, checkboxes (`shared/selection.ts`, Shift+click for a range), Select all, **Keep
selected** and **Remove selected**. Keep is sent at once and leaves a notice with **Undo** (`keep: false`); Remove waits
the usual Undo time (`PendingRemovals`). The top bar's **Unavailable N** link (`UnavailableCount` in
`core/conflict-count.ts`) shows only while N > 0 and is refreshed with the Duplicates one. On the Library page such a
work's tile says "No longer available" (`unavailableSince`) instead of loading the picture.

## Possible duplicates page

`features/duplicates/`: groups of my library the server thinks are the same by titles, names or pictures
(`GET /me/duplicates`, [duplicates.md](duplicates.md#step-15-possible-duplicates-from-text)), artists then works, best
first, a card each. An item is shown as the Library (Artists) shows it: thumbnail, status (or Conflict), title, artist
and platform icons (`app-source-icons`).

- **Layout:** the page's full width, cards side by side; a card is as wide as its works or artists (it keeps the width
  when some are merged). Phones: one card per row, works in two columns.
- **Two:** the reason ("Same artist · similar title · posted within 3 days") and **Same** / **Not same**.
- **Three or more:** the pictures are toggles (the title opens the work), with the reason under each. Ticked from the
  start: the largest set joined by certain pairs (score 1, "Same picture"); "Similar picture" is not. **Merge N
  selected** (two at least) or **None are the same**. The ones left out are kept apart from the merged ones; if the
  server sees a pair among them, the card stays and asks about them.
- **Answered:** dimmed, with what happened, until the list is loaded again: **Refresh** at the top right (or **R**),
  coming back to the tab, or leaving the page. **Undo** takes every answer of the card back, the last first
  (`DELETE /me/merges/{id}`, then `POST /me/duplicates/reopen`). A merge with differing statuses points to Conflicts.
- **Works in common:** for artists suggested for their works the reason is a button (**Works in common** on a card of
  three or more). It opens the works in the card, one by each artist side by side, with "Same picture", "Similar
  picture" or "Merged into one" (`GET /me/duplicates/works-in-common`).
- What a card shows after each answer is worked out in `duplicate-card.ts` (pure functions).

The top bar's **Duplicates N** link (`DuplicateCount` in `core/conflict-count.ts`,
`GET /me/duplicates/count`) shows only while N > 0; the shell asks on start, on every page change and when the tab
comes back into view (works saved with the extension, Settings import or clear); removals, merges, splits and undo on
the Library and Artists pages ask too, and the page itself updates it. N is the number of groups. The same answer lists the works and artists in
them: their Library tiles (under the status) and Artists rows (under the name) get a **⧉ Duplicate?** link
to this page.

## Statistics page

`features/stats/` (`/statistics`, the **Statistics** link in the top bar): what the library holds and how it grew. Counts by
status from `GET /me/stats`, the rest from `GET /me/stats/overview` with the browser's UTC offset (local days). No
chart library: CSS grid and flex bars, an SVG circle for the donut.

- **Tiles:** works, liked share, artists, days collecting (since the first addition), the busiest day.
- **By status:** a bar split by share for works and for artists; the legend links to the Library or Artists tab.
- **Last year:** a heatmap of 53 weeks × 7 days (Monday first), like GitHub's. Shade levels 1–4 come from the
  day's rank among active days, not from a linear scale, so one huge import day does not wash out the rest. Hovering
  a day shows its date and counts by status under the chart. Scrolls sideways on narrow screens, opening at the
  recent weeks.
- **Added per month:** stacked bars (Liked on top), the last 24 months from the first one; hover shows the counts.
- **Works by platform:** a donut of the saved copies by platform with the total in the middle (a hovered slice or
  legend row shows its own); the legend gives counts and shares.
- **Saved from:** an UpSet chart of the platforms works are saved from: a row per set of platforms (dots in the
  platforms' columns, joined by a line), a bar of its works with the merged part light, the count; hover shows the
  row under the chart. The title counts merged works. At most 8 rows, the biggest sets: the rest (5 platforms make
  up to 31 sets) fold into one "+N more combinations · M works" row that unfolds them (a single extra row is shown
  as is); the bars keep one scale either way. Platform colors are fixed (Pixiv blue `#338ced`, X aqua
  `#00a888`, Danbooru orange `#e76624`, ArtStation magenta `#d955a8`, DeviantArt gold `#b89c1c`, others gray), checked
  for color blindness on the card's `#181818` for the donut's neighbors in this order (X and ArtStation, Danbooru and
  DeviantArt, never side by side, are close with deuteranopia; every color is also named, in the legend and the UpSet's columns);
  a new platform needs a color that passes with them.
- **Top artists:** the 10 artists with the most works in the library: avatar, name (opens their works in the
  Library), a bar (liked part highlighted), works and liked counts.
- Refresh button for both requests. Empty library: a short message instead of charts.

## Shared building blocks

| File | What |
|---|---|
| `shared/search-box/` | `<app-search-box [value]="q()" (queryChange)="…">`: field, clear button, Esc, 300 ms debounce |
| `shared/paginator/` | `<app-paginator [page] [totalPages] (pageChange)="…">`: `‹ 1 … 4 [5] 6 … 10 ›` and ← / → |
| `shared/infinite-list.ts`, `shared/load-more/` | `InfiniteList` and `<app-load-more [count] [failed] (more)>`: infinite scroll (below) |
| `shared/refresh-button/` | `<app-refresh-button [loading]="…" (refresh)="…">`: round arrow and R; spins and is disabled while loading |
| `shared/keyboard.ts` | `isTyping`, `hasModifier`, `isPlainPress`, `isLetter`: shared checks of the page hotkeys |
| `shared/fit-middle.directive.ts` | `[appFitMiddle]="text"`: middle truncation to the element's width, full text in `title` |
| `shared/proxied-image.pipe.ts` | `url \| proxiedImage`: an image URL (Pixiv, X) through the API's image proxy |
| `shared/compact-count.pipe.ts` | `{{ n \| compactCount }}`: a count whole up to 9999, then four significant digits with K / M / B (12.35K, 1.235M), as in the extension's popup. The Library and Artists tab counts use it, with the exact number in a tooltip from 10000 |
| `shared/icon/` | `<app-icon name="heart" />`: a drawn icon in the text's color and size, instead of a typed character (the same shapes as the extension's `utils/icons.ts`) |
| `shared/source-icons/platform-icon.component.ts` | `<app-platform-icon [platform]="…">`: one platform's round icon, 16px or `--platform-icon-size` |
| `shared/source-icons/` | `<app-source-icons [sources]="…">`: a merged work's sources or artist's profiles as round icons in the platforms' colors, the main first; at most 3, the rest behind **+N** (its tooltip lists them, a click opens a menu of links; a click outside or Escape closes it). Never wraps |
| `shared/merge-dialog/` | `<app-merge-dialog [work] [other] (merged) (pick) (closed)>`: Report duplicate (see the Library page) |
| `shared/search-variants.ts` | `searchVariants(q)`: the query plus its kana spellings for romaji |
| `styles.scss` | list page styles: toolbar, tabs, pager, states, status badges (`.status-badge[data-status]`) |

Search box details:

- The page owns the search (the URL): it passes it in as `value` and navigates on `queryChange`. The field shows a
  `linkedSignal` of `value`, so typing shows at once and the clear button appears before the debounce.
- `queryChange` is debounced and sent as typed (trimming the value the field gets back would eat a space the user
  just typed); pages trim when calling the API.
- Repeats are filtered against the current `value`, not with `distinctUntilChanged`: clearing emits directly, and
  `distinctUntilChanged` would then block typing the same text again. Clearing also pushes `''` into the stream so a
  value still waiting in the debounce cannot come back.
- The output is not named `search`: `<input type="search">` fires a native `search` event (on Esc or Enter in
  Chrome) that bubbles to the host, and a `(search)` listener would receive that `Event` as the query.

Paginator details:

- Which numbers show (`page-items.ts`): always the first and the last page and the current one with one neighbour on
  each side; near an edge the strip keeps its length (`1 2 3 4 … 10`, `1 … 7 8 9 10`); a gap that would hide a single
  page shows that page. Up to 6 pages every number shows; beyond that at most 7 items.
- Arrows at the first / last page are disabled; the paginator is hidden with a single page.
- ← / → (document `keydown`) go to the previous / next page, except while typing in a field (the arrows move the
  caret there) and with Alt / Ctrl / Shift / Meta (Alt+← is the browser's Back). One paginator per page.
- The page navigates (`?page=`) and scrolls back to the top. While the next list loads, the previous one is still
  shown, so the arrows work on the page count of what is on screen.

Infinite scroll (off by default):

- Settings → **Lists** turns it on for Library and Artists, on phones and on computers apart. A phone is a screen up
  to 600px wide, or a touch screen up to 600px high (the phone turned sideways); a tablet counts as a computer. There
  is no paginator then, nor its ← / → keys.
- Kept with the account (`core/site-settings.ts`, `GET` / `PUT /me/site-settings`), with the Library's last grouping.
  A copy in `localStorage` (`site.settings`, with the user's id, so another account does not get it) lets a page open
  right without waiting. Loaded after sign-in and when you come back to the tab; a change shows at once and, if saving
  fails, is saved at the next load. The last save wins.
- The page's `httpResource` loads page 1 (`?page=` is ignored) and `InfiniteList.more()` appends the next ones to
  `shown`, when `app-load-more` at the end of the list comes within 800px of the screen (`IntersectionObserver`).
  Grouping, Select and Undo work on everything loaded.
- The next page is counted from the items still in the server's list, not from the pages asked for: removing a work,
  or liking one on the Queued tab, moves the rest up, and plain page numbers would skip some. Repeats are dropped.
- Refresh, and the reload after a merge, load everything on screen again in pages of 100 and keep the place; above
  1000 items the list starts over from page 1. A failed load shows **Try again**.
- Bulk actions go in batches of 500 ids, the API's limit (`library-api.ts`).

Refresh button details:

- **R** (document `keydown`, `event.code === 'KeyR'`, so it works in any layout: Cyrillic К is the same key) clicks
  the button. Not while typing in a field, not with Alt / Ctrl / Shift / Meta (Ctrl+R is the browser's reload), not on
  key repeat, not while loading. The tooltip shows `(R)`. One refresh button per page.
- F5 is not intercepted: it stays the browser's full reload (a new site version, a way out of a broken state).

## Phones

One breakpoint, `max-width: 600px` (Artists rows switch at 700px, they need more room). Wider screens keep the
desktop layout.

- **Top bar:** the logo without the name, so the logo, Library / Artists / Statistics and the avatar fit one line;
  more links (Duplicates, Conflicts, Unavailable, Moderation) wrap onto a second one, as on any window too narrow for them.
  Page padding drops from 24px to 12px.
- **Toolbar (Library, Artists):** the tabs, refresh and search flow as one wrapping row (`display: contents` on
  `.tabs` and `.toolbar-end`): refresh follows the last tab (then Group, Filter, Select), and the search box
  takes a line of its own at full width (`app-search-box` sets its width on the host, 260px by default).
- **Library:** tiles from 140px instead of 170px, so two fit side by side; smaller gaps and group padding. Both come
  from `--tile-min` and `--group-gap` on the component's host, which `LibraryComponent` also reads to count the
  grouped layout's columns. The status buttons are always shown on touch screens (`hover: none`).
- **Artists:** no previews; the status and the works count stack next to the name; the note editor takes a row of
  its own.
- **Statistics:** tiles two per row (an odd last one takes the whole row); the heatmap scrolls sideways; the top
  artists lose their bars.

## Images

Pixiv images need a `Referer`, so the site loads them through the API's image proxy (X images too, the same way):
`${environment.apiUrl}/images?url=${encodeURIComponent(url)}` (see the Image proxy section of [api.md](api.md)).
Google avatars (`lh3.googleusercontent.com`) load directly with `referrerpolicy="no-referrer"`.

## Troubleshooting

| Symptom (browser console) | Cause | Fix |
|---|---|---|
| `[GSI_LOGGER]: The given origin is not allowed for the given client ID`, `403` on `accounts.google.com/gsi/button` | the site's origin is missing in the Google client | add `http://localhost:4200` and `http://localhost` to Authorized JavaScript origins, wait a few minutes |
| requests go to `http://localhost:4200/auth/...` and get `404` | `apiUrl` is empty: `ng serve` started before the environments were set up, or a direct `environment.development` import in production | restart `ng serve`; import `environments/environment` |
| `CORS header 'Access-Control-Allow-Origin' missing`, `401` on `OPTIONS` | the running API predates the CORS setup | restart the API |
| sign-in works, but a reload signs out | the cookie was not stored or sent: `/auth/*` request without `withCredentials`, or CORS without `AllowCredentials` | check the request in DevTools → Network (the `Set-Cookie` response header and the `Cookie` request header) |
| `Opening multiple popups was blocked due to lack of user activation` | follows from a failed button load | fix the error above it |

`Permissions Policy: Skipping unsupported feature name "identity-credentials-get"` and Content-Security-Policy
warnings come from Google's pages in Firefox and are harmless.

## Roadmap

- Deployed on Render together with the API ([deployment.md](deployment.md)). A domain of our own would only change
  the address.
- Duplicates and merging ([duplicates.md](duplicates.md)): merged works as one tile with platform icons, Report
  Duplicate, Confirm Duplicates on tiles, a Conflicts page (in the header while there are conflicts), a Moderation
  page (moderators and admins) and a Users page for roles (admins).
