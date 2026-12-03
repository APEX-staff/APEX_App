-- APEX_TimeSheetType table creation and seed
create extension if not exists "pgcrypto";

create table if not exists public."APEX_TimeSheetType" (
  id uuid primary key default gen_random_uuid(),
  type text not null unique
);

-- Seed 9 core task types
insert into public."APEX_TimeSheetType" (id, type) values ('e2dad391-24b9-1f53-5410-b414beb6ad91', 'LEARNING') on conflict (type) do update set id = excluded.id;
insert into public."APEX_TimeSheetType" (id, type) values ('6fad1436-02c2-fc5c-b438-84a427fdf759', 'MANAGEMENT') on conflict (type) do update set id = excluded.id;
insert into public."APEX_TimeSheetType" (id, type) values ('79296596-657c-7490-ca5d-449f6de3cc9a', 'R&D') on conflict (type) do update set id = excluded.id;
insert into public."APEX_TimeSheetType" (id, type) values ('e0d50fd3-2cb0-164a-2877-e19f7a033e68', 'TRAINING') on conflict (type) do update set id = excluded.id;
insert into public."APEX_TimeSheetType" (id, type) values ('788404cf-959b-8ad3-e892-c8e409894122', 'ANNUAL LEAVE') on conflict (type) do update set id = excluded.id;
insert into public."APEX_TimeSheetType" (id, type) values ('9aa2a5a7-6400-aa7f-6bb4-4131bfb31bca', 'QA CHECK') on conflict (type) do update set id = excluded.id;
insert into public."APEX_TimeSheetType" (id, type) values ('0d1ae9b4-1b15-a0c3-fb02-4871b1e23d97', 'DESIGN') on conflict (type) do update set id = excluded.id;
insert into public."APEX_TimeSheetType" (id, type) values ('158236f2-3906-5fc8-5838-08a6f07a3c51', 'DRAFTING') on conflict (type) do update set id = excluded.id;
insert into public."APEX_TimeSheetType" (id, type) values ('0b52977d-4a7d-849e-086d-7362b4999072', 'MTO') on conflict (type) do update set id = excluded.id;

-- Grant permissions for Supabase client
grant select, insert, update, delete on public."APEX_TimeSheetType" to anon, authenticated;

-- Disable RLS to allow app queries
alter table public."APEX_TimeSheetType" disable row level security;

-- Allow multiple task types per project/user in the same week
alter table public."APEX_TimeSheet" drop constraint if exists "apex_timesheet_user_id_project_id_year_week_key";
alter table public."APEX_TimeSheet" drop constraint if exists "APEX_TimeSheet_user_id_project_id_year_week_key";
alter table public."APEX_TimeSheet" drop constraint if exists "apex_timesheet_user_id_project_id_year_week_kind_key";
alter table public."APEX_TimeSheet" drop constraint if exists "APEX_TimeSheet_user_id_project_id_year_week_kind_key";
alter table public."APEX_TimeSheet" add constraint "apex_timesheet_user_id_project_id_year_week_kind_key" unique (user_id, project_id, year, week, kind);

-- Enable Realtime publication and full replica identity
do $$
begin
  if not exists (
    select 1 from pg_publication_tables 
    where pubname = 'supabase_realtime' and tablename = 'APEX_TimeSheetType'
  ) then
    alter publication supabase_realtime add table public."APEX_TimeSheetType";
  end if;

  if not exists (
    select 1 from pg_publication_tables 
    where pubname = 'supabase_realtime' and tablename = 'APEX_TimeSheet'
  ) then
    alter publication supabase_realtime add table public."APEX_TimeSheet";
  end if;
end $$;

alter table public."APEX_TimeSheetType" replica identity full;
alter table public."APEX_TimeSheet" replica identity full;
