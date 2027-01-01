# Categories

What a work shows: a **character**, a **series**, or anything of the user's **own** ("Backgrounds"). Characters and series
come from the sites' tags by themselves; the user corrects them by hand. The queue and the Library can then be narrowed
to one category. Built so far: the server and
the extension ([extension.md](extension.md#categories)). Next: the site's Library ([roadmap.md](roadmap.md)).

## Where a category comes from

1. **The work's tags** (`Work.Tags`; null: not read yet), normalized by `TagNames`: one form of wide and narrow letters, lower
   case, `_` for spaces, no `#`; Pixiv's popularity marks ("1000users入り") are dropped.
   - `POST /works` takes them optionally (`tags`), and so does the import.
   - Works saved without them: `TagWorker` reads them from the site's public JSON, without an account. Only Pixiv
     (`/ajax/illust/<id>`) and Danbooru (`/posts/<id>.json`) answer a server; for the others the extension sends them, with a save
     or when a work saved earlier is opened (`needsTags` of `GET /works/lookup`).
2. **What a tag means** (`TagDictionary`): Danbooru's public dictionary, asked once per tag and remembered in `TagNames`,
   also when the answer is "nothing". Only tag names are sent.
   - A Danbooru tag with that very name decides by its kind: character, copyright (our series), anything else is no category.
   - Otherwise its wiki pages that list the name among their other names (Pixiv's Japanese tags are there). If a general tag
     is among them, no category ("桜" is the flower too). Characters go before series ("フリーレン" is both). A name several
     characters share goes to the best known one only if it has ten times the posts of the next ("アリス": none).
   - `original` and Danbooru's "request" tags are no series.
3. **The category** (`Category`): one per Danbooru tag (`Key`), shared by everyone; `WorkCategory` ties it to catalog works.

## By hand

- `UserWorkCategory`: a category I added to a work, or took off it (`Removed`). Only my library changes, and tags never undo it.
- Own categories have a `UserId`, and a name unique for that user whatever the case. A name typed by hand finds an existing
  category first: mine, then a shared one.
- A **merged work** is one: it has what any of its copies has, without what I took off any of them. A change is written to every
  copy, so it survives a split.
- The changes go with the library entry when the work is removed. The export carries them, the import restores them where
  there is no change yet.

Everything that reads a library's categories goes through `LibraryCategories.Entries`.

## The worker

`TagWorker` (`Features/Categories/`, background), with the database as the queue; a saved work wakes it:

- **Tags into categories** first: works with `CategorizedAt` null and tags, 50 at a time. A work whose tags are all known gets its
  categories in `POST /works` itself.
- **Reading tags:** works without them, the ones saved for later first, then the newest; 10 at a time, taken by moving
  `TagsCheckAt` an hour ahead (`FOR UPDATE SKIP LOCKED`), a second between requests: 7,000 works take 2 to 3 hours. `404`:
  no tags. Anything else but success: tomorrow, and the rest of that batch on that site too.
- Settings: `Tags` (`Enabled`, `BatchSize`, `CategorizeBatchSize`, `DelayMs`, `IdleSeconds`, `StartDelaySeconds`).

A tag's meaning is not asked again. To ask again, delete its row in `TagNames` and set `CategorizedAt` to null for the works that
have it.

## Limits

- It is as good as the tags: a Pixiv work tagged only with its series gets only the series.
- X posts often have no tags; DeviantArt's and ArtStation's are free words. There the categories are mostly by hand.
- Names are Danbooru's, in Latin letters.
