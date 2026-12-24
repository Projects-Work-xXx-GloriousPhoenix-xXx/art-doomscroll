-- Hash again the works whose thumbnail is one flat color (docs/duplicates.md, step 3, Blank pictures): they "match" each
-- other and show an empty tile. Once, by the maintainer, in Supabase's SQL editor, AFTER the API that knows blank pictures
-- is deployed and any local API is updated or stopped: an older one would hash the blank pictures again.
--
-- It changes only what the hash worker computes: hashes, and the picture matches made from them. Works, statuses,
-- merges, answers and votes stay. The worker then hashes these works anew, and gives the Pixiv ones with more pages the
-- first page that is not blank as their thumbnail.

-- 1. How many (read only). Rows of a flat picture are all alike, so the 8 bytes of its "DHash" are the same.
-- A few real pictures can fit too: they only get the same hashes again.
select count(*) as works,
       (select count(*) from "ImageMatches" m
        where exists (select 1 from "Works" w
                      where w."Id" in (m."AId", m."BId") and encode(int8send(w."DHash"), 'hex') = repeat(left(encode(int8send(w."DHash"), 'hex'), 2), 8))) as matches
from "Works"
where encode(int8send("DHash"), 'hex') = repeat(left(encode(int8send("DHash"), 'hex'), 2), 8);

-- 2. Run once, as a whole.
begin;

delete from "ImageMatches" m
where exists (select 1 from "Works" w
              where w."Id" in (m."AId", m."BId") and encode(int8send(w."DHash"), 'hex') = repeat(left(encode(int8send(w."DHash"), 'hex'), 2), 8));

update "Works"
set "PHash" = null, "DHash" = null, "HashedAt" = null
where encode(int8send("DHash"), 'hex') = repeat(left(encode(int8send("DHash"), 'hex'), 2), 8);

commit;

-- 3. Progress (read only): waiting goes down to 0.
select count(*) filter (where "HashedAt" is null)                        as waiting,
       count(*) filter (where "HashedAt" is not null and "PHash" is null) as unreadable
from "Works";
