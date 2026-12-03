# APEX_Project — schema Supabase

> Tài liệu schema + SQL khởi tạo cho bảng project APEX. Workspace: `APEXApp`. Snapshot: 2026-08-21. File này **không phải code patch** C#/XAML; chạy SQL trên Supabase SQL Editor. Tiền tố bảng: **APEX_** (không dùng NMK_).

## Execution ledger

| Phase | Work | Status | Do not repeat? | Next action |
|---|---|---|---|---|
| Phase 1 | Bảng `APEX_Project` + import từ `NMK_Project_rows.csv` | NEW | No | Chạy SQL init; seed `APEX_Project_seed.sql` hoặc import CSV |

**Do not repeat:** không tạo lại bảng `NMK_Project`. App **không** dùng cột `color` CSV — avatar/card lấy palette `F_Color.PickWhite` như User.

## Goal

- Một project một hàng trong `APEX_Project`.
- PK `id` uuid từ CSV.
- `layout = delete` = xóa mềm (giống User).
- `image` text — URL public `apex-project/{id}/cover.png`.

## Data hiện có

- Nguồn: `SupabaseData/NMK_Project_rows.csv`.
- Bản APEX: `SupabaseData/APEX_Project_rows.csv` (cùng cột).
- Import Table Editor: `APEX_Project_import.csv` (timestamp ISO `Z`).
- Seed SQL Editor: `APEX_Project_seed.sql`.
- Cột CSV: `created_at`, `update_at`, `name`, `key`, `color`, `id`, `create_by`, `update_by`, `description`, `image`, `revit_version`.
- `color` import để giữ data cũ; UI bỏ qua.

## Bảng `APEX_Project`

| Cột | Type | Ghi chú |
|---|---|---|
| `id` | uuid PK | khớp CSV `id` |
| `created_at` | timestamptz | default `now()` |
| `update_at` | timestamptz | default `now()` |
| `name` | text | |
| `key` | text | mã project (SPRINGVALE, FGWB, …) |
| `color` | text | import CSV; app không bind |
| `create_by` | text | |
| `update_by` | text | |
| `description` | text | |
| `image` | text | URL `apex-project/{id}/cover.png` |
| `revit_version` | text | 2022, 2025, …; rỗng → nhóm `-` |
| `layout` | text | `delete` = soft delete |

## SQL — khởi tạo (chạy một lần)

```sql
create extension if not exists "pgcrypto";

create table if not exists public."APEX_Project" (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  update_at timestamptz not null default now(),
  name text,
  key text,
  color text,
  create_by text,
  update_by text,
  description text,
  image text,
  revit_version text,
  layout text
);

create index if not exists apex_project_key_idx on public."APEX_Project" (key);
create index if not exists apex_project_revit_version_idx on public."APEX_Project" (revit_version);

create or replace function public.apex_project_set_update_at()
returns trigger
language plpgsql
as $$
begin
  new.update_at = now();
  return new;
end;
$$;

drop trigger if exists apex_project_set_update_at on public."APEX_Project";
create trigger apex_project_set_update_at
before update on public."APEX_Project"
for each row execute function public.apex_project_set_update_at();
```

PostgreSQL cũ hơn 14: đổi `execute function` thành `execute procedure`.

## Cách import

1. Chạy SQL khởi tạo.
2. SQL Editor → `SupabaseData/APEX_Project_seed.sql`.
3. Hoặc Table Editor → Import `APEX_Project_import.csv`.

**Không import** `NMK_Project_rows.csv` trực tiếp (timestamp `+00`).

Tạo lại import/seed:

```powershell
pwsh -File SupabaseData/_gen_project_import.ps1
```

## RLS

Init **không** bật RLS để import CSV không bị chặn.

## Validation

- [ ] Bảng `APEX_Project` tồn tại.
- [ ] Số hàng khớp CSV (~56).
- [ ] App list/grid, màu palette, không đọc `color`.
- [ ] Soft delete `layout=delete`; AdminApp mới thấy / purge.

## Handoff checklist

- [ ] Chạy SQL init trên đúng project Supabase.
- [ ] Seed hoặc import CSV.
- [ ] Mở nav Project trong APEXApp.
