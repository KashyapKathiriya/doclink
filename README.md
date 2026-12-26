# Sentleaf

Send a PDF as a link instead of an attachment. You can see when it was opened and how long each page was on screen, put a passcode or an expiry date on it, and revoke it.

## How it is put together

| Part | What it is |
| --- | --- |
| `apps/api` | Fastify and Postgres. Owns accounts, files, links and view records. Publishes an OpenAPI spec. |
| `apps/web` | Next.js. Talks only to the API, through a client typed from that spec. |

The two are built and deployed separately. The web app forwards `/api/*` to the API so that the session cookie stays first-party.

The reasoning behind the main choices is in [docs/DESIGN.md](docs/DESIGN.md).

## Run it locally

You need Node 22, pnpm 10 and Postgres 14 or later.

```sh
pnpm install
createdb sentleaf
cp apps/api/.env.example apps/api/.env   # set DATABASE_URL and INVITE_CODE
pnpm --filter api migrate
pnpm dev
```

The web app is on http://localhost:3000 and the API on http://localhost:4000. Create an account with the invite code you set.

## Tests

```sh
createdb sentleaf_test
pnpm test                 # API tests against a real database
pnpm --filter web e2e     # upload, share, read and revoke in a browser
```

Set `TEST_DATABASE_URL` if your database is not at `postgres://dev:dev@localhost:5432/sentleaf_test`. The API tests empty the tables in that database.

After changing an API route, run `pnpm gen` and commit the new spec and types. CI fails if they are out of date.

## Deploy

Two Vercel projects from this repository and one Neon database, all on free plans.

API project, root directory `apps/api`:

| Setting | Value |
| --- | --- |
| Build command | `pnpm migrate` |
| `DATABASE_URL` | Neon's pooled connection string |
| `WEB_ORIGIN` | the web app's address, with no trailing slash |
| `INVITE_CODE` | a long random string |

Web project, root directory `apps/web`:

| Setting | Value |
| --- | --- |
| `API_URL` | the API project's address, with no trailing slash |

`API_URL` is read at build time, so redeploy the web app after changing it.

## Reports

Readers can report a document. To review reports and close a link:

```sql
SELECT r.created_at, r.reason, l.id AS link_id, u.email
FROM reports r
JOIN links l ON l.id = r.link_id
JOIN documents d ON d.id = l.document_id
JOIN users u ON u.id = d.owner_id
ORDER BY r.created_at DESC;

UPDATE links SET revoked_at = now() WHERE id = '...';
```
