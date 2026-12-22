-- Flux Zero: global topplista. Klistra in hela filen i Supabase → SQL Editor → Run.
-- En rad per enhet och bana (enhetens bästa tid). Läsning är öppen, skrivning går bara via submit_score().

create table if not exists public.scores (
  track  text    not null,
  device uuid    not null,
  name   text    not null check (name ~ '^[A-Z0-9]{3}$'),
  ms     integer not null check (ms between 15000 and 600000),
  ts     bigint  not null,
  primary key (track, device)
);
create index if not exists scores_track_ms on public.scores (track, ms);

alter table public.scores enable row level security;
drop policy if exists "read scores" on public.scores;
create policy "read scores" on public.scores for select to anon, authenticated using (true);

-- Ingen direkt skrivning och inget att läsa utom namn, tid och bana (enhets-id är privat).
revoke all on public.scores from anon, authenticated;
grant select (track, name, ms, ts) on public.scores to anon, authenticated;

-- skeppet tiden kördes med (null på gamla tider)
alter table public.scores add column if not exists ship text check (ship ~ '^[a-z]{1,12}$');
grant select (ship) on public.scores to anon, authenticated;

-- svårighetsgraden tiden kördes på (null på gamla tider)
alter table public.scores add column if not exists diff text check (diff in ('easy', 'normal', 'hard'));
grant select (diff) on public.scores to anon, authenticated;

