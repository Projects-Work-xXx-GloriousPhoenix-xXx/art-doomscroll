-- Tuning duplicates on the real catalog (docs/duplicates.md, Open questions).
-- Read only: SELECTs, nothing is changed. Run each query on its own in Supabase's SQL editor and export the result
-- (Export → CSV).
--
-- What we already know:
--   "same": works one library put in one group, or the catalog did, or someone voted yes / answered Same.
--   "not same": a Not same answer, a no vote, or a pair the catalog rejected.
-- Distances are Hamming distances between 64-bit hashes: pHash (P) and dHash (D). Today a pair becomes a picture
-- match at P <= 10 and D <= 12 (Hashes:MaxPDistance / MaxDDistance), "Same picture" at P <= 4.


-- Q1. Hashes per platform and media type: how many are hashed, unreadable, waiting; Pixiv's cropped thumbnails.
select w."Platform",
       w."MediaType",
       count(*)                                                              as works,
       count(*) filter (where w."HashedAt" is not null and w."PHash" is not null) as hashed,
       count(*) filter (where w."HashedAt" is not null and w."PHash" is null)     as unreadable,
       count(*) filter (where w."HashedAt" is null)                          as waiting,
       count(*) filter (where w."ThumbnailUrl" like '%\_custom1200%')        as custom_thumbs
from "Works" w
group by 1, 2
order by 1, 2;


-- Q2. Known pairs by picture distance: for each P, how many known "same" and "not same" pairs, and how far apart
-- their D is. Shows how many real duplicates the thresholds miss and how many wrong ones they let in.
with hashed as (
    select "Id", "PHash", "DHash", "MediaType", "ThumbnailUrl" like '%\_custom1200%' as custom
    from "Works" where "PHash" is not null
),
same as (
    select least(a."WorkId", b."WorkId") as a, greatest(a."WorkId", b."WorkId") as b
    from "UserWorks" a
    join "UserWorks" b on b."UserId" = a."UserId" and b."WorkId" > a."WorkId"
        and coalesce(b."GroupId", b."WorkId") = coalesce(a."GroupId", a."WorkId")
    union
    select a."Id", b."Id"
    from "Works" a
    join "Works" b on b."Id" > a."Id" and coalesce(b."CatalogGroupId", b."Id") = coalesce(a."CatalogGroupId", a."Id")
    union
    select s."AId", s."BId" from "DuplicateSuggestions" s where s."Kind" = 'Work' and s."Decision" = 'Same'
    union
    select p."AId", p."BId" from "DuplicatePairs" p
    where p."Kind" = 'Work' and exists (select 1 from "DuplicateVotes" v where v."PairId" = p."Id" and v."Yes")
),
not_same as (
    select s."AId" as a, s."BId" as b from "DuplicateSuggestions" s where s."Kind" = 'Work' and s."Decision" = 'NotSame'
    union
    select p."AId", p."BId" from "DuplicatePairs" p
    where p."Kind" = 'Work'
      and (p."State" = 'Rejected' or exists (select 1 from "DuplicateVotes" v where v."PairId" = p."Id" and not v."Yes"))
),
labelled as (
    select 'same' as label, a, b from same
    union all
    select 'not same', a, b from not_same
),
measured as (
    select l.label,
           bit_count(int8send(ha."PHash" # hb."PHash")) as p,
           bit_count(int8send(ha."DHash" # hb."DHash")) as d,
           ha."MediaType" = 'Video' or hb."MediaType" = 'Video' as video,
           ha.custom or hb.custom as custom
    from labelled l
    join hashed ha on ha."Id" = l.a
    join hashed hb on hb."Id" = l.b
)
select label,
       p,
       count(*)                            as pairs,
       min(d)                              as min_d,
       max(d)                              as max_d,
       count(*) filter (where d > 12)      as d_over_12,
       count(*) filter (where video)       as with_video,
       count(*) filter (where custom)      as with_custom_thumb
from measured
group by label, p
order by label, p;


-- Q3. The grey zone: pairs of works from different catalog groups with P from 5 to 14 and D up to 20 (thousands of
-- unrelated pairs lie beyond), the closest first. To look at by eye (both links): which of them are the same picture.
with hashed as (
    select w."Id", w."PHash", w."DHash", w."Platform", w."MediaType", w."Title", w."Url", w."ThumbnailUrl",
           w."ArtistProfileId", coalesce(w."CatalogGroupId", w."Id") as grp
    from "Works" w where w."PHash" is not null
)
select bit_count(int8send(a."PHash" # b."PHash")) as p,
       bit_count(int8send(a."DHash" # b."DHash")) as d,
       a."ArtistProfileId" = b."ArtistProfileId" as same_artist,
       a."Platform" as a_platform, left(a."Title", 60) as a_title, a."Url" as a_url,
       b."Platform" as b_platform, left(b."Title", 60) as b_title, b."Url" as b_url,
       a."MediaType" = 'Video' or b."MediaType" = 'Video' as video
from hashed a
join hashed b on b."Id" > a."Id" and b.grp <> a.grp
where bit_count(int8send(a."PHash" # b."PHash")) between 5 and 14
  and bit_count(int8send(a."DHash" # b."DHash")) <= 20
order by p, d
limit 300;


-- Q4. Possible duplicates by text: how the answers went, by reason and score. Pending ones are not answered yet.
select s."Reason",
       round(s."Score"::numeric, 1)                          as score,
       count(*)                                              as pairs,
       count(*) filter (where s."Decision" = 'Same')         as same,
       count(*) filter (where s."Decision" = 'NotSame')      as not_same,
       count(*) filter (where s."Decision" is null)          as pending
from "DuplicateSuggestions" s
where s."Kind" = 'Work'
group by 1, 2
order by 1, 2 desc;


-- Q5. Titles many artists use: candidates for the generic titles list (DuplicateDetector.GenericTitles). The key is
-- close to the detector's: NFKC, lower case, letters and digits only.
with keyed as (
    select lower(regexp_replace(normalize(w."Title", NFKC), '[^[:alnum:]]', '', 'g')) as key,
           w."Title", w."ArtistProfileId", w."Platform"
    from "Works" w
    where w."Title" is not null
)
select key,
       count(*)                            as works,
       count(distinct "ArtistProfileId")   as profiles,
       string_agg(distinct "Platform", ', ') as platforms,
       min("Title")                        as example
from keyed
where length(key) between 1 and 40
group by key
having count(distinct "ArtistProfileId") >= 3
order by profiles desc, works desc
limit 80;


-- Q6. Titles of pairs the pictures say are the same (P <= 4) but on different platforms: how alike the titles of
-- real duplicates are, to check the text threshold (0.6) and the "contains" rule.
with hashed as (
    select w."Id", w."PHash", w."DHash", w."Platform", w."Title", coalesce(w."CatalogGroupId", w."Id") as grp
    from "Works" w where w."PHash" is not null
)
select bit_count(int8send(a."PHash" # b."PHash")) as p,
       a."Platform" as a_platform, left(a."Title", 120) as a_title,
       b."Platform" as b_platform, left(b."Title", 120) as b_title
from hashed a
join hashed b on b."Id" > a."Id" and b."Platform" <> a."Platform"
where bit_count(int8send(a."PHash" # b."PHash")) <= 4
order by p
limit 200;


-- Q7. Thumbnails the hasher could not read (HashedAt set, no hashes): which links, to see why (403, a format, gone).
select w."Platform", w."MediaType", w."Url", w."ThumbnailUrl", w."CreatedAt", w."HashedAt"
from "Works" w
where w."HashedAt" is not null and w."PHash" is null
order by w."Platform", w."CreatedAt";
