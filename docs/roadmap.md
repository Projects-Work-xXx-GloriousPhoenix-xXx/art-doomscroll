# Roadmap

What is planned, roughly in order. Done features are described in the other docs; this is only what is left.

## Categories

The server part is done ([categories.md](categories.md)). Left:

- **Extension:** the work's categories in the panel (× takes one off, + adds one), sending the tags of the page, and choosing
  a category for the Later queue, so ‹ › go through it only.
- **Site:** the Library's filter and grouping by category, and giving a category to many works at once.

## Platforms

- **Duplicates:** tune again once there are more works on other platforms (91% of the suggestions on about 7,000 works were
  right, thresholds kept: [duplicates.md](duplicates.md#tuning-on-the-real-catalog)); the vote thresholds wait for several
  users.
- **More platforms.** X, Danbooru, ArtStation and DeviantArt are done ([x-dependencies.md](x-dependencies.md),
  [danbooru-dependencies.md](danbooru-dependencies.md), [artstation-dependencies.md](artstation-dependencies.md),
  [deviantart-dependencies.md](deviantart-dependencies.md)); none planned next. Candidates for later: Bluesky,
  Tumblr, Newgrounds, Instagram.
  The extension is built for it ([extension.md](extension.md#adding-a-platform)):
  a `Platform` value, a page reader returning `WorkPayload`, a content script reusing the panel. The API takes the
  platform on every work and artist. Each platform needs its image hosts in the proxy allowlist
  ([api.md](api.md)) and its endpoints in a `*-dependencies.md` like [pixiv-dependencies.md](pixiv-dependencies.md).

## Later

- **Android app:** open Pixiv, X and the others in the app with the panel on the pages, without a browser and an
  extension. Idea: a Kotlin shell around GeckoView (Firefox's engine), which can run the Firefox build of the
  extension as a built-in one. To prove first: signing in to the platforms, and to our account
  (`browser.identity` needs a native replacement).
- **Store listings:** Chrome Web Store, Opera Add-ons, a public AMO listing (Firefox is signed unlisted now).
- **Notes on works** (artists have them): not sure they are needed; where to show them in the grid is open too.
