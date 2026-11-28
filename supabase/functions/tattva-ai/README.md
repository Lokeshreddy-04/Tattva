# TATTVA AI Edge Function

This function is the server-side gateway for the three TATTVA AI capabilities:

- `discover_topics` — admin-only topic discovery
- `generate_article` — admin-only article research and draft generation
- `answer_reader` — signed-in reader Q&A

The Gemini API key is read only from Supabase Edge Function secrets. Never add it to a `VITE_*` variable or commit it to Git.

## 1. Create a Gemini API key

Create an API key in [Google AI Studio](https://aistudio.google.com/app/apikey). Review the current [Gemini API pricing and limits](https://ai.google.dev/gemini-api/docs/pricing) before enabling Google Search grounding or production traffic.

## 2. Set Supabase secrets

From the project root, run:

```bash
supabase secrets set GEMINI_API_KEY=your_gemini_api_key
supabase secrets set GEMINI_MODEL=gemini-3.8-flash
```

Supabase provides `SUPABASE_URL` and `SUPABASE_ANON_KEY` to Edge Functions. If configuring them manually in a local environment, use the project values.

Optionally restrict browser origins:

```bash
supabase secrets set TATTVA_ALLOWED_ORIGIN=https://your-tattva-domain.example
```

For local development, set the allowed origin to your local Vite origin. The function defaults to `*` if this optional secret is not set; authentication and admin authorization are still enforced server-side.

## 3. Apply the usage-quota migration

Run `supabase/tattva_ai_usage.sql` in the Supabase SQL Editor before deploying. It creates an atomic per-user daily quota: 10 reader questions and 30 editorial requests per day. Adjust these limits in the Edge Function after reviewing expected traffic and provider quotas.

## 4. Deploy

Install and authenticate the Supabase CLI, link the existing Supabase project, then deploy:

```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase functions deploy tattva-ai
```

Do not use `--no-verify-jwt`. The function requires a valid Supabase user session.

## 5. Frontend usage

Use the typed helper in `src/lib/tattvaAI.ts`:

```ts
import { runTattvaAI } from './lib/tattvaAI'

const ideas = await runTattvaAI('discover_topics', { category: 'Science and society' })
const draft = await runTattvaAI('generate_article', {
  topic: 'How urban green spaces affect public health',
  category: 'Science',
})
const answer = await runTattvaAI('answer_reader', {
  question: 'Why are urban green spaces important?',
  context: 'Optional relevant TATTVA article excerpts',
})
```

The helper relies on the user's existing Supabase session. Admin-only actions are checked against `public.profiles` by the Edge Function, not trusted from client-supplied role data.

## Important production notes

- Generated articles are returned as `draft_only`; this function never inserts or publishes articles.
- A human admin must review sources, claims, wording and permissions before saving or publishing a draft.
- Google Search grounding can return source URLs, but those URLs are not a substitute for editorial verification. Verify source quality and factual claims before publication.
- The initial persistent per-user quota is 10 reader questions and 30 editorial requests per UTC day. Supabase/Gemini provider limits are not a replacement for monitoring and cost alerts.
- The reader assistant currently accepts optional article context from the caller. Before production, retrieve relevant published TATTVA articles server-side so clients cannot supply arbitrary or misleading context.
- The AI provider is isolated in this function; the UI should call `runTattvaAI`, not Gemini directly.
