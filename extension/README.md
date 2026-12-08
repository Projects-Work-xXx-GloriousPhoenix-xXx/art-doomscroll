# art-doomscroll extension

Browser extension (Chrome, Firefox) for saving Pixiv works and artists to an art-doomscroll library.
Full documentation: `docs/extension.md` in the repository.

## Building from source (for addons.mozilla.org reviewers)

Requirements: Node.js 24 (any `^22.22.3 || ^24.15.0 || >=26` works), npm, Windows, macOS or Linux.

```sh
npm ci
cp .env.example .env
npm run zip:firefox
```

The build is `wxt zip -b firefox` in production mode: `.env.production` overrides every value from `.env`.
The result is `.output/art-doomscroll-extension-<version>-firefox.zip`; its contents match the submitted add-on.
The code is bundled and minified by Vite (through WXT); there is no other code generation.
