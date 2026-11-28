# TATTVA

**Discover the essence of everything.**

TATTVA is a mobile-first editorial knowledge experience built around thoughtful five-minute reads, daily editions and curiosity-led exploration.

## First frontend milestone

- Editorial homepage and featured stories
- Topic filters and story search
- Save-story interaction (currently in-memory; persistence comes with the backend)
- Knowledge explorer interface (AI backend not connected yet)
- Responsive mobile layout
- Installable PWA manifest and basic offline app-shell caching
- Light/dark theme toggle

## Tech stack

- React + TypeScript + Vite
- Custom responsive CSS
- Lucide icons
- PWA manifest and service worker

## Run locally

```bash
npm install
npm run dev
```

Production build:

```bash
npm run build
npm run preview
```

## Deploy on Cloudflare Pages

1. Import this GitHub repository into Cloudflare Pages.
2. Choose **Vite** (or configure manually).
3. Build command: `npm run build`.
4. Build output directory: `dist`.
5. Deploy and use the provided `.pages.dev` address.

## Product status

This is the first frontend milestone, not the complete production product. Authentication, persistent bookmarks, article CMS, source-backed AI answers, scheduled editions and user preferences still need backend implementation and testing.

Do not put private API keys or Supabase service-role keys in frontend code or public build variables. Configure privileged integrations on a server-side service in a later milestone.

Free-tier quotas, policies and availability can change; verify provider terms before launch.

## Supabase authentication and bookmarks

1. Create a Supabase project.
2. In **Project Settings → API**, copy the Project URL and the publishable/anon public key.
3. In **SQL Editor**, run the complete script in `supabase/schema.sql`. This creates the bookmarks table with row-level security so each signed-in user can access only their own rows.
4. In **Authentication → URL Configuration**, set the Site URL to your deployed TATTVA address and add that same address to the Redirect URLs list.
5. In **Workers & Pages → tattva → Settings → Variables and Secrets**, add these runtime variables:
   - `VITE_SUPABASE_URL` = your Supabase Project URL
   - `VITE_SUPABASE_ANON_KEY` = your Supabase publishable/anon key
6. Trigger a new deployment so Vite can embed the public project configuration into the frontend.

For a Vite frontend hosted on Cloudflare, these `VITE_*` values are public browser configuration, not secrets. Never use a Supabase service-role key or secret key in a `VITE_*` variable or frontend code. Row Level Security is essential.

Email/password sign-up and sign-in are implemented. Depending on your Supabase email confirmation settings, a new user may need to confirm their email before signing in. Bookmarks are stored per authenticated user.

If you use Supabase's newer publishable key, it can be used as the anon/publishable browser key in this configuration.
_______________________


## Editorial article management

The editorial CMS uses the `public.articles` table and `public.profiles` role table.

1. In Supabase SQL Editor, run `supabase/articles.sql` once. This creates the article table, reader profiles, role checks, and Row Level Security policies. It also creates reader profiles for existing accounts.
2. In the same SQL Editor, promote your own account to administrator. Replace the email below with the email you use to sign in to TATTVA:
   ```sql
   update public.profiles
   set role = 'admin'
   where id = (select id from auth.users where email = 'YOUR_LOGIN_EMAIL');
   ```
3. Sign out and sign back in to TATTVA. The **Admin** navigation link will appear for the administrator account.
4. Create articles in the dashboard. Save them as **Draft**, move them to **Ready for review**, and publish only after editorial checks.
5. For bulk import, download `/tattva-articles-template.csv`, add your content, and import it from the dashboard. Imported articles always start as drafts.

CSV required columns: `title, category, excerpt, content`. Optional columns: `slug, hero_image, sources`. Put multiple source URLs in the `sources` field separated by `|`. Quote CSV fields containing commas or line breaks. Use publicly accessible HTTPS image URLs.

Published database articles appear in Discover and open in the existing reading view with their source links. Existing four built-in catalogue entries remain unchanged.

**Security:** the browser never receives a service-role key. Article writes are protected by Supabase Row Level Security and the administrator role. Do not grant admin access to ordinary reader accounts. Review source quality, factual accuracy, image rights and article quality before publishing.
