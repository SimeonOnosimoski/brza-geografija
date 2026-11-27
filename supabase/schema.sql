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

/* -------------------------------------------------------------------------- */
/* Играј со приятели — соби во живо (Supabase Realtime)                       */
/* -------------------------------------------------------------------------- */
-- Rooms are ephemeral party games between friends, so every table is open to
-- the anon key: anyone with the 5-character code can read and write them.
-- There is no personal data here beyond the nickname each player types.

-- An earlier experiment had these three tables with a different shape
-- (code / room_code / current_round and no round or approvals). They are
-- unusable for the current code, so replace them — but only while they are
-- still empty, so a real game is never deleted by re-running this file.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'mp_rooms' and column_name = 'code'
  )
  and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'mp_rooms' and column_name = 'id'
  )
  and not exists (select 1 from public.mp_rooms)
  then
    drop table if exists public.mp_submissions cascade;
    drop table if exists public.mp_players cascade;
    drop table if exists public.mp_rooms cascade;
  end if;
end
$$;

create table if not exists public.mp_rooms (
  -- 5 uppercase characters, e.g. BG49K.
  id text primary key,
  -- localStorage device id of the player who created the room.
  host_client_id text not null,
  status text not null default 'lobby',
  -- Six slots: 4 fixed (drzava, grad, reka, zivotno) + 2 chosen by the host.
  -- [{ "slot": 1, "name": "Држава", "classicId": "drzava" }, ...]
  categories jsonb not null default '[]'::jsonb,
  total_rounds integer not null default 5,
  -- 0 in the lobby; 1..total_rounds while the game runs.
  round integer not null default 0,
  letter text,
  used_letters jsonb not null default '[]'::jsonb,
  round_started_at timestamptz,
  -- Set by the first player who presses СТОП!; the round freezes at the deadline.
  stop_triggered_by text,
  stop_deadline timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint mp_rooms_id_format check (id ~ '^[A-Z0-9]{5}$'),
  constraint mp_rooms_status_values check (status in ('lobby', 'playing', 'review', 'finished')),
  constraint mp_rooms_total_rounds_values check (total_rounds in (3, 5, 7)),
  constraint mp_rooms_round_range check (round between 0 and 7)
);

create table if not exists public.mp_players (
  id uuid primary key default gen_random_uuid(),
  room_id text not null references public.mp_rooms (id) on delete cascade,
  -- localStorage device id; one row per player per room.
  client_id text not null,
  nickname text not null,
  -- Sum of the banked rounds; the live round is added when the host advances.
  score integer not null default 0,
  -- Only the count is shown during a round, never the answers themselves.
  filled_count integer not null default 0,
  -- Draft answers keyed by slot, flushed by the host if a player disconnects.
  answers jsonb not null default '{}'::jsonb,
  joined_at timestamptz not null default now(),

  constraint mp_players_room_client_key unique (room_id, client_id),
  constraint mp_players_nickname_length check (char_length(nickname) between 1 and 20),
  constraint mp_players_score_range check (score >= 0),
  constraint mp_players_filled_range check (filled_count between 0 and 6)
);

create index if not exists mp_players_room_idx on public.mp_players (room_id, joined_at);

create table if not exists public.mp_submissions (
  id uuid primary key default gen_random_uuid(),
  room_id text not null references public.mp_rooms (id) on delete cascade,
  round integer not null,
  client_id text not null,
  nickname text not null default 'Играч',
  -- slot -> { "text": "Скопје", "normalized": "скопје", "valid": true }
  -- valid is null until the checker (or the room vote) decides.
  answers jsonb not null default '{}'::jsonb,
  -- „Одобри“ votes per answer slot: { "3": ["client-id", ...] }.
  -- A vote always covers one (player, category) cell, never the whole row.
  approvals jsonb not null default '{}'::jsonb,
  submitted_at timestamptz not null default now(),

  constraint mp_submissions_round_client_key unique (room_id, round, client_id)
);

create index if not exists mp_submissions_room_round_idx
  on public.mp_submissions (room_id, round);

-- Older installations kept a flat list of voters on the submission, which
-- approved every rejected answer of that player at once. Such a list cannot be
-- traced back to one answer, so it is cleared once; votes from now on are
-- keyed by answer slot.
alter table public.mp_submissions alter column approvals set default '{}'::jsonb;
update public.mp_submissions set approvals = '{}'::jsonb
  where jsonb_typeof(approvals) <> 'object';

alter table public.mp_rooms enable row level security;
alter table public.mp_players enable row level security;
alter table public.mp_submissions enable row level security;

