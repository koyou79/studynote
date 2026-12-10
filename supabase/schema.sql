-- 학습노트 — Supabase SQL Editor에서 한 번 실행하세요.
-- (읽고 볼 것·살 것과 같은 Supabase 프로젝트를 함께 써도 됩니다.)

create table if not exists public.study_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  log_date date not null,
  subjects jsonb not null default '{}'::jsonb,
  memo text check (memo is null or char_length(memo) <= 20000),
  mom_book text check (mom_book is null or char_length(mom_book) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, log_date)
);

alter table public.study_logs enable row level security;

drop policy if exists "own logs select" on public.study_logs;
drop policy if exists "own logs insert" on public.study_logs;
drop policy if exists "own logs update" on public.study_logs;
drop policy if exists "own logs delete" on public.study_logs;

create policy "own logs select" on public.study_logs for select to authenticated using ((select auth.uid()) = user_id);
create policy "own logs insert" on public.study_logs for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own logs update" on public.study_logs for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own logs delete" on public.study_logs for delete to authenticated using ((select auth.uid()) = user_id);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'study_logs'
  ) then
    alter publication supabase_realtime add table public.study_logs;
  end if;
end $$;

-- 한달진행기록
create table if not exists public.monthly_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  ym text not null check (ym ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  title text not null check (char_length(title) between 1 and 200),
  grade text check (grade is null or char_length(grade) <= 20),
  course text check (course is null or char_length(course) <= 20),
  written_on date not null default current_date,
  body text not null default '' check (char_length(body) <= 50000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, ym)
);

alter table public.monthly_reports enable row level security;

drop policy if exists "own reports select" on public.monthly_reports;
drop policy if exists "own reports insert" on public.monthly_reports;
drop policy if exists "own reports update" on public.monthly_reports;
drop policy if exists "own reports delete" on public.monthly_reports;

create policy "own reports select" on public.monthly_reports for select to authenticated using ((select auth.uid()) = user_id);
create policy "own reports insert" on public.monthly_reports for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own reports update" on public.monthly_reports for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own reports delete" on public.monthly_reports for delete to authenticated using ((select auth.uid()) = user_id);
