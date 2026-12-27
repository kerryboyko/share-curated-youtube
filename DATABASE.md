# Curation database

This patch adds the database layer only. It leaves the Next.js starter, dependency manifest, lockfile, environment files and Git history untouched. Extract at the repository root with unzip -n. If files already exist, compare them before proceeding.

## Offline verification

Use Node 24+ and the existing Drizzle ORM 0.45.4, Drizzle Kit 0.31.11 and postgres 4.3.0 dependencies.

```sh
pnpm add server-only
pnpm add -D @electric-sql/pglite@0.6.4
node scripts/test-db.mjs
pnpm exec drizzle-kit check
pnpm check
```

The test uses an in-memory PostgreSQL engine with a minimal auth.users table and mock API roles. It runs the migrations twice to verify the journal prevents reapplication. It never reads a connection string. Keep both SQL files and the meta directory in source control. For future changes use drizzle-kit generate and review the SQL. Use generate --custom for policies, triggers or deferred constraints. Avoid push because those features live in the custom migration.

## Applying to the intended Supabase project

Review both SQL files. This is a first installation. It expects no pre-existing curation schema or scy_app role. It creates a trigger on auth.users and public profiles for existing accounts. A failed signup trigger can prevent registration, so verify a fresh login after applying. Keep curation out of Supabase's exposed schemas.

1. In your ignored .env.local add MIGRATION_DATABASE_URL using the project's direct or session pooler connection with migration privileges. Use TLS and encode password characters in URLs. This credential stays local. Never prefix either database variable with NEXT_PUBLIC_.
2. Run `pnpm exec drizzle-kit migrate` manually from the project root after verifying the target. Do not run this in the Netlify build.
3. The new restricted role starts without a password. In an administrative psql session on this project use `\password scy_app` to set a generated password interactively.
4. For DATABASE_URL use the project's transaction pooler connection with username scy_app.PROJECT_REF and the new role password. Use the actual project reference and pooler hostname. Set this variable locally and in Netlify Functions. Do not give the app the migration URL. Restart Next.js.
5. Sign in with a test account and verify a single profile exists. The starter has no profile UI yet. Confirm another account cannot edit it when wiring up the routes.

## Server-side usage

Use withDatabase from src/db only on the server. It takes the identity from verified Supabase claims and sets it inside a single transaction. Never expose raw SQL, the app password or user-controlled session variables to a browser. The app login is trusted to assert identity. For authenticated routes extend src/proxy.ts to refresh cookies on those paths, including its pathname check. Avoid shared caching of personalized responses.

- Profile routes use lowercase handles. New accounts get random editable handles and no email or external identity in their public fields. Normalize input to lowercase. Renaming a handle changes every collection URL for that user.
- For public listings explicitly filter visibility to public, including when the owner visits. For the editor use the verified owner's ID. RLS permits the owner to read all their own collections.
- On /[username]/c/[slug] pass { username, slug } as the second argument to withDatabase and filter by both username and slug in the query. Missing and unauthorized pages should both return 404. Unlisted links are guessable. Exclude them from sitemaps and set noindex. Use private for confidentiality.
- Keep a slug stable across title edits. Default visibility is private. Positions start at zero by convention. Reorder within one transaction. The unique position constraint runs at commit so swaps work.
- Insert shared video metadata from a trusted source using onConflictDoNothing() without returning, then insert the entry in the same transaction. The ID is already known. Existing metadata can be hidden until an accessible membership exists. The app role cannot edit global metadata. Updating a previously unknown duration is a maintenance operation and fails if existing clips would be invalid.
- Start and end are absolute whole seconds. Null means use the corresponding video boundary. Start must be less than known duration and end can equal duration. One continuous range per video per collection. A missing duration still permits clips.
- Deleting a profile via account deletion cascades to collections and entries. Shared video metadata remains. Entry edits do not automatically update the parent timestamp. Update the parent or invalidate the route explicitly when implementing caching.
