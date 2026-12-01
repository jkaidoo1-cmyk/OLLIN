-- Two course-catalogue columns the app now writes:
--
--   1. `semester` — which semester the programme offers the course in. Only
--      the first semester has a published timetable, so second-semester
--      courses are stored by name.
--   2. `code` — nullable, because a course the timetable never scheduled has
--      no code to give it. Such a course is identified by its name.
--
-- Safe to run more than once. Run the whole file in one go in
-- Supabase → SQL Editor → New query. The final query prints the result, so
-- `semester` must appear in it and `code` must say YES.

alter table public.courses add column if not exists semester integer;

alter table public.courses
  drop constraint if exists courses_semester_check;

alter table public.courses
  add constraint courses_semester_check check (semester in (1, 2));

alter table public.courses alter column code drop not null;

create index if not exists idx_courses_semester on public.courses(semester);

-- PostgREST caches the table shape; without this the API can keep answering
-- "column courses.semester does not exist" after the column has been added.
notify pgrst, 'reload schema';

select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'courses'
order by ordinal_position;
