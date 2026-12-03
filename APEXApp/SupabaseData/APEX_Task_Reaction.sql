create table if not exists public."APEX_Task_Reaction" (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public."APEX_Task" (id) on delete cascade,
  user_id uuid not null references public."APEX_User" (id) on delete cascade,
  kind text not null,
  unique (task_id, user_id)
);
