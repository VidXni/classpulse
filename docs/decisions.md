# Decisions

Choices that differ from the implementation guide or the architecture document, and why.

## 2026-12-15 — WhatsApp questions run as the teacher through a Supabase-issued session, not a self-signed JWT

**Context.** The guide's step 5.4 says to mint a short-lived token with `npm:jose`, signed with the project's legacy HS256 JWT secret (`CP_JWT_SECRET`), so that WhatsApp questions query the database as the linked teacher and RLS applies. It also says to first check whether the project still accepts HS256 tokens, because Supabase is moving projects to asymmetric signing keys.

**Decision.** `supabase/functions/_shared/session.ts` asks Supabase for the session instead. With the service client it creates a one-time sign-in link for the teacher (`auth.admin.generateLink`, type `magiclink`; never emailed) and immediately exchanges it with `auth.verifyOtp` for a real session. The access token is cached until one minute before it expires.

**Why.**
- Supabase signs the token itself, so it works with whichever signing keys the project uses: legacy HS256 or the new asymmetric keys. There is no migration to plan for.
- The function never holds a key that can sign a token for *any* user. `CP_JWT_SECRET` is no longer needed.
- The token is an ordinary user session, so RLS, `auth.uid()` and the role helpers behave exactly as they do for the dashboard.

**Cost.** Two extra Auth calls the first time a teacher asks a question, and again about once an hour after that, because tokens are cached. Each sign-in shows up in the Auth logs.

**Unchanged.** School data is never queried with the service key. The service client is used only to read `whatsapp_links` and `link_codes`, record processed message ids, store dry-run replies, write `ai_logs`, and create the sign-in link.

## 2026-12-15 — WhatsApp dry-run mode

**Decision.** When the function secret `WA_DRY_RUN=1` is set, `sendText` stores the reply in `wa_outbox` (phone hash and body only) instead of calling the Graph API. `scripts/wa-simulate.ts` signs a Meta-shaped payload with the app secret, posts it to the deployed webhook, and reads the reply back from `wa_outbox`.

**Why.** Everything except Meta's delivery runs for real: the signature check, de-duplication, linking, signing in as the teacher, RLS, Gemini, the answer check and `ai_logs`. Day 5 can therefore be built and tested before the Meta app, its test number and a permanent token are ready, and without using up message quota.

**Turn it off** (`npx supabase secrets set WA_DRY_RUN=0`) before the Day 5 "done when" test from a real phone.

## 2026-12-18 — Time limits on Gemini calls

**Context.** When the free-tier daily quota for `gemini-3.8-flash` ran out, some Gemini requests stayed open with no response. The `ask` function then said nothing until the web app gave up after 60 s ("Failed to send a request to the Edge Function"). On WhatsApp the same hang would mean no reply and no log row.

**Decision.** In `_shared/gemini.ts`, each Gemini request is aborted after 20 s, and each question has 45 s in total. A timed-out call counts as an error: one retry (step 5.7), then the short fallback reply, logged with outcome `error`.
