# API endpoints

Every path below is under `/api` (`app.MapGroup("/api")`): `GET /api/works`, `POST /api/auth/google`.
The same host serves the site at the root (see [deployment.md](deployment.md)). Locally: `http://localhost:5256/api`.

```text
/artists
├── POST   /artists                              [done]     add artist (find-or-create profile + UserArtist)
├── GET    /artists                              [done]     my artists (paging, ?status, ?platform, ?search), a merged artist once;
│                                                           each with workCount and recentWorks (my latest 4 works by the artist),
│                                                           sources (the merged artists, main first) and conflict
├── GET    /artists/similar                      [done]     similar results for ?search (pg_trgm): typos, other spellings
│                                                           same filters as GET /artists, best first, not paged (?limit, default 20)
├── PATCH  /artists/status                       [done]     bulk: { artistIds, status } → { updated }, each a whole merged artist
├── POST   /artists/delete                       [done]     bulk: { artistIds } → { removed }, as DELETE /artists/{id}?group=true
│                                                           (at most 500 ids; ids not in my library are skipped)
├── GET    /artists/{id}                         [done]     artist card: profiles, my library entry (or null), my work counts
├── PATCH  /artists/{id}/status                  [done]     change status (Queued / Watching / Seen)
├── PATCH  /artists/{id}/note                    [done]     set or clear my note on artist (null or empty clears, max 1024 chars)
├── POST   /artists/{id}/split                   [done]     take this artist out of a merged one, as POST /works/{id}/split
└── DELETE /artists/{id}                         [done]     remove artist from my library (deletes UserArtist, not Artist);
                                                            ?group=true: the whole merged artist

/moderation                                                 moderators and the admin (403 for others), docs/duplicates.md step 2
├── GET    /moderation/groups                    [done]     similar works (artists) in groups, 25 a page: ?view=queue (reported and disputed; default) |
│                                                           waiting | decided (a group per decision); each { id, kind, state (Open, Merged, Rejected), reported,
│                                                           disputed, disputedAfterMerge, decidedAt, decidedBy, items, pairs [{ id, aId, bId, yes, no }] }
├── GET    /moderation/count                     [done]     { count }: groups in the review queue
├── POST   /moderation/decide                    [done]     { kind: Work|Artist, same [ids], apart [ids] }: merge the same ones in the catalog and every library,
│                                                           reject their pairs with the others (same empty: the pairs among the others) → { decided [pair ids] };
│                                                           409 if the group changed meanwhile
├── POST   /moderation/undo                      [done]     { ids } of merged pairs: undo the catalog merge and the library merges it made; rejected → 204
├── POST   /moderation/reopen                    [done]     { ids } of decided pairs: a merge is undone, the votes decide again at once → 204
└── POST   /moderation/keep                      [done]     { ids } of merged pairs disputed since (disputedAfterMerge): stay merged, out of the queue → 204

/works
├── POST   /works                                [done]     save work (profile + Work + UserWork, no UserArtist)
├── GET    /works                                [done]     my works (paging, ?status, ?platform, ?mediaType, ?artistId, ?categoryId, ?uncategorized, ?search, ?sort),
│                                                           a merged work once, with sources (main first) and conflict;
│                                                           unavailableSince: every copy's picture is gone from its site
├── GET    /works/find?url=                      [done]     my work by its Pixiv, X, Danbooru, ArtStation or DeviantArt link (Report duplicate); 400 not such a link,
│                                                           404 not in my library
├── GET    /works/look-alikes?url=&thumbnailUrl= [done]     my works whose picture looks like the open work (Confirm
│                                                           Duplicates): its catalog hash or its thumbnail hashed now;
│                                                           [{work, reason, distance}], at most 5; 400 not such a link
├── POST   /works/look-alikes/not-same           [done]     {url, otherId}: my no vote on the pair; 404 if the open work
│                                                           is not in the catalog or otherId not in my library
├── GET    /works/similar                        [done]     similar results for ?search (pg_trgm), as GET /artists/similar
├── PATCH  /works/status                         [done]     bulk: { workIds, status } → { updated }, each a whole merged work
├── POST   /works/delete                         [done]     bulk: { workIds } → { removed }, as DELETE /works/{id}?group=true
│                                                           (at most 500 ids; ids not in my library are skipped)
├── GET    /works/{id}                           [done]     work card: my library entry (or null), artist
├── POST   /works/{id}/split                     [done]     take this copy out of its merged work → { mergeId } (undo: DELETE /me/merges/{id});
│                                                           409 if not merged
├── PATCH  /works/{id}/status                    [done]     change status (Queued / Liked / Disliked) of the whole merged work
├── DELETE /works/{id}                           [done]     remove work from my library (deletes UserWork); ?group=true: the whole merged work
├── POST   /works/categories                     [done]     { workIds, categoryId or name, remove = false }: add a category to works or take it off,
│                                                           each the whole merged work, at most 500 → { category { id, name, kind }, updated }
└── GET    /works/lookup                         [done]     "is this work / its artist in my library?" (for the extension)
           ?platform=&externalId=&artistExternalId=          artistExternalId optional; response { work, artist }, each may be null;
                                                            work { workId, status, categories, needsTags }

/categories                                                 docs/categories.md
├── GET    /categories                           [done]     my works' categories with counts (?status, ?platform, ?mediaType), most works first
│                                                           → { total, uncategorized, categories [{ id, name, kind: Character|Series|Own, works }] }
├── GET    /categories/suggest?search=           [done]     at most 10 whose name contains it, my own first → [{ id, name, kind }]
├── PATCH  /categories/{id}                      [done]     rename my own { name }; 404 not mine, 409 the name is taken
└── DELETE /categories/{id}                      [done]     delete my own; its works stay → 204

/library
└── POST   /library/lookup                       [done]     which of these works / artists are in my library (batch, for the extension)
           { platform, works: [externalId], artists: [externalId] }  max 100 each; response maps externalId → { id, status }

/images                                                     anonymous
└── GET    /images?url=                          [done]     image proxy (i.pximg.net with a Referer, pbs.twimg.com, cdn.donmai.us)

/health                                                     anonymous
└── GET    /health                               [done]     200 without touching the database (Render's health check)

/me
├── GET    /me                                   [done]     current user: id, displayName, email, avatarUrl, createdAt, role
├── GET    /me/stats                             [done]     work and artist counts by status (every status present, 0 if none);
│                                                           ?platform / ?mediaType / ?categoryId / ?uncategorized: the work counts as GET /works shows them with that filter
├── GET    /me/stats/overview                    [done]     works added per local day by status, top 10 artists, platforms (?tzOffset)
├── GET    /me/export                            [done]     the whole library as a JSON attachment (account, works, artists)
├── POST   /me/import                            [done]     merge an export file into my library (?preferNewer, ?dryRun) → counts
├── POST   /me/library/clear                     [done]     remove my works/artists with the given statuses (optionally from some platforms) → counts removed
├── GET    /me/library/clear/counts              [done]     what each status would remove (?platforms=…) → { works, artists, platforms }
├── POST   /me/merges/works                      [done]     merge works of my library { workIds, mainWorkId? } → { mergeId, groupId, conflict }
├── POST   /me/merges/artists                    [done]     the same for artists { artistIds, mainArtistId? }
├── DELETE /me/merges/{id}                       [done]     undo a merge or a split (409 if undone already)
├── GET    /me/conflicts                         [done]     merged works and artists whose statuses differ { works, artists }
├── GET    /me/unavailable                       [done]     { works }: works whose picture is gone from its site (every copy's), until
│                                                           kept or removed (docs/unavailable.md)
├── GET    /me/unavailable/count                 [done]     { count }
├── POST   /me/unavailable/keep                  [done]     { workIds, keep = true }: do not ask about them again (keep: false takes that back),
│                                                           each a whole merged work, at most 500 → 204
├── GET    /me/duplicates                        [done]     possible duplicates in groups, best first: { works, artists }, each
│                                                           { items, pairs [{ aId, bId, score, reason }] } with the items as the
│                                                           lists show them; scans the library first if it changed (docs/duplicates.md)
├── GET    /me/duplicates/count                  [done]     { count, works, artists }: the number of groups and the ids in
│                                                           them (main ids, as the lists), for the tiles' mark
├── GET    /me/duplicates/works-in-common        [done]     ?a=&b= two artists: the works behind "works in common", at most 60:
│                                                           { items [{ a, b, reason }] }, a side { id, title, thumbnailUrl, url,
│                                                           platform, mediaType }; 404 unless two different artists of mine
├── POST   /me/duplicates/answer                 [done]     { kind: Work|Artist, same [ids], apart [ids] }: merge the same ones,
│                                                           remember the others as not the same as those (same empty: as each
│                                                           other) → { merge { mergeId, groupId, conflict } or null, answered [pair ids] }
├── POST   /me/duplicates/reopen                 [done]     { ids }: take answers to pairs back (a merge is undone separately) → 204
├── DELETE /me                                   [done]     schedule the account for deletion in 30 days; body { email } confirms
├── GET    /me/sessions                          [done]     where I am signed in: client, user agent, started, last active, current
├── DELETE /me/sessions/{id}                     [done]     end one session (its device is signed out at its next refresh)
├── POST   /me/sessions/end-others               [done]     end every session but the current one → { ended, currentKept }
├── GET    /me/extension-settings                [done]     the extension's settings kept with the account → { settings, updatedAt }
├── PUT    /me/extension-settings                [done]     save them: { settings } (a JSON object, at most 4096 characters) → { updatedAt }
├── GET    /me/site-settings                     [done]     the site's settings kept with the account → { settings, updatedAt }
└── PUT    /me/site-settings                     [done]     save them, the same way → { updatedAt }

/admin                                                      the admin (403 for others; the role is read from the DB per request)
├── GET    /admin/users                          [done]     users, staff first then newest, 50 a page (?search= name or email, ?role=, ?page=):
│                                                           { id, displayName, email, avatarUrl, role, createdAt, workCount, artistCount }
└── PATCH  /admin/users/{id}/role                [done]     { role: User | Moderator } → 204; 400 for Admin, 409 for the admin, 404 unknown user

/auth                                                       anonymous; all other endpoints require a token
├── POST   /auth/google                          [done]     sign in with a Google ID token, issue tokens (creates the user on first sign-in)
├── POST   /auth/google/redirect                 [done]     Google's redirect-mode form post (iPhone, iPad): session cookie, 303 to the site
├── POST   /auth/google/restore                  [done]     restore an account scheduled for deletion after a redirect sign-in (ID token from a cookie)
├── POST   /auth/refresh                         [done]     exchange a refresh token for a new pair (rotation)
├── POST   /auth/logout                          [done]     revoke a refresh token, always 204
├── POST   /auth/handoff                         [done]     bearer token required: one-time code to sign the site in as me (extension → site)
├── POST   /auth/handoff/redeem                  [done]     { code } → site session (access token + refresh cookie), 401 if invalid
└── POST   /auth/dev                             [done]     Development only: issue tokens for the dev user, no body (?cookie=true like the site)
```

