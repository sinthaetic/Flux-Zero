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

create or replace function public.submit_score(p_track text, p_name text, p_ms integer, p_device uuid)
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
    else null end;
  if min_ms is null then raise exception 'unknown track'; end if;
  if p_name !~ '^[A-Z0-9]{3}$' then raise exception 'bad name'; end if;
  if p_ms < min_ms or p_ms > 600000 then raise exception 'implausible time'; end if;

  insert into public.scores (track, device, name, ms, ts)
  values (p_track, p_device, p_name, p_ms, (extract(epoch from now()) * 1000)::bigint)
  on conflict (track, device) do update
    set name = excluded.name,
        ms   = least(public.scores.ms, excluded.ms),
        ts   = case when excluded.ms < public.scores.ms then excluded.ts else public.scores.ts end
    where excluded.ms < public.scores.ms or excluded.name <> public.scores.name;
end;
$$;

revoke all on function public.submit_score(text, text, integer, uuid) from public;
grant execute on function public.submit_score(text, text, integer, uuid) to anon, authenticated;
