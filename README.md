# Verdant: Plant & Environment Presentation Explorer

HTML + CSS + JS on **GitHub Pages**, **Supabase** for database and secure AI proxy, **Gemini** with **Google Search grounding**.

```
Browser (GitHub Pages)  ->  Supabase Edge Function  ->  Gemini API + Google Search
        |                        |  (holds secret key)
        +-- reads saved decks <--+-- saves every deck to Postgres (cache)
```

**Why the Edge Function?** If the Gemini key sat in your JS on GitHub, anyone could steal it and burn your quota. The function keeps it secret, and it is also where "model busy" gets fixed.

## How "model busy" is prevented

1. **Cache.** Every finished deck is saved. The same topic later is instant and uses no AI.
2. **Retries with backoff** on 429/500/503 and timeouts.
3. **Key rotation.** Put several keys in `GEMINI_API_KEYS`; every retry uses the next one.
4. **Model fallback.** `gemini-3.8-flash`, then `gemini-3.5-flash-lite`. Google retires models often, so if you see 404 "no longer available" in the logs, update `GEMINI_MODELS`.
5. **Last resort without search**, so the user still gets a deck.
6. **Client retries** (3 attempts) and a built-in **demo deck** button if everything fails.
7. **`seed.mjs`** pre-generates your demo topics so they open instantly on stage.

## Setup (about 20 minutes)

### 1. Gemini keys
Go to https://aistudio.google.com/apikey and create a key. For the hackathon, **enable billing** on the project (pay-as-you-go). Free-tier limits are the main cause of "busy" errors. Optionally create 2 to 3 keys in different projects.

### 2. Supabase
1. Create a project at https://supabase.com.
2. **SQL Editor**: paste `supabase/schema.sql` and run it.
3. Install the CLI (https://supabase.com/docs/guides/cli), then:
```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase secrets set GEMINI_API_KEYS=key1,key2
supabase functions deploy generate-presentation --no-verify-jwt
```
   `--no-verify-jwt` is needed so the public website can call it.
4. **Project Settings → API**: copy the Project URL and the anon/publishable key.

### 3. Frontend
Edit `config.js` with the URL and anon key. Test locally:
```bash
python3 -m http.server 8000   # open http://localhost:8000
```

### 4. GitHub Pages
Push this folder to a repo, then **Settings → Pages → Deploy from branch → main / root**. Your site appears at `https://USERNAME.github.io/REPO/`.

### 5. Before the demo
```bash
node seed.mjs https://YOUR-PROJECT.supabase.co YOUR_ANON_KEY
```
Then test 3 or 4 new topics. Tighten CORS in `index.ts` by replacing `*` with your Pages origin.

## Features
- Google-Search-grounded decks with a **Sources** slide
- Layouts: bullets, stats, timeline, compare, fact, plus a quiz
- Wikipedia images, speaker notes, fullscreen, keyboard and swipe, PDF export, shareable links (`#/p/slug`)
- Off-topic guard: only plants and environment

## Homepage "Featured presentations"
New decks are **not** shown on the homepage automatically (so test topics never appear in front of judges). To feature a deck, run in Supabase → SQL Editor:
```sql
update presentations set featured = true where topic ilike '%mangrove%';  -- one topic
update presentations set featured = true;                                 -- everything
update presentations set featured = false where topic ilike '%test%';     -- hide
```

## Language and impact features
- 12 languages (Hindi, Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam, Punjabi, Spanish, French, English).
- Every deck starts with **Why it matters** and ends with **What you can do**.
- Per-IP limit of 15 *new* topics per 10 minutes (saved topics are unlimited).
- The site calls `generate-presentation-v2` (set in `config.js` as `FUNCTION_NAME`).

## Tweaks
- Different models: `supabase secrets set GEMINI_MODELS=model-a,model-b` (no redeploy needed).
- Check logs if something fails: Supabase → Edge Functions → generate-presentation → Logs.

## Security notes
- The anon key is public by design. Row Level Security makes the table read-only for browsers; only the function writes.
- Never commit the Gemini key or the `service_role` key.
- Add a per-IP rate limit if you expect heavy public traffic.
