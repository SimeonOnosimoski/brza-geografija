# Брза географија

A daily word game in Macedonian, in the style of *Scattergories* / "Name, Place, Animal, Thing".
You get one letter and six categories (country, city, river, mountain, plant, animal) and race
the stopwatch to fill them in. There is a **daily challenge** that is the same for everyone, and
**multiplayer rooms** where friends play live rounds against each other.

**Tech stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Supabase
The UI is in Macedonian (Cyrillic).

## Features

- **Daily challenge.** One letter and six fixed categories per day, the same for all players
  (day boundary in the `Europe/Skopje` timezone). Letters that are hard to start words with
  (Ѓ, Ѕ, Љ, Њ, Ќ, Џ) are never drawn. Results can be shared as an emoji grid.
- **Daily leaderboard**, ranked by score and then by time.
- **Multiplayer rooms.** Create a room, share a 5-character code, pick 3, 5 or 7 rounds and
  customise the last categories. When one player presses СТОП the others get 10 seconds to
  finish. Answers are revealed together and players can vote to approve answers the checker rejected.
- **Answer checking without a paid service.** See [How answers are verified](#how-answers-are-verified).
- Can be added to a phone's home screen (web app manifest and icons). Progress is stored locally on the device. There is no service worker, so it does not work offline.

## Scoring

Daily challenge (per answer): **10** points for a valid answer, **5** if you reuse a word you
already used in another category, **0** otherwise. A perfect 6/6 round earns a speed bonus:
**+10** under 60 seconds, **+5** under 90 seconds.

Multiplayer round (per answer): **20** if you are the only player with a valid answer in that
category, **10** if the answer is valid and unique among the players' answers, **5** if another
player wrote the same word, **0** for empty, wrong-letter or rejected answers.

## How answers are verified

An answer has to start with the round's letter and be at least two letters long. Then it is
checked in layers, cheapest first:

1. A ~3,500-entry local dictionary and a cache of words verified earlier (shared through Supabase).
2. An LLM check through the Groq free tier (OpenAI-compatible API), used when `GROQ_API_KEY`
   is set. All answers of a round are sent in **one** request, so a room of eight players costs
   one call instead of forty.
3. If the LLM is unavailable, a fallback search on Macedonian, Serbian, Croatian and English
   Wikipedia / Wikidata.
4. If nothing could run, the answer is marked *unverified* and is not penalised.

Verdicts are cached per (category, letter, answer), and concurrent requests for the same word
share one lookup. The check lives in `src/app/api/verify/route.ts`; the client side is in
`src/lib/game/verifyClient.ts`.

## Data flow

```
  browser (game/ or room/ screens)
        │
        │  1. local dictionary hit?  ──yes──► score immediately
        │        │no
        │  2. verified_words (Supabase) hit? ──yes──► score
        │        │no
        ▼
  POST /api/verify   (one batched request per round)
        │
        ├──► in-memory verdict cache (category + letter + answer)
        │        │miss
        ├──► Groq LLM (one call for the whole batch, up to 3 model attempts)
        │        │unavailable
        └──► Wikipedia / Wikidata search (mk, sr, hr, en)
                 │nothing found
                 ▼
              "unverified" — not penalised
        │
        ▼
  verdict written back to Supabase (daily_submissions / mp_submissions)
        │
        ▼
  Supabase Realtime ──► every other player in the room
```

## Project structure

```
src/
  app/
    page.tsx                  Daily challenge page
    room/[code]/page.tsx      Multiplayer room page
    api/verify/route.ts       Answer verification endpoint (Groq + Wikipedia)
  components/
    game/                     Daily game screens (intro, play, review, leaderboard, share)
    room/                     Multiplayer screens (lobby, round, review, podium)
  hooks/                      useDailyChallenge, useLeaderboard, useStopwatch, ...
  lib/
    game/                     Daily logic: letters, scoring, normalisation,
                              transliteration, dictionary, local storage, leaderboard
    room/                     Multiplayer logic: room API, scoring, letters, useRoom hook
supabase/schema.sql           Tables, row level security policies
```

## Running it locally

Requires Node.js 20+.

```bash
npm install
cp .env.example .env.local   # fill in what you have, everything is optional
npm run dev                  # http://localhost:3000
```

Other scripts: `npm run build`, `npm run start`, `npm run lint`.

### Environment variables

| Variable | Needed for | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Leaderboard and multiplayer rooms | From your Supabase project settings |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Leaderboard and multiplayer rooms | Public by design, protected by RLS |
| `GROQ_API_KEY` | LLM answer checking | Server-side only, never sent to the browser |
| `GROQ_MODEL` | Optional | Defaults to `openai/gpt-oss-120b` |
| `NEXT_PUBLIC_SITE_URL` | Optional | Used for metadata, defaults to `http://localhost:3000` |

Without Supabase the daily game still works locally, just without the leaderboard and rooms.
Without a Groq key the checker falls back to the dictionary and Wikipedia.

### Setting up Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor**, paste `supabase/schema.sql` and run it once.
3. Copy the project URL and anon key into `.env.local`.

## Known limitations

- The game has no accounts. A player is an anonymous id stored in `localStorage`, so the
  leaderboard can be gamed by clearing storage or editing requests.
- The row level security policies for multiplayer rooms are intentionally permissive (anyone
  with a room code can update that room). That is acceptable for a casual game between friends,
  but it is not suitable for anything with real stakes.
- Word checking relies on a free LLM tier and Wikipedia, so it can occasionally accept a wrong
  word or reject a correct one. This is what the room approval vote is for.
- The answer-checking endpoint has no rate limit. `POST /api/verify` is public, accepts up to 60
  entries per request, and each uncached entry can trigger up to three Groq model attempts plus
  a Wikimedia fan-out. Random answers never hit the verdict cache, so a script can run up
  unbounded Groq spend and get this server's IP rate-limited by Wikimedia. Add a per-IP limit at
  the edge (Vercel/Cloudflare) before putting this on a public domain.
- **`verified_words` can be poisoned.** The table's UPDATE policy is `using (true)`, so any
  client holding the anon key can `PATCH` a row to `verified = true`. The approval counter in
  `src/lib/game/verifiedWords.ts` is client-side only and does not gate that write. Since
  `/api/verify` reads this table, a poisoned row makes a wrong word score everywhere.
- **Scores are client-written.** `leaderboard.ts` inserts `score` and `elapsed_seconds` straight
  from client state, and `mp_submissions` can be updated or deleted by anyone with the room
  code. The check constraints cap score at 70, but nothing verifies the answers behind it.
- **The request body is unbounded.** The 60-entry cap is applied after `request.json()` has
  already parsed the whole body, and `Content-Type` is not enforced.
- No automated tests yet.
