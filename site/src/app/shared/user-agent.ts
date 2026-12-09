// "Chrome on Windows" from a User-Agent string, for Settings → Sessions. Order matters: Edge and Opera also say
// Chrome, Chrome also says Safari, Android also says Linux.
export function describeUserAgent(ua: string | null): string {
    if (!ua) return 'Unknown browser';
    const browser =
        /Edg\//.test(ua) ? 'Edge'
        : /OPR\/|Opera/.test(ua) ? 'Opera'
        : /Firefox\//.test(ua) ? 'Firefox'
        : /Chrome\//.test(ua) ? 'Chrome'
        : /Safari\//.test(ua) ? 'Safari'
        : null;
    const os =
        /Windows/.test(ua) ? 'Windows'
        : /Android/.test(ua) ? 'Android'
        : /iPhone|iPad|iPod/.test(ua) ? 'iOS'
        : /Mac OS X|Macintosh/.test(ua) ? 'macOS'
        : /CrOS/.test(ua) ? 'ChromeOS'
        : /Linux/.test(ua) ? 'Linux'
        : null;
    if (browser && os) return `${browser} on ${os}`;
    return browser ?? os ?? 'Unknown browser';
}

// "just now", "5 minutes ago", "3 hours ago", "2 days ago".
export function timeAgo(iso: string, now = Date.now()): string {
    const seconds = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
    if (seconds < 60) return 'just now';
    const [n, unit] =
        seconds < 3600 ? [Math.floor(seconds / 60), 'minute']
        : seconds < 86400 ? [Math.floor(seconds / 3600), 'hour']
        : [Math.floor(seconds / 86400), 'day'];
    return `${n} ${unit}${n === 1 ? '' : 's'} ago`;
}
