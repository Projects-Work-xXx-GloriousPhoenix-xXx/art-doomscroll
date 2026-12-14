import { defineConfig } from 'wxt';
import { loadEnv } from 'vite';
import { join } from 'node:path';

export default defineConfig({
    // Manifest V3 everywhere: WXT would build Firefox as MV2 by default.
    manifestVersion: 3,
    // The sources archive for addons.mozilla.org (wxt zip -b firefox): dotfiles are skipped by default, but the
    // build needs the env files (public values only; .env itself is never committed or included). The list
    // replaces WXT's default, hence the leading '**/*' (node_modules and .output stay excluded).
    zip: {
        includeSources: ['**/*', '.env.example', '.env.production'],
    },
    // `wxt -b opera` (npm run dev:opera): a Chromium build like Chrome's, opened in Opera. WXT finds Chrome by
    // itself, other Chromium browsers need the executable: OPERA_BINARY, or Opera's default per-user install on
    // Windows.
    webExt: {
        binaries: {
            opera: process.env.OPERA_BINARY ?? join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Opera', 'opera.exe'),
        },
    },
    manifest: ({ mode, browser }) => {
        const env = loadEnv(mode, process.cwd(), 'WXT_');
        if (!env.WXT_API_URL) {
            throw new Error('WXT_API_URL is not set — see .env.example');
        }
        if (!env.WXT_GOOGLE_CLIENT_ID) {
            throw new Error('WXT_GOOGLE_CLIENT_ID is not set — see .env.example');
        }
        if (!env.WXT_SITE_URL) {
            throw new Error('WXT_SITE_URL is not set — see .env.example');
        }

        const apiOrigin = new URL(env.WXT_API_URL).origin;

        // Per browser: Chrome keeps the extension id stable with the public key (the Google client's redirect URI
        // https://<id>.chromiumapp.org/ depends on it); Firefox uses its own add-on id instead and rejects "key".
        const perBrowser = browser === 'firefox' ? firefoxManifest() : { key: CHROME_KEY };

        return {
            ...perBrowser,
            name: 'Art Doomscroll',
            description: 'Save artists and works while scrolling',
            host_permissions: [`${apiOrigin}/*`],
            permissions: ['identity', 'storage'],
        };
    },
});

// Where the releases are (GitHub): Firefox's update_url, and utils/update-check.ts has the same.
const RELEASES_REPO = 'Projects-Work-xXx-GloriousPhoenix-xXx/art-doomscroll';

// Public key of the Chrome extension: fixes its id across machines and builds (not a secret).
const CHROME_KEY = 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA2ULZwIfqoSUHDrr/jFsanchxIvPvsT5ymEF65FawOayYCPiVRS/l866efHa2CR00DJji6cGAZuwQAepZ85pKpV8o6j3qLWWu+KpDS0mjwfCL523T5hkLQAJ9fpEJwRBUo3UsTXFsoENqyPLGsSV0ik5848EJ40IKdedpqpNV3oCTmVy0N/+Gy18bPVxaA+Jb9EzxeYhzsIqj8j9WOmlNXpIVGqFWzy6rBb/iS1KEtpZykyR09lTKMmjsh/dfQgrcUeG+hJDU+Er9ajxSmEy7gs+TlqhF0ICTx8cOzqc0Qs8ogWnuPErwI/FqranQcKjMePFUInxxhxZpdiyJ4U80hwIDAQAB';

// Firefox (addons.mozilla.org, unlisted: signed by Mozilla, distributed through GitHub Releases).
// - The add-on id is permanent: AMO ties every version to it, and the Google redirect URI
//   https://<sha1 of the id>.extensions.allizom.org/ is derived from it. Never change it.
// - data_collection_permissions: what leaves the browser (required by AMO for new add-ons, Firefox 140+): the
//   Google account (name, email) and sign-in tokens go to our API, and so do the Pixiv, X, Danbooru, ArtStation and DeviantArt works and artists
//   the user saves (titles, links, thumbnails, posting dates); the open work's link and thumbnail for lookups
//   (Confirm Duplicates), not stored; Import from Pixiv / X / Danbooru / ArtStation / DeviantArt sends the bookmarks, likes,
//   follows and favorites read there; signed in, the extension's settings (hotkeys, queue order, Undo time). The
//   check for a new version (utils/update-check.ts) asks GitHub for the latest release and sends nothing of the user.
// - update_url: Firefox updates a self-distributed add-on from this file by itself (about once a day). The release
//   workflow attaches updates.json (this version and its signed .xpi) to every release; releases/latest/download
//   always points at the newest one.
function firefoxManifest() {
    return {
        browser_specific_settings: {
            gecko: {
                id: '{6f4451d6-4c6c-4729-ab6d-60b127da2a7a}',
                strict_min_version: '140.0',
                update_url: `https://github.com/${RELEASES_REPO}/releases/latest/download/updates.json`,
                data_collection_permissions: {
                    required: ['personallyIdentifyingInfo', 'authenticationInfo', 'websiteContent'],
                },
            },
            // Firefox for Android got data_collection_permissions in 142.
            gecko_android: { strict_min_version: '142.0' },
        },
    };
}
