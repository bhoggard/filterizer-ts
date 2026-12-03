# Filterizer

The one-page list of NYC art shows at [filterizer.com](https://filterizer.com), plus a small password-protected admin for editing it.

It's a single [Astro](https://astro.build) app on Netlify, with the data in a [Neon](https://neon.tech) Postgres database. It replaces the old Sanity Studio and the prebuilt Astro site. The design and build plan are in [`docs/superpowers/`](docs/superpowers/).

- `/` is the public page. It shows every show open today in New York, grouped by neighborhood and venue, and Netlify's CDN caches it for up to 5 minutes.
- `/admin` is where you add, edit and delete neighborhoods, venues and shows. Saving clears the public page's cache.

## Local setup

Tool versions come from [mise](https://mise.jdx.dev) (`mise.toml`: Node LTS and pnpm).

```bash
mise install
pnpm install
cp .env.example .env
```

Fill in `.env`:

- `DATABASE_URL`: the connection string of a Neon **dev branch**, not production. In the Neon console, go to *Branches* and create a branch called `dev`.
- `ADMIN_PASSWORD_HASH`: run `pnpm hash-password`, type a password, and paste the output.
- `SESSION_SECRET`: any long random string, for example from `openssl rand -base64 48`.

Then set up the dev database and start the app:

```bash
pnpm db:migrate
pnpm import:sanity
pnpm dev
```

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Run the site locally at http://localhost:4321 |
| `pnpm build` | Build for Netlify |
| `pnpm test` | Run the tests (they use an in-memory Postgres, never Neon) |
| `pnpm check` | Type-check the TypeScript and Astro files |
| `pnpm db:generate` | After editing `src/db/schema.ts`, write a new migration into `drizzle/`. Commit it. |
| `pnpm db:migrate` | Apply migrations to the database in `DATABASE_URL` |
| `pnpm hash-password` | Print an `ADMIN_PASSWORD_HASH` for a password you type |
| `pnpm import:sanity` | One-time copy of all content from Sanity into an **empty** database. Add `--dry-run` to only report what it would import. |

## First production setup

1. **Neon:** create a project (the free plan is enough). Copy the connection string of its main branch.
2. **Netlify:** create a new site from this repo. Under *Site configuration → Environment variables*, add:
   - `DATABASE_URL`, the production connection string. Mark it secret.
   - `ADMIN_PASSWORD_HASH`, from `pnpm hash-password`.
   - `SESSION_SECRET`, a new random string. Mark it secret.
3. **Deploy.** Production deploys run `pnpm db:migrate` before building (see `netlify.toml`), so the tables get created.
4. **Copy the content over once:**

   ```bash
   DATABASE_URL='<production connection string>' pnpm import:sanity
   ```

   It refuses to run if the database already has rows.
5. Open the site's `*.netlify.app` address and compare it with the live filterizer.com. Then log in at `/admin`.

> **Preview deploys share the production database.** Edits made in a deploy preview's admin are real.

Changing `SESSION_SECRET` logs you out everywhere. Changing `ADMIN_PASSWORD_HASH` changes the password.

## Switching filterizer.com over

1. Check the new site on its `*.netlify.app` address, as described above.
2. Move the `filterizer.com` domain from the old Netlify site to the new one, under *Domain management*.
3. Turn off the old daily rebuild. `filterizer-from-sanity` has `.github/workflows/daily-rebuild.yml`, which calls a *Vercel* deploy hook even though the site is on Netlify, so first find out how the live site really rebuilds each day. Then archive `filterizer-from-sanity` and `filterizer-studio` on GitHub.
4. Leave the Sanity project alone until you're happy with the new site, then delete it if you want.
