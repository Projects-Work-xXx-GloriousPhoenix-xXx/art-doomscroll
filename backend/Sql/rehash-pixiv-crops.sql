-- Hash again the Pixiv works whose hashes come from the author's crop (docs/duplicates.md, step 3). Once, by the
-- maintainer, in Supabase's SQL editor, AFTER the API that hashes whole pictures is deployed and any local API is
-- updated or stopped: an older one would hash the crops again.
--
-- It changes only what the hash worker computes: hashes, and the picture matches made from them. Works, statuses,
-- merges, answers and votes stay. The worker then hashes the works anew and finds the matches again; until it is done,
-- some possible duplicates are missing.

-- 1. How many (read only).
select count(*) as works,
       (select count(*) from "ImageMatches" m
        where exists (select 1 from "Works" w
                      where w."Id" in (m."AId", m."BId") and w."ThumbnailUrl" like '%\_custom1200%')) as matches
from "Works"
where "ThumbnailUrl" like '%\_custom1200%';

-- 2. Run once, as a whole.
begin;

delete from "ImageMatches" m
where exists (select 1 from "Works" w
              where w."Id" in (m."AId", m."BId") and w."ThumbnailUrl" like '%\_custom1200%');

update "Works"
set "PHash" = null, "DHash" = null, "HashedAt" = null
where "ThumbnailUrl" like '%\_custom1200%';

commit;

-- 3. Progress (read only): waiting goes down to 0.
select count(*) filter (where "HashedAt" is null)                        as waiting,
       count(*) filter (where "HashedAt" is not null and "PHash" is null) as unreadable
from "Works";
