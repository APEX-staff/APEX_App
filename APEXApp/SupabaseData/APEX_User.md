# APEX_User — schema Supabase

> Tài liệu schema + SQL khởi tạo cho bảng user APEX. Workspace: `APEXApp`. Snapshot: 2026-08-20. File này **không phải code patch** C#/XAML; chạy SQL trên Supabase SQL Editor. Tiền tố bảng: **APEX_** (không dùng NMK_).

## Execution ledger

| Phase | Work | Status | Do not repeat? | Next action |
|---|---|---|---|---|
| Phase 1 | Đặt tên APEX, nhiều quyền qua bảng nối, SQL init | NEW | No | Chạy SQL trên project Supabase; import CSV sau khi bảng tồn tại |

**Do not repeat:** không tạo lại bảng `NMK_User`. Không nhồi nhiều quyền vào một cột text.

## Goal

- Một user một hàng trong `APEX_User`.
- Một user nhiều quyền (`admin` + `leader`) qua `APEX_User_Role`.
- `position` / `team` là org chart, không phải permission.

## Data hiện có

- File: `SupabaseData/APEX_User_rows.csv` (đổi tên từ `NMK_User_rows.csv`).
- PK thực tế: cột `id` (uuid). Cột `index` trong CSV toàn `0` — **không** dùng làm PK.
- `user_role` CSV hiện 1 giá trị: `User` | `Leader` | `Admin` | `AdminApp`. Sau init, map sang `APEX_Role.code` rồi có thể bỏ cột.
- `password`: giữ trên `APEX_User` (nullable text), import từ CSV; dùng sau.
- `update_at` giữ tên như data cũ (không đổi thành `updated_at`).

## Data flow

```text
auth.users.id (optional link)
  → APEX_User.id
       → APEX_User_Role.user_id
            → APEX_Role.id / code
```

## Ownership

| Artifact | Role |
|---|---|
| `SupabaseData/APEX_User.md` | MUST READ — schema + SQL |
| `SupabaseData/APEX_User_rows.csv` | Import source |
| `Models/APEX_M_User.cs` | DO NOT CHANGE trong task docs này |

## Bảng

### `APEX_Role`

| Cột | Type | Ghi chú |
|---|---|---|
| `id` | uuid PK | default `gen_random_uuid()` |
| `code` | text unique not null | `user`, `leader`, `admin`, `admin_app` — app check `code` |
| `name` | text not null | nhãn UI |
| `sort_order` | int not null | default 0 |
| `created_at` | timestamptz | default `now()` |

### `APEX_User`

| Cột | Type | Ghi chú |
|---|---|---|
| `id` | uuid PK | khớp CSV `id` |
| `created_at` | timestamptz | |
| `update_at` | timestamptz | |
| `name` | text | |
| `team` | text | MODELLING, ENGINEER, PT&REO, … |
| `color` | text | |
| `email` | text unique | |
| `create_by` | text | |
| `update_by` | text | |
| `user_role` | text | **tạm** để import CSV; sau seed `APEX_User_Role` thì drop |
| `location` | text | |
| `image` | text | URL `apex-user/{id}/avatar.png` (không lưu data URI) |
| `full_name` | text | |
| `position` | text | Team Leader, Engineer — không phải quyền app |
| `manager_id` | uuid | FK `APEX_User.id`, nullable |
| `level` | int | default 0 |
| `layout` | text | |
| `password` | text | nullable; import CSV; dùng sau |

Không có cột `index`.

### `APEX_User_Role`

| Cột | Type | Ghi chú |
|---|---|---|
| `user_id` | uuid | FK `APEX_User.id` on delete cascade |
| `role_id` | uuid | FK `APEX_Role.id` on delete restrict |
| `created_at` | timestamptz | |
| `create_by` | text | |
| PK | `(user_id, role_id)` | một user không trùng một role |

Ví dụ Khanh Nguyen (`1c801c6a-3acb-456e-a579-ce08509fc3df`): hai hàng `admin` và `leader`.

## SQL — khởi tạo (chạy một lần)

Dán vào Supabase SQL Editor.

```sql
create extension if not exists "pgcrypto";

create table if not exists public."APEX_Role" (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public."APEX_User" (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  update_at timestamptz not null default now(),
  name text,
  team text,
  color text,
  email text unique,
  create_by text,
  update_by text,
  user_role text,
  location text,
  image text,
  full_name text,
  position text,
  manager_id uuid references public."APEX_User" (id) on delete set null,
  level integer not null default 0,
  layout text,
  password text
);

create table if not exists public."APEX_User_Role" (
  user_id uuid not null references public."APEX_User" (id) on delete cascade,
  role_id uuid not null references public."APEX_Role" (id) on delete restrict,
  created_at timestamptz not null default now(),
  create_by text,
  primary key (user_id, role_id)
);

create index if not exists apex_user_team_idx on public."APEX_User" (team);
create index if not exists apex_user_manager_id_idx on public."APEX_User" (manager_id);
create index if not exists apex_user_role_role_id_idx on public."APEX_User_Role" (role_id);

insert into public."APEX_Role" (code, name, sort_order)
values
  ('user', 'User', 1),
  ('leader', 'Leader', 2),
  ('admin', 'Admin', 3),
  ('admin_app', 'AdminApp', 4)
on conflict (code) do nothing;

create or replace function public.apex_user_set_update_at()
returns trigger
language plpgsql
as $$
begin
  new.update_at = now();
  return new;
end;
$$;

drop trigger if exists apex_user_set_update_at on public."APEX_User";
create trigger apex_user_set_update_at
before update on public."APEX_User"
for each row
execute function public.apex_user_set_update_at();

create or replace view public."APEX_User_With_Roles" as
select
  u.*,
  coalesce(array_agg(r.code order by r.sort_order) filter (where r.code is not null), '{}') as roles
from public."APEX_User" u
left join public."APEX_User_Role" ur on ur.user_id = u.id
left join public."APEX_Role" r on r.id = ur.role_id
group by u.id;
```

