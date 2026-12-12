# Duplicates and merging (planned)

Design of finding and merging duplicate works and artists, agreed before writing code. Nothing here is built yet;
[roadmap.md](roadmap.md) points here. Do this before adding more platforms: every new platform adds duplicates.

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
  Misses to accept: Pixiv `_custom1200` thumbnails (cropped by the author), video thumbnails (a frame, not the art).
- Hashes belong to catalog works: computed once per work, not per user.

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

- **The database is the queue.** A work gets `PerceptualHash` and `HashedAt`; a `BackgroundService` takes batches
  of works without a hash (`... WHERE "HashedAt" IS NULL LIMIT 20 FOR UPDATE SKIP LOCKED`), hashes them, finds
  matches and writes pairs to `DuplicateCandidates`. It survives restarts (free Render sleeps after 15 min idle),
  and the backfill of existing works is the same loop. Not an in-memory `Channel<T>` (lost on restart), not
  Hangfire/Quartz (too much for one job).
- Hashing downloads through the same `HttpClient` and host allowlist as `/images`. Library: `CoenM.ImageHash` (on
  ImageSharp, Six Labors Split License: free for open source and small companies). pHash fits Render's 512 MB;
  CLIP on CPU would be tight.

Sketch:

```
Features/Duplicates/
  GetCandidates.cs        GET  /duplicates          pairs to review
  ResolveCandidate.cs     POST /duplicates/{id}     Same / Not same / Skip (a vote)
  ReportDuplicate.cs      POST /duplicates          manual report (a link or a work id)
  DuplicateScanWorker.cs  BackgroundService: hashes and candidate pairs
  ImageHasher.cs          download + pHash/dHash
Features/Artists/MergeArtists.cs, Features/Works/MergeWorks.cs   (and their undo)
```

## Order

1. **Groups and personal merges:** the model for reversible groups of works and of artists (artists already have
   profiles: a profile from another platform is attached), merging in my library, Report Duplicate, the merge log
   and undo.
2. **Votes and catalog merges:** votes, thresholds, automatic catalog merge, the admin review queue.
3. **Detection:** hashes, the background worker, Confirm Duplicates in the panel and on the site, artist
   suggestions.

## Open questions

- Vote thresholds for an automatic catalog merge: start with 3 for works and 5 for artists?
- An admin role: none exists yet (a flag on the user and checks in the endpoints) — for manual reports and disputed
  pairs.
- How a merged group shows in the library: one tile with platform icons, which thumbnail and title win.
- What a status conflict means when merging (Liked on Pixiv, Queued on X): the stronger one (Liked > Queued >
  Disliked?) or ask.
