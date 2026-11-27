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