## Vì sao `APEX_User_rows.csv` import fail

Table Editor map CSV theo **tên cột**. File gốc lệch schema:

| Vấn đề | File gốc | Bảng `APEX_User` |
|---|---|---|
| Cột `index` | có, toàn `0` | không có |
| `manager_id` rỗng | `""` | type **uuid** — `""` không phải uuid |
| `0001-01-01` | Malinda (DateTime.MinValue) | dashboard/JS thường reject |
| Timezone | `+00` | importer hay cần `Z` hoặc `+00:00` |

**Không import** `APEX_User_rows.csv` trực tiếp.

## Cách import

1. Chạy SQL khởi tạo bảng (block trên).
2. **Khuyến nghị:** SQL Editor → dán / chạy `SupabaseData/APEX_User_seed.sql` (49 user + map `APEX_User_Role`).
3. Hoặc Table Editor → Import → `SupabaseData/APEX_User_import.csv` (đã bỏ `index` + `manager_id`, timestamp ISO `Z`).

File `APEX_User_rows.csv` giữ làm bản export gốc.

## SQL — sau seed (multi-role)

```sql
insert into public."APEX_User_Role" (user_id, role_id)
select u.id, r.id
from public."APEX_User" u
join public."APEX_Role" r
  on r.code = case lower(trim(u.user_role))
    when 'user' then 'user'
    when 'leader' then 'leader'
    when 'admin' then 'admin'
    when 'adminapp' then 'admin_app'
    else 'user'
  end
where u.user_role is not null
  and trim(u.user_role) <> ''
on conflict (user_id, role_id) do nothing;
```

Gán thêm quyền (ví dụ Khanh Nguyen vừa admin vừa leader):

```sql
insert into public."APEX_User_Role" (user_id, role_id)
select u.id, r.id
from public."APEX_User" u
cross join public."APEX_Role" r
where u.email = 'khanh.nguyen@rincovitch.com.au'
  and r.code in ('admin_app', 'leader')
on conflict (user_id, role_id) do nothing;
```

Khi app đã đọc `APEX_User_Role` / view `APEX_User_With_Roles`:

```sql
alter table public."APEX_User" drop column if exists user_role;
```

Chỉ drop sau khi không còn client nào đọc `APEX_User.user_role`.

Nếu bảng đã tạo **trước** khi thêm `password`:

```sql
alter table public."APEX_User" add column if not exists password text;
```

## Check quyền

```sql
select r.code
from public."APEX_User_Role" ur
join public."APEX_Role" r on r.id = ur.role_id
where ur.user_id = '1c801c6a-3acb-456e-a579-ce08509fc3df';
```

```sql
select exists (
  select 1
  from public."APEX_User_Role" ur
  join public."APEX_Role" r on r.id = ur.role_id
  where ur.user_id = '1c801c6a-3acb-456e-a579-ce08509fc3df'
    and r.code in ('admin', 'leader')
);
```

## RLS (tùy chọn — chạy sau khi đã test service role)

Mặc định init **không** bật RLS để Table Editor import CSV không bị chặn. Khi sẵn sàng:

```sql
alter table public."APEX_Role" enable row level security;
alter table public."APEX_User" enable row level security;
alter table public."APEX_User_Role" enable row level security;
```

Policy cụ thể phụ thuộc Auth; không gắn sẵn policy “allow all” trên production.

## Validation

- [ ] Ba bảng + view tồn tại, tên `APEX_*`.
- [ ] `APEX_Role` có 4 code: `user`, `leader`, `admin`, `admin_app`.
- [ ] Import CSV gồm `password`, không gồm `index`.
- [ ] User mẫu có thể có ≥ 2 dòng `APEX_User_Role`.
- [ ] Không còn bảng `NMK_User` / `NMK_Role` trên project mới.

## Handoff checklist

- [ ] Chạy block SQL khởi tạo trên đúng project Supabase.
- [ ] Import `SupabaseData/APEX_User_seed.sql` hoặc `APEX_User_import.csv`, không dùng `APEX_User_rows.csv` trên Table Editor.
- [ ] Chạy map `user_role` → `APEX_User_Role`.
- [ ] Gán multi-role cho user cần thiết.
- [ ] App đọc `roles` từ view hoặc join; không parse CSV `user_role` lâu dài.
- [ ] Drop `user_role` khi không còn phụ thuộc.
