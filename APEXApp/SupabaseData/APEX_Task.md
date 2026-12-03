# APEX_Task — schema Supabase

> Schema + SQL + map import từ `NMK_Task_rows.csv`. Workspace: `APEXApp`. Snapshot: 2026-08-27. **Không phải** patch C#/XAML (chưa TaskView). Tiền tố `APEX_`. Manager nghiệp vụ = **Admin**. Pending và Hold = **một** status `5`.

## Execution ledger

| Phase | Work | Status | Do not repeat? | Next action |
|---|---|---|---|---|
| Phase 1 | Init `APEX_Task_Status` / `APEX_Task` / `APEX_Task_Hold` / `APEX_Task_File` + seed/import | NEW | No | Chạy SQL init trên Supabase; rồi `_gen_task_import.ps1` + seed |

**Do not repeat:** không tạo `NMK_Task`. Không persist draft status cũ `1`/`2`. Không cột `color` cho UI. Không role `manager` mới. Không bảng interrupt. `started_at` không đổi khi hold.

**Prerequisite:** `APEX_User`, `APEX_Project` đã có (FK).

## Goal

- Task một hàng `APEX_Task`; cây `parent_id`.
- Status **int 0..5** (sort filter).
- Hold: `APEX_Task_Hold` (`status`, `start`, `end`, `caused_by_task_id`); chỉ dời `planned_end`; resume auto theo `started_at`.
- `hours_planned` / `hours_complete` đã trừ hold.
- Check-only: báo cáo chuỗi = giờ **root**, không cộng mọi hàng.
- Inbox `assigned_to_id`; Outbox `assigned_by_id`; tự giao = hai cột cùng user.
- File tách bảng, không JSON.

## Status (cột int = sort)

`Task All` chỉ UI.

| # | code | UI | CSV cũ |
|---|---|---|---|
| 0 | complete | Complete | 0 |
| 1 | new | New | 3; **7** → `1` + `seen_at` |
| 2 | start | Start | 6 |
| 3 | checked | Checked | 4 |
| 4 | rechecked | ReChecked | 5 |
| 5 | hold | Hold | 10 / interrupt; cả new lẫn start khi pause |

```text
1 → 2 → 3 → 4 → 0
1 hoặc 2 → 5 hold → complete của caused_by: có started_at thì 2, không thì 1
```

## Hold

Dòng hold: `status=5`, `start`, `end` (null = đang mở), `caused_by_task_id`.

`duration = end - start` → `planned_end += duration`. `started_at` **không** đổi.

Khi `caused_by` complete: set `end`, dời `planned_end`, task hold auto `2` hoặc `1`.

Timesheet: “A hold vì B (start–end)”.

Giao task mới mà assignee đang `1`/`2`: option hold task hiện tại + user **free** (user Free, hoặc chỉ còn đúng task sắp hold), trừ người được giao.

Cascade hold: node `5` → con đang `1`/`2` cùng `caused_by_task_id`.

## Complete cascade

Root complete → con/cháu `status <> 0` thành `0` (không đè nếu đã 0).

## check_only

Ví dụ: Admin tự giao 6h → Leader 5h → User 4h. Tổng hàng 15h; **báo cáo chuỗi = 6h root**.

```text
hours_own(node)    = hours_planned(node) - sum(hours_planned(children))
hours_report(tree) = hours_planned(root)
```

Admin 6−5=1h check; Leader 5−4=1h; User 4h model.

## Cột giờ lưu

- `hours_planned` = `(planned_end - planned_start)` giờ − sum hold đã đóng (sau khi đã cộng duration vào `planned_end`, net ≈ giờ giao ban đầu).
- `hours_complete` = `(completed_at - started_at)` − hold trong khoảng; null nếu chưa complete.

## Data flow

```text
NMK_Task_rows.csv
  → map status / null 0001 / email→assigned_by_id / JSON files / hold
  → APEX_Task + APEX_Task_Hold + APEX_Task_File
assigned_to_id ← user_id
assigned_by_id ← APEX_User.email = create_by
parent_id ← parent_id (cùng bảng)
```

## Bảng

### `APEX_Task_Status`

| Cột | Type | Ghi chú |
|---|---|---|
| `status` | int PK | 0..5 |
| `code` | text unique | complete, new, start, checked, rechecked, hold |
| `name` | text | nhãn UI |

### `APEX_Task`

| Cột | Type | Ghi chú |
|---|---|---|
| `id` | uuid PK | CSV `id` |
| `created_at` / `update_at` | timestamptz | |
| `name` / `detail` / `folder` | text | |
| `project_id` | uuid FK `APEX_Project` | |
| `parent_id` | uuid FK self nullable | |
| `assigned_to_id` | uuid FK `APEX_User` | nhận |
| `assigned_by_id` | uuid FK `APEX_User` nullable | giao |
| `create_by` / `update_by` | text | audit email |
| `status` | int FK status | 0..5 |
| `check_only` | bool | default false |
| `area` | numeric | |
| `planned_start` / `planned_end` | timestamptz | CSV date_start/end |
| `started_at` | timestamptz | lần start đầu; hold không sửa |
| `checked_at` / `completed_at` / `seen_at` | timestamptz | nullable; cấm `0001` |
| `hours_planned` / `hours_complete` | numeric | đã trừ hold; complete null nếu chưa xong |
| `layout` | text | `delete` = soft delete |

Không: `index`, `color` (không bind UI), `file_attach`, `list_interrupted`, `is_interrupted`.