-- Rooms are joined by code, so reads are public.
drop policy if exists "Rooms are public" on public.mp_rooms;
create policy "Rooms are public" on public.mp_rooms for select using (true);

drop policy if exists "Anyone can create a room" on public.mp_rooms;
create policy "Anyone can create a room" on public.mp_rooms for insert with check (true);

drop policy if exists "Hosts update their room" on public.mp_rooms;
create policy "Hosts update their room" on public.mp_rooms for update using (true) with check (true);

-- Any member may press СТОП! and start the round, so no UPDATE is restricted;
-- the UI keeps lobby and round actions on the host.
drop policy if exists "Players are public" on public.mp_players;
create policy "Players are public" on public.mp_players for select using (true);

drop policy if exists "Anyone can join a room" on public.mp_players;
create policy "Anyone can join a room" on public.mp_players for insert with check (true);

drop policy if exists "Players sync their own row" on public.mp_players;
create policy "Players sync their own row" on public.mp_players for update using (true) with check (true);

drop policy if exists "Submissions are public" on public.mp_submissions;
create policy "Submissions are public" on public.mp_submissions for select using (true);

drop policy if exists "Players submit their answers" on public.mp_submissions;
create policy "Players submit their answers" on public.mp_submissions for insert with check (true);

drop policy if exists "Verdicts and votes update submissions" on public.mp_submissions;
create policy "Verdicts and votes update submissions" on public.mp_submissions for update using (true) with check (true);

drop policy if exists "Restart clears the round" on public.mp_submissions;
create policy "Restart clears the round" on public.mp_submissions for delete using (true);

-- Table privileges for the public client keys. Row Level Security above
-- decides which rows a client may touch; these GRANTs decide whether the
-- client may touch the table at all (without them even SELECT returns 42501).
grant usage on schema public to anon, authenticated;

grant select, insert, update, delete
  on public.mp_rooms, public.mp_players, public.mp_submissions
  to anon, authenticated;

/* -------------------------------------------------------------------------- */
/* Самоучење на зборови (verified_words)                                      */
/* -------------------------------------------------------------------------- */
-- A word the room approved with „Одобри“ is stored here and accepted straight
-- away from then on, in multiplayer AND in the daily challenge: the category
-- is stored as a canonical key ("Држава" and "drzava" both become "drzava",
-- a room's custom name stays as trimmed lowercase text).
--
-- approvals_count is the trust counter: a room of 3+ players writes 2 at once,
-- a two-player room writes 1 and only a second approval sets verified = true.
create table if not exists public.verified_words (
  id uuid primary key default gen_random_uuid(),
  -- Canonical category key: drzava / grad / reka / planina / rastenie /
  -- zivotno, or the trimmed lowercase custom category name.
  category text not null,
  -- Normalized word (lowercase, no punctuation); spaces are significant, the
  -- app also checks the space-collapsed form.
  normalized_word text not null,
  -- The word as the player typed it, for display and for the letter check.
  display_word text not null,
  letter text not null,
  approvals_count integer not null default 0,
  verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint verified_words_category_word_key unique (category, normalized_word),
  constraint verified_words_category_length check (char_length(category) between 1 and 60),
  constraint verified_words_word_length check (char_length(normalized_word) between 2 and 60),
  constraint verified_words_letter_length check (char_length(letter) = 1),
  constraint verified_words_approvals_range check (approvals_count between 0 and 100)
);

-- Covers every lookup: "is (category, word) verified?".
create index if not exists verified_words_lookup_idx
  on public.verified_words (category, normalized_word);

create index if not exists verified_words_pending_idx
  on public.verified_words (approvals_count)
  where verified = false;

alter table public.verified_words enable row level security;

-- The word list is public knowledge, like the rest of the game data.
drop policy if exists "Verified words are public" on public.verified_words;
create policy "Verified words are public"
  on public.verified_words
  for select
  using (true);

drop policy if exists "Players add verified words" on public.verified_words;
create policy "Players add verified words"
  on public.verified_words
  for insert
  with check (true);

drop policy if exists "Players raise the approval count" on public.verified_words;
create policy "Players raise the approval count"
  on public.verified_words
  for update
  using (true)
  with check (true);

grant select, insert, update on public.verified_words to anon, authenticated;

-- Realtime: the room screen subscribes to these three tables.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'mp_rooms'
    ) then
      alter publication supabase_realtime add table public.mp_rooms;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'mp_players'
    ) then
      alter publication supabase_realtime add table public.mp_players;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'mp_submissions'
    ) then
      alter publication supabase_realtime add table public.mp_submissions;
    end if;
  end if;
end
$$;
