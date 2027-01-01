<div align="center">

# art-doomscroll

**Save the art you scroll past on Pixiv, X, Danbooru, ArtStation and DeviantArt – and come back to it.**

A browser extension adds a small panel to Pixiv, X, Danbooru, ArtStation and DeviantArt: like, dislike or save a work for later, follow an artist, all
with one key. Everything goes into your own library, which you browse, search and filter on the
[site](https://art-doomscroll.onrender.com). Later, queue mode walks you through the works you saved, one by one, or one character at a time.

[![Latest release](https://img.shields.io/github/package-json/v/Projects-Work-xXx-GloriousPhoenix-xXx/art-doomscroll?filename=extension%2Fpackage.json&label=extension&color=3b82f6)](https://github.com/Projects-Work-xXx-GloriousPhoenix-xXx/art-doomscroll/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-22c55e)](LICENSE)
[![Site](https://img.shields.io/badge/site-art--doomscroll.onrender.com-ff4d6d)](https://art-doomscroll.onrender.com)

![.NET 11](https://img.shields.io/badge/.NET-11-512BD4?logo=dotnet&logoColor=white)
![Angular](https://img.shields.io/badge/Angular-22-DD0031?logo=angular&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-WXT-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Supabase-4169E1?logo=postgresql&logoColor=white)

[![How to use it](https://img.shields.io/badge/How%20to%20use%20it%20%E2%86%92-3b82f6?style=for-the-badge)](docs/usage.md)

</div>

## Install

[![Download for Chrome, Edge, Opera, Brave](https://img.shields.io/badge/Chrome%20%C2%B7%20Edge%20%C2%B7%20Opera%20%C2%B7%20Brave-download%20.zip-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white)](https://github.com/Projects-Work-xXx-GloriousPhoenix-xXx/art-doomscroll/releases/latest/download/art-doomscroll-chrome.zip)
[![Download for Firefox](https://img.shields.io/badge/Firefox-download%20.xpi-FF7139?style=for-the-badge&logo=firefoxbrowser&logoColor=white)](https://github.com/Projects-Work-xXx-GloriousPhoenix-xXx/art-doomscroll/releases/latest/download/art-doomscroll-firefox.xpi)

The buttons download the latest version. All versions and their changes are on the
[Releases](https://github.com/Projects-Work-xXx-GloriousPhoenix-xXx/art-doomscroll/releases) page.
The extension is not in the browsers' stores yet, so it is installed by hand:

### Chrome, Edge, Opera, Brave

1. Download the `.zip` and unzip it into a folder you will keep (the browser loads the extension from there).
2. Open the extensions page – `chrome://extensions`, `edge://extensions`, `opera://extensions` or
   `brave://extensions` – and turn on **Developer mode**.
3. Click **Load unpacked** and choose the unzipped folder.
4. Pin the extension to the toolbar and click it to **Sign in with Google**.

**Update:** when a new version is out, the toolbar icon shows ↑ and the popup says so. Download the new `.zip`,
unzip it over the same folder and press **Reload** on the extension's card.

### Firefox

1. Click the Firefox button above (or open the `.xpi` from Releases) in Firefox 140 or newer.
2. Allow the installation and confirm. The add-on is signed by Mozilla.
3. Click the toolbar icon to **Sign in with Google**.

**Update:** from 0.16.0 on Firefox updates the add-on by itself (about once a day). An older version: open the
newer `.xpi` the same way, once.

## Use

- **On Pixiv:** open any artwork. The panel in the bottom-right corner saves the work and its artist; hotkeys
  `L` like, `D` dislike, `Q` later, `Shift+F` follow the artist. Thumbnails get **⏱ Later** buttons.
- **On X:** open a post with a picture or a video; the same panel and hotkeys. Posts in the feed get **⏱ Later**
  buttons on their media, and so does a profile's Media grid. X's own Like, Bookmark and Follow save too.
- **On Danbooru:** open a post; the same panel and hotkeys, **⏱ Later** on thumbnails. The artist is the post's
  artist tag. Danbooru's Favorite saves too.
- **On ArtStation:** open a project; the same panel and hotkeys, **⏱ Later** on thumbnails. ArtStation's Like and
  Follow save too.
- **On DeviantArt:** open a deviation; the same panel and hotkeys, **⏱ Later** on thumbnails. DeviantArt's Add to
  Favourites and Watch save too.
- **Copies:** open a picture you already saved on another platform and the panel says so, with **Same** to merge
  them.
- **Import:** the popup's **Import** (from Pixiv, X, Danbooru, ArtStation or DeviantArt) brings in your bookmarks, likes, favorites and followed artists, with a
  preview first.
- **On the site:** [art-doomscroll.onrender.com](https://art-doomscroll.onrender.com) – your works and artists,
  by status, with search; merge a work or an artist saved twice (the site also suggests likely pairs). Settings has
  export, import and account deletion.

Hotkeys, the queue order, the Undo time and whether the sites' own buttons save too can be changed in the extension's settings (⚙ in the popup).

Everything else – queue mode, undo, all hotkeys, the site – is in the **[user guide](docs/usage.md)**.

## Privacy

The extension reads only Pixiv, X, Danbooru, ArtStation and DeviantArt pages and sends what you save and, signed in, its settings, plus the IDs, links and thumbnails it needs to
show what is already in your library (not stored). See the
[privacy policy](https://art-doomscroll.onrender.com/privacy).

## For developers

| Part | Stack | Docs |
|---|---|---|
| `extension/` | WXT, TypeScript, Manifest V3 | [docs/extension.md](docs/extension.md) |
| `site/` | Angular | [docs/site.md](docs/site.md) |
| `backend/` | ASP.NET Core Minimal API, EF Core, PostgreSQL | [docs/api.md](docs/api.md) |
| Hosting | Render (one Docker service: API and site), Supabase | [docs/deployment.md](docs/deployment.md) |

What's planned: [docs/roadmap.md](docs/roadmap.md).

Bugs and ideas: [Issues](https://github.com/Projects-Work-xXx-GloriousPhoenix-xXx/art-doomscroll/issues).
