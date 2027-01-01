# X dependencies

Everything in the extension that relies on X's (x.com) markup and page scripts, and therefore can break when X
changes its site. Use it to triage reports like "the panel / buttons stopped working on X". Like
[pixiv-dependencies.md](pixiv-dependencies.md) for Pixiv.

All X-specific code lives in `extension/utils/x/`, `extension/entrypoints/x.content.ts` and
`extension/entrypoints/x-bridge.content.ts`. Shared code (`actions`, `state`, `queue`, `messaging`, `background`,
`components`) does not touch X's DOM. Checked on x.com on 2026-12-12, signed in.

## How X is read

X renders everything in the browser (React): the HTML the server sends has no posts. There is no same-origin JSON
endpoint like Pixiv's `/ajax/illust` (X's GraphQL API needs its bearer token, a CSRF cookie and query ids that change
with every deploy), so the extension reads the rendered page:

- **Posts: React props, through a bridge.** Every post is an `article[data-testid="tweet"]`. Walking up its React
  fiber (the `__reactFiber$…` property of the element, then `.return`) reaches a component whose
  `memoizedProps.tweet` is X's post object (13 levels up when checked; the bridge looks up to 40). Fiber properties
  exist only in the page's own JS world, which extension content scripts do not see, so
  `entrypoints/x-bridge.content.ts` runs there (`world: 'MAIN'`). It writes each post as JSON (`XPost`:
  `{ work: WorkPayload, isWork }`, built by `toXPost` in `utils/x/post.ts`) into the article's `data-ad-post`
  attribute, and `x.content.ts` reads it (`readPost` in `utils/x/api.ts`). X reuses article elements for other
  posts while scrolling: the bridge re-reads an article when its permalink (`data-ad-post-key`) changes.
- **Media grid: X's Redux store, through the bridge.** A profile's Media tab (`/<handle>/media`, Photos:
  `?filter=photo`, Videos) is a grid of thumbnails with no article; the cells' props hold no post. The post is in the
  store: a provider above the cell has `memoizedProps.value.store` (14 levels up when checked), and
  `store.getState().entities.tweets.entities[<id>]` is the post object as above, normalized: `user` (and a repost's
  `retweeted_status`) is an id into `entities.users.entities` (`entities.tweets.entities`); `created_at` is ISO
  8601. The id comes from the cell's link. The bridge writes the same `data-ad-post` on the cell (`scanGrid`); a cell
  whose post is not in the store yet is read again on the next change.
- **Profiles: the page's schema.org JSON** (`script[data-testid="UserProfileSchema-test"]`).
- **Buttons and rows: the DOM** (`data-testid` attributes).

- **Import from X: lists scrolled through in the page.** My likes (`/i/history/likes`), bookmarks (`/i/history`,
  the other tab of the History page; `/<handle>/likes` and `/i/bookmarks` redirect there) and follows
  (`/<handle>/following`) are read by scrolling (`utils/x/import.ts`): posts as above, accounts from
  `[data-testid="UserCell"]` rows inside `[data-testid="primaryColumn"]` (the user id from the Follow button's test
  id `<id>-follow` / `<id>-unfollow`). My account is `store.getState().session.user_id` and its entry in
  `entities.users` (`screen_name`, `favourites_count`, `friends_count`), written by the bridge as `data-ad-me` on
  `<html>`. The end of a list: no spinner (`[role="progressbar"]`) and nothing new at the bottom; an empty list shows
  `[data-testid="emptyState"]`; after too many requests X shows a **Retry** button.

## Quick triage

