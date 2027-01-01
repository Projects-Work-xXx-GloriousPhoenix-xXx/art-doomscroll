# ArtStation dependencies

Everything in the extension that relies on ArtStation (www.artstation.com): the JSON its pages load, URLs and
markup. Use it to triage reports like "the panel / buttons stopped working on ArtStation". Like
[pixiv-dependencies.md](pixiv-dependencies.md), [x-dependencies.md](x-dependencies.md) and
[danbooru-dependencies.md](danbooru-dependencies.md).

All ArtStation-specific code lives in `extension/utils/artstation/`, `extension/entrypoints/artstation.content.ts` and
`extension/entrypoints/import-flag.content.ts` (Import from ArtStation and DeviantArt, see below).
Written from ArtStation's pages signed out (December 2026); what changes once signed in (the Like and Follow
buttons' titles) is the maintainer's check, in Firefox.

## How ArtStation is read

ArtStation is an Angular single-page app. Its pages load JSON from the same origin (`/projects/<id>.json`,
`/users/<name>.json`), with no key; the content script reads the same (`getJson` in `utils/artstation/api.ts`).
The markup is used only to find thumbnails and ArtStation's own buttons.

## Model

- **Work = a project.** `externalId` is its `hash_id` (`0aE0OG`, case-sensitive); the link stored is
  `https://www.artstation.com/artwork/<hash_id>`. A project may hold several pictures; its cover stands for it.
- **Artist = the project's user.** `externalId` is the user's numeric `id` (a username can change), `handle` the
  username, the name `full_name`, the avatar `medium_avatar_url`, the profile link `https://www.artstation.com/<username>`
  (not `permalink`: the likes list has it as `http://`).
- **Title:** the project's `title`.
- **Thumbnail:** `cover_url` in the `small` size (`/medium/` → `/small/` in the path, about 400px wide; `medium`
  is several times bigger), on `cdna` / `cdnb` / `cdn.artstation.com` (in the API's image proxy allowlist, no
  Referer). The `*_square` sizes of a project's images (`/p/assets/images/…`) answer 403 to the proxy; an imported like
  has only its cover's square crop (`/p/assets/covers/…/small_square/`), which loads.
- **Media type:** the first asset's `asset_type` `video` / `video_clip` → Video, else Image (3D viewers and
  panoramas have a still cover).
- **Posted:** `published_at`, else `created_at`.

## Endpoints

| Request | Used by | Fields read |
|---|---|---|
| `GET /projects/{hash_id}.json` | `fetchWork` (panel, Later on thumbnails) | `hash_id`, `title`, `cover_url`, `published_at`, `created_at`, `tags[]` (categories; not in the likes list), `assets[].asset_type`, `user` (`id`, `username`, `full_name`, `permalink`, `medium_avatar_url`) |
| `GET /users/{username}.json` | `fetchArtist` (a profile) | `id`, `username`, `full_name`, `medium_avatar_url`; 404 for a page that is not a user |
| `GET /api/v2/auth/user_data.json` | `fetchMe` (Import from ArtStation) | the signed-in user's `username` (at the top, or in `user` / `current_user`); signed out: no user (`beta_access`, `csrf_token` only) |
| `GET /users/{username}/likes.json?page=N` | `fetchMe`, `readLikes` (Import) | `total_count`; `data[]`: 50 liked projects, newest first: `hash_id`, `title`, `published_at`, `created_at`, `icons` (`video`, `video_clip`), `cover.small_square_url`, `user` |
| `GET /users/{username}/following.json?page=N` | `fetchMe`, `readFollowing` (Import) | `total_count`; `data[]`: 20 followed users: `id`, `username`, `full_name`, `medium_avatar_url` |

## URLs