### `APEX_Task_Hold`

| Cột | Type | Ghi chú |
|---|---|---|
| `id` | uuid PK | |
| `task_id` | uuid FK | task bị hold |
| `caused_by_task_id` | uuid FK nullable | task làm cho hold |
| `status` | int | luôn `5` |
| `start` / `end` | timestamptz | `end` null = mở |

### `APEX_Task_File`

| Cột | Type | Ghi chú |
|---|---|---|
| `id` | uuid PK | |
| `task_id` | uuid FK | |
| `file_name` | text | JSON `Name` |
| `storage_key` | text | URL `apex-task-file/...` hoặc chat `apex-task-chat/...` |

## SQL — khởi tạo (một lần)

```sql
create extension if not exists "pgcrypto";

create table if not exists public."APEX_Task_Status" (
  status integer primary key,
  code text not null unique,
  name text not null
);

insert into public."APEX_Task_Status" (status, code, name) values
  (0, 'complete', 'Complete'),
  (1, 'new', 'New'),
  (2, 'start', 'Start'),
  (3, 'checked', 'Checked'),
  (4, 'rechecked', 'ReChecked'),
  (5, 'hold', 'Hold')
on conflict (status) do update set code = excluded.code, name = excluded.name;

create table if not exists public."APEX_Task" (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  update_at timestamptz not null default now(),
  name text,
  detail text,
  folder text,
  project_id uuid references public."APEX_Project" (id) on delete set null,
  parent_id uuid references public."APEX_Task" (id) on delete set null,
  assigned_to_id uuid references public."APEX_User" (id) on delete set null,
  assigned_by_id uuid references public."APEX_User" (id) on delete set null,
  create_by text,
  update_by text,
  status integer not null default 1 references public."APEX_Task_Status" (status),
  check_only boolean not null default false,
  area numeric,
  planned_start timestamptz,
  planned_end timestamptz,
  started_at timestamptz,
  checked_at timestamptz,
  completed_at timestamptz,
  seen_at timestamptz,
  hours_planned numeric,
  hours_complete numeric,
  layout text
);

create table if not exists public."APEX_Task_Hold" (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public."APEX_Task" (id) on delete cascade,
  caused_by_task_id uuid references public."APEX_Task" (id) on delete set null,
  status integer not null default 5 references public."APEX_Task_Status" (status),
  start timestamptz not null,
  "end" timestamptz
);

create table if not exists public."APEX_Task_File" (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public."APEX_Task" (id) on delete cascade,
  file_name text,
  storage_key text
);

create index if not exists apex_task_project_idx on public."APEX_Task" (project_id);
create index if not exists apex_task_parent_idx on public."APEX_Task" (parent_id);
create index if not exists apex_task_to_idx on public."APEX_Task" (assigned_to_id);
create index if not exists apex_task_by_idx on public."APEX_Task" (assigned_by_id);
create index if not exists apex_task_status_idx on public."APEX_Task" (status);
create index if not exists apex_task_hold_task_idx on public."APEX_Task_Hold" (task_id);
create index if not exists apex_task_file_task_idx on public."APEX_Task_File" (task_id);

create or replace function public.apex_task_set_update_at()
returns trigger
language plpgsql
as $$
begin
  new.update_at = now();
  return new;
end;
$$;

drop trigger if exists apex_task_set_update_at on public."APEX_Task";
create trigger apex_task_set_update_at
before update on public."APEX_Task"
for each row execute function public.apex_task_set_update_at();
```

PostgreSQL cũ hơn 14: đổi `execute function` thành `execute procedure`.

## Import

**Không** dán một file `APEX_Task_seed.sql` khổng lồ (SQL Editor báo quá lớn). **Không** import `NMK_Task_rows.csv`.

CSV Table Editor **không** nhận `""` cho cột `timestamptz`/`uuid` — phải ô trống (NULL), không quote rỗng.

1. SQL init (trên).
2. (Tuỳ chọn, đã gen sẵn) `powershell -File SupabaseData/_gen_task_import.ps1`
3. **Cách B (nên dùng):** Table Editor, lần lượt:
   - `APEX_Task_import.csv` → `APEX_Task`
   - `APEX_Task_Hold_import.csv` → `APEX_Task_Hold` (có thể 0 dòng)
   - `APEX_Task_File_import.csv` → `APEX_Task_File`
4. **Cách A (SQL nhỏ):** SQL Editor chạy lần lượt trong `SupabaseData/APEX_Task_seed/`:
   - `APEX_Task_seed_01.sql` … (task, `parent_id` để null)
   - `APEX_Task_parent_01.sql` … (gán cha sau khi đủ hàng)
   - hold (nếu có), rồi file.

Nếu CSV cũ còn lỗi `invalid input syntax for type timestamp`: xóa file cũ, gen lại bước 2, import file mới (ô timestamp trống, không `""`).

Map: `0001-01-01` → null (cột optional). `created_at` / `update_at` **không được null** — fallback `update_at` / `date_start` / `2020-01-01`.

## RLS

Init **không** bật RLS.

## Validation

- [ ] Bốn bảng + 6 hàng status 0..5.
- [ ] Seed không còn status cũ 3/4/6/7/10 trên `APEX_Task.status`.
- [ ] Hold `status=5`; file không JSON trên task.
- [ ] `hours_planned` / `hours_complete` có trên complete tasks.

## Handoff

- [ ] Init SQL trên đúng project Supabase.
- [ ] Gen + seed.
- [ ] Chưa làm TaskView.