| Symptom | Most likely cause | Look at |
|---|---|---|
| No panel and no Later buttons anywhere, articles have no `data-ad-post` | the bridge does not find the post object: React's fiber key or the prop name changed | `findTweet` in `entrypoints/x-bridge.content.ts` |
| `data-ad-post` is `""` on articles | the post object is found but lacks `id_str` / `user.id_str` (X renamed fields) | `toXPost`, `XTweet` in `utils/x/post.ts` |
| Saved works have no title / thumbnail, or the wrong type | `full_text`, `display_text_range`, `extended_entities.media` changed | `title`, `thumbnail`, `mediaType` in `utils/x/post.ts` |
| Panel does not appear on a post page | post URL format changed, or the post's article is not found | `getStatusId` in `utils/x/urls.ts`, `waitForPost` in `utils/x/api.ts` |
| Panel does not appear on a profile | profile URL format changed or the schema JSON changed | `getProfileHandle` (and its reserved-path list) in `utils/x/urls.ts`, `waitForProfile` in `utils/x/api.ts` |
| Panel on an X page that is not a profile (`/explore`, …) | a new top-level X page looks like a handle | `RESERVED` in `utils/x/urls.ts` |
| No Later buttons on posts | the media wrapper changed | `MEDIA_SELECTOR` in `utils/x/cards.ts` |
| Later button off the media's corner, or scrolls away with a carousel | media / carousel markup changed | `mediaBox`, `CAROUSEL_SELECTOR` in `utils/x/cards.ts` |
| No Later button on posts that quote another post | the quote box is no longer `div[role="link"]` | `QUOTE_SELECTOR`, `isInQuote` in `utils/x/cards.ts` |
| Import from X: "Sign in to X first" while signed in | the bridge finds no store or session (`writeMe`) | `writeMe`, `findStore` in the bridge |
| Import from X reads 0 or stops early | a list moved (URL), the rows' selectors, the spinner or the end changed | `listPath`, `scrollThrough`, `readFollowing` in `utils/x/import.ts` |
| No Later buttons on a profile's Media grid, cells have no `data-ad-post` | the cell selector, or the store (provider prop, `entities.tweets` shape) changed | `GRID_CELL_SELECTOR` in `utils/x/post.ts`, `findStore` / `storedTweet` in the bridge |
| Like / Bookmark no longer saves | button test ids changed | `LIKE_SELECTOR`, `BOOKMARK_SELECTOR` in `utils/x/facade.ts` |
| Like under a full-size photo / video saves nothing | the viewer is no longer an `aria-modal` dialog | `VIEWER_SELECTOR`, `postOf` in `utils/x/api.ts` |
| Follow no longer saves the artist | follow button test id changed | `FOLLOW_SELECTOR` in `utils/x/facade.ts` |
| Follow in "Who to follow" / a hover card saves nothing or a wrong name | user row markup changed | `USER_BOX_SELECTOR`, `artistFromBox` in `utils/x/facade.ts` |
| Queue opens a post but no panel | `/i/status/<id>` no longer redirects to the post | `url` in `toXPost` |

## Post object

The fields of `memoizedProps.tweet` that are used (`utils/x/post.ts`):

| Field | Use |
|---|---|
| `retweeted_status` | a repost (shown with "… reposted"): the work and the artist are this original post's |
| `id_str` | work `externalId` |
| `user.id_str` | artist `externalId` (numeric, permanent) |
| `user.screen_name` | artist `handle` (can be renamed) |
| `user.name` | artist `displayName` |
| `user.profile_image_url_https` | avatar: `_normal` (48px) replaced by `_400x400` |
| `extended_entities.media[]` | `type`: `photo`, `video`, `animated_gif`; `media_url_https`: `pbs.twimg.com/media/<id>.jpg`, a video's poster `pbs.twimg.com/amplify_video_thumb/…/<id>.jpg` |
| `created_at` | `Wed Oct 10 20:19:24 +0000 2018` → `publishedAt` (which copy of a merged work is the main); unparsable: left out |
| `full_text`, `display_text_range` | title: the shown text (the range drops the trailing media link), other `t.co` links removed, `&amp;` etc. decoded, the first non-empty line, at most 120 characters; its `#hashtags` → `tags` (categories) |

Not used yet: `quoted_status` (a quoted post is a box inside the post, `div[role="link"]`, not an article: the work
is the quoting post), `favorited` / `bookmarked`.

The work: a post with media (any `extended_entities.media`). `mediaType`: `Video` if any media is a video, else
`Animation` for a GIF, else `Image`. The thumbnail is the first media at `?format=jpg&name=small` (~680px). One work
per post, however many images it has.

## URLs

| Page | Pattern | Notes |
|---|---|---|
| Post | `/<handle>/status/<id>` | also `/photo/<n>`, `/video/<n>`, `/analytics` after it; `/i/status/<id>`, `/i/web/status/<id>` |
| Stable post link | `https://x.com/i/status/<id>` | redirects to the post: stored as the work `url`, used by the queue |
| Profile | `/<handle>` and its tabs (`/media`, `/with_replies`, `/reposts`, `/likes`, …) | handle: 1–15 letters, digits, `_`; case-insensitive |
| Stable profile link | `https://x.com/i/user/<userId>` | redirects to the profile: stored as `profileUrl` |
| Not profiles | `/home`, `/explore`, `/notifications`, `/messages`, `/search`, `/settings`, `/i/…`, … | `RESERVED` in `urls.ts` |
| Images | `pbs.twimg.com/…?format=jpg&name=small\|medium\|large\|orig` | no Referer needed; allowed in the API's image proxy |

## DOM selectors

