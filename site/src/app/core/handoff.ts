// Session handoff from the extension: it opens the site as /library#handoff=<one-time code> (see AuthHandoff on
// the API). The code is read here once, when this module is first loaded (before bootstrap and before the router
// parses the URL), and removed from the address bar at once, so it does not stay in history or get copied.
// AuthService redeems it in ensureSession().

const HANDOFF = /^#handoff=([A-Za-z0-9_-]+)$/;

let pending: string | null = readFromUrl();

// The code, once: later calls get null.
export function takeHandoffCode(): string | null {
    const code = pending;
    pending = null;
    return code;
}

function readFromUrl(): string | null {
    const match = HANDOFF.exec(location.hash);
    if (!match) return null;
    history.replaceState(history.state, '', location.pathname + location.search);
    return match[1];
}
