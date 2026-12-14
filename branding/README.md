# Branding

The icon sources. The site and the extension use PNGs rendered from them.

| File | What it is |
| --- | --- |
| `icon.svg` | The icon: an artwork card with a like badge and a card stack behind it, on a dark tile. Used at 48px and up (the extension's store and menu icons, the site's sign-in page and Apple touch icon). |
| `icon-transparent.svg` | For 16 and 32px: the card and the badge, bigger, with no tile and a transparent background. Browser tabs and toolbars can be dark or light, and a dark tile there reads as a black square. Also the site's `favicon.svg` and header logo. |
| `icon-popup.svg` | The simple drawing on a `#262626` tile, for the extension popup's header (inlined in `extension/entrypoints/popup/index.html`): on the popup's dark background the transparent icon looks lost. |
| `jar.svg`, `jar.png` | The cover of the donation jar (monobank): the icon without its tile, 1024×1024, with faint cards around it. The icon stays inside the middle circle, so a round crop keeps it. Rendered with a headless browser (`msedge --headless --screenshot=jar.png --window-size=1024,1024` on a page with the SVG). |
| `render.mjs` | Renders the PNGs into `site/public/icons` and `extension/public/icon`. |

Colors come from the site: the card `#f2f2f2`, the landscape `#3b82f6` (Queued), the sun `#f5b301` (Watching),
the like `#ff4d6d` (Liked), the tile `#141414` (the page background).

## Naming

- **Art Doomscroll**: everything people see: tab titles, the site's header and sign-in page, the extension's name
  and popup, store listings.
- **art-doomscroll**: identifiers only: the repository, package names, the Render host.

## After changing an icon

1. Run `node branding/render.mjs` and open the address it prints in any browser. The page draws every size and
   the script exits once the files are written.
2. If `icon-transparent.svg` changed, copy it to `site/public/favicon.svg`.
