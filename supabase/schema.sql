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

-- 읽은책목록
create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  lang text not null check (lang in ('ko', 'en')),
  title text not null check (char_length(title) between 1 and 300),
  series text check (series is null or char_length(series) <= 200),
  author text check (author is null or char_length(author) <= 200),
  publisher text check (publisher is null or char_length(publisher) <= 200),
  pages integer check (pages is null or (pages >= 0 and pages <= 100000)),
  level text check (level is null or char_length(level) <= 20),
  isbn text check (isbn is null or char_length(isbn) <= 20),
  cover_url text check (cover_url is null or char_length(cover_url) <= 1000),
  status text not null default 'done' check (status in ('reading', 'done', 'stopped')),
  started_on date,
  read_dates date[] not null default '{}',
  rating smallint check (rating is null or rating between 1 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists books_user_lang_idx on public.books (user_id, lang);
alter table public.books enable row level security;
drop policy if exists "own books select" on public.books;
drop policy if exists "own books insert" on public.books;
drop policy if exists "own books update" on public.books;
drop policy if exists "own books delete" on public.books;
create policy "own books select" on public.books for select to authenticated using ((select auth.uid()) = user_id);
create policy "own books insert" on public.books for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own books update" on public.books for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own books delete" on public.books for delete to authenticated using ((select auth.uid()) = user_id);

-- 책 표지 사진 저장소 (보기는 공개, 올리기·지우기는 본인 폴더만)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('book-covers', 'book-covers', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
drop policy if exists "covers insert own folder" on storage.objects;
drop policy if exists "covers update own folder" on storage.objects;
drop policy if exists "covers delete own folder" on storage.objects;
create policy "covers insert own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'book-covers' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "covers update own folder" on storage.objects for update to authenticated
  using (bucket_id = 'book-covers' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "covers delete own folder" on storage.objects for delete to authenticated
  using (bucket_id = 'book-covers' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 스크랩
create table if not exists public.scraps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  title text not null check (char_length(title) between 1 and 200),
  source text check (source is null or char_length(source) <= 100),
  url text check (url is null or char_length(url) <= 2000),
  body text not null default '' check (char_length(body) <= 100000),
  category text check (category is null or char_length(category) <= 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists scraps_user_idx on public.scraps (user_id, created_at desc);
alter table public.scraps enable row level security;
drop policy if exists "own scraps select" on public.scraps;
drop policy if exists "own scraps insert" on public.scraps;
drop policy if exists "own scraps update" on public.scraps;
drop policy if exists "own scraps delete" on public.scraps;
create policy "own scraps select" on public.scraps for select to authenticated using ((select auth.uid()) = user_id);
create policy "own scraps insert" on public.scraps for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own scraps update" on public.scraps for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own scraps delete" on public.scraps for delete to authenticated using ((select auth.uid()) = user_id);

-- 베스트한글책 (학년별 추천 목록)
create table if not exists public.best_books (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  grp text not null check (char_length(grp) <= 20),
  grp_order smallint not null default 0,
  rank integer not null,
  level text check (level is null or char_length(level) <= 10),
  title text not null check (char_length(title) between 1 and 300),
  author text check (author is null or char_length(author) <= 200),
  votes integer,
  en_level text check (en_level is null or char_length(en_level) <= 10),
  en_title text check (en_title is null or char_length(en_title) <= 300),
  created_at timestamptz not null default now(),
  unique (user_id, grp, rank)
);
create index if not exists best_books_user_idx on public.best_books (user_id, grp_order, rank);
alter table public.best_books enable row level security;
drop policy if exists "own best select" on public.best_books;
drop policy if exists "own best insert" on public.best_books;
drop policy if exists "own best update" on public.best_books;
drop policy if exists "own best delete" on public.best_books;
create policy "own best select" on public.best_books for select to authenticated using ((select auth.uid()) = user_id);
create policy "own best insert" on public.best_books for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own best update" on public.best_books for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own best delete" on public.best_books for delete to authenticated using ((select auth.uid()) = user_id);
