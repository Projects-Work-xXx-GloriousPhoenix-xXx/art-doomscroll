namespace ArtDoomscroll.API.Enums;

// Newest / Oldest: by when the work was added. Updated: last status change first (the site's "Changed" grouping).
// Artist: by artist name, then the artist's newest first (the site's "Artist" grouping keeps an artist together).
// Platform: by the platform of the work (a merged work: its main source's), then newest first (the "Platform" grouping).
public enum WorkSort
{
    Newest, Oldest, Updated, Artist, Platform
}
