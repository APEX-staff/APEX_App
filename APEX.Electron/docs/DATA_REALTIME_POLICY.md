# APEX Data & Realtime Policy (Chuẩn chung cho MỌI module)

> Áp dụng bắt buộc cho **mọi module hiện tại và mọi tính năng mới** trong APEX (`Task`, `Plan`, `Project`, `Meeting`, `R&D`, `Points`, `Leave`, `TimeSheet`, `Message`, `Notify`, `User`, `Setup`, v.v.).
> Mục tiêu: giữ **PostgREST Egress ở mức `O(1)` mỗi thao tác**, không phình theo tổng số bản ghi lịch sử hay số user đang online.

---

## 5 Quy Tắc Bắt Buộc

### Quy tắc 1 — Lọc đúng phạm vi ngay từ tầng Database
- **Chỉ chọn đúng cột cần dùng** (`select('id, title, status, ...')`), tránh `select('*')` tràn lan.
- **Lọc quyền / `user_id` ở SQL/Supabase** (không tải cả công ty về client rồi mới `.filter(...)`).
- **Lọc theo cửa sổ thời gian mặc định** đối với dữ liệu theo ngày/tháng (mặc định **3 tháng**: tháng trước, tháng hiện tại, tháng sau + bản ghi đang mở nếu nghiệp vụ yêu cầu).

### Quy tắc 2 — Cache cộng dồn theo lát cắt thiếu (`Incremental Merge Cache`)
- Store **bắt buộc** lưu rõ phạm vi đã tải:
  - Dữ liệu theo thời gian: `loadedRanges: TimeRange[]` (ví dụ `[2026-02-01..2026-05-01)`).
  - Dữ liệu theo phòng/project/order: `loadedKeys: Set<string>` / `Record<string, Item[]>`.
- Khi user đổi filter:
  1. Tính khoảng cần xem `needed`.
  2. Lấy `missing = computeMissingSlices(loadedRanges, needed)`.
  3. Nếu `missing.length === 0` → **đọc 100% từ RAM (`0` request DB)**.
  4. Nếu có phần thiếu → **chỉ fetch đúng phần `missing`**, merge khử trùng theo `id`, rồi gộp `missing` vào `loadedRanges`.

### Quy tắc 3 — Realtime cập nhật cục bộ theo `id` (cả bảng chính LẪN bảng phụ)
- **Mọi** listener `postgres_changes` và `broadcast` đều phải xử lý theo **`id`**:
  - `INSERT`: thêm 1 item mới vào state (khử trùng theo `id`).
  - `UPDATE`: cập nhật đúng 1 item theo `id` (hoặc `task_id` / `room_id` / `meeting_id`).
  - `DELETE`: xóa đúng 1 item theo `id`.
  - Bảng phụ (file, reaction, hold, read, comment, member...): **chỉ cộng/trừ delta (`+1`/`-1`)** hoặc fetch đúng **1 `id` cha** đó — **TUYỆT ĐỐI KHÔNG** gọi `fetchAll()` hay `invalidateCache()` xóa sạch cache!
- **Sự kiện riêng tư của 1 người** (ví dụ `read_at`, `last_read_at`): kiểm tra `if (row.user_id !== currentUserId) return;` ngay dòng đầu — không bao giờ làm máy người khác gọi DB.

### Quy tắc 4 — Không polling thừa; Reconnect phải giữ nguyên phạm vi
- **Không** tạo `setInterval` gọi DB hay refetch khi `focus` / `visibilitychange` nếu Realtime socket đang `SUBSCRIBED`.
- Khi rớt mạng và kết nối lại thật sự (`!isRealtimeConnected`), chỉ sync bù trong **`loadedRanges` + quyền hiện tại** — **TUYỆT ĐỐI KHÔNG** rơi về hàm `fetchAll()`.

### Quy tắc 5 — Truy vấn tổng hợp gọn, cấm chia chunk đếm tay
- **Cấm** lấy danh sách 1,000+ `id` rồi chia thành 20–40 chunk `.in('id', chunk)` tải toàn bộ dòng thô của bảng phụ về client chỉ để đếm số lượng (`count`).
- Thay bằng **1 Postgres RPC** trả về `{ id, file_count, chat_count, ... }` đã tổng hợp sẵn ở DB.
- Chi phí 1 thao tác nhỏ phải là **vài trăm bytes**, không phụ thuộc vào độ lớn lịch sử.

---

## Cách Làm Chuẩn Khi Thêm 1 Module Mới (Template 4 Bước)

