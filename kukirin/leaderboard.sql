create table if not exists public.kukirin_scores (
  name text primary key check (char_length(name) between 1 and 16),
  score integer not null check (score between 0 and 10000000),
  updated_at timestamptz not null default now()
);

alter table public.kukirin_scores enable row level security;

drop policy if exists "public read" on public.kukirin_scores;
create policy "public read" on public.kukirin_scores for select to anon, authenticated using (true);

revoke all on public.kukirin_scores from anon, authenticated;
grant select on public.kukirin_scores to anon, authenticated;

-- one row per name (case-insensitive); only ever raises a player's best score
create unique index if not exists kukirin_scores_name_ci on public.kukirin_scores (lower(name));

create or replace function public.submit_score(p_name text, p_score integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  n text := left(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'), 16);
begin
  if n = '' or p_score is null or p_score < 0 or p_score > 10000000 then
    raise exception 'invalid score';
  end if;
  update kukirin_scores set score = p_score, updated_at = now()
    where lower(name) = lower(n) and score < p_score;
  if not found and not exists (select 1 from kukirin_scores where lower(name) = lower(n)) then
    insert into kukirin_scores (name, score) values (n, p_score)
      on conflict do nothing;
  end if;
end;
$$;

revoke all on function public.submit_score(text, integer) from public;
grant execute on function public.submit_score(text, integer) to anon, authenticated;