Legend: `[done]` implemented, `[wip]` in progress, `[mvp]` required for MVP, `[backlog]` later.

## Conventions

- `/artists` and `/works` operate on the current user's library (`UserArtist` / `UserWork`).
  `DELETE` removes only the user's link; `Artist` and `Work` stay in the shared catalog.
  Exceptions: `profiles` and `merge` change the shared catalog itself.
- `GET /artists/{id}` and `GET /works/{id}` read from the shared catalog: they return any known entry,
  with `library: null` if it is not in the user's library. `404` means it does not exist at all.
- `PATCH` and `DELETE` operate on the user's library only: `404` means "not in your library".
  `DELETE` returns `204 No Content`.
- `lookup` endpoints always return `200`: "not in my library" is a normal answer (`null` fields), not `404`.
  `POST /library/lookup` returns only the entries found: a missing key means "not in my library".
  Ids are matched per platform; blanks and duplicates are ignored. Artists are matched by profile `externalId`
  and return the status of the artist that profile belongs to.
  It also serves single lookups (the extension's artist profile panel sends one artist), so there is no
  separate `GET /artists/lookup`.
  `GET /works/lookup` resolves the artist by `artistExternalId` independently of the work,
  so a new, unsaved work by an artist I follow still reports the artist's status.
- **Merged works and artists** (my library only, [duplicates.md](duplicates.md#step-1-groups-in-my-library)):
  lists return one item per group, the main's, with `sources` (works: `id`, `platform`, `externalId`, `url`, `title`,
  `mediaType`, `status`, `publishedAt`; artists: `id`, `displayName`, `status`; the main first) and `conflict`
  (the statuses differ). A status change applies to the whole group. Migration `AddLibraryGroups`.
- **Plain text.** Titles, handles and display names are stored as people read them: `POST /works`, the artist
  profiles it creates or updates and `POST /me/import` decode HTML entities (`Tea &amp; Cake` → `Tea & Cake`,
  `&#39;` → `'`; twice, for text escaped twice on the way) and trim them; blank is `null` (`Shared/PlainText.cs`).
- **Publish date.** `POST /works` takes `publishedAt` optionally (when the work was posted on the platform); it is
  kept once known and picks the main of a merged work.
- **Categories.** `POST /works` takes `tags` optionally (the site's own tags, as they are); they give the work its
  characters and series ([categories.md](categories.md), migration `AddCategories`). `GET /works` and `/works/similar`
  return `categories [{ id, name, kind }]` on each work, my own first, then characters, series.
  `needsTags` in `GET /works/lookup`: the server has no tags of this work yet, the extension should send them.
- **Media type.** A work has `mediaType`: `Image` (default), `Animation` (Pixiv's ugoira, a GIF) or `Video`.
  `POST /works` takes it optionally (omitted: a new work is `Image`, an existing one keeps its type; given: it
  updates the shared work, so a work saved before the field existed gets its type when saved again). Returned by
  `GET /works`, `GET /works/{id}`, `GET /works/similar` and in `recentWorks` of `GET /artists`. Stored as a string
  (migration `AddWorkMediaType`, existing rows `Image`; `BackfillPixivUgoira` then marked Pixiv ugoira as `Animation`
  by their thumbnail file name, which has no `_p<page>`).
- Manual test requests live in `backend/ArtDoomscroll.API/Http/` (`artists.http`, `works.http`, `library.http`, `auth.http`, `me.http`, `images.http`).
- `GET /me` returns `401` (not `404`) if the token is valid but the user no longer exists: the client should sign in again.
- **`GET /me/stats/overview?tzOffset=<minutes east of UTC>`** (the site's Statistics page; counts by status are
  `/me/stats`): `{ firstAddedAt, lastAddedAt, days [{ date, liked, queued, disliked }], topArtists [...], sources [...],
  combinations [...] }`.
  - `days`: only days with additions, oldest first, by the user's local date. The browser sends
    `-new Date().getTimezoneOffset()`, clamped to ±14 h. The database groups by UTC hour and the API shifts the hours
    to local days, so half-hour offsets work.
  - `topArtists`: up to 10 artists by the number of my works by them (then by liked), whether or not they are in my
    artists: `{ id, displayName, handle, avatarUrl, profileUrl, status (null if not in my artists), works, liked }`.
    The profile is the artist's first (by platform).
  - `sources`: `[{ platform, works }]`, my saved copies by platform. A merged work counts once for each of its
    copies.
  - `combinations`: `[{ platforms, works, merged }]`, my works (a merged group counts once) by the set of platforms
    their copies are on, most works first. `merged`: of them, the merged ones (more than one copy: always, for
    several platforms; two copies on one platform otherwise).
  - Imports set `addedAt` to the import time, so an import shows as one big day.
- **Account data (Settings on the site).**
  - `GET /me/export`: `{ version: 1, exportedAt, user { displayName, email, createdAt }, works [...], artists [...] }` with
    `Content-Disposition: attachment; filename="art-doomscroll-<date>.json"`. A work has its platform, external id,
    url, title, thumbnail, media type, status, my changes to its categories (`categories [{ name, key, removed }]`), added/updated dates and its artist profile (external id, url, handle, name,
    avatar); an artist has its name, status, note, dates and profiles (with `avatarUrl`). Oldest first. `version` is the file format
    (`ExportLibrary.FormatVersion`): raise it on an incompatible change, import checks it.
  - `POST /me/import?preferNewer=false&dryRun=false`, body: an export file →
    `{ dryRun, works { added, updated, unchanged, skipped }, artists { ... } }`. A merge, never a replace:
    - entries missing from the library are added with the file's status, note and added/updated dates;
    - entries already there keep the user's status and note, unless `preferNewer` and the file's `updatedAt` is later;
    - works and artist profiles missing from the shared catalog are created from the file (an exported artist with
      several profiles stays one artist); existing catalog rows are not changed, except that a profile without an
      avatar gets the file's `avatarUrl` (optional: older files have none);
    - the extension's Import from Pixiv, X, Danbooru, ArtStation and DeviantArt send their own files in this format (see
      [extension.md](extension.md#import-from-pixiv)); a work may carry `publishedAt` (optional, Import from X
      sends it): a new catalog work gets it, an existing one without a date too; `tags` are optional as well;
    - entries without the required fields (platform, external id, url; a work's artist id and url; at least one
      valid profile for an artist) are skipped and counted; repeated entries count once;
    - one transaction. `dryRun` runs the same import and rolls it back: the preview the site shows before
      confirming, with the same database checks;
    - `version` other than 1 → `400`. No `version` (files exported before it was added) counts as 1 if the file
      has `works` or `artists`; more than 20 000 works and artists together → `400`.
  - `POST /me/library/clear { workStatuses?: WorkStatus[], artistStatuses?: ArtistStatus[], platforms?: Platform[] }` →
    `{ worksDeleted, artistsDeleted }`, in one transaction. Both status lists empty or missing → `400`. Removes only
    the user's library entries (`UserWorks`, `UserArtists`); the shared works and artists stay. `platforms` empty or
    missing: all. Otherwise a work entry goes when its work is on one of them (a merged work loses only those
    sources; its group gets a new main if needed), an artist entry when every profile of the artist is on one of
    them (an artist also on another platform stays).
  - `GET /me/library/clear/counts?platforms=Pixiv&platforms=X` (none: all) → `{ works: { Liked, Queued, Disliked },
    artists: { Watching, Queued, Seen }, platforms: { Pixiv, X, … } }`: how many entries each status would remove,
    counted as the clear removes them (every entry, so a merged work's sources one by one; `/me/stats` counts merged
    works once). `platforms`: how many of my work entries and artists are on each platform at all, whatever was
    asked (an artist counts on every platform it has a profile on).
  - `DELETE /me { email }`: the email must equal the account's (trimmed, case-insensitive), else `400`. Nothing is
    deleted yet (see **Account deletion** below): sets `Users.DeletionScheduledAt` to now + 30 days and revokes every
    refresh token (`AccountDeleted`), in one transaction. Clears the refresh cookie → `200 { deletionAt }`. Access
    tokens already issued live up to 15 minutes and still see the library until they expire.
- Re-saving an existing artist or work never resets its status; status changes only when `status` is passed explicitly.
- `POST` returns `201 Created` for a new entry in the user's library, `200 OK` if it was already there.
- List filters are optional and combined with AND; no filter means no restriction. `GET /works` and `/works/similar`
  take `platform` (`Pixiv`, `X`, `Danbooru`, `ArtStation`, `DeviantArt`) and `mediaType` (`Image`, `Animation`,
  `Video`); a merged work matches when any of its sources does. They also take `categoryId`, or `uncategorized=true`
  (works without any category). `GET /me/stats?platform=&mediaType=` then counts the
  works per status the same way (a merged work once; the artist counts stay whole), for the Library's tabs.
- `GET /works?sort=`: `Newest` (default) or `Oldest` by the date added to my library (the extension's queue mode uses
  `Oldest`, first in, first out); `Updated`, last status change first (`updatedAt`); `Artist`, by artist name (then
  artist id, so namesakes stay apart), newest first within an artist; `Platform`, by the work's platform (a merged
  work: its main source's; stored as text, so ArtStation, Danbooru, DeviantArt, Pixiv, X), newest first within one;
  `Category`, by the work's first category (my own, characters, series; by name), works without one last.
  The site's Library grouping uses `Updated`, `Artist` and `Platform`. Values are case-sensitive; anything else returns `400`. Works carry `addedAt` and `updatedAt`.
  `?search=` is case-insensitive (works: title, artist name, handle; artists: name, any profile's handle or display name).
  It matches a substring literally (`%` and `_` are not wildcards) and may repeat: `?search=mi&search=み&search=ミ`
  matches entries containing any of the terms (`ILIKE ANY`). Blanks and duplicates are dropped, at most 5 terms.
  Paging: `?page=` (1-based) and `?pageSize=` (1..100, default 10); responses are wrapped in `Page<T>`.
- `GET /works/similar` and `GET /artists/similar` return what the exact `?search=` missed: entries whose searched
  fields are close to a term (pg_trgm `word_similarity(term, field) >= 0.5`, the best of all terms and fields) but
  contain none of the terms. Same filters as the list (`status`, `platform`, `artistId` for works), sorted by
  similarity, then newest; a plain array (`?limit=` 1..50, default 20), not `Page<T>`. Terms shorter than 3
  characters are ignored (one or two trigrams match almost anything); no usable term returns `[]`.
  `word_similarity` lives in the `extensions` schema (Supabase) and is mapped as `Trigram.WordSimilarity`
  (`Shared/Trigram.cs`). No trigram index: the scan is limited to one user's library.
- Validation errors return `400` ProblemDetails with camelCase keys; nested fields use dot notation (`artist.externalId`).

## Authentication

- Every endpoint requires `Authorization: Bearer <accessToken>` (fallback policy), except `/auth/*`, `/health`,
  `/images`, the site's static files and, in Development, OpenAPI and Scalar. A missing, invalid or expired access token returns `401`.
- Sign-in is Google only. `POST /auth/google { idToken }` validates the ID token against `Google:ClientIds`
  (one client per app: extension, site) and finds the user by Google `sub`, creating it on first sign-in.
  With `createAccount: false` it does not create one and returns `401` ("No account") instead: the automatic
  sign-ins (the extension's silent one, the site's auto-select) send it, so a deleted account is created again only
  by a click on a sign-in button.
  Name, email and avatar are refreshed from Google on every sign-in.
- **Redirect sign-in** (`AuthGoogleRedirect.cs`; the site uses it on iPhone and iPad, where Safari's tracking
  prevention breaks Google's popup). Google posts a form to `POST /auth/google/redirect` with `credential` (the ID
  token) and `g_csrf_token`, which must equal the `g_csrf_token` cookie Google's script set on the site (its
  double-submit check: another site cannot post someone else's token). It signs in as `/auth/google` with
  `cookie: true` (creating the account) and answers `303`: signed in → the refresh cookie and `/library`; scheduled
  for deletion → the ID token in `ad_restore` (HttpOnly, SameSite=Strict, path `/api/auth/google`, 10 minutes) and
  `/sign-in?deletionScheduled=<date>`; anything else → `/sign-in?signInError=1`. Redirects go to the first of
  `Cors:Origins` (development: `ng serve` on another port), else to this origin. `POST /auth/google/restore` (no
  body) takes the token from `ad_restore`, deletes the cookie and restores as `restore: true` does; `401` without it
  or when the token expired. Google needs the address in the site client's Authorized redirect URIs
  ([deployment.md](deployment.md#5-google)).
- **Account deletion** (`Auth/AccountDeletion.cs`, migration `AddAccountDeletion`). `DELETE /me` only schedules it,
  30 days ahead (`GracePeriod`). Meanwhile:
  - `POST /auth/google` for that account (automatic or not) → `403 { title: "Account scheduled for deletion",
    reason: "deletionScheduled", deletionAt }`, no session. With `restore: true` (the site's "Restore account", the
    same ID token) it clears `DeletionScheduledAt` and signs in as usual: the library is untouched.
  - `/auth/refresh` with a token revoked by the deletion → `401 { reason: "accountDeleted" }`: clients keep automatic
    sign-in off, as for `signedOutRemotely`.
  - `/auth/handoff/redeem` → `401` (no new session from the extension's still-valid access token).
  - `/auth/dev` restores the dev user if it is scheduled, so a test of Delete account does not lose it.
  - **`PurgeDeletedAccounts`** (hosted service): a minute after start, then every 6 hours, deletes users whose
    `DeletionScheduledAt` has passed. The user row cascades to library entries, sign-in links and refresh tokens; the
    shared works and artists stay. Failures (paused database) are logged and retried at the next tick. The Render
    service is kept awake, so it runs; any API instance (also a developer's, on the shared database) may do it.
- `/auth/google`, `/auth/refresh` and `/auth/dev` return `{ accessToken, accessTokenExpiresAt, refreshToken }`.
- **Two ways to carry the refresh token:**
  - body (the extension): sent and received in JSON;
  - httpOnly cookie (the site): `POST /auth/google { idToken, cookie: true }` (or `/auth/dev?cookie=true`) sets the
    cookie `ad_refresh` and returns `refreshToken: null`; `/auth/refresh` and `/auth/logout` read the cookie when
    the body has no token, and refresh replaces the cookie. The site's JavaScript never sees the refresh token.
  - Cookie: `HttpOnly; Secure; SameSite=Strict; Path=/api/auth`, expires with the token. `Secure` works on
    `http://localhost` (browsers treat it as secure). `SameSite=Strict` requires the site and the API to be on the
    same site (registrable domain; ports do not matter): fine for `localhost:4200` / `localhost:5256`; in
    production they are one origin (the API serves the site).
  - The site must send `/auth/*` requests with credentials (`withCredentials`; needed across ports in development).
    CORS allows credentials for the origins in `Cors:Origins`, which is set only in `appsettings.Development.json`
    (`http://localhost:4200`): production is same-origin and allows no other origins.
  - The cookie is shared by all tabs of the site: they must not refresh in parallel (reuse detection would revoke
    everything); the site serializes refresh across tabs with the Web Locks API (client side: [site.md](site.md)).
- **Access token:** JWT (HS256), 15 minutes, `sub` = user id, `sid` = session id. Stateless: it stays valid until it
  expires, even after logout or after its session is ended.
- **Refresh token:** random, 30 days, stored only as a SHA-256 hash. A user can have several (one per device).
  - Rotation: every successful `/auth/refresh` revokes the token it was given and issues a new pair.
  - Reuse detection: presenting a token that was already **rotated** revokes **all** of the user's refresh tokens and
    returns `401`. Clients must therefore never send the same refresh token twice, including in parallel requests:
    run one refresh at a time and let other requests wait for its result.
  - Every revocation records why (`RevokedReason`: `Rotated`, `SignedOut`, `SignedOutRemotely`, `ReuseDetected`,
    `Replaced`;
    `null` on rows older than the column counts as `Rotated`). Only `Rotated` triggers reuse detection: a token that
    was signed out or ended from another device just gets `401`, so a device that refreshes after its session was
    ended does not sign out every other session.
  - A token ended from another device gets `401` with a problem body `{ title: "Signed out", reason: "signedOutRemotely" }`:
    the site and the extension then keep their automatic sign-in off instead of signing straight back in.
  - Any other refresh failure (unknown, revoked, expired) returns a plain `401`: the client signs in again.
- **Sessions.** Every sign-in (`/auth/google`, `/auth/handoff/redeem`, `/auth/dev`) starts a session, except on the
  site in a browser that still has a live session: when the request carries the refresh cookie of an unrevoked,
  unexpired token, that token is revoked (`Replaced`) and, if it is the same user's, its session goes on with the
  new token (`TokenService.SiteSessionAsync`). So "Open library" from the extension, again and again, stays one site
  session per browser; another account's session in that browser ends. Every refresh
  carries it over to the new token: `SessionId`, `SessionStartedAt`, `Client` (`Site` with the cookie, `Extension`
  with the body, `Dev`) and `UserAgent` (the request's, updated on every refresh, up to 512 characters). A session is
  alive while it has an unrevoked, unexpired token; its last activity is that token's `CreatedAt`.
  - `GET /me/sessions` → `[{ id, client, userAgent, startedAt, lastActiveAt, current }]`, the current session (the
    access token's `sid`) first, then the most recently active.
  - `DELETE /me/sessions/{id}` revokes the session's token (`SignedOutRemotely`), `204`; `404` if it has none.
  - `POST /me/sessions/end-others` does that for every other session → `{ ended, currentKept }`. `currentKept` is
    false only for an access token without `sid` (issued before sessions existed): then every session is ended.
  - Rows written by code that does not know these columns get database defaults (`gen_random_uuid()`, `now()`): each
    such token is a session of its own (migration `AddSessions`).
- **Extension settings** (`GetExtensionSettings`, `SaveExtensionSettings`): the extension's hotkeys, where they are
  off, the buttons linked with the sites', the queue's order and the Undo time, so they follow the account to another browser. Opaque to the server:
  `Users.ExtensionSettings` (`jsonb`) holds the object as the extension sent it (only what differs from its defaults;
  the extension checks it when reading), `Users.ExtensionSettingsUpdatedAt` when. `GET` returns `settings: null`
  if no browser saved any; `PUT` takes a JSON object of at most 4096 characters (`400` otherwise), the last save wins.
  Migration `ExtensionSettings`.
- **Site settings** (`GetSiteSettings`, `SaveSiteSettings`): the same for the site (infinite scroll on phones and on
  computers, the Library's grouping), in `Users.SiteSettings` and `Users.SiteSettingsUpdatedAt`. Apart from the
  extension's, since each client replaces its whole object. Migration `SiteSettings`.
- `POST /auth/logout { refreshToken }` (or with the cookie) revokes that token (`SignedOut`), clears the cookie and always returns
  `204`, also for unknown or already revoked tokens.
- No refresh token in the body or the cookie: `/auth/refresh` returns `401`.
- **Session handoff (extension → site).** "Open library" / "In library ›" in the extension would otherwise land on the
  site's sign-in page. The extension calls `POST /auth/handoff` with its bearer token and gets
  `{ code, expiresAt }`; it opens the site with `#handoff=<code>`; the site calls `POST /auth/handoff/redeem { code }`
  and gets the same as `POST /auth/google` with `cookie: true` (access token in the body, refresh token in the cookie).
  - The code is 32 random bytes (base64url), valid for 60 seconds, single use (an atomic remove), kept only as a
    SHA-256 hash, in memory (`Auth/HandoffCodes.cs`, a singleton): a restart drops pending codes, which costs nothing
    at that lifetime. With several instances it would have to move to the database.
  - Every failure (missing, unknown, used, expired code, deleted user) is the same `401`.
  - The code travels in the URL fragment: browsers do not send it to servers or in `Referer`; the site removes it
    from the address bar on load.
- Settings: `Jwt` (`Issuer`, `Audience`, `SigningKey`, lifetimes), `Google:ClientIds` (validated on startup) and
  `Cors:Origins` (development only: site origins allowed to call the API with credentials).
  `Jwt:SigningKey` lives in User Secrets (production: env var `Jwt__SigningKey`), never in `appsettings.json`.
- **Picture hashes:** `ImageHashWorker` (background) hashes every catalog work's thumbnail through the `/images`
  allowlist and stores close pairs in `ImageMatches`; `GET /me/duplicates` includes those whose two works are in my
  library (docs/duplicates.md, step 3). Settings: `Hashes`.
- **Unavailable works:** `PictureCheckWorker` (background) asks the image hosts about once a month whether the
  thumbnails are still there ([unavailable.md](unavailable.md)). Settings: `PictureChecks`.
- **Categories:** `TagWorker` (background) reads the tags of saved works from Pixiv and Danbooru and turns tags into
  categories ([categories.md](categories.md)). Settings: `Tags`.
- **Votes:** `POST /me/merges/…` (by hand: reported), Same and Not same on `/me/duplicates`, split and undo also
  update my votes on catalog pairs (docs/duplicates.md, step 2); a pair reaching the thresholds (setting `Votes`) is
  merged in the catalog and in every library holding both, `MergeLog.CatalogMergeId` set. `POST /works` of a work
  whose catalog group has another copy in my library joins that copy.
- **Roles** (`User`, `Moderator`, `Admin`; docs/duplicates.md): `User.Role`, read from the database on every request
  by `RequireRole(Role)` (`Auth/Roles.cs`), not put in the token, so a change works at once. One admin: a Google sign-in
  with the verified email in `Admin:Email` (User Secrets; production `Admin__Email`) makes the user the admin and the
  previous one a moderator (`Roles.MakeAdminAsync`; unique index `IX_Users_OneAdmin`). `/auth/dev` does the same
  for `dev@localhost`.
  Google client ids are public and live in `appsettings.json`.
- Manual tests: run `POST /auth/dev` first in each `.http` file; `auth.http` covers rotation, reuse detection and logout.

## Image proxy

Pixiv serves `i.pximg.net` (thumbnails, avatars) only with `Referer: https://www.pixiv.net/` (`403` otherwise),
so the site cannot use those URLs in `<img>` directly. `GET /images?url=<encoded image URL>` fetches the image
with the right `Referer` and streams it back.

- **Anonymous.** `<img src>` cannot send `Authorization`. The remaining risk is that anyone can load Pixiv images
  through the API (bandwidth only). If that becomes a problem: rate limiting or signed URLs (`exp` + HMAC `sig`).
- **SSRF protection.** The URL must be absolute `https`, on the default port, with a host from the allowlist
  (exact match after parsing, so `https://i.pximg.net@evil.com/` is rejected). The `HttpClient` does not follow
  redirects, which would otherwise bypass the allowlist. Only `image/*` responses are passed through.
- **Allowlist** lives in `GetImage.AllowedHosts`: host → `Referer` to send (`null` for none): `i.pximg.net`
  (Pixiv's Referer), `pbs.twimg.com` (X: post images, video posters, avatars; none needed, proxied so the site loads
  every image the same way), `cdn.donmai.us` (Danbooru's thumbnails, with its Referer), `cdn` / `cdna` / `cdnb.artstation.com`
  (ArtStation's covers and avatars; none needed), `images-wixmp-ed30a86b8c4ca887773594c2.wixmp.com` and
  `a.deviantart.net` (DeviantArt's thumbnails, with a token in the link, and avatars; none needed). Add a platform's
  image host there.
- **Responses:** `200` with the upstream `Content-Type` and `Cache-Control: public, max-age=604800, immutable`
  (Pixiv image URLs contain the upload date and never change); `400` invalid or not allowed URL; `404` not found
  upstream; `502` upstream error or not an image; `504` upstream timeout (10 s).
- The image is streamed, not buffered: the upstream response is disposed after the client response is sent
  (`RegisterForDispose`).
- Usage from the site: `${apiUrl}/images?url=${encodeURIComponent(work.thumbnailUrl)}` (see [site.md](site.md)).
