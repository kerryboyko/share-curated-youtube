# Share Curated YouTube

[![Continuous Integration](https://github.com/kerryboyko/share-curated-youtube/actions/workflows/ci.yml/badge.svg)](https://github.com/kerryboyko/share-curated-youtube/actions/workflows/ci.yml)

Share Curated YouTube is a web application for creating and sharing curated
collections of YouTube videos, accompanied by personal commentary, context,
and recommendations.

A playlist tells someone what to watch. A curated collection can also tell
them why it's worth watching.

Potential uses include film studies, educational resources, music discovery,
research, and sharing recommendations with friends.

## Project status

**Under active development.**

### Implemented

- Google authentication through Supabase Auth
- Persistent user sessions
- User onboarding
- Public user profiles
- Editable usernames, display names, and biographies
- Username availability checking
- Historical username reservation
- Database-level access controls
- Server-side rendering
- Automated testing and continuous integration

### Planned

- Multiple independently shareable collections per user
- Public, private, and unlisted collections
- Collection descriptions
- Individual video commentary
- Different commentary for the same video across multiple collections
- Custom video ordering
- Video start and end timestamps
- Embedded YouTube playback
- Formatted descriptions and commentary with link restrictions

## Technology stack

| Technology            | Purpose                                         |
| --------------------- | ----------------------------------------------- |
| Next.js               | Application framework and server-side rendering |
| React                 | User interface                                  |
| TypeScript            | Static typing                                   |
| SCSS Modules          | Component styling                               |
| PostgreSQL            | Relational database                             |
| Supabase              | Database hosting and authentication             |
| Drizzle ORM           | Database queries and migrations                 |
| Zod                   | Input validation                                |
| Vitest                | Unit and integration testing                    |
| React Testing Library | Component testing                               |
| PGlite                | Isolated PostgreSQL testing                     |
| Playwright            | End-to-end testing                              |
| Oxlint                | Static analysis                                 |
| Prettier              | Code formatting                                 |
| GitHub Actions        | Continuous integration                          |
| Netlify               | Deployment target                               |

## Local development

### Prerequisites

- Node.js 26
- pnpm 12.30.1
- A Supabase project
- A Google OAuth web application

A live Supabase project is required for authenticated development.
Automated database tests use an isolated local database.

### Installation

```sh
git clone https://github.com/kerryboyko/share-curated-youtube.git
cd share-curated-youtube
pnpm install --frozen-lockfile
cp -n .env.example .env.local
```

### Environment variables

Configure the following variables in `.env.local`.

| Variable                               | Purpose                                       |
| -------------------------------------- | --------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`             | Supabase project URL                          |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable API key                  |
| `SITE_URL`                             | Application origin                            |
| `DATABASE_URL`                         | Restricted application database connection    |
| `MIGRATION_DATABASE_URL`               | Privileged database connection for migrations |

For local development, set `SITE_URL` to `http://localhost:3000`.

Never commit `.env.local` or expose database credentials through
`NEXT_PUBLIC_` environment variables.

### Database setup

The application uses a dedicated PostgreSQL schema named `curation`.

Apply the database migrations using the migration connection.

```sh
pnpm db:migrate
```

The application connects using the restricted `scy_app` database role.
Configure a password for this role after applying the migrations.

The application and migration connections must use separate credentials.

### Google authentication

1. Create a Google OAuth web application.
2. Add the following authorized redirect URI, replacing `<project-ref>`
   with your Supabase project reference.

   ```
   https://<project-ref>.supabase.co/auth/v1/callback
   ```

3. Enable Google authentication in Supabase Auth.
4. Configure the Google client ID and secret in Supabase.
5. Add `http://localhost:3000/auth/callback` to the permitted redirect
   URLs in Supabase Auth.

The application does not request access to users' YouTube accounts.

### Starting the development server

```sh
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

## Architecture

### Authentication and authorization

Supabase Auth manages authentication and session persistence.

The server establishes the authenticated user's identity for each
database transaction. PostgreSQL Row Level Security policies enforce
access restrictions using that identity.

The application uses a restricted database role. Privileged database
credentials are reserved for migrations and administration.

### URL structure

| Route                       | Purpose                 | Status      |
| --------------------------- | ----------------------- | ----------- |
| `/`                         | Application entry point | Implemented |
| `/onboarding`               | New user registration   | Implemented |
| `/auth/callback`            | OAuth callback          | Implemented |
| `/[username]`               | Public profile          | Implemented |
| `/[username]/edit`          | Edit profile            | Implemented |
| `/[username]/c/[slug]`      | View collection         | Planned     |
| `/[username]/c/[slug]/edit` | Edit collection         | Planned     |

Changing a username changes the URLs of the user's profile and
collections. Previously used usernames remain reserved for their
original owner. Old URLs do not redirect.

### Data model

A user owns a profile and may create multiple collections.

A video may appear in multiple collections, but may appear only once
within an individual collection.

Commentary, ordering, and timestamp ranges belong to the relationship
between a video and a collection. This allows different curators to
provide different context for the same video, and allows an individual
curator to discuss the same video differently across collections.

```mermaid
erDiagram
    PROFILES ||--o{ COLLECTIONS : owns
    PROFILES ||--o{ USERNAME_HISTORY : reserves
    COLLECTIONS ||--o{ COLLECTION_VIDEOS : contains
    VIDEOS ||--o{ COLLECTION_VIDEOS : appears_in
```

### Collection visibility

| Visibility | Listed on profile | Accessible by direct URL |
| ---------- | ----------------- | ------------------------ |
| Public     | Yes               | Everyone                 |
| Unlisted   | No                | Anyone with the URL      |
| Private    | No                | Owner only               |

## Testing

Run the development checks with

```sh
pnpm check
```

Individual checks can also be run independently.

| Command             | Purpose                        |
| ------------------- | ------------------------------ |
| `pnpm lint`         | Run Oxlint                     |
| `pnpm format:check` | Verify formatting              |
| `pnpm typecheck`    | Check TypeScript types         |
| `pnpm test`         | Run automated tests            |
| `pnpm coverage`     | Generate test coverage reports |
| `pnpm db:check`     | Check migration consistency    |
| `pnpm test:db`      | Run database tests             |
| `pnpm build`        | Create a production build      |
| `pnpm test:e2e`     | Run browser tests              |

### Test coverage

The project aims to maintain 100% statement, branch, function, and
line coverage for measured application code.

Database tests use PGlite to exercise PostgreSQL migrations, constraints,
and access policies without connecting to a production database.

### End-to-end testing

```sh
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

Browser tests use the production build on ports 5180 and 5181 with
dummy runtime settings and external browser requests blocked.

Set `CHROMIUM_PATH` to use an existing local Chromium executable.

Live OAuth authentication and production deployment verification
require separate manual testing.

## Deployment

The intended deployment platform is Netlify, using its Next.js adapter.

The application requires server-side rendering and is not compatible
with a fully static export in its current architecture.

Configure the following environment variables for deployment.

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SITE_URL`
- `DATABASE_URL`
- `SCY_APP_PASSWORD` | Password for the restricted PostgreSQL application role |

Use the production HTTPS origin for `SITE_URL` and configure the
corresponding callback URL in Supabase Auth.

Migration credentials must remain outside the deployed application.