| What | Selector | Where |
|---|---|---|
| Post | `article[data-testid="tweet"]` | bridge, `api.ts`, `cards.ts` |
| Post's permalink | the link around its `<time>`: `a[href*="/status/"] time` → parent | bridge (`data-ad-post-key`) |
| Media | `[data-testid="tweetPhoto"]`: a photo (inside its `a[href*="/photo/"]`) or a video's player | `cards.ts` |
| Several photos | `[data-testid="ScrollSnap-SwipeableList"]` around them (a horizontal carousel; profile tabs use the same test id outside posts) | `cards.ts` |
| Quoted post | `div[role="link"]` inside the article | `cards.ts` (its media are skipped) |
| Media grid cell | `li[role="listitem"][id^="verticalGridItem-"]` (ids like `verticalGridItem-0-profile-photo-grid-0`), with `a[href*="/status/"]` (`/<handle>/status/<id>/photo/1`) around an `img` (`pbs.twimg.com/media/<key>?format=jpg&name=360x360`) | bridge (`scanGrid`), `cards.ts` (`cellBox`) |
| Like | `[data-testid="like"]` (liked: `unlike`) | `facade.ts` |
| Media viewer | `[role="dialog"][aria-modal="true"]` (`/status/<id>/photo/1`, `/video/1`): a second action bar under the media, outside any article; its post is the URL's | `api.ts` (`postOf`, `VIEWER_SELECTOR`) |
| Bookmark | `[data-testid="bookmark"]` (bookmarked: `removeBookmark`) | `facade.ts` |
| Follow | `[data-testid="<userId>-follow"]` (following: `-unfollow`) | `facade.ts` |
| Unfollow confirmation | `[data-testid="confirmationSheetConfirm"]` (the sheet after `-unfollow`) | `facade.ts` (toast only) |
| User row / hover card | `[data-testid="UserCell"]`, `[data-testid="HoverCard"]`: profile link `/<handle>`, `[data-testid="User-Name"]`, `img[src*="/profile_images/"]` | `facade.ts` (`artistFromBox`) |
| Profile data | `script[data-testid="UserProfileSchema-test"]`: `mainEntity.identifier` (user id), `name`, `additionalName` (handle), `image.contentUrl` (400px avatar) | `api.ts` (`waitForProfile`) |

After navigating between profiles X keeps the previous profile's schema JSON for a moment (~0.3 s): only the one
whose handle matches the URL counts.

## Behaviour on X

- **Panel**: on a post page with media, the post (work and artist); on a post page without media, its author; on a
  profile, the artist. X renders the page after the URL changes, so the panel waits for the post or the profile
  (up to 10 s).
- **Later buttons** in the top left corner of the media of every post with media (feeds, profiles, search,
  replies) and of every cell of a profile's Media grid (beside the cell's link, so a click does not open the post),
  as on Pixiv's thumbnails; not on the post open in the panel. The button sits in the carousel for several
  photos (it stays while they scroll), in a photo's link box, or in a video's wrapper; the media of a quoted post
  are skipped.
- **Facade**: X's Like saves the work as Liked; Bookmark saves it as Later only if it is not in the library yet;
  Follow saves the artist as Watching (the open artist, or the one in a user row / hover card). Unlike moves a Liked
  work back to Later (any other status stays); removing a bookmark and unfollowing change nothing. The extension
  never clicks X's buttons itself. Every save is confirmed with a toast in the top right corner ("· already in
  library" when nothing changed); an unlike that changes nothing, removing a bookmark and a confirmed unfollow show a
  grey "↺ … on X" toast: "library unchanged".
- **Hotkeys** yield to X's own shortcuts (`L` like, `N` new post, …): a key is the extension's only when it has
  something to act on (the open work, the artist, `N` on a queued work). Shift+←/→ are always the queue's.
- Quoted posts are not handled: a quote's Later / Like belongs to the quoting post.

## Diagnosing

In DevTools of an x.com page (Console, top frame):

```js
// The bridge's output: each post's JSON ("" if it could not read it).
[...document.querySelectorAll('article[data-testid="tweet"]')].map(a => a.getAttribute('data-ad-post'))
// The fiber walk by hand (the page's own console sees React's properties).
const a = document.querySelector('article[data-testid="tweet"]');
let f = a[Object.keys(a).find(k => k.startsWith('__reactFiber$'))], d = 0;
while (f && !f.memoizedProps?.tweet) { f = f.return; d++; }
d, f?.memoizedProps?.tweet
document.querySelector('script[data-testid="UserProfileSchema-test"]')?.textContent
document.querySelectorAll('[data-testid="like"], [data-testid="bookmark"], [data-testid$="-follow"]')
```

- No `tweet` prop up the chain: look at the `memoizedProps` keys along the way for the new name.
- The prop is there but the JSON is wrong: compare its fields with the table above.

## When fixing

- Keep selectors as constants at the top of the file.
- Prefer `data-testid` and `href` over structure and styles.
- Update this file and the X section of [extension.md](extension.md).
