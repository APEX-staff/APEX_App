create table if not exists public."APEX_Task_Chat_Reaction" (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public."APEX_Task_Chat" (id) on delete cascade,
  user_id uuid not null references public."APEX_User" (id) on delete cascade,
  kind text not null,
  unique (chat_id, user_id)
);

create index if not exists apex_task_chat_reaction_chat_idx
  on public."APEX_Task_Chat_Reaction" (chat_id);
