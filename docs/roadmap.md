# Roadmap

What is planned, roughly in order. Done features are described in the other docs; this is only what is left.

## Platforms

- **Duplicates: tune again on a bigger catalog** (about a thousand works or several users): checked on 195 works,
  thresholds kept ([duplicates.md](duplicates.md#tuning-on-the-real-catalog)); the vote thresholds wait for real
  votes.
- **Import from DeviantArt** (favourites, watched artists), as from the other platforms.
- **More platforms.** X, Danbooru, ArtStation and DeviantArt are done ([x-dependencies.md](x-dependencies.md),
  [danbooru-dependencies.md](danbooru-dependencies.md), [artstation-dependencies.md](artstation-dependencies.md),
  [deviantart-dependencies.md](deviantart-dependencies.md)); none planned next.
  The extension is built for it ([extension.md](extension.md#adding-a-platform)):
  a `Platform` value, a page reader returning `WorkPayload`, a content script reusing the panel. The API takes the
  platform on every work and artist. Each platform needs its image hosts in the proxy allowlist
  ([api.md](api.md)) and its endpoints in a `*-dependencies.md` like [pixiv-dependencies.md](pixiv-dependencies.md).

## Later


- **Store listings:** Chrome Web Store, Opera Add-ons, a public AMO listing (Firefox is signed unlisted now).
- **Notes on works** (artists have them): where to show them in the grid is open.
- **Extension settings on the server,** so they follow the account to another browser (they are kept in the
  browser now: [extension.md](extension.md#settings)).
