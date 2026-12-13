export type WorkStatus = 'Queued' | 'Liked' | 'Disliked';
export type ArtistStatus = 'Queued' | 'Watching' | 'Seen';
export type Platform = 'Pixiv' | 'X' | 'Danbooru' | 'ArtStation' | 'DeviantArt';
// What a work is (backend MediaType): a still image, an animation (Pixiv's ugoira, a GIF) or a video.
export type MediaType = 'Image' | 'Animation' | 'Video';
export type WorkSort = 'Newest' | 'Oldest';