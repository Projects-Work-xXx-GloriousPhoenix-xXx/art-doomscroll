# Roadmap

What is planned, roughly in order. Done features are described in the other docs; this is only what is left.

## Next

- **Mobile layout for the site.** Only the image grids adapt now. The top bar, tabs, Group, search, Artists rows
  and menus, Settings and Statistics need narrow-screen layouts.

## Platforms

- **More platforms: X first, then others.** The extension is built for it ([extension.md](extension.md#adding-a-platform)):
  a `Platform` value, a page reader returning `WorkPayload`, a content script reusing the panel. The API takes the
  platform on every work and artist. Each platform needs its image hosts in the proxy allowlist
  ([api.md](api.md)) and its endpoints in a `*-dependencies.md` like [pixiv-dependencies.md](pixiv-dependencies.md).
- **Merging artists.** One person often has a profile on several platforms. Planned endpoints (see the tree in
  [api.md](api.md)): `POST /artists/{id}/profiles` (attach a profile from another platform) and
  `POST /artists/{id}/merge/{otherId}` (two artists become one: profiles, works and library entries move over). These
  change the shared catalog, so who may do it needs deciding. The site gets the UI (Artists menu).
- **Merging works.** The same picture posted on Pixiv and X is two works now. Merging keeps one entry in the library
  with both links (and one status). Needs a model change: a work with several platform sources.

## Later

- **Bulk actions on the site:** select works or artists, then change their status or remove them.
- **Store listings:** Chrome Web Store, Opera Add-ons, a public AMO listing (Firefox is signed unlisted now).
- **Notes on works** (artists have them): where to show them in the grid is open.
- **Extension settings** (rebinding hotkeys, queue order, Undo time) and, once they exist, keeping them on the
  server so they follow the account.
