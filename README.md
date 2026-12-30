# Sentleaf

Send a PDF as a link instead of an attachment. You can see when it was opened and how long each page was on screen, put a passcode or an expiry date on it, and revoke it.

## How it is put together

| Part | What it is |
| --- | --- |
| `packages/engine` | The core: accounts, documents, links, reading records and PDF checks on Postgres. It knows nothing about HTTP, so another app can use it through `createEngine`. |
| `apps/api` | A thin Fastify layer over the engine. Validates requests, sets the session cookie and publishes an OpenAPI spec. |
| `apps/web` | Next.js. Talks only to the API, through a client typed from that spec. |

The API and web app are built and deployed separately. The web app forwards `/api/*` to the API so that the session cookie stays first-party. The engine is compiled when dependencies are installed, and `pnpm dev` rebuilds it on change.

The reasoning behind the main choices is in [docs/DESIGN.md](docs/DESIGN.md).

## Demo

"Try the live demo" on the front page signs a visitor in to a shared, read-only account with a sample report. The data is rebuilt once a day. Set `DEMO=off` on the API to remove it.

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

`SHOTS=1 pnpm --filter web e2e shots` saves every screen, desktop and phone, light and dark, to `apps/web/shots` and fails if any is wider than the window.

Set `TEST_DATABASE_URL` if your database is not at `postgres://dev:dev@localhost:5432/sentleaf_test`. The API tests empty the tables in that database.

After changing an API route, run `pnpm gen` and commit the new spec and types. CI fails if they are out of date.

## Deploy

Two Vercel projects from this repository and one Neon database, all on free plans. Both apps build with `vercel build`, and the built API function starts and answers locally. The steps have not been run against a live account yet.

1. **Database.** At [neon.com](https://neon.com), create a project and copy its pooled connection string (the host name contains `-pooler`).
2. **Invite code.** Make a long random string, for example with `openssl rand -base64 24`. You will type it once to create your account.
3. **API.** At [vercel.com/new](https://vercel.com/new), import the repository and set the root directory to `apps/api`. `apps/api/vercel.json` already sets the build command, which builds the engine and creates the tables, and runs the function in Singapore, so create the database there too. Add the variables below for the Production environment only, using `http://localhost:3000` for `WEB_ORIGIN` for now, and deploy.
4. **Check it.** Open `/v1/health` on the API's address. It should show `{"ok":true}`.
5. **Web.** Import the same repository again as a second project with the root directory `apps/web`. Set `API_URL` and deploy.
6. **Connect them.** In the API project, change `WEB_ORIGIN` to the web app's address and redeploy. Until then, signing in fails with "Request origin is not allowed".
7. **First account.** On the web app, choose "I have an invite" and use your invite code.

| Project | Variable | Value |
| --- | --- | --- |
| API | `DATABASE_URL` | Neon's pooled connection string |
| API | `WEB_ORIGIN` | the web app's address, with no trailing slash |
| API | `INVITE_CODE` | the string from step 2 |
| Web | `API_URL` | the API's address, with no trailing slash |

`API_URL` is read at build time, so redeploy the web app after changing it. Use the web app's production address for `WEB_ORIGIN`; preview deployments have other addresses and cannot sign in.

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
