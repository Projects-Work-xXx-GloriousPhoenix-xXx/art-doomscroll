# Browser extension

Browser extension (WXT, TypeScript, Manifest V3; Chrome, Edge, Opera, Brave, Firefox) for saving works and artists
while browsing.
Supports Pixiv (below), X (see [X](#x)), Danbooru (see [Danbooru](#danbooru)), ArtStation (see
[ArtStation](#artstation)) and DeviantArt (see [DeviantArt](#deviantart)):

- **Panel** on an artwork page (`/artworks/{id}`, `/en/artworks/{id}`): the work and its artist,
  their status in my library, buttons to set or remove both.
  On an artist profile (`/users/{id}` and its tabs): the artist only.
- **Hotkeys** for the same actions.
- **Facade**: Pixiv's own bookmark and Follow buttons (on the artwork and in carousels) also save to my library,
  confirmed by toasts (see [Facade](#facade)).
- **Later buttons** on work thumbnails and artist cards anywhere on Pixiv (recommendations, author's works,
  feeds, profiles): save for later without opening the page.
- **Popup** (toolbar icon): dark like the site, a header with the logo and ⚙ (the extension's
  [settings](#settings)). Signed out: a Google-style "Sign in with
  Google" button. Signed in: the avatar in the header, Liked / Later / Artists counts (`getStats`; whole up to 9999, then
  four significant digits with K / M / B, 12.35K, 1.235M, the exact number in the tooltip; the last
  known counts show at once, `local:statsCache`, and are replaced when the answer comes; if it fails they stay, and
  with none the row goes away; the cache holds one account's counts and is dropped on sign-out), Open library, **Import** (a click slides the platforms out from under it, a stack of cards, and back, Sign out and the footer moving with them, `slide`: From Pixiv, From X, From Danbooru, From ArtStation, From DeviantArt; a new
  platform is one more entry in `IMPORT_SOURCES`) and **Sign out**, a button like Import; the email is only in the avatar's tooltip. The footer, signed
  in or not: a quiet **♥ Support Art Doomscroll** link (the donation jar, `SUPPORT_URL` in `utils/site.ts`, the same as
  the site's; a new tab) and the extension's version, from the manifest.
- **Import from Pixiv**, **X**, **Danbooru**, **ArtStation** and **DeviantArt**: what I saved there (bookmarks, likes,
  follows, favorites) into the library, with a preview first.
- **Site access (Firefox)**: Firefox can leave the extension without access to a site (a site added by an update, or the
  user's choice), and then a page has no panel until the toolbar button is clicked on it. The popup lists such sites
  (`permissions.contains` for the content scripts' `matches`, `utils/site-access.ts`) with **Allow**
  (`permissions.request`).
- **New version**: ↑ on the toolbar icon and a bar at the top of the popup (see [Updates](#updates)).
- **Links to the site**: "Open library" in the popup, "In library ›" next to a saved artist in the panel
  (that artist's works on the site). They open signed in as the extension's account: the background gets a one-time
  handoff code from the API and adds it to the URL (`openSite` message, see [site.md](site.md)).
- **Queue mode**: go through the works saved for later one by one, on Pixiv itself (`N` / `Shift+N` or the arrows
  above the panel). Liking from the panel also bookmarks the work on Pixiv.

```text
┌──────────────────────────────────────────┐
│ [ ‹ ]       3 left in queue ▾     [ › ]  │   queue bar: "2 of 3" when this work is queued, ▾ one category
└──────────────────────────────────────────┘
┌──────────────────────────────────────────┐
│ Night city                       ⧉ ⌨  –  │   ⌨ hover: hotkey list, – minimizes the panel
│ by Artist B                              │
│ [ ⏱ Later ] [ ★ Follow ] [ ✓ Seen ]      │   artist: Queued / Watching / Seen
│ [ ⏱ Later ] [ ♥ Like ] [ ✕ Dislike ]  ⚠  │   work:   Queued / Liked / Disliked
│ ( Frieren × ) ( Backgrounds × ) ( + Add )│   categories, once the work is in my library
└──────────────────────────────────────────┘
                                         ⚠ error (hover for details); at work, the buttons pulse
```

On a profile page the title is the artist's name, the second line `@handle`, and only the artist row is shown:

```text
┌──────────────────────────────────────────┐
│ Artist B                           ⌨  –  │
│ @artist_b                                │
│ [ ⏱ Later ] [ ★ Follow ] [ ✓ Seen ]      │
└──────────────────────────────────────────┘
```

When the artist is in my library, "In library ›" next to their name opens their works on the site
(`/library?artist=<id>`, new tab next to the Pixiv tab).

Both site links go through the background (`openSite` message, `entrypoints/background.ts`): it checks the URL is a
site page (`isSiteUrl`), asks `POST /auth/handoff` for a one-time code (8 s timeout: a sleeping Render server takes
about a minute, and then the site opens without the code and uses its own session), and opens
`<url>#handoff=<code>` with `tabs.create`. Ctrl / middle click on "In library ›" keeps the plain link (no code).

Signed out, the panel still shows the title and artist (they come from Pixiv), but the button rows are replaced
with "Sign in via the extension popup to save works and artists".

## Setup

1. Run the backend with the `http` profile (`http://localhost:5256`).
2. Create `extension/.env` from the template:

   ```powershell
   Copy-Item extension/.env.example extension/.env
   ```

   | Variable | Value |
   |---|---|
   | `WXT_API_URL` | API base URL. Its origin is added to `host_permissions` in `wxt.config.ts` |
   | `WXT_GOOGLE_CLIENT_ID` | Google OAuth client id (see [Authentication](#authentication)); must also be in the backend `Google:ClientIds` |
   | `WXT_SITE_URL` | The site's base URL (`http://localhost:4200` with `ng serve`), for "Open library" and "In library ›" |

   The build fails if any is not set. `WXT_API_URL` includes the `/api` prefix (`http://localhost:5256/api`).

   `npm run build` / `npm run zip` (mode `production`) also read `extension/.env.production` (committed, public
   values only), which points `WXT_API_URL` and `WXT_SITE_URL` at Render; `npm run dev` uses `.env` alone.
   See [deployment.md](deployment.md).
3. Install and run:

   ```powershell
   cd extension
   npm install
   npm run dev:chrome
   ```

   WXT opens a separate Chrome profile with the extension loaded. `npm run dev` is the same (Chrome is WXT's
   default); `npm run dev:firefox` opens Firefox and `npm run dev:opera` opens Opera instead. In VS Code:
   Terminal → Run Task → `chrome`, `firefox` or `opera` (`.vscode/tasks.json`; unlike the `api` and `web` tasks
   they do not start when the folder opens).

   Opera gets the same Chromium build as Chrome (with the same `key`, so the same extension id and Google redirect
   URI). WXT does not find Opera by itself: `webExt.binaries.opera` in `wxt.config.ts` points at the `OPERA_BINARY`
   environment variable or, without it, Opera's default install `%LOCALAPPDATA%\Programs\Opera\opera.exe`.
4. Open the popup (toolbar icon) and sign in with Google (the Google app is in Production, so any account can).

`WXT_*` variables are inlined into the extension bundle and readable by anyone who installs it.
Never put secrets there. The Google client id is public; the client secret is not used and must not be added.

Type check: `npm run compile` (`tsc --noEmit`).

## Releases

Production builds are published as GitHub Releases by `.github/workflows/extension-release.yml`:

1. Bump `"version"` in `extension/package.json` (it becomes the manifest version) and update the lock file:
   `npm install --package-lock-only` in `extension`. Merge to `main`.
2. Tag that commit and push the tag (the tag must be `extension-v` + exactly that version, or the workflow fails):

   ```powershell
   git tag extension-v0.2.0
   ```

   ```powershell
   git push origin extension-v0.2.0
   ```

3. The workflow builds with `npm run zip` and `npm run zip:firefox` (mode `production`: `.env.production`, Render
   API and site), signs the Firefox build at addons.mozilla.org (see [Firefox](#firefox)) and creates the release
   "Extension 0.2.0" with `art-doomscroll-extension-0.2.0-chrome.zip`, `art-doomscroll-extension-0.2.0-firefox.xpi`,
   `updates.json` (Firefox's update manifest, see [Updates](#updates)) and install notes; the rest of the notes is
   generated from the merged PRs.

CI has no `.env` (it is not committed): the workflow copies `.env.example`, and `.env.production` overrides every
value, the Google client id included.

Install from a release: unzip into a folder you keep, `chrome://extensions` → Developer mode → Load unpacked.
Update: unzip the new version over the same folder and press Reload (the extension id stays the same, so the
session and settings survive). In Firefox: open the `.xpi` from the release and confirm; then it updates by itself.

### Updates

- **Firefox updates by itself** (from 0.16.0): the manifest's `update_url` is
  `https://github.com/<repo>/releases/latest/download/updates.json`. The release workflow writes that file after
  signing (`{ addons: { <id>: { updates: [{ version, update_link }] } } }`, the link to this release's `.xpi`) and
  attaches it, so `latest` always serves the newest. Firefox checks about once a day and installs it with the
  session and settings kept. Versions before 0.16.0 have no `update_url`: they update once by hand.
- **The notice** (`utils/update-check.ts`, both browsers; Chrome cannot update an unpacked extension by itself):
  when the background starts, at most every 12 hours, it asks `api.github.com/repos/<repo>/releases/latest`
  (no permission needed: GitHub allows any origin; nothing of the user is sent). A tag `extension-vX.Y.Z` newer than
  the manifest's version shows ↑ on the toolbar icon (blue badge) and a bar at the top of the popup: "Version X is
  out", how to update (Firefox: by itself within a day, or the new `.xpi`; Chrome: unzip over the folder, Reload),
  **Download** (the release page) and × (hidden until the next version, `local:updateDismissed`; the badge goes
  too). The last answer is kept in `local:updateCheck`; offline or GitHub down: tried again at the next start.
  To see it in development, in the background's console:
  `browser.storage.local.set({ updateCheck: { checkedAt: Date.now(), latest: { version: '9.9.9', url: 'https://github.com' } } })`,
  then reload the extension.

### Firefox

Firefox (desktop 140+, Android 142+) installs only add-ons signed by Mozilla. The extension is signed as
**unlisted**: AMO (addons.mozilla.org) checks it automatically and signs it, usually within minutes, but it is not
shown in the AMO catalogue; it is distributed only through the GitHub Release. Listed (a public AMO page with
search and auto-updates) would need a manual review and store listing; it can be added later with the same id.

- **Signing in CI.** The release workflow runs `web-ext sign --channel unlisted` with the repository secrets
  `AMO_JWT_ISSUER` and `AMO_JWT_SECRET` (AMO → Developer Hub → Tools → Manage API Keys). Without them the Firefox
  step is skipped and the release has only the Chrome zip. AMO accepts each version once: if a run fails after
  the upload, bump the version and tag again.
- **Sources.** The bundle is minified, so AMO requires the source code: `npm run zip:firefox` also produces
  `*-sources.zip` (`zip.includeSources` in `wxt.config.ts`: everything not gitignored plus `.env.example` and
  `.env.production`), uploaded with `--upload-source-code`. `extension/README.md` has the build steps for reviewers.
- **Manifest.** `manifestVersion: 3` for both browsers (WXT defaults Firefox to MV2). For Firefox the manifest
  gets `browser_specific_settings.gecko` instead of `key`: the id `{6f4451d6-4c6c-4729-ab6d-60b127da2a7a}` (fixed;
  changing it makes a different add-on at AMO and a different redirect URI) and `data_collection_permissions`,
  which AMO requires. The background runs as an event page (`background.scripts`), not a service worker.
- **Sign-in.** Firefox's `identity.getRedirectURL()` is `https://17631eb83db47090869b35524b8b53a0c2c421dd.extensions.allizom.org/`
  (derived from the gecko id); it must be a redirect URI of the same Google OAuth client. Firefox does not support
  Chrome's `abortOnLoadForNonInteractive` / `timeoutMsForNonInteractive`, so silent re-sign-in uses the defaults.
- **Lint.** `npx web-ext lint --source-dir .output/firefox-mv3` (after `npm run build:firefox`) runs the same
  checks as AMO. `innerHTML` with interpolated values is flagged, so components build those nodes with the DOM API.
- **Dev.** `npm run dev:firefox` opens Firefox with the extension installed temporarily.

## Dev workflow

- Changes to content scripts, background and components are rebuilt and reloaded automatically.
- Changes to `wxt.config.ts` or anything that affects the manifest require restarting `npm run dev:chrome` / `dev:firefox`.
- F5 reloads the page, not the extension. To reload the extension press Alt+R (WXT dev shortcut).
- `chrome-extension://invalid/` in the page console means an orphaned content script left after the extension
  was reloaded. Reload the page; if it persists, restart the dev build.
- Logs:
  - content script, panel, cards: DevTools of the Pixiv page;
  - background: `chrome://extensions` → art-doomscroll → "service worker" link (its Network tab shows API calls);
  - popup: right click inside the popup → Inspect.
- Session in storage: in the service worker console, `await chrome.storage.local.get('session')`.
  `await chrome.storage.local.remove('session')` signs out locally without calling the backend.
  The cached queue is `await chrome.storage.local.get('queueCache')`.
- HTTPS redirection is disabled in Development on the backend: a redirect to `https://localhost:7217` would break
  requests, since only the `WXT_API_URL` origin is in `host_permissions`.
- WXT auto-imports everything exported from `utils/`, so a missing import still works at runtime and may silently
  turn a type into `any`. Keep imports explicit.

## Architecture

```text
Pixiv page                                          Extension
┌─────────────────────────────────────┐  sendMessage  ┌──────────────┐  apiFetch  ┌─────┐
│ content script                      │ ────────────> │ background   │ ─────────> │ API │
│  pixiv/api   (/ajax/illust, /user)  │ <──────────── │ (service     │ <───────── │     │
│  state ─> panel (Shadow DOM)        │    result     │  worker)     │            └─────┘
│  hotkeys, facade ─> actions         │               │  auth        │ launchWebAuthFlow
│  cards ─> quick buttons ─> actions  │               │  tokens in   │ ─────────> Google
└─────────────────────────────────────┘               │  storage     │
                                       sendMessage    │              │
                          popup ────────────────────> │              │
                                                      └──────────────┘
```

| File | Role |
|---|---|
| `entrypoints/pixiv.content.ts` | Pixiv content script: wires everything up, tracks SPA navigation, runs lookup for an artwork or a profile, fills state |
| `entrypoints/background.ts` | Message handlers; the only place that calls the API |
| `entrypoints/popup/` | Popup: sign in, library counts, open library, import, sign out |
| `utils/site.ts` | `siteUrl`, `libraryUrl`, `artistWorksUrl`: links to the site from `WXT_SITE_URL` |
| `utils/auth.ts` | Background only: `signIn`, `signOut`, `getUser`, `apiFetch` (token, refresh, retry) |
| `utils/errors.ts` | `NotSignedInError`, `ApiError`, `isNotSignedIn(e)`; shared by background and content script |
| `utils/pixiv/api.ts` | `getArtworkId(url)`, `fetchWork(id)`, `fetchArtist(userId)`: Pixiv data mapped to `WorkPayload` |
| `utils/pixiv/facade.ts` | `handleFacadeClick`: Pixiv's bookmark / Follow buttons (artwork and carousels) call actions |
| `utils/pixiv/cards.ts` | `observeRecommendations`: injects Later buttons into thumbnails and artist cards |
| `entrypoints/x.content.ts` | X content script: the same wiring as Pixiv's, the panel for a post or a profile (see [X](#x)) |
| `entrypoints/x-bridge.content.ts` | Runs in x.com's page world: reads each post's React props into a `data-ad-post` attribute |
| `utils/x/post.ts` | `toXPost`: X's post object → `WorkPayload` (pure, used by the bridge) |
| `utils/x/api.ts`, `urls.ts` | `readPost`, `waitForPost`, `waitForProfile`; `getStatusId`, `getProfileHandle` |
| `utils/x/cards.ts`, `facade.ts` | Later buttons on posts; X's Like / Bookmark / Follow call actions |
| `utils/hotkeys.ts` | `bindings()`, `handleHotkey`, `describeBinding`, `undoHint()` |
| `utils/settings.ts` | the extension's settings: `loadSettings`, `getSettings`, `watchSettings`, `saveSettings`, `undoMs` (see [Settings](#settings)) |
| `utils/settings-sync.ts` | the settings with the account, run by the background: `syncSettings`, `pushSettings` (see [Settings](#settings)) |
| `entrypoints/options/` | the options page (see [Settings](#settings)) |
| `utils/undo.ts` | one-step undo for the panel: `offerUndo`, `undoLast`, `settleUndo`, `cancelPendingRemoval`, `onUndoChange` |
| `utils/actions.ts` | User actions (see below) |
| `utils/state.ts` | Page state store: `getState`, `setState`, `subscribe`, `isBusy` |
| `utils/library-events.ts` | `emitLibraryChange` / `onLibraryChange`: "this work or artist changed in my library" (with `source`), for cards, the queue and bookmark sync |
| `utils/session.ts` | `isSignedOut`: the session as a page starts, from storage |
| `utils/missing.ts` | The panel on pages the site does not show |
| `utils/site-access.ts` | Sites Firefox keeps the extension off; Allow in the popup |
| `utils/queue.ts` | Queue mode: `loadQueue`, `openQueued`, `queueNeighbour`, `queuePosition`, `watchQueue` |
| `utils/categories.ts` | The open work's categories: `watchCategories`, `changeCategory`, sending the page's tags |
| `utils/icons.ts` | Every icon, drawn as SVG (a typed "♥" or "⏱" differs in every font): `icon(name, size)`; `iconText('♥ Like')` turns the icon characters of a label into icons (not ← and →, which are part of the sentence and stay in its font), `drawIcons(root)` those of a whole template. Tooltips and the toolbar badge (↑) stay text |
| `utils/messaging.ts` | Typed message protocol (`ProtocolMap`) and result types |
| `utils/types.ts` | Types mirroring the API contract: `Platform`, `WorkStatus`, `ArtistStatus` |
| `components/panel/` | Panel UI: renders state, forwards clicks to `toggle*` actions |
| `components/toast/` | `showToast(input)`: notifications in the top right corner (own shadow root, newest at the bottom, up to 3, same key replaces); `utils/toasts.ts`: a work's toast, and `setOpenWorkStatus` / `setOpenArtistStatus` (facade on the open page, with a toast) |
| `components/quick-button/` | `createQuickButton(label, onClick)` → `{ element, markSaved, setStatus }`: small button in its own shadow root, with undo |

Actions:

| Action | Used by | Does |
|---|---|---|
| `setWorkStatus`, `setArtistStatus` | hotkeys, facade | set status on the current page (POST if not saved, PATCH if saved); the artist is `currentArtist(state)`. Offer undo when the source is `extension` |
| `toggleWorkStatus`, `toggleArtistStatus` | panel | like `set*`, but clicking the active status calls `remove*` |
| `removeWork`, `removeArtist` | `toggle*`, undo | state back to `idle` / `none` at once; the DELETE waits for the undo to settle (see [Undo](#undo)). `removeWork(false)` deletes at once (undoing a new save) |
| `queueWork`, `queueArtist` | cards, facade | POST (status optional: cards send none, facade sends one), return the full result; do not touch page state |
| `unqueueWork`, `unqueueArtist` | cards, `remove*` | DELETE by id; take the `externalId` too, for the change event |
| `lookupLibrary` | cards, profile page | batch lookup by external ids, split into chunks of 100, results merged |

Every action that changes the library emits a library change (`{ kind, externalId, status | null }`) once the API
has answered, and before the "still on the same work" check: cards need it even if the user has navigated away.
`remove*` emit `null` at once (the DELETE is pending) and the status again if undone. Failed requests emit nothing.

Key decisions:

- **API calls go through the background.** It has `host_permissions` for the API origin, so the backend needs no CORS.
  The content script only fetches Pixiv's own `/ajax/*` endpoints (same origin as the page).
- **Tokens never leave the background.** Popup and content script only send messages (`signIn`, `getUser`, ...);
  `auth.ts` is imported by the background only, the others import its types.
- **Content scripts know the site, the background and actions do not.** Pixiv code (`utils/pixiv/`) builds
  a `WorkPayload` with its `platform`; messages and actions carry the platform and stay platform-agnostic.
- **One state, one direction.** Content script and actions write state; the panel only renders it.
  Panel, hotkeys and facade are different entry points to the same actions.
- **Work and artist are independent.** `SaveState` and `ArtistState` are separate discriminated unions,
  so both rows can be busy at the same time, each with its own progress and error.
- **Stale responses are dropped.** After every `await` (success or failure) the code checks that the user is still
  on the same page before writing state: the same work for work state (`getArtworkId(location.href)`,
  `getState().work?.externalId`), the same artist for artist state (`currentArtist(getState())`), the same profile
  while loading it (`getUserId(location.href)`). Artist actions compare the artist, not the work, so a response
  still applies after moving to another work by the same artist.
- **Shadow DOM everywhere we inject UI.** The panel uses `createShadowRootUi` (`cssInjectionMode: 'ui'`);
  quick buttons attach their own shadow root and load styles with `?inline`, because CSS imported normally
  is bundled into the panel's shadow root only.

### State

```ts
PageState   = { work, profile, save, artist, signedOut, queue }
SaveState   = checking | idle | saving { status } | saved { workId, status }   | removing | error { message }
ArtistState = checking | none | saving { status } | saved { artistId, status } | removing | error { message }
QueueState  = idle | loading | ready { items, done, total } | error
```

- `queue` is described in [Queue mode](#queue-mode).

- `work` is set on an artwork page, `profile` (`{ platform, artist }`) on a profile page; never both.
  `currentArtist(state)` returns the page's artist from either; the panel, artist actions, cards and the facade
  use it instead of `work.artist`.
- `idle` / `none` mean "not in my library".
- `saving` carries the target status so its button is highlighted immediately (optimistic highlight);
  on error the highlight is dropped.
- `isBusy` (`checking`, `saving`, `removing`) disables the row; the whole row pulses while checking, the pressed
  button while saving.
- `missing`: the site does not show the open work or artist ([Missing pages](#missing-pages)). Any patch with a `work`
  or a `profile` clears it unless it sets it.
- `signedOut` (page-wide): read from `local:session` on start (`isSignedOut`, `utils/session.ts`; not asked of the
  background, which in Firefox may still be starting), then kept in sync with the session
  (`storage.watch`); also set when a request fails with `NotSignedInError` and cleared when `lookupWork` succeeds.
  If the read fails it stays `false` (optimistic): the first request corrects it. While set:
  - the panel shows the sign-in hint instead of the buttons, and `set*` actions return early (hotkeys do nothing);
  - cards have no Later buttons;
  - the facade ignores clicks.

### Artist data

`fetchWork` takes the artist from `fetchArtist` (`/ajax/user/{id}?full=0`): `name`, `pixivId` (handle) and
`imageBig` (170px avatar). `/ajax/illust` has no reliable avatar field. If `/ajax/user` fails, the artist is built
from the illust fields without an avatar, so saving still works.

## Page lifecycle

1. `main` reads the session and sets `signedOut`, then creates the panel, starts card observation,
   registers hotkeys and the facade, and calls `handleChangeLocation(location.href)`;
   `wxt:locationchange` calls it again on SPA navigation.
2. Profile URL: see [Profile page](#profile-page) below.
3. Neither artwork nor profile (home, search, tags): `work: null`, `profile: null`; only the queue bar is left, if there is
   a queue ([Queue mode](#queue-mode)).
4. `fetchWork(id)`; on failure see [Missing pages](#missing-pages).
5. Signed out: `work` set, `save` / `artist` to `idle` / `none`, no API request; the panel shows the hint.
6. Otherwise `work` set, `save` and `artist` set to `checking` (buttons disabled, pulsing), then
   `lookupWork` → `GET /works/lookup?platform=&externalId=&artistExternalId=`:
   - `save`: `saved` if the work is in my library, otherwise `idle`;
   - `artist`: `saved` if the artist is in my library, otherwise `none`.
   - On `NotSignedInError`: `signedOut: true`, the panel shows the sign-in hint.
   - On any other failure both fall back to `idle` / `none`, so saving is still possible.
   - On success: `signedOut: false`.
7. Signing in or out in the popup changes `local:session`; the content script watches it (`storage.watch`) and
   reacts only when the session appears or disappears, not on token refresh: sign in sets `signedOut: false`
   (on any page, not only artworks) and reruns `handleChangeLocation`, sign out sets `signedOut: true`.
   An expired session is covered too: a failed refresh removes it from storage. No page reload needed.

### Profile page

`getUserId(url)` matches `/users/{id}` and `/en/users/{id}` with any tab (`/artworks`, `/bookmarks/...`):
every tab is the same artist. `handleProfile(userId)`:

1. `fetchArtist(userId)`; on failure see [Missing pages](#missing-pages).
2. `profile` set, `work: null`, `save: idle`. Signed out: `artist: none`, no API request.
3. Otherwise `artist: checking`, then `lookupLibrary('Pixiv', [], [userId])` (`POST /library/lookup`):
   `saved` if found, otherwise `none`; `NotSignedInError` sets `signedOut: true`.

No dedicated `GET /artists/lookup`: the batch endpoint already answers for one artist.
Work hotkeys (`Q`, `L`, `D`) do nothing on a profile (no work); artist hotkeys work. The profile owner's Follow
on Pixiv goes through the facade into `setArtistStatus`, so the panel updates; cards put no Later button next to it.

### Missing pages

A work page the site does not show (deleted, private, "Page not found", or a request that failed) keeps the panel, so
the queue can go on (`utils/missing.ts`, `missing: true` in the state):

- `showMissingWork` (every platform; on X after the 10 s wait for the post) looks the id up in my library
  (`lookupLibrary`) and takes the title and the artist's name from `findWork`. In my library: its status, and the
  buttons change or remove it. Not there: no buttons, since there is nothing to save (`set*Status` refuse it too).
- `showMissingArtist` (Pixiv profiles) does the same with the artist's row. On the other platforms an address that is
  not a user's is usually a page of the site's own, so it still shows no panel.
- No Report duplicate and no look-alikes there.

### Place on the page

On Pixiv the panel stands 88px from the right edge, beside the site's "back to top" arrow, 16px elsewhere and on windows
narrower than 600px (`beside-arrow` in `panel.css`).

### Minimized panel

**–** in the panel's corner leaves a small button in its place (`local:panelMinimized`: this browser, every site and
tab, until clicked). The hotkeys keep working, and the undo bar still shows. The queue bar shown alone has its own **–**.

A page may redraw its whole `body` while it starts (DeviantArt does) and take the panel away with it: the panel checks twice a
second that it is still in the page and puts itself back.

### Panel buttons

| State | Click on status X |
|---|---|
| `idle` / `none` / `error` | `POST /works` or `POST /artists` with status X |
| `saved`, status ≠ X | `PATCH /works/{workId}/status` or `PATCH /artists/{artistId}/status` |
| `saved`, status = X | `DELETE /works/{workId}` or `DELETE /artists/{artistId}` (tooltip "Click again to remove") |
| busy | buttons disabled |

After an error the id is lost, so the next click sends `POST`. That still works: the backend applies an explicit
status to an existing library entry.

Removing an artist deletes the whole `UserArtist`, including its note (once the undo has expired).

### Report duplicate

The **⧉** button next to ⌨ (an open work, signed in) opens a box under the buttons ([duplicates.md](duplicates.md),
step 1; `utils/merge.ts`): a field for the link of the other copy and **Find**.

- **Find** sends `findWork` (`GET /works/find`): 400 → "Not a link to a Pixiv artwork, an X post, a Danbooru post, an ArtStation project or a DeviantArt deviation", 404 → "not in
  your library, save it there first". This work itself, or a copy already merged with it, is refused. Found: its
  title, platform and status (a thumbnail only from the same platform: a page may not load the other platform's
  images) and **Merge**.
- **Merge:** an unsaved open work is saved first with the other copy's status (so there is no conflict), then
  `mergeWorks` (`POST /me/merges/works`; the server picks the main by the publish date). A toast "⧉ Merged" says
  with which copy and whether the statuses now differ (then: Conflicts on the site).
- **Undo** (the undo bar, `Ctrl+Z`): `undoMerge` (`DELETE /me/merges/{id}`); a work saved only for the merge is
  removed again.
- **Merged with:** for a saved open work the box first asks `findWork` with the work's own link and lists its other
  copies (platform, status) with **Split off** (`splitWork`, `POST /works/{id}/split`); a toast "⧉ Split off" and
  Undo (`undoMerge`) as for a merge.
- The box closes on ⧉, Escape, a merge or a split, or when the panel moves to another work.
- Keys typed into the field stop there (`stopPropagation` on key events): X's own shortcuts (L likes) must not see
  them. The panel's hotkeys check the real target (`composedPath()[0]`), since outside the shadow root the event's
  target is the host.

### Confirm Duplicates

Under the buttons, for an open work while signed in ([duplicates.md](duplicates.md), step 3; `utils/look-alikes.ts`):
"Looks like N works in your library", one row each with a thumbnail (same platform only), the title (a link), platform,
status and why ("Same picture" / "Similar picture"), **Same** and **Not same**. Nothing is shown when there are none.

- Asked once per opened work: `lookAlikes` (`GET /works/look-alikes?url=&thumbnailUrl=`). The open work need not be
  saved; the server uses its catalog hash or hashes the thumbnail. Errors show nothing (optional help).
- **Same:** as Merge in Report duplicate (`mergeWithOpen`): an unsaved open work is saved with the other's status,
  then merged; the "⧉ Merged" toast and Undo are the same. The row goes away.
- **Not same:** `lookAlikeNotSame` (`POST /works/look-alikes/not-same`): a no vote on the pair, not suggested again in
  the panel or in Possible duplicates. If the open work is in no library yet (404), the row is only hidden.
- A merge through ⧉ asks again, so a copy merged there leaves the list.

## Undo

One step of undo for the panel's buttons and hotkeys (`utils/undo.ts`): after a change the undo bar above the panel
shows it for 8 seconds, or the time set in the [settings](#settings) (5, 8, 15 or 30; `undoMs()`) ("Work: ⏱ Later → ♥ Like", "Work saved as ♥ Like", "Artist removed (★ Follow)") with
**Undo** and a line that runs down; `Ctrl+Z` (`Cmd+Z`) does the same while the bar is shown, otherwise the key is
left to the page.

| Change | Undo |
|---|---|
| status A → B | `PATCH` back to A |
| merge (Report duplicate, Same in Confirm Duplicates) | `DELETE /me/merges/{id}`; a work saved for the merge is removed at once |
| split (Split off) | `DELETE /me/merges/{id}` |
| new entry (`isNew`) | `DELETE` at once |
| removal | the pending `DELETE` is dropped: same id, dates and note; the state shows it saved again |

- **Removal is delayed, not reverted:** the panel shows the entry removed at once and the `DELETE` is sent when the
  undo expires, when another change offers a new undo, or when the panel moves to another work or artist. If the
  tab is closed first, nothing is removed. A failed `DELETE` shows the row error if that work is still shown.
- A new change on the same work or artist while its removal is pending cancels the removal and changes the
  existing entry (`PATCH`), instead of a `POST` followed by the late `DELETE`.
- Undo does nothing if the status was changed meanwhile by something else (a card, another tab).
- Not recorded for Pixiv's own buttons (facade, source `site`): undoing would not undo the bookmark or follow on
  Pixiv. A `POST` that found the entry already saved (`isNew: false`, no id known) records none either.
- Signing out drops the undo without sending a pending `DELETE`.
- Card buttons keep their own undo (below).

## Hotkeys

The defaults; each of these eight keys can be changed in the [settings](#settings):

| | Queue | Like / Follow | Dislike / Seen |
|---|---|---|---|
| Work | `Q` | `L` | `D` |
| Artist | `Shift+Q` | `Shift+F` | `Shift+S` |

`N` / `Shift+N`: next / previous work in the queue (see [Queue mode](#queue-mode)). They work on any Pixiv page,
not only where the panel is shown. `Shift+→` / `Shift+←` do the same on any page (so `Shift+→` starts the queue too).

`→` / `←` do the same, but only while the open work is from the queue (`isQueuedWorkOpen`: open or already
decided on this page). Elsewhere they stay Pixiv's: on an artwork page Pixiv uses them to move between the
artist's works. On a queued work Pixiv's arrows are taken over, including page switching in its full-screen viewer.

- Defined as data: each settable action (`ACTIONS`) gets its key from the settings, the arrows (`FIXED`) are fixed;
  `bindings()` puts them together and the panel's ⌨ popup is generated from it (again when the settings change).
- Off on the platforms ticked in the settings (`hotkeysOff`): there every key is the site's, except `Ctrl+Z`.
- Matched by `event.code` (physical key), so they work in any keyboard layout.
- Ignored with Ctrl / Alt / Meta (browser shortcuts), on key repeat, and while typing in inputs. The exception is
  `Ctrl+Z` / `Cmd+Z`, taken only while an undo is offered (see [Undo](#undo)).
- Listened to in the capture phase on `window`, and our keys call `stopPropagation`: Pixiv has shortcuts of its own
  (`L` sends `POST /ajax/illusts/like`), and without this both would fire. Other keys still reach Pixiv.
- On X (`handleHotkey(e, 'X', { yieldToPage: true })`) a key is ours only when it has something to act on: a work
  key with a work open, an artist key with an artist, `N` / `Shift+N` on a queued work. Otherwise it goes to X,
  whose shortcuts use the same letters (`L` like, `N` new post). `Shift+←` / `Shift+→` are always ours.
- Hotkeys only set statuses, they never remove: pressing a key twice is harmless. A status change by hotkey can be
  undone.

## Queue mode

Triage happens on Pixiv itself, not on the site: only a page on pixiv.net can bookmark a work (Pixiv's session and
CSRF token), and the artwork page shows every image at full size.

- **The queue** is my `Queued` works on this platform, oldest first (or newest first, in the [settings](#settings)):
  `GET /works?status=Queued&sort=Oldest&pageSize=100` (`sort` from `queueOrder`).
  It is loaded into `state.queue` by `loadQueue`: on start, after sign-in, on SPA navigation, and when the page is
  restored from the back-forward cache (`pageshow` with `persisted`: browser Back can bring the page back with
  the state it had when it was left, so a work liked since would still look queued). On `pagehide` the queue is
  set to `loading` while the page is still live, so the restored page is painted without clickable arrows until
  the cache and the fresh list arrive. Overlapping loads are
  ordered by a counter: only the latest response is applied.
- **Cache.** Every queue step is a full page load, so the last known queue is kept in `local:queueCache`
  (per platform: open items and total). A new page shows it at once and replaces it when the request returns;
  "Loading queue…" appears only when there is no cache. Local updates write the cache too, without decided works,
  so the next page does not show them as queued. The background removes the cache on any sign-out (it belongs to
  the previous account).
- **Next / previous** (`queueNeighbour`) is computed, not stored: find the current work in the list and take the next
  open one, wrapping around. Not on a queued work (decided already, or another page): next is the first, previous
  the last. `openQueued` then does a full navigation (`location.assign`), so the content script starts fresh.
- **Local updates** (`watchQueue`, from library change events): a queued work that gets another status or is
  removed is added to `done` and `total` drops; it keeps its place in `items`, so "next" after liking a work is
  still the one after it. Re-queuing a done work undoes that; a newly queued work not in the list reloads the queue.
- **Queue bar** above the panel: "N left in queue", or "2 of 5" when the current work is queued, "Queue is empty",
  "Loading queue…", "Queue didn’t load" with **Retry** on error; the arrows are shown only for a loaded, non-empty queue. Hidden while signed out. An arrow is disabled
  when `queueNeighbour` has nowhere to go.
- **On pages without a work or an artist** (home, search, tags) the bar shows alone (`queue-only`): while something is queued,
  or when the queue didn’t load. An empty or loading queue shows nothing there. Not in X's messages, where the corner is
  the Send button's (`hideQueueBar` of `createPanel`).
- **Errors:** a failed request is repeated after 2, 5, 10 and 20 s (the server may be starting). Then the cached queue
  stays if there is one; without it the bar says "Queue didn’t load".
- Only the first 100 queued works are loaded; `total` still counts all of them.
- **One category** (`queueFilter` in the state, `setQueueFilter`): the bar's text opens a menu above it with Everything, my own
  categories, characters, series and No category, each with its number of queued works on this platform (`listCategories`,
  asked on every opening); a search field from 10 categories on. The queue is then loaded with `categoryId` or
  `uncategorized`, the bar says "Frieren 2 of 5", and the arrows and `N` stay in that part.
  - The choice is kept per platform in `local:queueFilter`, in this browser, and removed with the cache on sign-out. The cache
    remembers the filter it was loaded with and is not used for another one.
  - With nothing left in it the bar stays ("Frieren nothing left"), also on pages without a work: the way back to Everything.
  - Taking the chosen category off the open work moves it out of this queue as deciding it would (`applyCategories`).

### Categories

The open work's categories ([categories.md](categories.md)) under its buttons, only for a work in my library
(`components/panel/categories.ts`, `utils/categories.ts`):

- **×** takes one off. **+ Add** opens a field: empty, it offers my own categories; typing asks `suggestCategories` and adds
  "Create “…”" for a new one. Enter adds what is typed (an existing category of that name, or a new one of my own), ↑ / ↓ move,
  Esc or a click elsewhere closes. More than 6 are behind "+N".
- They come with `lookupWork`; after a save `watchCategories` looks them up.
- **Tags:** every `WorkPayload` carries the page's tags (`tags`), so a save and an import send them. If the lookup says
  `needsTags`, the page's are sent for a work already saved: `saveWork` without a status, which changes nothing else. The
  server may need a few seconds for tags it has not seen, so with none found yet the lookup is repeated after 3 and 7 s.

### Bookmark sync

`Liked` set from our UI (panel, `L`) also bookmarks the work on Pixiv (unless turned off: Linked buttons in the
[Settings](#settings)): `syncBookmarks` listens to library changes
and clicks `BOOKMARK_SELECTOR` when the change is for the open work and its `source` is `'extension'`.

- Changes that come from Pixiv itself (the facade) carry `source: 'site'` and are never clicked back: right after
  the user's own click Pixiv may not have swapped the button yet, and a second click would open the bookmark editor.
- Our programmatic click reaches our own facade, which calls `setWorkStatus('Liked', 'site')`; the state is still
  `saving` at that moment (the change is emitted before `setState`), so `isBusy` makes it a no-op.
- `Disliked` and removing `Liked` do not touch the Pixiv bookmark (no dislike on Pixiv; removal needs the bookmark
  editor). Pixiv may add its own Like on bookmarking; that is Pixiv's behavior.

## Facade

Capture-phase click listener on `document`; Pixiv's own action still happens (no `preventDefault`). On every site it can be
turned off, likes and follows apart: Linked buttons in the [Settings](#settings).

| Pixiv control | Selector | Our action |
|---|---|---|
| Bookmark on the artwork | `button.gtm-main-bookmark` (exists only while not bookmarked) | work `Liked` |
| Bookmark on a carousel card | `[data-ga4-label="bookmark_button"] button` | `Liked` if not bookmarked yet, `Disliked` if the bookmark is being removed |
| Follow of any user | `button[data-click-label="follow"]`, user id from `data-gtm-user-id` | `Watching` if `data-variant="Primary"`, otherwise `Seen` |

- **Current work and the page's artist** (`currentArtist`: the work's author or the profile owner) go through
  `setWorkStatus` / `setArtistStatus`, so the panel updates.
  Others are saved with `queueWork` / `queueArtist` and an explicit status, without touching page state.
- **Card work id**: the nearest `a[href*="/artworks/"]` found by walking up at most 4 levels from the bookmark
  button (further up would reach the carousel container and pick another card's link).
- **Card bookmark state**: the same button is used for both states, so it is read from the SVG's computed color
  (`rgb(255, 64, 96)` = bookmarked). The listener runs in the capture phase, before Pixiv, so it sees the state
  before the click.
- Requests are fire-and-forget; failures are logged to the page console as `[art-doomscroll] facade: ...`.
- **Toasts**: every action taken with the site's own buttons is confirmed with a toast in the top right corner:
  "♥ Liked", "⏱ Queued", "★ Now following" with the thumbnail or avatar, the title and the artist, in the panel's
  status colors ("♥ Liked · already in library" when nothing changed, "⚠ Not saved" on failure). On the open work or
  artist too; on Pixiv only when its status changed (the panel's own Like clicks Pixiv's bookmark and must not toast),
  on X always (liking again after an unlike, which kept the library, says "· already in library"). On X, an unlike moves a Liked work back to Later ("⏱ Queued"); an unlike of a work that is not Liked, removing a
  bookmark and a confirmed unfollow change nothing and show a grey "↺ Unliked on X" toast with "library unchanged".
- **Toast stack**: newest at the bottom, at most 3; a fourth pushes the oldest (top) out at once. A toast about the
  same work or artist replaces the earlier one (like, unlike, like leaves one toast). 3.5 s each; hovering keeps one,
  a click closes it.
- Signed out, the facade does nothing; Pixiv's bookmark and Follow still work.

## Cards (Later buttons)

`observeRecommendations` scans the page on start and on every DOM change (`MutationObserver`, throttled to one pass
per animation frame, disconnected on `ctx.onInvalidated`). It watches added nodes and changes of `href` /
`data-gtm-user-id`. Processed cards are marked with `data-ad-done="<externalId>"`, injected buttons with `data-ad-quick`.

**Pixiv reuses DOM on SPA navigation.** React keeps the same card and author row and only swaps `href` or
`data-gtm-user-id`. So the marker stores the id the button was made for: same id, skip; different id, `unbind`
(remove our button, clear the marker) and inject a new one. Without this a reused row keeps the previous
author's button and status.

Signed out, `scan` does nothing. A subscription reacts only to `signedOut` changes:

- sign out removes every `[data-ad-quick]` button and clears `data-ad-done`;
- sign in calls `scan`, which injects the buttons again and runs `lookupLibrary` for the new user.

Buttons are removed rather than hidden, so no stale status or undo from the previous session survives.

| Target | Found by | Button | Click |
|---|---|---|---|
| Work thumbnail | `a[href*="/artworks/"]` containing `img` or `figure` (lazy placeholder), at least 64px wide | top-left corner of the link's parent | `queueWork(await fetchWork(id))` |
| Artist card | `button[data-click-label="follow"]`, except the page's artist (work author or profile owner) | right after the Follow button | `queueArtist('Pixiv', await fetchArtist(id))` |

- **Small links are skipped** (event icons such as the "Fall leaves effect" badge link to an artwork with an image
  inside). Width 0 means not laid out yet, so such links are not skipped and get no marker until checked again.
- **The page's artist gets no button** (`currentArtist`: the current work's author or the profile owner): the panel's
  artist row owns it. `currentArtistId` comes from state,
  which is set after `fetchWork`, so a scan right after navigation can still inject one. A state subscription removes
  the current author's buttons (`unbindArtist`) whenever the current work changes; the button may flash briefly.

- **Later sends no status.** A new entry gets the default `Queued`; an existing one keeps its status, and the button
  shows it (`✓ Liked`) and becomes disabled. Later never downgrades.
- **Undo** is offered only when this click created the entry (`isNew`): clicking `✓ Queued` deletes it.
- **Current work's card** stays in sync with the panel: Later updates the panel, and undo is refused
  if the status was changed in the panel since (see also [Sync](#sync-with-the-rest-of-the-page)).
- Card data is fetched on click, not on injection, to avoid a request per visible card.

### Saved status on appearance

Each observer pass (`scan`) collects the ids of newly injected cards into `Map<externalId, QuickButton[]>`
(one id can appear in several carousels) and sends a single `lookupLibrary` for all of them.
Found entries get `markSaved(status)`: `✓ Liked`, disabled, no undo, the same as a click that returned `isNew: false`.

- Already processed cards (`data-ad-done`) are not looked up again, so scrolling sends requests only for new cards.
- `markSaved` does nothing if the button is busy or has a pending undo: a click made before the lookup returned wins.
- If the lookup fails, buttons stay `⏱ Later`; a click still shows the real status, since Later never downgrades.
  The error is logged as `[art-doomscroll] cards: lookup failed`.

### Sync with the rest of the page

Cards keep a registry `Map<externalId, Set<QuickButton>>` for works and for artists (one id can be in several
carousels) and subscribe to library changes. A change calls `setStatus` on every button of that id:
`✓ Liked` and disabled, or back to `⏱ Later` when `status` is `null` (removed).

| Change made in | Updates |
|---|---|
| Panel, hotkeys (status, removal) | every card of that work or artist |
| Later on one card | other cards of the same work or artist |
| Undo on a card | other cards back to `⏱ Later`; the panel too, if it is the current work |
| Facade (bookmark, Follow) | cards of that work or artist |

- `setStatus` is authoritative (a fresh fact), `markSaved` is cautious (a lookup that may be older than a click).
- `setStatus` drops a pending undo: once the status was changed elsewhere, undo would delete an entry the user
  has deliberately changed.
- It skips a button whose own click is in flight (`busy`): that click emits the same change before it finishes,
  and its handler then sets the right result, including undo.
- Buttons removed by Pixiv (`isConnected` false) are pruned from the registry on the next change for their id.
  `removeAllButtons` clears the registry.
- Cards to panel works as before: Later on the current work's card updates the panel state.

## Authentication

Google sign-in, then the backend's own JWT pair. Backend side: see the Authentication section of [api.md](api.md).

### Google setup

- **Fixed extension id.** Google only redirects to pre-registered URIs, and the redirect URI contains the extension id.
  An unpacked extension's id depends on its folder path (it differs between `chrome-mv3-dev` and `chrome-mv3`),
  so `wxt.config.ts` sets the manifest `key` (a public RSA key); the id is derived from it and is the same everywhere.
  The private key is not needed and must not be committed.
- **OAuth client** of type *Web application* in Google Auth Platform, redirect URI `https://<extension-id>.chromiumapp.org/`
  (with the trailing slash; it must equal `browser.identity.getRedirectURL()`). Firefox has its own redirect URI
  on the same client, see [Firefox](#firefox). The *Chrome Extension* client type
  does not fit: it works with `getAuthToken`, which returns a Google access token, while the backend needs an ID token.
- Manifest permissions: `identity` (`launchWebAuthFlow`, `getRedirectURL`) and `storage` (tokens).

### Sign in

1. The popup sends `signIn`; the background runs `browser.identity.launchWebAuthFlow` with
   `response_type=id_token`, `scope=openid email profile`, a random `nonce` and `prompt=select_account`.
2. Google redirects to `https://<id>.chromiumapp.org/#id_token=...`; Chrome hands that URL back.
3. The background decodes the ID token payload (no signature check: the backend does that) and checks `nonce`.
4. `POST /auth/google { idToken, createAccount }` returns the token pair (`createAccount` is true for the button,
   false for the silent sign-in, which therefore never recreates an account deleted on the site); it is stored with the user's name, email and picture
   (taken from the ID token) as `local:session`.

The popup closes as soon as the Google window takes focus, so its `await` never resolves; the background finishes
sign-in anyway. Progress is kept in `session:signInProgress` (`google` → `server`, removed on success), and the
popup renders from storage (`getAuthState` / `watchAuthState` in `utils/auth.ts`), so a popup opened mid-sign-in
shows "Signing in…" and switches to the account when the session appears. In the `server` step, after 3 s it says
the server is starting, with the elapsed time: Render's free plan stops the API after 15 idle minutes and the next
request waits about a minute. `POST /auth/google` is retried every 3 s on a network error or 502/503/504 for up
to 2 minutes, and an extension API call every 20 s keeps Chrome's service worker alive meanwhile. If a button
sign-in fails at the server step, the progress becomes `failed` with a message the popup shows until the next
attempt; a cancelled Google window clears it without a message. A progress older than 5 minutes is ignored
(the background was stopped mid-sign-in).

### Requests and refresh

`apiFetch(path, init)` adds `Authorization: Bearer <accessToken>` and:

- refreshes first if the access token expires in under 30 seconds;
- on `401` refreshes once and retries once;
- throws `NotSignedInError` if there is no session or refresh fails, `ApiError(status, body)` on other non-2xx.

Refresh rules (the backend revokes all sessions when a refresh token is reused):

- **One refresh at a time.** `refresh()` keeps the in-flight promise; parallel callers share it.
- It reads the refresh token from storage when it runs, so a request that hit `401` after someone else refreshed
  sends the new token, not the old one.
- The session is removed only on `401` from `/auth/refresh`. Network errors and `5xx` keep it, so a backend restart
  does not sign the user out.
- A `401` with `reason: "signedOutRemotely"` (the session was ended on the site, Settings → Sessions) or
  `"accountDeleted"` (the account was deleted there) also turns silent sign-in off, as Sign out in the popup does:
  otherwise the extension would sign straight back in.
- Signing in to an account scheduled for deletion (`403`, `reason: "deletionScheduled"`) fails with "This account is
  scheduled for deletion on <date>. Sign in on the site to restore it." in the popup: restoring is only on the site.

### Sign out

`signOut` removes the session locally first, then calls `POST /auth/logout` without waiting for the result:
sign-out works offline, and the refresh token expires on its own if the call fails.

### Errors across contexts

`@webext-core/messaging` serializes errors to `{ name, message, stack, ...own fields }` and rebuilds a plain `Error`,
so `instanceof NotSignedInError` is always `false` outside the background. Check `isNotSignedIn(e)`, which
compares `name`. `errors.ts` is a separate file so the content script can use it without bundling `auth.ts`.

## Import from Pixiv

`components/pixiv-import/` (dialog), `utils/pixiv/bookmarks.ts` (reading Pixiv, building the file). The dialog's
frame, elements and styles are shared with Import from X: `components/import-dialog/` (`mountImportDialog`, `p`,
`button`, `checkbox`, `progress`; `isImportOpen()` turns the panel's hotkeys off while either dialog is open).

- **Opened by** the fragment `#art-doomscroll-import` on any pixiv.net page: the popup's Import → **From Pixiv**
  opens `https://www.pixiv.net/#art-doomscroll-import` in a new tab, the site's Settings links to it. The content
  script checks the fragment on start and on `hashchange`, removes it from the address bar and opens the dialog
  (one at a time). Signed out of the extension: "Sign in via the extension popup first".
- **Steps:** totals (`limit=1` requests) → choose public bookmarks / private bookmarks / followed artists (with
  their counts; empty ones disabled) → read them page by page with a progress bar → dry run → preview ("N new,
  M already in your library", deleted works skipped) → **Import** → "Added …", **Open library** (handoff, as in
  the panel). Cancel or Escape aborts the reading (an `AbortController`); not while the import request runs.
- **Reading Pixiv** runs in the content script: the ajax endpoints answer only with the Pixiv session (same-origin
  cookies). My Pixiv user id comes from the `x-userid` response header of `/ajax/user/extra`. Pages of 100, 300 ms
  apart; network errors, `429` and `5xx` are retried 3 times with a growing pause. Offsets step by 100 even when
  Pixiv returns fewer (blocked or deleted users), and entries are de-duplicated by id. See
  [pixiv-dependencies.md](pixiv-dependencies.md) for the fields.
- **The file** is the export format (`buildImportFile`): bookmarks → works `Liked`, followed artists → `Watching`,
  each with its artist profile (id, handle = `pixivId`, name, avatar). Deleted or hidden works (no `userId`,
  `isMasked`) are skipped and counted. Pixiv's lists have no dates: `addedAt` goes down from now by a millisecond
  per entry in list order (bookmarks sorted by bookmark id, newest first, across public and private), so the
  Library keeps Pixiv's order. Thumbnails: the list's square 250px crop is turned into the 540px `master1200`
  image the extension saves elsewhere (`/c/250x250_80_a2/` → `/c/540x540_70/`, `_square1200` → `_master1200`).
- **The API does the merge** (`POST /me/import`, see [api.md](api.md)): what is already in the library keeps its
  status (a Disliked work that is also bookmarked stays Disliked); one transaction. 7 200 works take a few seconds.
- The panel's hotkeys are off while the dialog is open (`isImportOpen`). After the import the queue reloads.

## Import from X

`components/x-import/` (dialog), `utils/x/import.ts` (reading X, building the file). Same steps as Import from
Pixiv: choose → read → dry run → preview → **Import** → **Open library**.

- **Opened by** `#art-doomscroll-import` on any x.com page: the popup's Import → **From X** opens
  `https://x.com/i/history/likes#art-doomscroll-import`, the site's Settings links to it. Signed out of X (no
  account in the page): "Sign in to X first".
- **Choose:** Likes (with the profile's likes count) → ♥ Liked, Bookmarks (X shows no count) → ⏱ Later, or ♥ Liked if
  also liked, Followed accounts (with the count) → ★ Follow. My account (id, handle, counts) is written on `<html>`
  as `data-ad-me` by the bridge, from X's store.
- **Reading:** X has no API the extension can use, so each list is scrolled through in the tab
  (`scrollThrough`): a step of 80 % of the window every 350 ms, reading what rendered after each step (X renders
  only the rows near the screen). Posts come from the bridge's `data-ad-post`, accounts from their rows
  (`artistFromBox`, the user id from the Follow button's test id). The end: at the bottom, nothing new and no spinner
  for 8 s. X's **Retry** (too many requests) is pressed up to 5 times, waiting 5, 10, … s. Posts without media are
  counted and skipped. Roughly 5 posts a second.
- **Pages:** likes are on `/i/history/likes`, bookmarks on `/i/history`, follows on `/<handle>/following`. Between
  lists the tab goes to the next page (`location.assign`); what was read so far and the lists left wait in
  `sessionStorage` (`art-doomscroll-x-import`, this tab only), and the content script reopens the dialog after the
  page loads and continues. Cancel, Escape, an error or the end clear it.
- **The file:** the export format (`buildXImportFile`), with `publishedAt` (the post's date). X's lists have no like
  or bookmark dates: `addedAt` goes down from now in list order, likes first. The API merges as for Pixiv.
- While the dialog is open its keys stay in it (X's own shortcuts are off) and the panel's hotkeys are off.

## Import from Danbooru

`components/danbooru-import/` (dialog), `utils/danbooru/favorites.ts` (reading Danbooru, building the file). Same
steps and dialog as Import from Pixiv.

- **Opened by** `#art-doomscroll-import` on any Danbooru page: the popup's Import → **From Danbooru** opens
  `https://danbooru.donmai.us/posts#art-doomscroll-import`, the site's Settings links to it.
- **Account:** `/profile.json` with the page's session (name, `favorite_count`). Signed out, Danbooru answers with
  its login page instead of JSON: "Sign in to Danbooru first".
- **Reading:** `/posts.json?tags=ordfav:<name>&limit=200&page=N`, newest favorite first, a page every 300 ms
  (Danbooru allows about 10 reads a second; 429 and 5xx are retried). Each post as on its page (`postToWork`);
  posts without a thumbnail (deleted, hidden) are skipped and counted.
- **The file:** favorites → ♥ Liked works, with `publishedAt`; no artists (Danbooru has no follows: an artist comes
  with its works). `addedAt` goes down from now in list order.

## Import from ArtStation

`components/artstation-import/` (dialog), `utils/artstation/import.ts` (reading ArtStation, building the file). Same
steps and dialog as Import from Danbooru, with two lists.

- **Opened by** `#art-doomscroll-import` on any ArtStation page: the popup's Import → **From ArtStation** opens
  `https://www.artstation.com/?sort_by=community&dimension=all#art-doomscroll-import` (ArtStation redirects a bare
  `/` to that query and drops the fragment on the way), the site's Settings links to it. ArtStation's app may still
  rewrite the address while it starts, before the main content script looks: `entrypoints/import-flag.content.ts` (ArtStation and
  DeviantArt) runs at `document_start`, sees the fragment and leaves a note in the tab's `sessionStorage`
  (`art-doomscroll-import`); the main script opens the dialog from the fragment or the note.
- **Account:** `/api/v2/auth/user_data.json` with the page's session, what ArtStation's own app asks; its user's
  `username` (looked for at the top and in `user` / `current_user`). Signed out it has no user: "Sign in to
  ArtStation first" (the console lists its keys, not its values: it holds a CSRF token). The counts are the
  `total_count` of the first page of each list.
- **Reading:** `/users/<name>/likes.json?page=N` (50 a page) and `/users/<name>/following.json?page=N` (20 a page),
  newest first, a page every 300 ms; 429 and 5xx are retried. Likes have a square cover only (`small_square_url`),
  which becomes the thumbnail.
- **The file:** likes → ♥ Liked works, followed users → Watching artists (`buildArtStationImportFile`), with
  `publishedAt`. `addedAt` goes down from now in list order.

## Import from DeviantArt

`components/deviantart-import/` (dialog), `utils/deviantart/import.ts` (reading DeviantArt, building the file). Same
steps and dialog as Import from ArtStation.

- **Opened by** `#art-doomscroll-import` on any DeviantArt page: the popup's Import → **From DeviantArt** opens
  `https://www.deviantart.com/#art-doomscroll-import`, the site's Settings links to it; `import-flag.content.ts`
  keeps the fragment as for ArtStation.
- **Account:** the open page's session in its state (`@@publicSession`: `isLoggedIn`, `user.username`,
  `csrfToken`). Signed out: "Sign in to DeviantArt first". The counts from my About page
  (`profileOwner.stats.favourites`, `.watching`).
- **Favourites:** my favourites pages, `/<me>/favourites/all?page=N`, each read like any DeviantArt page (the
  `folder-deviations-collection--1` stream for the order, `@@entities` for the deviations and authors), until a page
  is empty or has no more; 10–24 a page, about 1 MB each, a page every 300 ms. No token needed.
- **Watched artists:** DeviantArt's own JSON for my watched deviants, `GET /_puppy/dashared/user/friends?user_type=deviant&
  offset=N&limit=24`, with `da_minor_version` and the page's `csrf_token`, as DeviantArt's app sends them (the
  watching list on a profile shows only the first 15). The token stays in the tab: never logged, stored or sent
  elsewhere. Read only.
- 429 and 5xx are retried. **The file:** favourites → ♥ Liked works (as on their page: the whole-picture
  thumbnail), watched users → Watching artists (`buildDeviantArtImportFile`). `addedAt` goes down from now in list
  order.

## Settings

The options page (`entrypoints/options/`, opened in a tab by the popup's ⚙ or the browser's extension settings) and
`utils/settings.ts`. Every change is saved at once.

- **Hotkeys:** a key for each of the panel's eight actions (Like, Dislike, Later; Follow, artist Later, Seen; next /
  previous in the queue). Click its button, press the new key: letters and digits, with or without Shift
  (`event.code`, any layout); Escape cancels; a key another action has is refused. **Reset hotkeys**. `Ctrl+Z` and
  the arrows stay fixed.
- **Linked buttons** (all on by default, for every site at once):
  - `siteLikes`: like, bookmark and favorite on a site save the work (and X's unlike moves it back to Later). Off: each
    `facade.ts` ignores those clicks, with no toast either.
  - `siteFollows`: the same for follow and watch, and the artist.
  - `pixivBookmark`: **♥ Like** in the extension also bookmarks on Pixiv (`syncBookmarks`).
- **Hotkeys off on** Pixiv / X / Danbooru / ArtStation / DeviantArt: there the site keeps its own keys (ArtStation's `L`,
  Danbooru's `Shift+F`); `Ctrl+Z` still undoes.
- **Later queue:** oldest first (default) or newest first. Changing it drops the cached queue (`local:queueCache`);
  the next page loads it in the new order.
- **Undo:** 5, 8 (default), 15 or 30 seconds.
- **Storage:** `local:settings`, this browser only, only what differs from the defaults (a new default reaches
  everyone who kept the old one); anything malformed falls back to its default. Content scripts read it at start
  (`loadSettings`, with `getUser`) and follow changes (`watchSettings`, one storage watch): the panel's help, the
  hotkeys and the Undo time change on open tabs at once, the queue order from the next page.
- **With the account** (`utils/settings-sync.ts`, run by the background; `GET` / `PUT /me/extension-settings`): signed
  in, the settings follow the account to other browsers; the last change wins.
  - A change on the options page sets `local:settingsDirty`; the background sends the stored settings 1.5 s later
    (several clicks go as one) and clears the flag once the account has them. Until then the account's copy does
    not replace them (a failed send is retried at the next sync).
  - Otherwise the account's copy replaces `local:settings` when it differs; open tabs follow it as after a change
    here. An account with none yet gets this browser's settings, if they differ from the defaults.
  - Read when the background starts (at most every 10 minutes, `session:settingsPulledAt`), at sign-in, and when
    the options page opens (`syncSettings` message). Signed out nothing is sent; the settings stay in the browser
    and a sign-out keeps them.
  - The page says so under the sections: "Signed in, these settings are kept with your account…".

## Messages

Defined in `utils/messaging.ts`, handled in `entrypoints/background.ts`. See [api.md](api.md) for the endpoints.

| Message | API call |
|---|---|
| `getUser` | none: the stored user or `null` |
| `getStats` | `GET /me/stats` (the popup's counts) |
| `signIn` | Google, then `POST /auth/google` |
| `signOut` | `POST /auth/logout` |
| `lookupWork` | `GET /works/lookup` |
| `lookupLibrary` | `POST /library/lookup` |
| `listWorks` | `GET /works` (`platform`, optional `status`, `sort`, `pageSize`, `categoryId`, `uncategorized`) |
| `listCategories` | `GET /categories` (`platform`, `status`) |
| `suggestCategories` | `GET /categories/suggest` |
| `changeCategory` | `POST /works/categories` for one work |
| `saveWork` | `POST /works` (`status` optional) |
| `updateWorkStatus` | `PATCH /works/{id}/status` |
| `deleteWork` | `DELETE /works/{id}` |
| `addArtist` | `POST /artists` (`status` optional) |
| `updateArtistStatus` | `PATCH /artists/{id}/status` |
| `deleteArtist` | `DELETE /artists/{id}` |
| `importLibrary` | `POST /me/import?dryRun=…` with a file in the export format |
| `findWork` | `GET /works/find?url=`; 400 and 404 come back as `notLink` / `notSaved`, not as errors |
| `mergeWorks` | `POST /me/merges/works` |
| `splitWork` | `POST /works/{id}/split` |
| `undoMerge` | `DELETE /me/merges/{id}` (a merge or a split) |

All API handlers go through `apiFetch`, which throws `ApiError` (`API {status}: {body}`) on non-2xx responses and
`NotSignedInError` without a session; the caller catches it and sets `error` state or `signedOut`.
`DELETE` returns `204 No Content`, so its handlers do not call `res.json()`.

## X

On x.com (`entrypoints/x.content.ts`), with the same panel, hotkeys, queue and undo as on Pixiv. Every selector, field
and assumption, with a triage table: [x-dependencies.md](x-dependencies.md).

- **Data**: X has no same-origin JSON for a post. `entrypoints/x-bridge.content.ts` runs in the page's own world
  (`world: 'MAIN'`), reads each post's object from React's props and writes it into the article as JSON
  (`data-ad-post`); the content script reads that attribute. Profiles come from the page's schema.org JSON.
- **Work**: a post with media (photos, video, GIF; `mediaType` Image / Video / Animation), one per post. A repost
  is the original post. Title: the first line of the text; thumbnail: the first media (a video's poster), small size.
  Links stored: `x.com/i/status/<id>` and `x.com/i/user/<userId>` (they survive a renamed handle).
- **Panel**: a post page with media shows the work and its author; without media, the author; a profile, the
  artist. It waits for X to render the page (up to 10 s).
- **Later buttons** in the top left corner of the media of posts anywhere on X, and of the cells of a profile's Media
  grid (their post is read from X's store by the bridge), as on Pixiv (`utils/x/cards.ts`).
- **Facade** (`utils/x/facade.ts`): X's Like → the work Liked; Bookmark → Later if not in the library yet; Follow →
  the artist Watching (also in "Who to follow" rows and hover cards). Unlike moves a Liked work back to Later; removing a bookmark and unfollowing change nothing. The
  extension does not click X's buttons (no bookmark sync as on Pixiv).
- **Queue** on X goes through `x.com/i/status/<id>` (the X queue is separate from Pixiv's).

## Danbooru

On danbooru.donmai.us and safebooru.donmai.us (`entrypoints/danbooru.content.ts`), with the same panel, hotkeys,
queue and undo. The model (a post is a work, its artist tag the artist), every endpoint and selector, with a triage
table: [danbooru-dependencies.md](danbooru-dependencies.md).

- **Data**: Danbooru's public JSON API, same-origin (`/posts/<id>.json`, `/artists/<id>.json`, `/tags.json`).
- **Panel**: a post page shows the post and its artist; an artist's page (`/artists/<id>`) or a search for the
  artist's tag alone, the artist.
- **Later buttons** on post thumbnails (`utils/danbooru/cards.ts`); the post is fetched on the click.
- **Hotkeys** yield to Danbooru's own when there is nothing to act on (`yieldToPage`, as on X).
- **Import from Danbooru**: my favorites (see [Import from Danbooru](#import-from-danbooru)).
- **Facade** (`utils/danbooru/facade.ts`): Danbooru's Favorite (the heart, the sidebar's link, F) → the post Liked;
  unfavoriting changes nothing. The extension does not press Danbooru's buttons.
- **Queue** on Danbooru goes through `danbooru.donmai.us/posts/<id>` (its own queue, as X's).

## ArtStation

On www.artstation.com (`entrypoints/artstation.content.ts`), with the same panel, hotkeys, queue and undo. The
model (a project is a work, its user the artist), every endpoint and selector, with a triage table:
[artstation-dependencies.md](artstation-dependencies.md).

- **Data**: the JSON ArtStation's own pages load, same-origin (`/projects/<id>.json`, `/users/<name>.json`).
- **Panel**: a project page shows the project and its artist; a profile (`/<username>` and its tabs), the artist.
  ArtStation is a single-page app: the panel follows `wxt:locationchange`.
- **Later buttons** on project thumbnails (`utils/artstation/cards.ts`), top left; the project is fetched on the
  click. An item ArtStation reuses for another project gets a new button.
- **Hotkeys** yield to ArtStation's own when there is nothing to act on (`yieldToPage`); on a project page our L
  replaces ArtStation's L (its like).
- **Facade** (`utils/artstation/facade.ts`): ArtStation's Like → the project Liked; Follow (by the author, in a
  profile's header) → the artist Watching; taking them back changes nothing. The extension does not press
  ArtStation's buttons.
- **Queue** on ArtStation goes through `www.artstation.com/artwork/<id>` (its own queue).
- **Import from ArtStation**: my likes and followed artists (see [Import from ArtStation](#import-from-artstation)).

## DeviantArt

On www.deviantart.com (`entrypoints/deviantart.content.ts`), with the same panel, hotkeys, queue and undo. The
model (a deviation is a work, its author the artist), the page data and every selector, with a triage table:
[deviantart-dependencies.md](deviantart-dependencies.md).

- **Data**: the state every DeviantArt page carries in a script (`__INITIAL_STATE__`, `parseEntities` in
  `utils/deviantart/api.ts`): from the open page when it is the one loaded, else from the page fetched again
  (same-origin). DeviantArt's JSON needs its CSRF token, which the extension does not use.
- **Panel**: a deviation shows the work and its author; a profile (`/<username>` and its tabs), the artist. A
  single-page app: the panel follows `wxt:locationchange`.
- **Later buttons** on deviation thumbnails (`utils/deviantart/cards.ts`), top left, in the link's parent; the
  deviation is read on the click.
- **Hotkeys** yield to DeviantArt's own when there is nothing to act on (`yieldToPage`).
- **Facade** (`utils/deviantart/facade.ts`): Add to Favourites → the deviation Liked; Watch (by the author, in a
  profile's navigation) → the artist Watching; taking them back changes nothing. The extension does not press
  DeviantArt's buttons.
- **Queue** on DeviantArt goes through `www.deviantart.com/<user>/art/…` (its own queue).
- **Import from DeviantArt**: my favourites and watched artists (see [Import from DeviantArt](#import-from-deviantart)).

## Adding a platform

1. Add the value to `Platform` in `utils/types.ts` (must match the backend `Platform` enum).
2. Add `utils/<platform>/api.ts` returning `WorkPayload` with that `platform`; facade and cards are optional.
3. Add `entrypoints/<platform>.content.ts` with its `matches`, reusing `createPanel` and the same state flow.
4. If the content script cannot fetch data same-origin, add a background message and the host to `host_permissions`.
5. Add it to `PLATFORMS` on the options page (`entrypoints/options/main.ts`, "Hotkeys off on").

Background handlers, actions, state and components need no changes.

## Known limitations

- Pixiv selectors rely on analytics attributes (`gtm-*`, `data-click-label`, `data-ga4-label`); a Pixiv redesign
  can break the facade and cards. See [pixiv-dependencies.md](pixiv-dependencies.md) for every selector,
  internal endpoint and assumption, with a triage table.
- Pixiv images (`i.pximg.net`, thumbnails and avatars) require a `Referer` header, so the site loads them through
  the API's image proxy (see [api.md](api.md) and [site.md](site.md)).
- X is read from React props through a MAIN-world bridge and from `data-testid` attributes; an X redesign can
  break it. See [x-dependencies.md](x-dependencies.md).
- Danbooru has no artist accounts: an artist is a tag, without an avatar; posts without an artist tag share
  "Unknown artist" (see [danbooru-dependencies.md](danbooru-dependencies.md)).
- Ad blockers on the site can hide X video thumbnails (`amplify_video_thumb` in the proxied URL).

## Roadmap

- Duplicates and merging ([duplicates.md](duplicates.md)): Confirm Duplicates ("Similar to …: Same / Not same")
  and Report Duplicate in the panel.
- More platforms. The project-wide list: [roadmap.md](roadmap.md).