### Bước 1 — Service (`src/services/<module>Service.ts`)
```ts
const LIST_COLUMNS = 'id, title, status, owner_id, start_at, end_at, updated_at, layout';

export async function fetchModuleInRange(
  startIso: string,
  endIso: string,
  currentUserId: string,
  canViewAll: boolean
) {
  let q = getSupabase()
    .from('APEX_<Module>')
    .select(LIST_COLUMNS)
    .gte('start_at', startIso)
    .lt('start_at', endIso)
    .neq('layout', 'delete');

  if (!canViewAll) {
    q = q.or(`owner_id.eq.${currentUserId},member_ids.cs.{${currentUserId}}`);
  }
  const { data, error } = await q.order('start_at', { ascending: true });
  if (error) throw error;
  return data || [];
}

// Dùng khi cần lấy bù đúng 1 item (vd: Realtime INSERT thiếu trường join)
export async function fetchModuleById(id: string) {
  const { data, error } = await getSupabase()
    .from('APEX_<Module>')
    .select(LIST_COLUMNS)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data;
}
```

### Bước 2 — Store State & Merge Cache (`loadedRanges`)
```ts
loadedRanges: [] as TimeRange[],
items: [] as ModuleItem[],

ensureRangeLoaded: async (targetDate: Date) => {
  const need = get3MonthWindow(targetDate); // tháng trước, tháng này, tháng sau
  const missing = computeMissingSlices(get().loadedRanges, need);
  if (missing.length === 0) return; // 100% từ RAM

  const fetched: ModuleItem[] = [];
  for (const slice of missing) {
    const rows = await fetchModuleInRange(slice.start, slice.end, uid, canViewAll);
    fetched.push(...rows);
  }
  set((s) => {
    const map = new Map(s.items.map((x) => [x.id, x]));
    fetched.forEach((x) => map.set(x.id, x));
    return {
      items: Array.from(map.values()),
      loadedRanges: mergeRanges([...s.loadedRanges, ...missing]),
    };
  });
},
```

### Bước 3 — Realtime Listener (Patch theo `id`, KHÔNG refetch toàn bảng)
```ts
// Bảng chính
.on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_<Module>' }, (payload) => {
  if (payload.eventType === 'DELETE' && payload.old?.id) {
    set((s) => ({ items: s.items.filter((x) => x.id !== payload.old.id) }));
    return;
  }
  const row = payload.new;
  if (!row?.id) return;
  if (!canViewAll && !isMyRecord(row, currentUserId)) return;
  set((s) => {
    const exists = s.items.some((x) => x.id === row.id);
    if (!exists) return { items: [mapRow(row), ...s.items] };
    return { items: s.items.map((x) => (x.id === row.id ? { ...x, ...mapRow(row) } : x)) };
  });
})
// Bảng phụ (file / comment / reaction...) — chỉ update delta của đúng 1 parent_id
.on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_<Module>_File' }, (payload) => {
  const parentId = payload.new?.module_id || payload.old?.module_id;
  if (!parentId) return;
  const delta = payload.eventType === 'INSERT' ? 1 : payload.eventType === 'DELETE' ? -1 : 0;
  if (delta === 0) return;
  set((s) => ({
    items: s.items.map((x) =>
      x.id === parentId ? { ...x, fileCount: Math.max(0, (x.fileCount || 0) + delta) } : x
    ),
  }));
})
// Bảng riêng tư (read state) — bỏ qua event của người khác
.on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_<Module>_Read' }, (payload) => {
  const row = payload.new || payload.old;
  if (!row || row.user_id !== currentUserId) return;
  // chỉ patch unread state cho chính mình
})
```

### Bước 4 — RPC Tổng Hợp Metadata (nếu có badge/count)
```sql
CREATE OR REPLACE FUNCTION public.get_<module>_meta_summary(p_user_id uuid, p_ids uuid[])
RETURNS TABLE (parent_id uuid, file_count int, comment_count int)
LANGUAGE sql STABLE SECURITY INVOKER AS $$
  SELECT ids.id,
         (SELECT count(*)::int FROM public."APEX_<Module>_File" f WHERE f.module_id = ids.id),
         (SELECT count(*)::int FROM public."APEX_<Module>_Comment" c WHERE c.module_id = ids.id)
  FROM unnest(p_ids) AS ids(id);
$$;
```

---

## Checklist Tự Kiểm Tra Trước Khi Hoàn Tất Tính Năng
- [ ] Không còn `select('*')` không cần thiết.
- [ ] Lần tải đầu có lọc quyền + cửa sổ thời gian ngay ở DB.
- [ ] Đổi filter trong phạm vi đã tải = `0` request DB; vượt phạm vi = chỉ tải phần thiếu.
- [ ] Mọi bảng phụ/chính trong Realtime đều patch theo `id`, **0** lệnh `fetchAll` / `invalidateCache`.
- [ ] Không có `setInterval` poll DB hay focus refetch khi socket đang sống.
- [ ] Không có vòng lặp chia chunk `.in('id', chunk)` tải dòng thô về tự đếm.
- [ ] Không phát sinh lỗi HTTP `400/404` lặp lại trên Supabase `query_logs`.
