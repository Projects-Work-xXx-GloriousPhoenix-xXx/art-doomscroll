# Roadmap

What is planned, roughly in order. Done features are described in the other docs; this is only what is left.

## Platforms

- **Duplicates and merging — next, before more platforms.** The same artwork on Pixiv and X is two works, the same
  person two artists. Designed in [duplicates.md](duplicates.md): Report Duplicate (manual) and Confirm Duplicates
  (the system suggests by perceptual hash) are two ways into one system; a "same" merges at once in my library and
  counts as a vote for the shared catalog; every merge is reversible. Steps: groups and personal merges → votes and
  catalog merges → detection. Step 1 is built (merges in my library on the site and in the panel, Conflicts, undo,
  Possible duplicates from titles and names), step 2 (roles, votes, catalog merges, Moderation) and step 3 (picture
  hashes, Confirm Duplicates in the panel); left: Confirm Duplicates on the site's tiles, pictures as a signal for
  artists.
- **More platforms.** X is done ([x-dependencies.md](x-dependencies.md)); next: Danbooru, DeviantArt, ArtStation.
  The extension is built for it ([extension.md](extension.md#adding-a-platform)):
  a `Platform` value, a page reader returning `WorkPayload`, a content script reusing the panel. The API takes the
  platform on every work and artist. Each platform needs its image hosts in the proxy allowlist
  ([api.md](api.md)) and its endpoints in a `*-dependencies.md` like [pixiv-dependencies.md](pixiv-dependencies.md).
- **Import from X.** As Import from Pixiv ([extension.md](extension.md#import-from-pixiv)), which already brings
  Pixiv bookmarks (→ Liked) and followed artists (→ Watching): X likes and bookmarks with media → works (likes →
  Liked, bookmarks → Later unless already liked), follows → artists Watching. Opened from the popup and the site's
  Settings, with the same preview and `POST /me/import`. X has no public API for it: the lists would be read from
  x.com itself (the Likes tab of my profile, `/i/bookmarks`, `/<me>/following`), scrolled to the end through the
  bridge, so it is slow and needs an `x-dependencies.md` section. Open: whether Pixiv likes (♥, apart from
  bookmarks) can be listed at all.
  The popup changes with it (an import button per platform, or one Import with a choice), and then: **Sign out** is
  a small grey link in the popup's footer, easy to miss; make it a visible button (outlined, as Import).

- **Later buttons on X's Media grid.** A profile's Media tab (`/<handle>/media`, `?filter=photo` / `video`) shows
  posts as a grid of square thumbnails with no article, so the feed's **⏱ Later** buttons do not appear there. Add
  them as on Pixiv's thumbnails. Seen in a saved page (December 2026): cells are `li[role="listitem"]` with ids
  like `verticalGridItem-0-profile-photo-grid-0`, each linking to `/<handle>/status/<id>/photo/1`. The post's data
  (artist, media type) is not in an article there, so it is read through the bridge or fetched by id; the video
  filter's grid is to be checked on the live page. Then a section in [x-dependencies.md](x-dependencies.md).

## Later

- **Bulk actions on the site:** select works or artists, then change their status or remove them.
- **Store listings:** Chrome Web Store, Opera Add-ons, a public AMO listing (Firefox is signed unlisted now).
- **Notes on works** (artists have them): where to show them in the grid is open.
- **Extension settings** (rebinding hotkeys, queue order, Undo time) and, once they exist, keeping them on the
  server so they follow the account.