| Page | Panel |
|---|---|
| `/artwork/<hash_id>` | the work and its artist |
| `/<username>` and its tabs (`/<username>/likes`, `/<username>/albums/<id>`, …) | the artist |
| ArtStation's own sections (`/learning`, `/marketplace`, `/jobs`, `/search`, …, `NOT_PROFILES` in `api.ts`) | nothing |

`*://www.artstation.com/*` (`matches` of the content script). Portfolio sites (`<name>.artstation.com`) are not
covered; their project links (`/projects/<hash_id>`) are taken by Report duplicate on the API.

## DOM selectors

| Selector | Used by | What |
|---|---|---|
| `projects-list-item` (the grids: home feed, searches, a profile's portfolio and likes), `li.project-more-item` ("More by" under a project), `swiper-slide:has(> a.sample-projects-item)` (an artist search's sample projects) | `utils/artstation/cards.ts` | a project thumbnail; its project from the link `a[href*="/artwork/"]` inside. ⏱ Later goes into the item, top left, beside the link (the grid's links open a new tab) |
| `project-like-button button[title^="Like this"]` ("Like this artwork (L)") | `utils/artstation/facade.ts` | Like on a project page, while not liked yet |
| `.project-author follow-button button`, `.user-buttons follow-button button` with `title` "Follow this user" | `facade.ts` | Follow by the project's author, or in a profile's header |

## Hotkeys

ArtStation has its own L (like the project) and arrows (previous / next project by the artist). Ours are passed
`yieldToPage`, as on X: a key is ours only when it has something to act on. On a project page our L saves it as
Liked, so ArtStation's L does not reach ArtStation there (like with its button, which also saves). ← → stay
ArtStation's unless a queued work is open.

## Facade

`utils/artstation/facade.ts`, in the capture phase: ArtStation's **Like** on a project page → the project ♥ Liked;
**Follow** beside the project's author or in a profile's header → the artist Watching, each with a toast. Unliking
and unfollowing change nothing in the library. The extension never presses ArtStation's buttons (Like in the panel
does not like the project on ArtStation).

## Not done

- **Collections** (ArtStation's "Add to collection") do not save.

## Quick triage

| Symptom | Likely cause | Check |
|---|---|---|
| No panel on a project page | `/projects/{id}.json` changed or failed (Cloudflare, adult content signed out) | `fetchWork`, the request in the Network tab |
| No panel on a profile | `/users/{name}.json` changed, or the section is in `NOT_PROFILES` | `fetchArtist`, `getProfileUsername` |
| A section of ArtStation shows an artist | a new section name not in `NOT_PROFILES` that a user also has | `NOT_PROFILES` |
| Nothing on ArtStation at all (no panel, no buttons) | Firefox has not been granted the site (MV3 host permissions are opt-in, per site) | about:addons → the extension → Permissions: www.artstation.com |
| ⏱ Later opens the project instead | the grid's hover overlay (`div.gallery-grid-overlay`, z-index 4) covers the button and takes the click | the button's `z-index` (10) in `scan` (`cards.ts`) |
| No Later buttons on thumbnails | the grid's markup changed | `CARD_SELECTOR`, `LINK_SELECTOR` in `cards.ts` |
| Like / Follow on ArtStation does not save | the buttons' elements or titles changed | `LIKE_SELECTOR`, `FOLLOW_SELECTOR` in `facade.ts` |
| Import from ArtStation opens ArtStation but no dialog | the fragment was lost before `import-flag.content.ts` ran, or that script is not registered (`npm run dev:firefox` restarted?) | the tab's `sessionStorage` key `art-doomscroll-import`, the console |
| Import from ArtStation: "Sign in to ArtStation first" while signed in | `user_data.json` keeps the user elsewhere | the keys in the console's warning, `usernameOf` in `import.ts` |
| Import reads fewer likes than the count | hidden or deleted projects, or no cover | `readLikes`; the count is the list's `total_count` |
| Thumbnails missing on the site | a new CDN host, or the `small` size gone | `GetImage.AllowedHosts`, `thumbnailOf` |
