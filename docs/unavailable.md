# Unavailable works

Authors delete, hide and replace their works. We keep only a link to the thumbnail, so such a work becomes an empty
tile. The service finds these works; the user decides about each: **Keep** or **Remove**. Nothing is removed by itself.

## Finding them

`PictureCheckWorker` (`Features/Unavailable/`, background) asks the image host for each catalog work's thumbnail
(`HEAD`, only the hosts of the `/images` allowlist) about once a month:

| Answer | Meaning | Next check |
|---|---|---|
| success | there; clears what was noted before | 30 days |
| `404`, `410`, the first time | noted (`Work.PictureMissingSince`), shown to nobody | 3 days after the first |
| `404`, `410` again, 3 days or more later | unavailable (`Work.PictureUnavailable`) | 30 days |
| anything else (no connection, timeout, `403`, `429`, `5xx`) | says nothing | tomorrow |

- The database is the queue: `Work.PictureCheckAt` (null: now). A batch of 20 is taken by moving it an hour ahead
  (`FOR UPDATE SKIP LOCKED`), so Render and a local API take different works and no row stays locked during requests.
  400 ms between requests: 7,000 works take about an hour.
- A Pixiv crop (`_custom1200`) that is gone while the whole picture is there: not missing, the thumbnail becomes the
  whole picture.
- Works without a thumbnail are not checked.
- Saving the work again (`POST /works`) with another thumbnail clears it at once; with the same one, it is checked again.
- Settings: `PictureChecks` (`Enabled`, `EveryDays`, `ConfirmDays`, `BatchSize`, `DelayMs`, `IdleSeconds`,
  `StartDelaySeconds`).

Limits: "not found" does not say whether the work was deleted, hidden, or only got another file, so the page says
"Unavailable" and offers to open the work. A host that answers `403` for a missing file is never counted. The picture
cannot be brought back: we do not store pictures.

## In a library

- `GET /me/unavailable` lists my works waiting for an answer, a merged work once and only when **every** copy is
  unavailable. While one copy is there, the work's thumbnail is that copy's (`ListWorks.Project`).
- **Keep** (`POST /me/unavailable/keep`) sets `UserWork.UnavailableKeptAt` on every copy: not asked again, unless the
  picture comes back and is gone again later. The answer is mine only.
- **Remove** is the ordinary `POST /works/delete`.
- `WorkDto.UnavailableSince`: such a tile says "No longer available", kept or not.
- Artists are not checked: a missing avatar says little about the profile.
