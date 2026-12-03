-- APEX_Status_Color table creation, seed, and realtime activation
create extension if not exists "pgcrypto";

create table if not exists public."APEX_Status_Color" (
  id uuid primary key default gen_random_uuid(),
  category text not null, -- 'task' or 'user'
  code text not null,     -- task: '0'..'5', user: 'Free', 'Busy', 'Leave', 'Offline', 'Delete'
  name text not null,
  color text not null,    -- hex: '#15803D'
  order_num int not null default 0,
  created_at timestamptz default now(),
  update_at timestamptz default now(),
  constraint "apex_status_color_category_code_key" unique (category, code)
);

-- Seed Task Status default colors
insert into public."APEX_Status_Color" (category, code, name, color, order_num) values
  ('task', '0', 'Complete', '#15803D', 0),
  ('task', '1', 'New', '#22C55E', 1),
  ('task', '2', 'Start', '#7E22CE', 2),
  ('task', '3', 'Checked', '#C2410C', 3),
  ('task', '4', 'ReChecked', '#1D4ED8', 4),
  ('task', '5', 'Hold', '#DC2626', 5)
on conflict (category, code) do update set
  name = excluded.name,
  order_num = excluded.order_num;

-- Seed User Status default colors
insert into public."APEX_Status_Color" (category, code, name, color, order_num) values
  ('user', 'Free', 'Free', '#2E7D32', 0),
  ('user', 'Busy', 'Busy', '#C62828', 1),
  ('user', 'Leave', 'Leave', '#FB8C00', 2),
  ('user', 'Offline', 'Offline', '#607D8B', 3),
  ('user', 'Delete', 'Delete', '#616161', 4)
on conflict (category, code) do update set
  name = excluded.name,
  order_num = excluded.order_num;

-- Grant permissions for Supabase client
grant select, insert, update, delete on public."APEX_Status_Color" to anon, authenticated;

-- Disable RLS to allow app queries
alter table public."APEX_Status_Color" disable row level security;

-- Enable Realtime publication and full replica identity
do $$
begin
  if not exists (
    select 1 from pg_publication_tables 
    where pubname = 'supabase_realtime' and tablename = 'APEX_Status_Color'
  ) then
    alter publication supabase_realtime add table public."APEX_Status_Color";
  end if;
end $$;

alter table public."APEX_Status_Color" replica identity full;
