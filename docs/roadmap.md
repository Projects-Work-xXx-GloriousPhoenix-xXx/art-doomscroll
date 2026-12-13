# Roadmap

What is planned, roughly in order. Done features are described in the other docs; this is only what is left.

## Platforms

- **Duplicates: tune on the real catalog.** All three steps of [duplicates.md](duplicates.md) are built; left are
  its open questions: the picture thresholds (`Hashes`), the title threshold and generic titles, the vote thresholds.
- **More platforms.** X, Danbooru and ArtStation are done ([x-dependencies.md](x-dependencies.md),
  [danbooru-dependencies.md](danbooru-dependencies.md), [artstation-dependencies.md](artstation-dependencies.md));
  next: DeviantArt.
- **Import from ArtStation:** my likes and followed artists, as from Pixiv, X and Danbooru.
  The extension is built for it ([extension.md](extension.md#adding-a-platform)):
  a `Platform` value, a page reader returning `WorkPayload`, a content script reusing the panel. The API takes the
  platform on every work and artist. Each platform needs its image hosts in the proxy allowlist
  ([api.md](api.md)) and its endpoints in a `*-dependencies.md` like [pixiv-dependencies.md](pixiv-dependencies.md).

## Later


- **Store listings:** Chrome Web Store, Opera Add-ons, a public AMO listing (Firefox is signed unlisted now).
- **Notes on works** (artists have them): where to show them in the grid is open.
- **Extension settings** (rebinding hotkeys, queue order, Undo time) and, once they exist, keeping them on the
  server so they follow the account.
