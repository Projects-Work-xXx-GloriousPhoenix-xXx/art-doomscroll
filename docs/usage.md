# User guide

How to use art-doomscroll: the extension on Pixiv, X, Danbooru, ArtStation and DeviantArt, and the [site](https://art-doomscroll.onrender.com).
Installation is in the [README](../README.md#install).

- [Signing in](#signing-in)
- [Statuses](#statuses)
- [The panel](#the-panel)
- [Hotkeys](#hotkeys)
- [Later buttons on thumbnails](#later-buttons-on-thumbnails)
- [The sites' own buttons](#the-sites-own-buttons)
- [Notifications](#notifications)
- [Undo](#undo)
- [Queue mode](#queue-mode)
- [Updating the extension](#updating-the-extension)
- [Extension settings](#extension-settings)
- [The site](#the-site)
- [Settings](#settings)
- [Import from Pixiv](#import-from-pixiv)
- [Import from X](#import-from-x)
- [Import from Danbooru](#import-from-danbooru)
- [Import from ArtStation](#import-from-artstation)
- [Import from DeviantArt](#import-from-deviantart)
- [Questions](#questions)

## Signing in

Click the extension's icon in the toolbar → **Sign in with Google**. The popup then shows your counts,
**Open library** (the site, already signed in), **Import** and **Sign out**. Point at your picture to see which account
it is; the extension's version is in the bottom corner.

The server is on a free plan: if nobody has used it for a while, the first sign-in can take up to a minute while it
starts. The popup shows that it is waiting.

## Statuses

| | | |
|---|---|---|
| **Works** | ⏱ **Later** – look at it properly later | ♥ **Like** · ✕ **Dislike** |
| **Artists** | ⏱ **Later** – check out their other works | ★ **Follow** · ✓ **Seen** – looked, not for me |

Dislike and Seen are worth setting too: the site shows them, so you know what you have already been through.

## The panel

On a Pixiv artwork page, an X post with a picture or a video, a Danbooru post, an ArtStation project or a DeviantArt deviation, a panel appears in the bottom-right corner:

```text
┌──────────────────────────────────────────┐
│ Night city                            ⌨  │   hover ⌨ for the list of hotkeys
│ by Artist B              In library ›    │   the artist's works on the site
│ [ ⏱ Later ] [ ★ Follow ] [ ✓ Seen ]      │   the artist
│ [ ⏱ Later ] [ ♥ Like ] [ ✕ Dislike ]     │   the work
│ ( Frieren × ) ( Backgrounds × ) ( + Add )│   its categories
└──────────────────────────────────────────┘
```

- Click a status to set it; the active one is highlighted. Click it again to remove the work (or artist) from
  your library.
- The panel already knows what you have saved: open a work you liked last week and **♥ Like** is lit.
- On an artist's profile page only the artist row is shown. On X, a post without media shows its author the same
  way.
- **In library ›** appears once the artist is saved and opens their works on the site.
- **Categories** of a saved work: its characters and series, found by the site's tags (for a new tag this takes a few
  seconds). **×** takes one off; **+ Add** adds a character, a series or a category of your own ("Backgrounds"): pick from the
  list or type a new name and press Enter. What you change by hand stays.
- **⧉** (next to ⌨) reports a duplicate: the same work you saved elsewhere, say this X post on Pixiv. Paste the link
  of the other copy, **Find**, **Merge**: they become one work in your library (the other copy must be saved
  already; this one is saved with its status if it is not). **Undo** splits them again. On a work already merged,
  ⧉ shows what it is merged with, each with **Split off**.
- **Looks like a work in your library:** when the open picture is the same as one you already saved (say on the
  other platform), the panel shows it with **Same** (merge them, as ⧉ does; **Undo** splits them) and **Not same**
  (never suggested again).

- **–** in the corner minimizes the panel to a small button, on every page until you click it. Hotkeys keep working.
- **Page not found:** when a site no longer shows a work (deleted or private), the panel stays. If the work is in your
  library you can still change its status or remove it, and **›** goes on through the queue.
- **No panel on a site (Firefox)?** Open the extension's popup: if Firefox keeps it off some sites, it says so. Press
  **Allow** and reload the page.

## Hotkeys

The defaults (change them in the [extension settings](#extension-settings)):

| | Later | Like / Follow | Dislike / Seen |
|---|---|---|---|
| Work | `Q` | `L` | `D` |
| Artist | `Shift+Q` | `Shift+F` | `Shift+S` |

- `N` / `Shift+N` (or `Shift+→` / `Shift+←`): next / previous work in the [queue](#queue-mode).
- `Ctrl+Z`: [undo](#undo) the last change, while the undo bar is shown.
- Hotkeys work in any keyboard layout and are ignored while you type (comments, search).
- On X a key is the extension's only when there is something for it (a work or an artist in the panel, a queue);
  otherwise X's own shortcuts work as usual.
- Pressing a status key twice does not remove anything; removing is a click on the active button.
- A site's own key gets in the way (ArtStation's `L`, Danbooru's `Shift+F`)? Set another key, or turn the hotkeys
  off on that site, in the [extension settings](#extension-settings).

## Later buttons on thumbnails

Thumbnails and artist cards all over Pixiv (recommendations, the author's other works, feeds, profiles), and the
pictures and videos of posts all over X (feeds, profiles, search, replies, a profile's Media grid), get a small
**⏱ Later** button in the
top left corner: save a work or an artist for later without opening it. Clicking **✓ Queued** right after undoes
it. Thumbnails of works already in your library show their status (**✓ Liked**).

## The sites' own buttons

**Pixiv:** the bookmark (♥) and **Follow** buttons save to your library too: bookmarking a work makes it **Liked**,
following an artist sets **★ Follow**. The other way round, **♥ Like** in the panel (or `L`) also bookmarks
the work on Pixiv. Dislike and removing a Like do not touch Pixiv's bookmarks.

**X:** **Like** makes a work **Liked** (also the Like under a full-size picture or video), **Bookmark** saves it
for **Later** if it is not in your library yet, **Follow** sets **★ Follow** (also in "Who to follow" and the card
that shows when you point at a name). Removing a Like moves a liked work back to **Later**; removing a bookmark and
unfollowing change nothing in your library. The extension never presses X's buttons itself.

Any of this can be turned off: **Linked buttons** in the [extension settings](#extension-settings).

## Notifications

What the sites' own buttons saved is confirmed in the top right corner: **♥ Liked**, **⏱ Queued**,
**★ Now following**, with the picture or avatar. "· already in library" means nothing changed; a grey **↺** one
means an action was taken back on X and your library kept what it had. At most three are shown; point at one to
keep it, click to close it.

## Undo

After a change in the panel an undo bar shows for 8 seconds (or 5, 15, 30: the
[extension settings](#extension-settings)):

```text
┌──────────────────────────────────────────┐
│ Work: ⏱ Later → ♥ Like          [ Undo ] │
└──────────────────────────────────────────┘
```

**Undo** or `Ctrl+Z` puts things back: the previous status, or the work is removed if it was just saved, or a
removed work comes back with its dates (and an artist with their note), or a merge is split again. Changes made with the sites' own buttons
have no undo: it would not undo the bookmark or like on the site.

## Queue mode

Everything saved as **⏱ Later** forms a queue, oldest first, one per site (Pixiv's on Pixiv, X's on X). When it is not empty, a bar above the panel shows it, and on pages
without a panel (home, search, tags) the bar is there by itself:

```text
┌──────────────────────────────────────────┐
│ [ ‹ ]       3 left in queue ▾     [ › ]  │   "2 of 3" on a queued work
└──────────────────────────────────────────┘
```

Press `N` (or **›**) to open the first queued work, decide – `L`, `D`, follow the artist – and press `N` again for
the next one. If the bar says **Queue didn’t load**, the server did not answer: press **Retry**. On a queued work `→` / `←` move through the queue too. Decided works leave the queue.

**One character at a time:** click the text in the middle of the bar and choose a category (or **No category**). The arrows and
`N` then go through that part only, on every page of the site, until you choose **Everything**.

## Updating the extension

Firefox updates the extension by itself. In Chrome (and Edge, Opera, Brave) a new version shows ↑ on the toolbar
icon and a bar at the top of the popup: **Download** opens the release; unzip it over the same folder and press
**Reload** on the extensions page. × hides the bar until the next version.

## Extension settings

The ⚙ in the extension's popup opens its settings in a tab. Every change applies at once, on open tabs too:

- **Hotkeys:** click an action's key and press the new one (a letter or a digit, with or without Shift). A key
  another action has is refused; **Reset hotkeys** brings back the defaults.
- **Linked buttons:** whether the sites' own buttons and the extension's act together. Three links, all on at first: a like,
  bookmark or favorite on a site saves the work; a follow or watch on a site saves the artist; **♥ Like** in the extension
  bookmarks on Pixiv. With one off, a click counts only where you made it.
- **Hotkeys off on** a site: there the site's own keys work as usual; `Ctrl+Z` still undoes.
- **Later queue:** oldest first (the order you queued) or newest first, from the next page you open.
- **Undo:** how long the undo bar stays: 5, 8, 15 or 30 seconds.

Signed in to the extension, the settings are kept with your account: in another browser they arrive when you sign
in there (or within a few minutes, or when you open the settings). The last change wins.

## The site

[art-doomscroll.onrender.com](https://art-doomscroll.onrender.com) – sign in with the same Google account
(or use **Open library** in the extension's popup).

- **Library:** your works as a grid. Tabs by status (keys `A` all, `L`, `Q`, `D`), search by title or artist,
  pages. A tile opens the work on Pixiv, X, Danbooru, ArtStation or DeviantArt; videos and animations have a badge. Hover a tile to change its status (♥ ⏱ ✕) or remove it (🗑); you have
  8 seconds to undo a removal (**Undo** or `Ctrl+Z`). **Group** splits the pages by the day added, the day of
  the last change (when you liked it), by artist, by platform or by category; the choice is remembered. **Filter** shows only one platform and/or one kind (pictures,
  animations, videos); the tab counts follow it. **Select** lets you pick many tiles
  (click, `Shift`+click for a range, or **Select page**) and like, queue, dislike or remove them at once, or give them a category (**Category…**); the picks
  stay while you change pages, tabs or search. `Esc` or **Done** leaves it.
- **Categories:** the line under a tile's artist names its characters, series and your own categories. Click it to take one off
  (×) or add one: pick from the list, or type a new name and press Enter. **Category** in the toolbar shows one of them only,
  or the works with **No category**; your own ones can be renamed and deleted there (the works stay).
- **Duplicates:** saved the same work twice (on Pixiv and on X)? **⧉** on its tile, then click the other copy (search
  or go to another page if it is not in sight; or **Paste a link** to it), **Merge**: they become one tile, with an icon per platform next to the artist. Artists: **⋯ → Merge with…** and pick
  the other one by name. Only your library changes, and **Undo** is offered right after. Later, **⧉** on a merged
  tile (or **⋯ → Merged artists…**) lists the copies: **Split off** takes one out again. If the two had different
  statuses, the tile says **Conflict** and **Conflicts** appears in the top bar: pick the status to keep.
  The site also looks for copies itself: when it finds works by the same artist with similar titles on two platforms,
  works with the same picture, or one artist on two platforms (or two artists with the same works), **Duplicates**
  appears in the top bar and those tiles say **⧉ Duplicate?**. **Same** merges the two, **Not same**
  hides them for good. Three or more that look alike are one card: tick the ones that are the same and **Merge
  selected** (the rest is kept apart), or **None are the same**. For two artists with **works in
  common**, click those words to see the works. Any answer can be undone on the page until you
  refresh it (**↻** or `R`, which clears the answered ones). The same comic in another language or without text is worth a **Same**: you have seen it, and every link
  stays. Another page or episode with a similar cover is **Not same**.
  Your merges and answers also count as votes: when enough people say two works (or artists) are the same, or a
  moderator agrees, they are merged for everyone, and your copies are merged too (unless you said "not the same").
  Saving another copy of such a work later joins it to yours at once. Split off on such a work tells the moderators
  you disagree.
- **Unavailable:** authors sometimes delete or hide works. When a picture is gone from its site (checked about once a
  month, and once more some days later), **Unavailable** appears in the top bar. **Open** the work to check, then
  **Keep** it (it stays in your library without a picture) or **Remove** it; tick several to answer at once. If the
  work is still there with a new picture, save it again with the extension.
- **Artists:** your artists with their latest works. Tabs (`A`, `W` watching, `Q`, `S`), search; **N works ›**
  shows only that artist's works in the Library. The **⋯** menu of a row changes the status, adds or edits a note
  (shown under the name) and removes the artist; their works stay in the Library. **Select** works as in the
  Library: pick rows, then Follow, Later, Seen or Remove them at once.
- **Search** finds Japanese titles and names from romaji too (`mi` also finds `み`, `ミ`) and suggests similar
  results for typos.
- **Statistics:** how many works and artists, liked share, a heatmap of the last year (point at a day for its
  counts), works added per month, your top artists, the platforms your saved copies come from, and which platforms
  works are saved from together (how many are merged). An import counts as one day.
- **Refresh** (or `R`) reloads after changes made in the extension.

## Settings

The account menu (your avatar, top right) → **Settings**:

- **Sessions:** where you are signed in (site and extension, browser and system). Sign out a device, or all
  other devices at once.
- **Export and import:** download your library as a JSON file; import such a file – drop it on the card or click
  to choose it. You see what will be added before anything changes; what you already have keeps its status
  unless you tick "Update statuses and notes that are newer in the file".
- **Import from Pixiv**, **X**, **Danbooru**, **ArtStation** and **DeviantArt:** see [below](#import-from-pixiv).
- **Lists:** infinite scroll in Library and Artists instead of pages, on phones and on computers apart. Kept with your
  account, like the last **Group** in Library: the same in every browser.
- **Clear library:** remove works and artists by status, from every platform or only the ones you tick under
  **From** (a merged work loses only its copies there; an artist goes only if all its profiles are there).
  **Select all** ticks every status at once. You
  have 10 seconds to undo.
- **Support Art Doomscroll:** a donation through monobank (any card, Apple Pay, Google Pay). The same link is in
  the account menu and in the extension's popup.
- **Delete account:** ends every session at once and deletes the account with the whole library 30 days later.
  Until then, signing in on the site offers **Restore account**, which brings everything back. Export first if you
  want a copy.

## Import from Pixiv

Already have bookmarks and followed artists on Pixiv? Bring them in at once: extension popup → **Import** →
**From Pixiv** (or Settings on the site → Import from a site → *Pixiv*). Pixiv opens with a dialog:

1. Choose what to import – public bookmarks, private bookmarks, followed artists – with their counts.
2. The extension reads them from Pixiv (a progress bar; a few thousand bookmarks take under a minute).
3. You see what is new and what is already in your library; nothing has changed yet.
4. **Import:** bookmarks become ♥ **Liked**, followed artists ★ **Follow**. What you already had keeps its status,
   so a bookmarked work you disliked stays disliked. Deleted works are skipped.

You need to be signed in to both Pixiv and the extension. Importing again later only adds what is new.

## Import from X

The same for X: extension popup → **Import** → **From X** (or Settings on the site → Import from a site → *X*). X opens with a
dialog:

1. Choose likes, bookmarks and followed accounts.
2. X has no quick way to list them, so the tab scrolls through each list itself and moves between your Likes,
   Bookmarks and Following pages. A few thousand take several minutes: leave the tab open and on its own.
3. You see what is new; nothing has changed yet.
4. **Import:** likes become ♥ **Liked**, bookmarks ⏱ **Later** (♥ **Liked** if you liked them too), followed accounts
   ★ **Follow**. Only posts with pictures or videos become works. What you already had keeps its status.

If X stops loading ("Something went wrong", too many requests), the extension retries a few times and then stops:
try again later; importing again only adds what is new.

## Import from Danbooru

Favorites on Danbooru: extension popup → **Import** → **From Danbooru** (or Settings on the site → Import from a
site → *Danbooru*). Danbooru opens with the same dialog: your favorites with their count → read (a few thousand take under a
minute) → what is new → **Import**: they become ♥ **Liked**. You need to be signed in to Danbooru.

## Import from ArtStation

Likes and followed artists on ArtStation: extension popup → **Import** → **From ArtStation** (or Settings on the site
→ Import from a site → *ArtStation*). ArtStation opens with the same dialog: your likes and followed artists with their counts
→ read (a few thousand take a minute or two) → what is new → **Import**: likes become ♥ **Liked**, followed artists
★ **Follow**. You need to be signed in to ArtStation.

## Import from DeviantArt

Favourites and watched artists on DeviantArt: extension popup → **Import** → **From DeviantArt** (or Settings on the
site → *Import from DeviantArt*). DeviantArt opens with the same dialog: your favourites and watched artists with
their counts → read (DeviantArt is slower: a thousand favourites take a few minutes) → what is new → **Import**:
favourites become ♥ **Liked**, watched artists ★ **Follow**. You need to be signed in to DeviantArt.

## Danbooru

The panel works on Danbooru posts as on Pixiv; **⏱ Later** is on every thumbnail. Danbooru has no artist accounts,
so the artist is the post's artist tag: **Follow** on a post follows that tag, and the panel on the artist's page
(or on a search for that tag alone) shows it too. Posts without an artist tag are saved under "Unknown artist".
Danbooru's Favorite (the heart under the picture, or `F`) also saves the post as ♥ **Liked**; older favorites
come in with Import from Danbooru. On a post page `Shift+F` follows the artist (Danbooru's own `Shift+F`,
unfavorite, is replaced there).

## ArtStation

The panel works on ArtStation projects as on Pixiv, and on a profile it shows the artist; **⏱ Later** is on every
thumbnail (top left). A project with several pictures is one work, shown by its cover. ArtStation's own **Like**
saves the project as ♥ **Liked**, and **Follow** follows the artist. On a project page `L` is the panel's Like
(ArtStation's own `L` is replaced there: like with its button).

## DeviantArt

The panel works on DeviantArt deviations as on Pixiv, and on a profile it shows the artist; **⏱ Later** is on every
thumbnail (top left). DeviantArt's own **Add to Favourites** saves the deviation as ♥ **Liked**, and **Watch** by its
author (or on the profile) follows the artist. Older favourites and watched artists come in with Import from
DeviantArt.

## Questions

**The panel does not appear.** Reload the Pixiv, X, Danbooru, ArtStation or DeviantArt tab once after installing or updating the extension. The panel
is shown on artwork, post and profile pages; elsewhere there is only the queue bar, when something is queued.

**A picture from X does not show on the site.** An ad blocker may hide some X video previews; allow the site in it.

**The buttons are replaced with "Sign in via the extension popup".** You are signed out (or the session was ended
from Settings → Sessions). Sign in from the popup.

**Something looks wrong or broke.** Open an [issue](https://github.com/Projects-Work-xXx-GloriousPhoenix-xXx/art-doomscroll/issues).
