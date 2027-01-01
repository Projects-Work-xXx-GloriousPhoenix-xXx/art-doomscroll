# CLAUDE.md

Instructions for Claude Code in this repository. How to run and check each part is in
[CONTRIBUTING.md](CONTRIBUTING.md); how each part works is in `docs/`. The docs are the spec.

## Working with the maintainer

- Reply in Russian; code, comments, docs and commit messages are in English.
- **Never commit, push, tag or open pull requests.** Suggest the commands, commit messages (`Extension: …`,
  `API: …`, `Site: …`, `Docs: …`) and the PR title and description; the maintainer runs them.
- No Claude attribution anywhere: no `Co-Authored-By`, no "Generated with Claude Code".
- The database (Supabase) is shared by dev and prod. Migrations are applied only with the maintainer's OK; never run
  destructive queries on library data.
- Secrets live in User Secrets (local) and Render / GitHub secrets (prod). Never read or print them, never put them
  in `appsettings.json`, `.env` or chat.
- On Pixiv and X, only read: never like, bookmark, follow or sign in on the maintainer's accounts.

## Checks

- Backend: `dotnet build` (`--configuration Release` if the running API locks the Debug build).
- Site: `npm run build` in `site/`.
- Extension: `npm run compile` and `npx wxt build` in `extension/`. The maintainer tests the extension with
  `npm run dev:firefox`; after a rebuild the extension and the tab must be reloaded.

## Docs to update with a change

Update the docs in the same change as the code. Before suggesting commits or a PR, go through this table for every
changed file and fix what went stale; say in the reply which docs were checked.

| Changed | Check |
|---|---|
| Anything users see in the extension (panel, buttons, hotkeys, toasts, queue) | `docs/extension.md`, `docs/usage.md`, `README.md` (Use) |
| Pixiv selectors, internal endpoints, URLs | `docs/pixiv-dependencies.md` |
| X selectors, the bridge, post fields, URLs | `docs/x-dependencies.md` |
| An endpoint, a request or response shape, an entity, a migration | `docs/api.md` |
| A site page, route, the shell, shared components | `docs/site.md`, `docs/usage.md` (The site) |
| What is collected, sent or stored, a new platform, an action taken on the user's account on a site, image hosts | the privacy policy (`site/src/app/features/privacy/privacy.component.html` and its `updated` date), `data_collection` in `extension/wxt.config.ts`, `README.md` (Privacy) |
| A new platform | all of the above, plus `README.md`, `docs/roadmap.md`, a new `docs/<platform>-dependencies.md`, the proxy allowlist in `GetImage.cs`, the platform's icon color in `site/src/app/shared/source-icons/`, its chart color on the Statistics page (`stats.component.scss`, `PLATFORM_ORDER`) |
| Duplicates, merging, roles, moderation | `docs/duplicates.md` |
| Checking whether works are still there, the Unavailable page | `docs/unavailable.md` |
| Categories, tags, the tag dictionary | `docs/categories.md` |
| Hosting, env vars, the Dockerfile, `render.yaml` | `docs/deployment.md` |
| A feature done or newly planned | `docs/roadmap.md` (done items leave it) |
| The extension version (`extension/package.json`) | `package-lock.json` too; a release is a tag `extension-vX.Y.Z` |

## Code notes

- Backend: vertical slices, one file per endpoint in `Features/<Area>/`. Background work goes in the slice as a
  `BackgroundService`, with the database as the queue (see `docs/duplicates.md`).
- Extension: WXT auto-imports `utils/`, but keep imports explicit. Platform code lives in `utils/<platform>/` and
  `entrypoints/<platform>.content.ts`; panel, actions, state, toasts and hotkeys are shared.
