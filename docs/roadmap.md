# Roadmap

What is planned, roughly in order. Done features are described in the other docs; this is only what is left.

## Platforms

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
- **Merging artists.** One person often has a profile on several platforms. Planned endpoints (see the tree in
  [api.md](api.md)): `POST /artists/{id}/profiles` (attach a profile from another platform) and
  `POST /artists/{id}/merge/{otherId}` (two artists become one: profiles, works and library entries move over). These
  change the shared catalog, so who may do it needs deciding. The site gets the UI (Artists menu).
- **Merging works.** The same picture posted on Pixiv and X is two works now. Merging keeps one entry in the library
  with both links (and one status). Needs a model change: a work with several platform sources.
- **Copy checker.** The system finds likely duplicates, I check them by hand and decide; merging (above) is what
  a confirmed pair turns into. Candidates:
  - artists: the same handle or display name on another platform, links between profiles (an X bio linking the
    Pixiv profile, Pixiv's own X link), similar avatars;
  - works: the same picture by its thumbnail (a perceptual hash, stored with the work), the same artist (or a
    candidate pair of artists) and a close date.

  A page on the site lists the pairs side by side (avatars or thumbnails, names, platforms, why they matched) with
  Merge, Not a duplicate (remembered, never suggested again) and Skip. The check runs on the server, after a save and
  in the background for what is already in the library.

## Later

- **Bulk actions on the site:** select works or artists, then change their status or remove them.
- **Store listings:** Chrome Web Store, Opera Add-ons, a public AMO listing (Firefox is signed unlisted now).
- **Notes on works** (artists have them): where to show them in the grid is open.
- **Extension settings** (rebinding hotkeys, queue order, Undo time) and, once they exist, keeping them on the
  server so they follow the account.
