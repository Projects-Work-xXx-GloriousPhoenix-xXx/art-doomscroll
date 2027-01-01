# DeviantArt dependencies

Everything in the extension that relies on DeviantArt (www.deviantart.com): the data its pages carry, URLs and
markup. Use it to triage reports like "the panel / buttons stopped working on DeviantArt". Like
[pixiv-dependencies.md](pixiv-dependencies.md), [x-dependencies.md](x-dependencies.md),
[danbooru-dependencies.md](danbooru-dependencies.md) and [artstation-dependencies.md](artstation-dependencies.md).

All DeviantArt-specific code lives in `extension/utils/deviantart/`, `extension/entrypoints/deviantart.content.ts`
and `extension/components/deviantart-import/`; `extension/entrypoints/import-flag.content.ts` keeps the import's
fragment (shared with ArtStation).
Written from DeviantArt's pages signed out (December 2026); what changes once signed in (the Favourite and Watch
buttons' labels) is the maintainer's check, in Firefox.

## How DeviantArt is read

DeviantArt is a React single-page app. Its JSON (`/_puppy/…`) needs the page's CSRF token, which the extension does
not use. Instead every page carries its data in a script: `window.__INITIAL_STATE__ = JSON.parse("…")`, a
JavaScript string with JSON in it, whose `@@entities` hold the deviations (`deviation`) and users (`user`) the page
shows, by id. `parseEntities` in `utils/deviantart/api.ts` cuts the string out, turns its `\'` and `\xNN` escapes
into JSON ones and parses it.

