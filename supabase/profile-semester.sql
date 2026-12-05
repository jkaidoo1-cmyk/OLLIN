-- The semester a student is sitting, chosen by them on the profile page.
--
-- Without this column the profile page cannot store the choice on a deployed
-- host (the file store keeps it either way). Run once in the Supabase SQL
-- editor; the column is nullable because older accounts never picked one.

alter table public.profiles
  add column if not exists current_semester integer;

-- Only 1 and 2 are real semesters; anything else is treated as unset.
alter table public.profiles
  drop constraint if exists profiles_current_semester_check;

alter table public.profiles
  add constraint profiles_current_semester_check
  check (current_semester is null or current_semester in (1, 2));