drop function if exists public.submit_score(text, text, integer, uuid);
drop function if exists public.submit_score(text, text, integer, uuid, text);
create or replace function public.submit_score(p_track text, p_name text, p_ms integer, p_device uuid, p_ship text default null, p_diff text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  min_ms integer;
begin
  -- Snabbaste fysiskt möjliga varv per bana (banlängd / ~330 enheter/s, avrundat nedåt).
  min_ms := case p_track
    when 'neon'  then 23000
    when 'sun'   then 21000
    when 'dusk'  then 22000
    when 'cyber' then 22000
    when 'abyss' then 37000
    when 'cryo'  then 39000
    when 'mecha' then 29000
    when 'kaiten' then 29000
    else null end;
  if min_ms is null then raise exception 'unknown track'; end if;
  if p_name !~ '^[A-Z0-9]{3}$' then raise exception 'bad name'; end if;
  if p_ms < min_ms or p_ms > 600000 then raise exception 'implausible time'; end if;
  if p_ship is not null and p_ship !~ '^[a-z]{1,12}$' then raise exception 'bad ship'; end if;
  if p_diff is not null and p_diff not in ('easy', 'normal', 'hard') then raise exception 'bad difficulty'; end if;

  insert into public.scores (track, device, name, ms, ts, ship, diff)
  values (p_track, p_device, p_name, p_ms, (extract(epoch from now()) * 1000)::bigint, p_ship, p_diff)
  on conflict (track, device) do update
    set name = excluded.name,
        ms   = least(public.scores.ms, excluded.ms),
        ts   = case when excluded.ms < public.scores.ms then excluded.ts else public.scores.ts end,
        ship = case when excluded.ms < public.scores.ms then excluded.ship else coalesce(public.scores.ship, excluded.ship) end,
        diff = case when excluded.ms < public.scores.ms then excluded.diff else public.scores.diff end
    where excluded.ms < public.scores.ms or excluded.name <> public.scores.name
       or (public.scores.ship is null and excluded.ship is not null and excluded.ms = public.scores.ms);
end;
$$;

revoke all on function public.submit_score(text, text, integer, uuid, text, text) from public;
grant execute on function public.submit_score(text, text, integer, uuid, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Dagens utmaning: en bästa tid per enhet och dag (UTC).
-- ---------------------------------------------------------------------------
create table if not exists public.daily_scores (
  day    date    not null,
  device uuid    not null,
  name   text    not null check (name ~ '^[A-Z0-9]{3}$'),
  ms     integer not null check (ms between 15000 and 600000),
  ts     bigint  not null,
  primary key (day, device)
);
create index if not exists daily_scores_day_ms on public.daily_scores (day, ms);

alter table public.daily_scores enable row level security;
drop policy if exists "read daily" on public.daily_scores;
create policy "read daily" on public.daily_scores for select to anon, authenticated using (true);

revoke all on public.daily_scores from anon, authenticated;
grant select (day, name, ms, ts) on public.daily_scores to anon, authenticated;

create or replace function public.submit_daily(p_day date, p_name text, p_ms integer, p_device uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  today date := (now() at time zone 'utc')::date;
begin
  if p_day < today - 1 or p_day > today then raise exception 'wrong day'; end if;
  if p_name !~ '^[A-Z0-9]{3}$' then raise exception 'bad name'; end if;
  if p_ms < 15000 or p_ms > 600000 then raise exception 'implausible time'; end if;

  insert into public.daily_scores (day, device, name, ms, ts)
  values (p_day, p_device, p_name, p_ms, (extract(epoch from now()) * 1000)::bigint)
  on conflict (day, device) do update
    set name = excluded.name,
        ms   = least(public.daily_scores.ms, excluded.ms),
        ts   = case when excluded.ms < public.daily_scores.ms then excluded.ts else public.daily_scores.ts end
    where excluded.ms < public.daily_scores.ms or excluded.name <> public.daily_scores.name;
end;
$$;

revoke all on function public.submit_daily(date, text, integer, uuid) from public;
grant execute on function public.submit_daily(date, text, integer, uuid) to anon, authenticated;

-- ---------------------------------------------------------------
-- Anonym räknare: hur många enheter som öppnar spelet, startar och fullföljer lopp.
-- En rad per dag, händelse, bana och slumpat enhets-id – inga namn eller andra uppgifter.
-- ---------------------------------------------------------------
create table if not exists public.plays (
  day    date not null,
  event  text not null check (event in ('open', 'start', 'finish')),
  track  text not null check (track ~ '^[a-z]{1,12}$'),
  kind   text not null check (kind in ('phone', 'desktop', 'tv')),
  device uuid not null,
  primary key (day, event, track, device)
);
alter table public.plays enable row level security;
revoke all on public.plays from anon, authenticated;

-- inapp: spelet öppnades i Facebooks m.fl. inbyggda webbläsare; copy: spelaren kopierade länken där.
-- guide: guiden för att lägga spelet på hemskärmen visades; app: spelet öppnades från hemskärmen.
do $$
declare c text;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.plays'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%event%'
  loop
    execute format('alter table public.plays drop constraint %I', c);
  end loop;
end $$;
alter table public.plays add constraint plays_event_check check (event in ('open', 'start', 'finish', 'inapp', 'copy', 'guide', 'app'));

-- Var enheten först kom ifrån (länkens ?ref=, t.ex. fb), annars 'direct'.
alter table public.plays add column if not exists ref text not null default 'direct' check (ref ~ '^[a-z0-9]{1,16}$');

drop function if exists public.log_play(text, text, text, uuid);
create or replace function public.log_play(p_event text, p_track text, p_kind text, p_device uuid, p_ref text default 'direct')
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.plays (day, event, track, kind, device, ref)
  values ((now() at time zone 'utc')::date, p_event, p_track, p_kind, p_device,
          case when p_ref ~ '^[a-z0-9]{1,16}$' then p_ref else 'other' end)
  on conflict do nothing;
$$;
revoke all on function public.log_play(text, text, text, uuid, text) from public;
grant execute on function public.log_play(text, text, text, uuid, text) to anon, authenticated;

-- Sammanställning (bara antal, inga id): unika enheter per dag och händelse.
create or replace function public.play_stats(p_days integer default 30)
returns table (day date, event text, kind text, devices bigint)
language sql
security definer
set search_path = public
as $$
  select day, event, kind, count(distinct device)
  from public.plays
  where day > (now() at time zone 'utc')::date - least(greatest(p_days, 1), 365)
  group by day, event, kind
  order by day desc, event, kind;
$$;
revoke all on function public.play_stats(integer) from public;
grant execute on function public.play_stats(integer) to anon, authenticated;

-- Totalt antal unika enheter per händelse under perioden.
create or replace function public.play_totals(p_days integer default 30)
returns table (event text, devices bigint)
language sql
security definer
set search_path = public
as $$
  select event, count(distinct device)
  from public.plays
  where day > (now() at time zone 'utc')::date - least(greatest(p_days, 1), 365)
  group by event
  order by event;
$$;
revoke all on function public.play_totals(integer) from public;
grant execute on function public.play_totals(integer) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Feedback från menyn: anonym, går bara att skicka (inte läsa) från spelet.
-- Läs den i Supabase: Table Editor → feedback, eller SQL: select * from public.feedback order by ts desc;
-- ---------------------------------------------------------------------------
create table if not exists public.feedback (
  id      bigint generated always as identity primary key,
  ts      timestamptz not null default now(),
  mood    text check (mood in ('good', 'ok', 'bad')),
  text    text not null default '' check (char_length(text) <= 500),
  track   text check (track ~ '^[a-z]{1,12}$'),
  ship    text check (ship ~ '^[a-z]{1,12}$'),
  diff    text check (diff in ('easy', 'normal', 'hard')),
  quality text check (quality ~ '^[a-z]{1,10}$'),
  kind    text check (kind in ('phone', 'desktop', 'tv')),
  device  uuid not null
);
create index if not exists feedback_device_ts on public.feedback (device, ts);
alter table public.feedback enable row level security;
revoke all on public.feedback from anon, authenticated;

-- spamfilter: tydligt skräp avvisas, tveksamt sparas men flaggas (flag) och syns inte i feedback_inbox
alter table public.feedback add column if not exists flag text;

create or replace function public.submit_feedback(p_text text, p_mood text, p_track text, p_ship text, p_diff text, p_quality text, p_kind text, p_device uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  t text;
  letters text;
  f text := null;
begin
  p_text := btrim(regexp_replace(coalesce(p_text, ''), '\s+', ' ', 'g'));
  t := lower(p_text);
  if char_length(p_text) > 500 then raise exception 'too long'; end if;
  if p_text = '' and p_mood is null then raise exception 'empty'; end if;
  if p_mood is not null and p_mood not in ('good', 'ok', 'bad') then raise exception 'bad mood'; end if;
  -- länkar, mejladresser och telefonnummer: vanligaste spammet, och skyddar mot personuppgifter
  if t ~ '(https?://|www\.|\m[a-z0-9-]+\.(com|se|net|org|io|ru|cn|xyz|info|biz|top|link|shop|online|site|app)\M)' then raise exception 'link'; end if;
  if t ~ '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}' then raise exception 'contact'; end if;
  if regexp_replace(t, '[^0-9]', '', 'g') ~ '[0-9]{8,}' and t ~ '[0-9][0-9 ()+-]{7,}[0-9]' then raise exception 'contact'; end if;
  -- takt: högst 10 per enhet och dygn, minst 20 s mellan, och högst 120 per timme totalt
  if (select count(*) from public.feedback where device = p_device and ts > now() - interval '1 day') >= 10 then raise exception 'rate limit'; end if;
  if exists (select 1 from public.feedback where device = p_device and ts > now() - interval '20 seconds') then raise exception 'too fast'; end if;
  if (select count(*) from public.feedback where ts > now() - interval '1 hour') >= 120 then raise exception 'busy'; end if;
  -- samma text igen från samma enhet
  if p_text <> '' and exists (select 1 from public.feedback where device = p_device and lower(text) = t and ts > now() - interval '7 days') then raise exception 'duplicate'; end if;
  -- flaggor (sparas men sorteras bort ur inkorgen)
  letters := regexp_replace(t, '[^a-zåäöéü]', '', 'g');
  if t ~ '(.)\1{5,}' then f := 'repeat';
  elsif char_length(letters) >= 8 and letters !~ '[aeiouyåäöéü]' then f := 'gibberish';
  elsif char_length(letters) between 12 and 40 and char_length(letters) > 4 * (select count(distinct c) from regexp_split_to_table(letters, '') c) then f := 'gibberish';
  elsif t ~ '\m(fuck\w*|shit\w*|cunt|bitch\w*|nigg\w*|fag\w*|kuk\w*|fitt\w*|hor[ae]|horunge|bög\w*|neger\w*|knull\w*)\M' then f := 'language';
  elsif p_text <> '' and char_length(letters) < 3 then f := 'short';
  end if;
  insert into public.feedback (mood, text, track, ship, diff, quality, kind, device, flag)
  values (p_mood, p_text, p_track, p_ship, p_diff, p_quality, p_kind, p_device, f);
end;
$$;
revoke all on function public.submit_feedback(text, text, text, text, text, text, text, uuid) from public;
grant execute on function public.submit_feedback(text, text, text, text, text, text, text, uuid) to anon, authenticated;

-- inkorgen: bara oflaggad feedback, nyast först (bara för dig i Supabase, inte läsbar från spelet)
create or replace view public.feedback_inbox with (security_invoker = true) as
  select ts, mood, text, track, ship, diff, quality, kind from public.feedback where flag is null order by ts desc;
revoke all on public.feedback_inbox from anon, authenticated;

-- sammanställning för den dagliga genomläsningen: bara oflaggad feedback (text, omdöme, bana, skepp), aldrig enhets-id
create or replace function public.feedback_digest(p_days integer default 1)
returns table (ts timestamptz, mood text, text text, track text, ship text, diff text, quality text, kind text)
language sql
security definer
set search_path = public
as $$
  select ts, mood, text, track, ship, diff, quality, kind
  from public.feedback
  where flag is null and ts > now() - make_interval(days => least(greatest(p_days, 1), 31))
  order by ts desc
  limit 200;
$$;
revoke all on function public.feedback_digest(integer) from public;
grant execute on function public.feedback_digest(integer) to anon, authenticated;
