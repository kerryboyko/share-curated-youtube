# Share Curated YouTube

Next.js App Router starter for Netlify, with Supabase Google authentication. The home page renders on each request. Collections, database policies and public sharing are future work. No SQL or privileged keys are needed for this starter.

## Local setup

Use Node 24 and pnpm 11.25.0. From this directory run

```sh
pnpm install --frozen-lockfile
cp -n .env.example .env.local
pnpm dev
```

Open http://localhost:3000. If migrating from Vite, rename both VITE_ prefixes to NEXT_PUBLIC_ in .env.local and set SITE_URL=http://localhost:3000. Supply the publishable key beginning with sb_publishable_ and restart Next.js. The setup message appears if configuration is missing or invalid. Never put secrets into NEXT_PUBLIC_ variables.

## Google sign-in

1. Configure a Google web OAuth client. Its authorized redirect URI is https://nquqzevaiohahtoqivcl.supabase.co/auth/v1/callback
2. Enable Google in Supabase Auth and enter the Google client ID and secret there only.
3. In Supabase Auth URL configuration, allow http://localhost:3000/auth/callback and the exact production equivalent. This second redirect returns the browser from Supabase to the app.
4. Sign in, refresh to verify the session persists, then sign out. No YouTube API scopes are requested.

## Netlify

Use the repository root. netlify.toml specifies pnpm build and .next for the automatic Next.js adapter. Do not select static export. Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and SITE_URL for both builds and functions. Use the actual HTTPS site origin without a path for SITE_URL. Set that same production origin as the Supabase Site URL. Redeploy after changes.

Use local builds while developing to conserve the team's Netlify allowance. This project sets no billing preferences or paid add-ons. Avoid caching authenticated responses. The proxy currently covers only the home page and callback. Extend its matcher and refresh logic for future authenticated pages.

## Tests

```sh
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

The browser tests use the production build on ports 5180 and 5181 with dummy runtime settings. They block external browser requests. Set CHROMIUM_PATH to use an existing local Chromium executable instead of Playwright's download. A live OAuth round trip and a deployed Netlify smoke test remain manual.
