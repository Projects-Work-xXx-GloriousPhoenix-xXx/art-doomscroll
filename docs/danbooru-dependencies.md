# Danbooru dependencies

Everything in the extension that relies on Danbooru (danbooru.donmai.us): its JSON API, URLs and markup. Use it to
triage reports like "the panel / buttons stopped working on Danbooru". Like [pixiv-dependencies.md](pixiv-dependencies.md)
and [x-dependencies.md](x-dependencies.md).

All Danbooru-specific code lives in `extension/utils/danbooru/` and `extension/entrypoints/danbooru.content.ts`.
Written from Danbooru's public API documentation; the built-in browser used for the other platforms cannot open
Danbooru, so the first check was the maintainer's, in Firefox.

## How Danbooru is read

Danbooru serves whole HTML pages (no SPA) and has a public JSON API: any page's URL with `.json` returns its data,
same-origin, no key needed for reading. The content script uses it (`getJson` in `utils/danbooru/api.ts`); the
markup is used only to find thumbnails.

## Model

- **Work = a post.** `externalId` is the post id; the link stored is `https://danbooru.donmai.us/posts/<id>` (also
  for posts opened on safebooru.donmai.us, the same database).
- **Artist = the post's artist tag.** Danbooru has no artist accounts: an artist is a tag (category 1), its posts
  are the profile. `externalId` is the tag name (`wlop`), the profile link `https://danbooru.donmai.us/posts?tags=<tag>`,
  the name the tag with spaces for underscores. No avatar (the site shows the first letter). A renamed tag (an alias
  on Danbooru) becomes a second artist; merge them on the site.
- **No artist tag:** saved with the artist `unknown_artist` ("Unknown artist", linking to `artist_request`), shared by
  all such posts. Tags `banned_artist` and `voice_actor` are not artists.
- **Title:** Danbooru has none. Up to two characters and the series: `hatsune miku, kagamine rin and 2 more
  (vocaloid)`; the series alone without characters; none without either.
- **Thumbnail:** `media_asset.variants` `360x360` (else `180x180`, else `preview_file_url`), on `cdn.donmai.us`
  (in the API's image proxy allowlist, with Danbooru's Referer).
- **Media type:** `file_ext` `mp4` / `webm` → Video, `gif` / `zip` (ugoira) → Animation, else Image.
- **Posted:** `created_at`, the upload to Danbooru. It is always after the original, so a merged work keeps the
  Pixiv or X copy as its main.

## Endpoints

| Request | Used by | Fields read |
|---|---|---|
| `GET /posts/{id}.json` | `fetchWork` (panel, Later on thumbnails) | `id`, `created_at`, `tag_string_artist`, `tag_string_character`, `tag_string_copyright`, `file_ext`, `preview_file_url`, `media_asset.variants[]` (`type`, `url`) |
| `GET /artists/{id}.json` | `fetchArtist` (an artist's page) | `name` |
| `GET /tags.json?search[name]=<tag>&only=name,category` | `fetchArtist` (a search for one tag) | `name`, `category` (1 = artist) |
| `GET /profile.json` | `fetchProfile` (Import from Danbooru) | `id`, `name`, `favorite_count`; signed out: the login page (HTML), not JSON |
| `GET /posts.json?tags=ordfav:<name>&limit=200&page=N` | `readFavorites` (Import from Danbooru) | as `/posts/{id}.json`, a page of posts, newest favorite first |

## URLs

| Page | Panel |
|---|---|
| `/posts/<id>` | the work and its artist |
| `/artists/<id>` | the artist |
| `/posts?tags=<tag>`, one tag, no metatag (`:`) or `-`/`~` | the artist, if the tag is an artist's; nothing otherwise |

`*://danbooru.donmai.us/*` and `*://safebooru.donmai.us/*` (`matches` of the content script).

## DOM selectors

| Selector | Used by | What |
|---|---|---|
| `article.post-preview[data-id]` | `utils/danbooru/cards.ts` | a post thumbnail (searches, pools, related posts); `data-id` is the post id |
| `form#add-fav-button` (the heart under the picture), `a#add-to-favorites` (Favorite in the sidebar's options, Danbooru's key F) | `utils/danbooru/facade.ts` | Favorite on a post page: the post's id is in the `action` / `href` (`post_id=`); the one not shown has `display: none` |
| `.post-preview-container`, else the parent of `a.post-preview-link` | `previewBox` | where ⏱ Later goes: its bottom left corner (the thumbnail sits at the bottom of the box), beside the link, so a click does not open the post |

## Hotkeys

Danbooru has its own keys (A / D previous / next post, E edit, F favorite, Shift+F unfavorite, …). Ours are passed
`yieldToPage`, as on X: a key is ours only when it has something to act on (on a post page L, Q, D act on the post,
Shift+F follows the artist, so Danbooru's Shift+F unfavorite does not reach Danbooru there; elsewhere they stay
Danbooru's). F stays Danbooru's and also saves the post as Liked (Facade).

## Facade

`utils/danbooru/facade.ts`: Danbooru's Favorite on a post page saves the post as ♥ Liked, with a toast, as Pixiv's
bookmark and X's Like do: a click on the heart or the sidebar's Favorite (capture phase, before Danbooru's own
handler), or F while the post is not a favorite yet. Only for the post in the panel (its id in the button's URL).
Unfavoriting changes nothing in the library. The extension never presses Danbooru's buttons (Like in the panel does
not favorite the post).

## Not done

- **Upvote** does not save to the library.

## Quick triage

| Symptom | Likely cause | Check |
|---|---|---|
| No panel on a post page | `/posts/{id}.json` changed or failed (rate limit, login wall for a rating) | `fetchWork`, the request in the Network tab |
| A wrong artist / Unknown artist | the post's artist tags (`tag_string_artist`) | `artistOf` |
| No panel on an artist's search | the tag is not category 1, or several tags / a metatag in the search | `getArtistPage`, `fetchArtist` |
| No Later buttons on thumbnails | the thumbnail markup changed | `PREVIEW_SELECTOR`, `previewBox` in `cards.ts` |
| Import from Danbooru: "Sign in to Danbooru first" while signed in | `/profile.json` changed or answers differently | `fetchProfile` in `favorites.ts` |
| Import reads fewer favorites than the count | hidden posts (Danbooru's filters, deleted ones) or a page limit | `readFavorites`; the count is `favorite_count` |
| Favorite on Danbooru does not save | the buttons' ids or their `post_id` in the URL changed | `ADD_FAVORITE_SELECTOR`, `isOpenPost` in `facade.ts` |
| Thumbnails missing on the site | `cdn.donmai.us` blocks the proxy, or the variant URLs moved | `GetImage.AllowedHosts`, `thumbnailOf` |
