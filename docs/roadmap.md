# Roadmap

What is planned, roughly in order. Done features are described in the other docs; this is only what is left.

## Platforms

- **Duplicates: tune again on a bigger catalog** (about a thousand works or several users): checked on 195 works,
  thresholds kept ([duplicates.md](duplicates.md#tuning-on-the-real-catalog)); the vote thresholds wait for real
  votes.
- **More platforms.** X, Danbooru, ArtStation and DeviantArt are done ([x-dependencies.md](x-dependencies.md),
  [danbooru-dependencies.md](danbooru-dependencies.md), [artstation-dependencies.md](artstation-dependencies.md),
  [deviantart-dependencies.md](deviantart-dependencies.md)); none planned next. Candidates for later: Bluesky,
  Tumblr, Newgrounds, Instagram.
  The extension is built for it ([extension.md](extension.md#adding-a-platform)):
  a `Platform` value, a page reader returning `WorkPayload`, a content script reusing the panel. The API takes the
  platform on every work and artist. Each platform needs its image hosts in the proxy allowlist
  ([api.md](api.md)) and its endpoints in a `*-dependencies.md` like [pixiv-dependencies.md](pixiv-dependencies.md).

## Later

- **Store listings:** Chrome Web Store, Opera Add-ons, a public AMO listing (Firefox is signed unlisted now).
- **A button to support the author** (a donation link): where to put it (the site, the popup) is open.
- **Notes on works** (artists have them): not sure they are needed; where to show them in the grid is open too.
