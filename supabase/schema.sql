-- Брза географија — дневна ранг-листа (Supabase)
--
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.
--
-- Then add the project credentials to .env.local and restart the dev server:
--   NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
--   NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon public key>
--
-- The anon key is public by design: Row Level Security below allows only
-- reading today's board and inserting a new result. There is deliberately no
-- UPDATE or DELETE policy, so rows can never be changed or removed by clients.

create table if not exists public.daily_submissions (
  id uuid primary key default gen_random_uuid(),
  date_key text not null,
  -- Anonymous device id from localStorage; one row per player per day.
  player_id text not null,
  nickname text not null default 'Играч',
  score integer not null default 0,
  elapsed_seconds integer not null default 0,
  -- category id -> normalized word for scored answers; rejected answers are
  -- kept for inspection under the category name, e.g. "Град": "Шкот (неточно)".
  answers jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),

  constraint daily_submissions_date_key_player_id_key unique (date_key, player_id),
  constraint daily_submissions_nickname_length check (char_length(nickname) between 1 and 20),
  constraint daily_submissions_player_id_length check (char_length(player_id) between 8 and 64),
  -- 6 categories × 10 points + a 10-point 6/6 speed bonus is 70.
  constraint daily_submissions_score_range check (score between 0 and 70),
  -- The stopwatch counts up with no time limit; the client caps it at 999 s.
  constraint daily_submissions_elapsed_range check (elapsed_seconds between 0 and 999)
);

create index if not exists daily_submissions_date_key_idx
  on public.daily_submissions (date_key);

-- Covers "today's board, best first".
create index if not exists daily_submissions_ranking_idx
  on public.daily_submissions (date_key, score desc, elapsed_seconds asc);

alter table public.daily_submissions enable row level security;

drop policy if exists "Daily submissions are public" on public.daily_submissions;
create policy "Daily submissions are public"
  on public.daily_submissions
  for select
  using (true);

drop policy if exists "One submission per player per day" on public.daily_submissions;
create policy "One submission per player per day"
  on public.daily_submissions
  for insert
  with check (true);