- The first page loaded: read from its own scripts.
- After DeviantArt's app moved to another page without loading it, the scripts are still the first page's: the
  page is fetched again (`GET` its link, same-origin, with the user's session; about 1 MB) and read the same way.
  ⏱ Later on a thumbnail fetches the deviation's page on the click.

The markup is used only to find thumbnails and DeviantArt's own buttons; its class names are generated, so they are
found by links, test ids, labels and text.

## Model

- **Work = a deviation.** `externalId` is its numeric `deviationId`; the link stored is its `url`
  (`https://www.deviantart.com/<user>/art/<Title-words>-<id>`).
- **Artist = the deviation's author** (`author`, a user id into `@@entities.user`). `externalId` is the numeric
  `userId` (a username can change), `handle` and the name the `username` (DeviantArt has no other display name),
  the avatar `usericon` (`a.deviantart.net`), the profile link `https://www.deviantart.com/<username in lower case>`.
- **Title:** the deviation's `title`.
- **Thumbnail:** `media.baseUri` + the path of the first of the `414W`, `375W`, `300W`, `150` sizes in
  `media.types` (`<prettyName>` filled in) + `?token=<media.token[0]>`. These "fit" sizes are the whole picture about
  400 px wide; the `fill` / `crop` ones (`250T`, `preview`, `92S`, …) cut it to a box, which the duplicate check
  would not match. The token (a JWT without an expiry) is what lets anyone load it: without it the host answers
  403. No sizes (a small original): the file itself. On `images-wixmp-ed30a86b8c4ca887773594c2.wixmp.com` (in the
  API's image proxy allowlist, no Referer).
- **Media type:** `isVideo` (or `type` `film`) → Video; `filetype` `gif` → Animation; else Image. Literature has no
  picture: no thumbnail.
- **Posted:** `publishedTime` (`2026-09-10T16:28:32-0700`: the offset gets a colon, which Firefox needs).

## Page data

| Where | Used by | Fields read |
|---|---|---|
| a deviation's page, `@@entities.deviation[<id>]` | `fetchWork` (panel, Later on thumbnails) | `deviationId`, `title`, `url`, `type`, `filetype`, `isVideo`, `publishedTime`, `author`, `media` (`baseUri`, `prettyName`, `token`, `types[]`: `t`, `c`); `@@entities.deviationExtended[<id>].tags[].name` (categories; only on the deviation's own page) |
| the same page, `@@entities.user[<author>]` | `fetchWork` | `userId`, `username`, `usericon` |
| a profile's page, `@@entities.user` | `fetchArtist` (a profile) | the user whose `username` matches (case ignored) and is not a group (`isGroup`); none: not a user, no panel |
| the open page, `@@publicSession` | `fetchMe` (Import) | `isLoggedIn`, `user.username`, `csrfToken` (kept in memory, never logged) |
| `/<me>/about`, `profileOwner.stats` | `fetchMe` (Import) | `favourites`, `watching` (the counts) |
| `/<me>/favourites/all?page=N`, `@@streams["folder-deviations-collection--1"]` and `@@entities` | `readFavourites` (Import) | `items` (deviation ids in order), `hasMore`; the deviations and authors as on a deviation's page. 10–24 a page |

## Endpoints

| Request | Used by | Fields read |
|---|---|---|
| `GET /_puppy/dashared/user/friends?user_type=deviant&offset=N&limit=24&da_minor_version=20230710&csrf_token=…` (what DeviantArt's app asks for my watched deviants; found in its scripts, December 2026: its `/_puppy` requests without a prefix of their own go under `dashared`) | `readWatching` (Import) | `results[]` (a user, or `{ user }`: `userId`, `username`, `usericon`, `isGroup`), `hasMore`. Another shape: the console lists the first entry's keys |

## URLs

| Page | Panel |
|---|---|
| `/<user>/art/<Title-words>-<id>` | the work and its artist |
| `/<user>` and its tabs (`/gallery`, `/favourites`, `/about`, …) | the artist (a group's page: nothing) |
| DeviantArt's own sections (`/tag/…`, `/search`, `/shop`, `/studio`, `/dreamup`, …, `NOT_PROFILES` in `api.ts`) | nothing |

`*://www.deviantart.com/*` (`matches` of the content script). Report duplicate on the API takes the same deviation
links (`Shared/WorkUrl.cs`).

## DOM selectors

| Selector | Used by | What |
|---|---|---|
| `a[href*="/art/"]:has(> [data-testid="thumb"])` | `utils/deviantart/cards.ts` | a deviation thumbnail (feeds, tags, searches, a profile's gallery and favourites); its deviation from the link. ⏱ Later goes into the link's parent, top left, beside the link |
| `button[aria-label="Add to Favourites"]` | `utils/deviantart/facade.ts` | Add to Favourites on a deviation, while not favourited yet |
| a `button` with the text "Watch" whose parent's text starts with "By " (a deviation's author line), or inside a `nav` (a profile's navigation) | `facade.ts` | Watch the open artist; other Watch buttons on the page (groups, comments) are left alone |

## Hotkeys

Ours are passed `yieldToPage`, as on X: a key is ours only when it has something to act on, so a key DeviantArt
uses itself stays its own elsewhere.

## Facade

`utils/deviantart/facade.ts`, in the capture phase: DeviantArt's **Add to Favourites** on a deviation → the
deviation ♥ Liked; **Watch** by the deviation's author or in a profile's navigation → the artist Watching, each with
a toast. Taking them back changes nothing in the library. The extension never presses DeviantArt's buttons.

## Triage

| Symptom | Likely cause | Look at |
|---|---|---|
| No panel on a deviation | the state script changed (`__INITIAL_STATE__ = JSON.parse("` not found, or `@@entities` moved) | the page source, `parseEntities` |
| The panel shows the previous deviation's data, or none after moving in the app | the page fetched again has no state (a sign-in wall, a mature deviation signed out) | the network tab, the fetched page |
| No thumbnail on saved works, 403 in the proxy | the thumbnail token is missing or the image host changed | `media.token`, `media.baseUri`, `GetImage.cs` |
| No ⏱ Later on thumbnails | the thumbnail's markup changed (`data-testid="thumb"`) | `cards.ts` |
| Favourite or Watch no longer saves | their labels changed (signed in they may read otherwise) | `facade.ts` |
| Import: "Sign in to DeviantArt first" while signed in | the session moved in the state (`@@publicSession`) | the page source, `fetchMe` |
| Import: no watched artists, or "DeviantArt answered 400 / 403 / 404" (the error names the path) | `/_puppy/dashared/user/friends` changed, or its `da_minor_version` is too old | the console (the entry's keys), DeviantArt's scripts (`/user/friends`, `da_minor_version`) |
| Import: fewer favourites than the count | private or hidden deviations, or the stream's name changed | `FAVOURITES_STREAM` in `import.ts` |

## Not done

- **Collections** other than the default Favourites folder, **Add to Private Collection**: do not save.
