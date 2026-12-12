# Contributing

Thanks for your interest! Bug reports, ideas and pull requests are welcome.

## Reporting a bug or an idea

Open an [issue](https://github.com/Projects-Work-xXx-GloriousPhoenix-xXx/art-doomscroll/issues). For a bug, say:

- the browser and the extension version (the toolbar popup, or `chrome://extensions`);
- the page (an artwork, a profile, the site's Library…) and what you did;
- what happened and what you expected; a screenshot or the console error helps.

Security problems go privately, not to issues: see [SECURITY.md](SECURITY.md).

## The project

| Part | Stack | Docs |
|---|---|---|
| `extension/` | WXT, TypeScript, Manifest V3 (Chrome, Firefox, Opera) | [docs/extension.md](docs/extension.md) |
| `site/` | Angular | [docs/site.md](docs/site.md) |
| `backend/ArtDoomscroll.API/` | ASP.NET Core Minimal API (.NET 11), EF Core, PostgreSQL | [docs/api.md](docs/api.md) |
| Hosting | Render (one Docker service), Supabase Postgres | [docs/deployment.md](docs/deployment.md) |

The docs describe how each part works and why; read the one for the part you change.

## Running it locally

You need the .NET 11 SDK, Node.js 24 and a PostgreSQL database of your own (local, Docker or a free Supabase
project).

1. **Backend** (`backend/ArtDoomscroll.API`). Secrets go into User Secrets, never into `appsettings.json`:

   ```powershell
   cd backend/ArtDoomscroll.API
   dotnet user-secrets set "ConnectionStrings:DefaultConnection" "<your connection string>"
   dotnet user-secrets set "Jwt:SigningKey" "<a random string of 32+ characters>"
   dotnet user-secrets set "Admin:Email" "<your Google email>"  # optional: you become the admin at sign-in
   dotnet ef database update
   dotnet run --launch-profile http
   ```

   It listens on `http://localhost:5256`; the API reference is at `/scalar`. Without your own Google OAuth client,
   sign in with `POST /api/auth/dev` (Development only): it issues tokens for a local dev user.
2. **Site:** `cd site`, `npm install`, `npm start` → `http://localhost:4200`. See [docs/site.md](docs/site.md#setup).
3. **Extension:** copy `extension/.env.example` to `extension/.env`, then `cd extension`, `npm install`,
   `npm run dev` (Chrome), `npm run dev:firefox` or `npm run dev:opera`. See [docs/extension.md](docs/extension.md#setup).

In VS Code the tasks in `.vscode/tasks.json` start each part.

## Pull requests

- Branch from `main`: `feature/…`, `fix/…`, `docs/…`.
- Keep a pull request to one change, and update the matching `docs/*.md` in the same pull request: the docs are
  the spec.
- Check before pushing: `dotnet build` for the backend, `npm run build` for the site, `npm run compile` for the
  extension.
- Database changes come as an EF Core migration (`dotnet ef migrations add <Name>`); migrations are applied by
  the maintainer, not on startup.
- Never commit secrets: connection strings, keys, `.env` files with real values.

## Releases

The maintainer releases the extension by pushing a tag `extension-vX.Y.Z` that matches `extension/package.json`;
a workflow builds it for Chrome and Firefox and publishes a GitHub Release. Merging to `main` deploys the site and
the API to Render.

## License

By contributing you agree that your contribution is licensed under the [MIT License](LICENSE).
