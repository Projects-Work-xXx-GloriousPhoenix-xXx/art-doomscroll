# Duplicates and merging

Design of finding and merging duplicate works and artists, agreed before writing code. Step 1 (merges in my
library) is built and described in [Step 1: groups in my library](#step-1-groups-in-my-library), with Possible
duplicates from text ([Step 1.5](#step-15-possible-duplicates-from-text)); step 2 (roles, votes, catalog merges,
moderation) in [Step 2: votes and the catalog](#step-2-votes-and-the-catalog); step 3 (picture hashes,
Confirm Duplicates in the panel and on the site's tiles, artists with works in common) in
[Step 3: pictures](#step-3-pictures). All built; the thresholds checked on the real catalog are in [Tuning](#tuning-on-the-real-catalog), what is left in [Open questions](#open-questions).

## The problem

- The same picture posted on Pixiv and X is two works; the same person with a Pixiv and an X profile is two artists.
- The catalog of works and artists is shared by all users (a library entry points to a catalog work). A merge in the
  catalog changes it for everyone, so a user cannot be trusted with it alone.
- Reviewing every pair by hand does not scale: this is a doomscroll, works come in by hundreds.

## One system, two ways in, two layers out

These are parts of one implementation, not alternatives.

**Two ways to mark a duplicate:**

- **Confirm Duplicates** (automatic): the system finds similar works (see Detection) and asks "Same / Not same?".
  - In the extension's panel: "Similar to 2 works: X, Pixiv (99%)" with thumbnails and **Same** / **Not same**.
  - On the site: on the work's tile and in a "To review" list.
  - One click, optional, never in the way of scrolling. Three platforms with the same work: all three shown,
    confirmed as one group.
  - Asked only of users who have at least one work of the pair in their library: they have seen it.
- **Report Duplicate** (manual): the user names the pair.
  - From a work's menu on the site and from the panel (the current work is filled in).
  - The other work: paste a link (Pixiv / X URL; the server parses platform and id; a work not in the catalog yet is
    kept as a link until someone saves it), or pick it from the library in a picker that shows first the works of
    the same artist and of their profiles on other platforms, then the rest by hash similarity. Not by date: dates
    differ between platforms.

**What a "yes, the same" does, the same for both ways:**

1. **In my library, at once.** The works become one entry for me: one status, both links. Nobody else is affected,
   so no moderation or trust is needed.
2. **In the catalog, by votes.** The answer is a vote. When a pair has enough votes from different users and no
   "Not same", it is merged in the catalog for everyone. Too few votes or a "Not same": it waits, or goes to manual
   review by an admin. A manual report is a vote too; if the pair already has the votes, the report closes itself.

**Every merge is reversible.** Rows are never deleted: works (and artists) are joined into a group, and every merge
is written to a log. A wrong merge is undone in one step. Without this the automatic layer would be risky.

- "Not same" is remembered: the pair is never suggested to that user again, and in the catalog it blocks the
  automatic merge.
- **Artists are stricter:** a merge moves all their works, so it needs more votes or an admin. A strong signal comes
  for free: two artists on different platforms with 2–3 works already merged are suggested as one.

## Detection

### Works: perceptual hashes first

| Approach | Catches | Misses | Cost |
|---|---|---|---|
| File hash (SHA-256) | byte-identical files only | any recompression or resize: useless here | ~0 |
| **Perceptual hash** (aHash, dHash, pHash/DCT) | the same picture resized, recompressed, slightly recolored, small signature | crops, mirroring, borders, big watermarks, another version (sketch → final) | 64 bits per work; compare by Hamming distance |
| Keypoints (ORB, SIFT) | crops, rotation, partial matches | — | heavy to store, pairwise comparison |
| Neural embeddings (CLIP, DINOv2) + `pgvector` | crops, edits, watermarks, sometimes versions | false matches on similar style | model 100–350 MB, ~50–200 ms per image on CPU |

- Start with **pHash + dHash**: the main case is one artwork reposted on Pixiv and X (resize, recompression). Same
  picture when ≤ ~8–10 of 64 bits differ; tune the threshold on the real library. Embeddings can be added later
  next to the hash if crops are missed.
- Our thumbnails suit it: Pixiv `540x540_70/..._master1200` and X `name=small` are the whole picture, not cropped.
  Pixiv `_custom1200` thumbnails (cropped by the author) are hashed from the whole picture instead. A miss to accept:
  video thumbnails (a frame, not the art).
- Hashes belong to catalog works: computed once per work, not per user.

### Suggestions in my library: text first

Before hashes (step 3) the server can already suggest pairs from my own library, from cheap signals, as a "Possible
duplicates" list on the site with **Same** (= Report duplicate) and **Not same** (remembered, never suggested
again):

- the same artist on two platforms (the same normalized handle or display name: `Cutesexyrobutts` on Pixiv and
  `cutesexyrobutts` on X) and similar titles (`pg_trgm`; X titles are the post's text, so "contains" counts too:
  `street fighter summer` and `street fighter summer スト…`);
- publish dates close together (hours or days) as a tie-breaker, not alone.

Built as [step 1.5](#step-15-possible-duplicates-from-text). Hashes (step 3) then add pairs the text misses and
raise confidence for the rest. Only suggestions: nothing is merged without a click.

### Artists: mostly text

- The same normalized handle or display name on another platform; fuzzy matches with `pg_trgm`.
- Links between profiles (an X bio linking the Pixiv profile, Pixiv's own X link).
- Shared merged works (above): the strongest signal. Similar avatars as a hint.

### Cost

- Per new work: download the thumbnail (50–150 KB, ~100–500 ms: most of the time), hash it (~5–20 ms), compare.
- Comparing against the whole catalog is cheap: `bit_count(a # b)` in Postgres, a full scan of 100k works in tens of
  ms. An index (BK-tree) only at millions. Narrow first to the artist and their candidate artists anyway.
- About 0.5 s per work, mostly network. Backfilling the existing catalog once: minutes for thousands of works.

## Architecture

The vertical slices stay. A background job is one more entry point into a slice, like an endpoint; no layers, CQRS
or message broker.

- **The database is the queue.** A `BackgroundService` takes batches of works without a hash (`HashedAt IS NULL`,
  `FOR UPDATE SKIP LOCKED`), hashes them and writes close pairs to `ImageMatches`. It survives restarts, and the
  backfill of existing works is the same loop. Not an in-memory `Channel<T>` (lost on restart), not Hangfire/Quartz
  (too much for one job). As built: [Step 3](#step-3-pictures).
- Hashing downloads through the same `HttpClient` and host allowlist as `/images`. pHash fits Render's 512 MB; CLIP
  on CPU would be tight.

## Order

1. **Groups and personal merges:** the model for reversible groups of works and of artists (artists already have
   profiles: a profile from another platform is attached), merging in my library, Report Duplicate, the merge log
   and undo, Conflicts.
2. **Roles, votes and catalog merges:** roles, votes, thresholds, automatic catalog merge, the review queue.
3. **Detection:** hashes, the background worker, Confirm Duplicates in the panel and on the site, artist
   suggestions.

## Step 1: groups in my library

Built. Merges change only my library: the catalog (works, artists, profiles) stays as it is.

**Model.** `UserWork.GroupId` and `UserArtist.GroupId` (nullable): the `WorkId` (`ArtistId`) of the group's main
entry.

- `null` is a group of its own (every entry before any merge). The effective group is `GroupId ?? WorkId`; the main
  is the entry whose `WorkId` is that key (its own `GroupId` is `null`). In queries the expression is written inline:
  EF turns it into `COALESCE`.
- Statuses stay on each entry. A **conflict** is a group whose entries have different statuses. A status change on
  any entry (PATCH status, a status in `POST /works` / `POST /artists` for a saved one, a click in the extension)
  applies to the whole group, so a conflict comes only from a merge and is settled by the first status chosen.
- `Work.PublishedAt` (nullable): when the work was posted on the platform, sent by the extension (Pixiv `createDate`,
  X `created_at`); kept once known. Works saved before it, or imported, have none.
- **The main** of a new group is the earliest posted source, else the earliest saved one; `mainWorkId` /
  `mainArtistId` in the merge request overrides it. For artists, the earliest saved.
- `MergeLog`: one row per merge (user, `Work` or `Artist`, the group, when, when undone) with `Items` in `jsonb`:
  each entry of the merged groups and its `GroupId` before. Undo puts those back; entries removed since stay
  removed.
- **Removal:** `DELETE /works/{id}` removes one source (the extension: the post in front of it); `?group=true` the
  whole merged work (the site's tile). The same for artists, and Clear library removes by status. If the main went,
  the rest of its group gets a new main (`LibraryGroups.Repair…GroupsAsync`); one entry left is no group.
- **Lists** (`GET /works`, `/works/similar`, `/artists`, `/artists/similar`, `/me/conflicts`): one item per group,
  the main's, found by any of its entries (a filter or search that matches one source finds the group; a conflict
  shows under each of its statuses). Each item carries `sources` (the main first) and `conflict`. A merged artist's
  profiles, work count and previews cover all its artists; `?artistId=` on `/works` takes the artist's group.
  Stats count groups (the main's status).
- **Split:** `POST /works/{id}/split` (`/artists/{id}/split`) takes one entry out of its group, with its status; if
  it was the main, the rest gets a new main; one entry left is no group. Logged as `WorkSplit` / `ArtistSplit` with
  every entry's group before, so `DELETE /me/merges/{id}` undoes it like a merge (and step 2 can count a split as a
  "not same"). Unlike undoing an old merge, it does not depend on what was merged since.
- **Code:** `Shared/LibraryGroups.cs` (main choice, repair), `Shared/WorkUrl.cs` (a pasted Pixiv, X, Danbooru, ArtStation or DeviantArt link →
  platform and id), `Features/Merges/` (`MergeWorks`, `MergeArtists`, `SplitWork`, `SplitArtist`, `UndoMerge`,
  `ListConflicts`),
  `Features/Works/FindWork.cs`.

**Ways in.** On the site: **Same** on a [possible duplicate](#step-15-possible-duplicates-from-text), **Report duplicate** on a Library tile (click the other tile in the grid, or paste the
link of the other copy; it must be in my library), **Merge with…** in an artist's menu (pick by name). In the
extension: **⧉** in the panel (paste the link of the other copy; an unsaved open work is saved with its status
first). Undo right after the merge (on the site a notice, in the extension the undo bar); later, **Split off** in the
same places: ⧉ on a merged tile lists its copies, an artist's menu "Merged artists…", the panel's ⧉ "Merged with".
The Conflicts page when the statuses differ. Confirm Duplicates in the panel comes with step 3.

**Known limits.**

- Export and import do not carry groups: an imported library has no merges.
- A source removed and saved again comes back on its own, not into its old group.
- A work in my library only: a link to a work I have not saved is not found (step 2 adds the catalog).

## Step 1.5: possible duplicates from text

Built. The server suggests pairs in my library from titles and names, without images; the site's **Duplicates N**
page puts pairs that share an entry into one group and asks about each group once.

- **Works:** two entries of different groups, on different platforms, by "the same artist" (the same artist or
  merged artists, or the same normalized handle or display name on another platform), with similar titles. Titles
  are compared normalized (NFKC, lower case, letters and digits only): equal = 1, one containing the other (≥ 5
  letters; an X title is the post's text) = 0.9, else the share of common three-letter pieces; suggested from 0.6.
  Short (under 3 letters) and generic titles ("Untitled", 無題, イラスト, sketch, request…) are skipped. Posted within 3 days adds 0.1. Per pair
  of groups the best pair of their entries.
- **Artists:** the same normalized handle (score 1) or name (0.9) on another platform. One platform is left out on
  purpose: there the same name is more often two people. Step 3 adds artists with works in common
  (`ArtistsFromWorks`): works I merged into one, or the same picture, by two artists of my library: "2 works in
  common" (1) or "A work in common" (0.9), on any platform (a repost account is another person: a suggestion only).
  `GET /me/duplicates/works-in-common` (`WorksInCommon`) returns those works, counted the same way, when the user
  opens them on the page.
- **When:** on request, not by a worker. `GET /me/duplicates` and `/count` compare `User.DuplicatesScanKey` (the
  counts of my works and artists and the latest additions, the merge log, plus the detector's version) with the library; if it
  changed, the whole library is loaded and the detector (`DuplicateDetector`, pure C#) runs in memory, under a row
  lock on the user. A library of thousands is a few queries and milliseconds of string work, so a queue is not worth
  it yet; hashes in step 3 bring the worker. Status changes do not rescan; merges, splits and undo do (a split can
  bring a pair back).
- **Stored** in `DuplicateSuggestions` (user, `Work`/`Artist`, `AId` < `BId`, score, reason, decision): pending rows
  are replaced on each scan; answered ones stay, and a pair of groups answered before is not suggested again.
  Deleted with the account.
- **Groups** (`DuplicateGroups`): made when the list is read, nothing is stored for them. Pairs that share an entry are
  one group: A like B and B like C ask about all three, even if A and C do not look alike. So three versions of a
  comic are one question, not three pairs.
- **Answer** (`POST /me/duplicates/answer`), since only some of a group may be the same:
  - *Same* (two or more): merged as `POST /me/merges/…` (main picked the usual way); the pairs among them are Same.
  - *Apart*, the others: their pairs with the same ones are **Not same**, remembered and never suggested again. Pairs
    among the others stay pending (A = B, and is C = D?).
  - *Nothing the same:* every pair of the group is Not same.
  - Only pairs the server suggested are answered: in the chain above, B = C with A apart answers A–B, there is no A–C.
  - A failed merge (removed or merged elsewhere meanwhile) answers nothing.
  - `POST /me/duplicates/reopen` takes answers and their votes back; the page's Undo sends it after
    `DELETE /me/merges/{id}`.
- **Code:** `Features/Duplicates/` (`DuplicateDetector`, `DuplicateScanner`, `ListDuplicates`, `CountDuplicates`,
  `DuplicateGroups`, `AnswerDuplicate`, `WorksInCommon`); the merges share `MergeWorks.MergeAsync` / `MergeArtists.MergeAsync`.
- **Raise `DuplicateScanner.Version`** when the detector changes, so every library is scanned again.

## Step 2: votes and the catalog

Built. What I do in my library is my vote; enough votes, or a moderator, merge the pair in the shared catalog, and
the catalog merge reaches every library holding both.

- **Votes** (`DuplicateVote`, one per user and pair) on a `DuplicatePair` (`Work` or `Artist`, `AId` < `BId`,
  catalog ids). Counted when needed, not stored, so a deleted account's votes go with it.
  - A merge in my library (site, panel, Same on a possible duplicate): yes on every two of the merged entries. A
    merge by hand (Report duplicate, Merge with…) also marks the pair **Reported**.
  - Not same on a possible duplicate: no. Its Undo takes the vote back.
  - Split off and Undo of a merge: the yes on entries now apart is taken back (`Votes.SyncAsync` brings my votes in
    line with my groups); a "no" stays.
  - Split off (or Undo) of entries the **catalog** merged: a no on that pair, which stays Merged but goes back to the
    review queue as "Disputed after merge" (a no newer than the decision). The moderator **Keeps merged** (decided
    again, out of the queue until a newer no) or **Undoes the merge**. Putting them together again in my library takes
    my no back. While I say no, saving the other copy again does not join it, and Possible duplicates does not offer
    the pair.
  - The migration turned the libraries' merges at the time into reported yes votes and Not same answers into no.
- **Deciding** after every vote (`VoteOptions.Decide`, thresholds below, setting `Votes`; artists need
  `ArtistFactor` = 2 times as many): Merged → `CatalogMerger.MergeAsync`; Rejected; Disputed; else Open. A pair a
  moderator decided, or a merged one, is not decided again by votes.
  An undecided pair whose votes were all taken back is removed; the queue shows a reported pair only while someone
  still says yes.
- **The catalog:** `Work.CatalogGroupId` / `Artist.CatalogGroupId`, the same model as library groups (the main: the
  earliest posted work, the earliest added artist). A `CatalogMerge` logs the members' previous groups.
- **Into libraries:** after a catalog merge, every library with entries of the joined group in two or more of its own
  groups merges them (a normal `MergeLog` with `CatalogMergeId`), except users who voted no on any two of its entries. Differing
  statuses become Conflicts. Later, saving another copy of a catalog-merged work joins my copy at once, with the status
  just given (or the copy's); this join is tied to the catalog merge too. Artists are not joined on save.
- **Moderation** (Moderator and Admin): the site's **Moderation** page with the review queue, groups waiting for votes
  and decided ones. Moderators see vote counts, not who voted.
  - **Groups** (`ModerationGroups`, made when read): undecided pairs are joined by catalog group through pairs with a
    yes, as in Possible duplicates; a pair with only noes does not pull another work in, but counts in the group that
    holds both. A group is in the queue if one of its pairs is reported (and someone still says yes) or disputed, and
    so is a merge disputed since. Artists come first, then reported groups, then by votes. Pairs whose sides became one through other pairs are left out.
  - **Decide** (`POST /moderation/decide`): the ticked ones are the same: *one* `CatalogMerge` for all of them, and
    every pair between them is Merged (a new pair for one nobody voted on). Their pairs with the others are Rejected;
    pairs among the others stay. Nothing the same: every pair among them is Rejected. It overrides the votes and
    records the moderator; one time stamp on all of them makes them one card under Decided.
  - **Undo merge** puts the catalog and the library merges it made back (each `MergeLog` with its `CatalogMergeId`,
    those not undone already) and rejects the pairs; other pairs of the same merge go back to the votes. **Reopen**
    (and the page's Undo) takes a decision back, undoing a merge first; enough votes merge the pair at once.
- Possible duplicates leave out pairs the catalog rejected.
- **Code:** `Features/Catalog/` (`Votes`, `VoteOptions`, `CatalogMerger`), `Features/Moderation/`
  (`ModerationGroups`, `ListGroups`, `DecideGroup`), `Auth/Roles.cs`, `Features/Admin/`.

**Known limits.** One user's votes never reach the thresholds: until there are more people, pairs reach the catalog
through the review queue. Undo merge does not undo a library merge the user changed since (as any undo, entries
removed since stay removed). Artists merged in the catalog do not move their works' library entries. A "no" after a merge points the pair at
the earliest catalog merge holding both entries; in a group of three or more joined by several merges, Undo merge
undoes that one.

## Step 3: pictures

Built: hashes on the server, picture matches in Possible duplicates, Confirm Duplicates in the extension's panel.

- **Hashes:** `Work.PHash` (DCT of a 32×32 grey copy, 8×8 low frequencies above the median) and `Work.DHash` (9×8,
  brighter than the right neighbour), 64 bits each, of the thumbnail; `HashedAt` (null: not yet; set with null hashes:
  unreadable or blank). Decoding with **SkiaSharp** (MIT; `SkiaSharp.NativeAssets.Linux.NoDependencies` for the Docker image).
  Not ImageSharp: its 3.2+ and 4.x builds stop without a Six Labors license key, even for open source.
- **`ImageHashWorker`** (`Features/Catalog/`): 20 works a batch, oldest first, claimed with `FOR UPDATE SKIP LOCKED`
  (Render and a local API on the shared database take different works), 300 ms between downloads. A download that
  may pass (no connection, a timeout, 429, 5xx) is tried twice more, 2 s and 5 s later, before the work is marked
  unreadable. Pixiv's `_custom1200` thumbnail (the author's crop, which imports save) is swapped for the whole picture
  (`/custom-thumb/` → `/img-master/`, `_custom1200` → `_master1200`), the crop only if that fails. Each new hash is
  compared with every hashed work in memory (Hamming distance); pairs of different catalog groups within
  `MaxPDistance` 10 and `MaxDDistance` 12 bits become `ImageMatches` (A < B, both distances). A work saved again with
  another thumbnail is hashed again. Settings: `Hashes` (`Enabled`, thresholds, batch, delays).
- **Blank pictures:** a picture of (almost) one flat color gets no hashes, or every two of them would be "Same picture".
  Some Pixiv comics start with a blank page: then the first of pages 2–4 that is not blank is hashed and becomes the
  work's thumbnail (`PixivPages`); saving the work again does not bring the blank page back.
  `backend/Sql/rehash-blank-pictures.sql` hashes again, once, the blank pictures hashed before this.
- **Into libraries:** Possible duplicates adds `ImageMatches` whose two works are both in my library and in different
  groups of mine: "Same picture" (pHash ≤ 4 bits, score 1) or "Similar picture" (0.9), on any platforms; with a text
  match for the same groups, both reasons; of several picture matches of two merged works, the closest. A new match anywhere makes libraries rescan on their next request.
- Seen on a test picture: the same picture resized to 540 px and saved as JPEG q50 differs by 0 (pHash) and 5 (dHash)
  bits; another picture by 30 and 28. The real "street fighter summer" on Pixiv (540 px) and X (`name=small`): 0 and 6.
  The first backfill hashed 118 works (4 thumbnails unreadable).
- **Confirm Duplicates in the panel** (`GET /works/look-alikes`, `Features/Duplicates/LookAlikes.cs`): for the open
  work, saved or not, my works within the thresholds, one per group of mine, at most 5. Its hash from the catalog,
  else its thumbnail is hashed on the request (not stored: the worker hashes it once it is saved). Skipped: its own
  group, pairs I voted no on. Same merges (`POST /me/merges/works`, a reported yes); Not same is a no vote
  (`POST /works/look-alikes/not-same`) and closes the possible duplicate for the pair if there is one. Panel:
  [extension.md](extension.md#confirm-duplicates).
- **On the site's tiles:** `GET /me/duplicates/count` also lists the works and artists in pending pairs; their
  Library tiles and Artists rows get **⧉ Duplicate?**, a link to Possible duplicates (the "To review" list).
- **Artists from works:** see Step 1.5 (artists with works in common).
- **Thresholds checked** on the real catalog (14 December 2026, below): kept as they are.

## Decisions

### Votes: when the catalog merges

`yes` and `no` are the votes on a pair (one per user; Same and a manual report are `yes`, Not same is `no`).

- **Merge** when `no = 0` and `yes ≥ 5` (few people have the work: a single `no` stops it), or when
  `yes + no ≥ 10` and `yes / (yes + no) ≥ 90%` (many people: a few mistaken `no` do not block it).
- **Reject** (not a duplicate, never suggested again) the mirror way: `yes = 0` and `no ≥ 5`, or `yes + no ≥ 10` and
  `no / (yes + no) ≥ 90%`.
- **Disputed** otherwise once `yes + no ≥ 5` and both are above 0: it goes to the review queue.
- **Manual reports** always go to the review queue too, unless votes merge the pair first.
- The review queue: manual reports first, then disputed pairs by vote count. A moderator's decision overrides the
  votes and is logged with the reviewer.
- Thresholds are settings, not constants: tuned once there are real votes.

### Roles

| Role | Can |
|---|---|
| User | vote, report, merge in their library |
| Moderator | + the review queue: merge or reject pairs in the catalog, undo catalog merges |
| Admin | + make and unmake moderators; one admin, set in the server's settings |

Built (the first part of step 2):

- `User.Role`. **One admin**, named by the `Admin:Email` setting: a Google sign-in with that verified email makes the
  user the admin, and the previous admin (if the setting changed) becomes a moderator; a unique filtered index
  (`IX_Users_OneAdmin`) keeps it to one. Admin is never given on the site.
- The admin makes moderators and takes it back on the site's **Users** page (from the account menu):
  `GET /admin/users`, `PATCH /admin/users/{id}/role` with `User` or `Moderator`; the admin's own row is fixed.
- The **Moderation** page for moderators and the admin ([Step 2](#step-2-votes-and-the-catalog)).
- Checked on the server in every endpoint that needs it, never only hidden in the UI.
- **Read from the database per request**, not put in the JWT: a role given or taken works at once, without
  waiting for a token refresh. Moderators are few, the extra query is cheap.

### Conflicts

Built in step 1 for my own merges; catalog merges (step 2) will feed the same page.

A merge can join entries of my library with different statuses: a work Liked on Pixiv and Queued on X, an artist
Watching and Seen. This happens on my own merge and, more often, on a catalog merge that I did not make.

- The merged entry is not decided silently: it goes to **Conflicts**, a page next to Library and Artists, shown in
  the header only while its count is above 0.
- Conflicts lists the works and artists whose statuses differ, each source with its status; I pick one status for
  the whole item (the statuses present are highlighted). The tile and the artist row show a **Conflict** badge and
  pick the status the usual way too.
- Until I pick, the entry keeps its statuses as they were (each source keeps its own), so nothing is lost.

### A merged work in the library

- One tile. The thumbnail, title and date come from the earliest posted source (usually the original).
- Small platform icons on the tile: the tile opens the main source, an icon opens that platform's.
- A merged artist the same way: one row, the name and avatar of the earliest profile, profile icons.

## Tuning on the real catalog

The queries are in `backend/Sql/duplicates-tuning.sql` (read only; run each on its own in Supabase's SQL editor).
They compare the thresholds with what is known: pairs grouped in a library or the catalog, Same answers and yes
votes ("same"); Not same, no votes and rejected pairs ("not same").

**14 December 2026:** 195 works (Pixiv 105, X 85 of them 39 videos, ArtStation 3, Danbooru 2), 192 hashed, 3
thumbnails unreadable (two test works without a thumbnail; one ArtStation thumbnail that loads fine now: a failed
download marked it for good, hence the retries above). Too few to fit a threshold; what they show:

- **Pictures.** The 3 known same pairs (Pixiv, X, Danbooru copies of one picture) are at pHash 0–2 bits, dHash 2–6.
  The closest pairs that are not the same are at pHash 14 and 16 (dHash 12–42): two works of one character by one
  artist, video frames, unrelated pictures. Nothing between 3 and 13, so `MaxPDistance` 10, `MaxDDistance` 12 and
  "Same picture" at 4 stay. dHash alone does not tell them apart (an unrelated pair at dHash 12); pHash does.
- **Text.** One suggestion so far (Same, score 1). Danbooru titles are its tags ("cammy white, chun-li and 8
  more (fatal fury)"), so a Danbooru copy is found by its picture only. Titles shared by three or more artists are
  character names (Vivian, ビビアン): not generic, and the text rule needs the same artist anyway. Threshold 0.6 and
  the generic list stay.

**24 December 2026:** 7,017 works (Pixiv 6,918, X 85, DeviantArt 9, ArtStation 3, Danbooru 2), nearly all one
library's; 7,015 hashed, the 2 unreadable are test works without a thumbnail. Thresholds stay:

- **Pictures.** Known pairs: 17 same, all at pHash 0–4 (dHash up to 10); 4 not same, at pHash 0, 2, 2 and 10. The two
  kinds overlap at 0–4, so a stricter limit would lose real pairs without removing the wrong ones: variants and
  look-alike covers need the answer of a person.
  In the grey zone 29 pairs are within the limits (pHash 6: 7, 8: 12, 10: 10). By their titles about ten are
  versions of one drawing (another language, a colored version) up to pHash 10, the rest parts of a series or
  different works; not looked at by eye. `MaxPDistance` 12 would add 3 pairs, about one of them real; beyond dHash 12
  the pairs look unrelated. 29 suggestions from about 25 million pairs are not a burden, so 10 / 12 stay.
- **Pixiv's cropped thumbnails.** 1,728 of 6,576 Pixiv pictures (26%) are hashed from the author's crop
  (`_custom1200`), and none of the 17 known same pairs has one: a crop hardly matches the whole picture. Since then
  the whole picture is hashed; `backend/Sql/rehash-pixiv-crops.sql` hashes these works again, once, after the deploy.
- **Text.** Still one suggestion (Same). Nearly everything is on one platform, and the rule needs two, so 0.6 is not
  tested. The most repeated titles are already skipped (无题, 無題, 무제: under 3 letters); request, リクエスト and
  リクエスト作品 joined the generic list.

**24 December 2026, after the re-hash**, with every suggestion of the main library answered. Thresholds stay:

- **Answers.** Works: 104 pairs answered, 95 Same (91%): "Same picture" 67 of 73, "Similar picture" 26 of 29, the
  other two both Same. The 9 wrong ones are at pHash 0 to 10, so a stricter limit would lose real pairs and keep wrong
  ones. By their titles (not looked at by eye) three of the 9 are language versions, the rest parts of a series, a
  collaboration posted by two artists and look-alikes. So the ticks on a card of three or more stay on.
- **Beyond the limits.** pHash distances are even, so the next step is 12. By their titles, none of the pairs of
  different artists at 12 looks the same; of one artist's 5 pairs at 12 with dHash up to 13, about 3 do (a recolored
  copy, another language). At 14 nearly all are unrelated. Looser limits only for works of one artist would add about
  5 suggestions to 7,000 works: not worth a rule yet.
- **Artists.** 4 pairs suggested for one work in common, 3 Same: too few to ask for two works.
- **Again** when there are more works on other platforms (the text rule is still hardly tested: one suggestion), or
  several users.

## Open questions

- Conflicts: whether a default (the stronger status) can be applied to all at once.
- Video thumbnails (a frame): whether they need a looser rule or none. No known pair yet.
