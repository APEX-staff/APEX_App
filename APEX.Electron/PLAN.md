# Kế Hoạch Hoàn Thiện Chuyển Đổi Hệ Thống APEX (APEXApp C# WPF -> APEX.Electron & APEX.MobileApp)

## 1. Tổng Quan & Mục Tiêu (Overview & Objectives)

### 1.1 Mục tiêu
Chuyển đổi **100% logic nghiệp vụ, phân quyền, lưu trữ file, realtime chat, quản lý nghỉ phép, chấm công và cấu hình hệ thống** từ ứng dụng cũ `APEXApp` (C# WPF .NET 8) sang bộ ứng dụng mới đa nền tảng `APEX.Electron` (Desktop/Web) và `APEX.MobileApp` (Android/iOS Capacitor) sử dụng **100% dữ liệu thật trên Supabase**.

### 1.2 Tiêu chí hoàn thành (Definition of Done)
- Không còn dữ liệu mẫu (hardcoded mock arrays) trong bất kỳ View/Component nào.
- Mọi thao tác CRUD ở cả 10 phân hệ (`Dashboard`, `Task`, `Plan`, `User`, `Message`, `Project`, `Notify`, `Leave`, `Setup`, `TimeSheet`) đều đọc/ghi trực tiếp lên Supabase và phản hồi realtime qua WebSocket.
- Hệ thống phân quyền (`APEX_Role` & `APEX_User_Role`), đa ngôn ngữ (`EN`/`VI`), Dark Mode và Storage Upload/Download hoạt động đồng nhất trên Desktop, Web và Mobile.
- Tuyệt đối không chỉnh sửa mã nguồn của dự án C# cũ (`APEXApp`, `RincovitchTools`, `MultiTool`).
- Biên dịch sạch (`tsc --noEmit`, `npm run build` cho `APEX.Electron` và `npm run build && npx cap sync` cho `APEX.MobileApp`) với **0 lỗi**.

---

## 2. Khảo Sát Hiện Trạng (Current Architecture & Context)

### 2.1 Các phần đã hoàn thành ở `APEX.Electron` & `APEX.MobileApp`
- **Core & Services (`src/services/`):**
  - `supabase.ts`: Dual-endpoint (`PrimaryUrl` & `SecondaryUrl`) + `switchEndpoint()`.
  - `taskService.ts`: `fetchTasks`, `createTask`, `updateTaskStatus`, `toggleTaskHold`, `toggleTaskLike`, `deleteTask`, `fetchTaskMeta`, `fetchTaskChats`, `sendTaskChat`, `fetchTaskFiles`, `insertTaskFile`, `deleteTaskFile`.
  - `userService.ts`, `projectService.ts`, `messageService.ts`, `leaveService.ts`, `timesheetService.ts`, `notifyService.ts`, `setupService.ts`.
  - `desktopAlert.ts`: Thông báo Desktop + âm thanh chime khi app không focus (`!document.hasFocus()`).
- **Store (`src/store/useAppStore.ts`):** `initData()`, `subscribeRealtime()` (Presence + Postgres Changes cho `APEX_Task`, `APEX_User`, `APEX_Project`, `APEX_Notify`).
- **Views đã nối dữ liệu thật cơ bản:** `TaskView`, `DashboardView`, `PlanView`, `NotifyView`, `TaskDetailDrawers` (Chat & Files text).

### 2.2 Các phần CHƯA chuyển đổi (Gap Analysis so với `APEXApp`)

| Phân hệ | File C# tham chiếu (`APEXApp`) | File đích (`APEX.Electron/src`) | Hạng mục còn thiếu / đang dùng mock |
| :--- | :--- | :--- | :--- |
| **Sidebar / App Shell** | `F_Permission.cs`, `F_Lang.cs`, `F_ThemeColors.cs`, `F_Machine.cs` | `components/layout/Sidebar.tsx` | Badge `Task` đang gán cứng `2`; chưa có Login/Machine lock; chưa áp dụng quyền `APEX_Role`; chưa dịch `EN/VI`; Dark Mode chưa phủ toàn app; chưa nối Export/Import theme JSON & nút đổi endpoint Primary/Secondary. |
| **Task & Plan** | `TaskViewModel.cs`, `PlanViewModel.cs`, `F_Supabase.Borrow.cs`, `F_Supabase.Share.cs`, `F_Supabase.Storage.cs`, `F_Date.cs`, `F_TaskSort.cs` | `components/tasks/*`, `components/plan/PlanView.tsx` | Thiếu `APEX_Task_Read` (seen_at & unread badge); thiếu `APEX_Task_Borrow` (Borrow person & duyệt); thiếu `APEX_Task_Share` trong `PlanView (Shared)`; chưa tính giờ hold thực tế (`APEX_Task_Hold`), `progress`, `performance`, `hours_ot`, `ot_note`; `TaskFilesDrawer` chưa upload binary lên bucket `apex-task-file` / `apex-task-chat`; chưa có Sub-task (`parent_id`), Mindmap CRUD & `Only Check` toggle. |
| **Message** | `MessageViewModel.cs`, `F_Supabase.Message.cs`, `F_Voice.cs` | `components/messages/MessageView.tsx` | Vẫn khởi tạo bằng mảng `messages` mẫu; chưa gọi `fetchRooms` / `fetchMessages` / `APEX_Message_Direct`; `subscribeRealtime` chưa lắng nghe `APEX_Message_Line` & `APEX_Message_Room`; chưa upload ảnh/file/voice vào bucket `apex-message` & `APEX_Message_File`; chưa có ghim chat, sửa/xóa tin nhắn, quản lý thành viên nhóm (`APEX_Message_Member`). |
| **Leave** | `LeaveViewModel.cs`, `F_Supabase.Leave.cs` | `components/leave/LeaveView.tsx` | Chưa có nút **Approve / Reject** kèm `reply` ở tab `To review`; bộ lọc `Show approved` & `Year` chưa lọc; lịch và bộ chọn `Full/Half` chưa tạo nhiều `APEX_Leave_Span` (đang hardcode ngày) và chưa lưu `cc_id`; `9/15 left` & drawer `Leave left` đang tĩnh; nút `Save` & `Refresh` chưa nối API. |
| **TimeSheet** | `TimeSheetViewModel.cs`, `F_Supabase.TimeSheet.cs` | `components/timesheet/TimeSheetView.tsx` | Chế độ `User` vẫn dùng `userModeGroups` mẫu; `Year` (`2026`) & `Week` (`47`) chưa tính ISO Week động và refetch; nút `×` xóa dòng chưa xóa trên Supabase; chưa có `GetTaskLinksAsync` gợi ý giờ từ Task; nút `Send` chưa bắn `APEX_Notify` / email thay thế Outlook COM. |
| **User & Project** | `UserViewModel.cs`, `ProjectViewModel.cs` | `components/users/*`, `components/projects/ProjectView.tsx` | `UserView`: nút `Refresh` rỗng; `EditUserModal` chưa rẽ nhánh `addUser` khi `id === ''`, chưa truyền `projectIds` vào `userService.updateUser`, thiếu xóa user. `ProjectView`: vẫn dùng `projectsList` tĩnh thay vì đọc trực tiếp `useAppStore().projects`; thiếu Sửa/Xóa project và Refresh. |
| **Setup** | `SetupViewModel.cs`, `SetupViewModel.Sheet.cs`, `SetupViewModel.Status.cs`, `F_AppSetting.cs` | `components/setup/SetupView.tsx` | Tab `Default` (`Mail`, `NAS`, `Email domain`), `Team` (`APEX_Team`, `APEX_Task_Type`), `Role` (`APEX_Role`, `APEX_User_Role`), `TimeSheet` (`APEX_TimeSheetType`) chưa đọc/ghi Supabase; tab `Status` chưa có color picker và chưa tải màu từ `APEX_Status_Color` khi app khởi động. |
| **Tiện ích Native / Server** | `F_Nas.cs`, `F_Mail.cs`, `TimeLineViewModel.cs` | `electron/main.ts`, `src/services/*` | Chưa mở thư mục NAS qua Electron `shell.openPath`; chưa có gửi mail phía server (Supabase Edge Function/SMTP) thay thế Outlook COM; chưa có màn hình `TimeLineView`. |

---

## 3. Thiết Kế Kiến Trúc & Giải Pháp (Architecture & Design Decisions)

```mermaid
flowchart LR
    subgraph UI["UI Layer (React + Tailwind - Desktop / Web / Mobile)"]
        V1["Task / Plan / Dashboard"]
        V2["Message / Notify"]
        V3["Leave / TimeSheet"]
        V4["User / Project / Setup"]
    end

    subgraph State["Zustand Store + Hooks"]
        S1["useAppStore (Data, Filters, Permissions, Lang, Theme)"]
        S2["Realtime Manager (apex-live WebSocket + Presence)"]
    end

    subgraph Services["Service Layer (src/services/)"]
        SV1["Storage Service (apex-user, apex-project, apex-task-file, apex-task-chat, apex-message)"]
        SV2["CRUD Services (task, borrow, share, user, project, message, leave, timesheet, setup)"]
        SV3["Platform Bridge (Electron IPC: shell.openPath / Notification | Capacitor: LocalNotifications)"]
    end

    subgraph Backend["Supabase Cloud"]
        DB[("Postgres Tables (APEX_*)")]
        ST[("Supabase Storage Buckets")]
        EF["Edge Function (Email / SMTP thay Outlook COM)"]
    end

    UI --> State
    State --> Services
    Services --> DB
    Services --> ST
    Services --> EF
    DB -- "Realtime Postgres Changes & Presence" --> S2
```

### Các quyết định thiết kế chính
1. **Single Source of Truth cho cả Desktop & Mobile:** Mọi logic viết trong `APEX.Electron/src` (services, store, types, components trừ `Sidebar` responsive riêng của Mobile) sẽ được đồng bộ sang `APEX.MobileApp/src`.
2. **Storage Helper dùng chung (`storageService.ts`):** Đóng gói upload/publicUrl/download cho cả 5 bucket (`apex-user`, `apex-project`, `apex-task-chat`, `apex-task-file`, `apex-message`), tương thích cả `<input type="file">` trên Web/Electron/Mobile.
3. **Thay thế Outlook COM (`F_Mail.cs`):** Không phụ thuộc Outlook cài trên máy user (tránh lỗi crash khi tài khoản chưa active). Dùng **Supabase Edge Function** (gọi Resend/SMTP) kích hoạt khi gửi TimeSheet, giao Task, duyệt Leave (nếu `MailEnabled = true`).
4. **Phân quyền tập trung (`permissionUtils.ts`):** Ánh xạ 100% các cờ từ `APEX_Role` (`see_all`, `can_assign`, `can_write`, `can_delete`, `can_setup`, `can_approve`, `project_add/edit/delete`, `user_add/edit/delete`, `show_approved`, `show_quota`).

---

## 4. Kế Hoạch Triển Khai Từng Bước (Step-by-step Implementation Roadmap)

### Phase 1: Storage, Permissions, Settings & Core Store Foundation
- **Bước 1.1: Tạo `storageService.ts`**
  - **File tạo mới:** `APEX.Electron/src/services/storageService.ts`
  - **Chi tiết:** Implement `uploadFile(bucket, path, file: File | Blob)` dùng `supabase.storage.from(bucket).upload(path, file, { upsert: true })` và `getPublicUrl(bucket, path)`. Định nghĩa hằng số `BUCKETS = { USER: 'apex-user', PROJECT: 'apex-project', TASK_CHAT: 'apex-task-chat', TASK_FILE: 'apex-task-file', MESSAGE: 'apex-message' }`.
  - **Kiểm tra:** Kiểm tra upload thử file ảnh nhỏ lên `apex-task-file` và truy cập URL public trả về.

- **Bước 1.2: Hoàn thiện `setupService.ts` (Settings, Teams, TaskTypes, Roles, StatusColors)**
  - **File chỉnh sửa:** `APEX.Electron/src/services/setupService.ts`
  - **Chi tiết:** Bổ sung `fetchAppSettings()`, `saveAppSetting(key, value)`, `upsertTeam()`, `deleteTeam()`, `fetchRoles()`, `upsertRole()`, `deleteRole()`, `fetchUserRoles()`, `replaceUserRoles(userId, roleIds)`, `addTimeSheetType()`, `deleteTimeSheetType()`.
  - **Kiểm tra:** Gọi đọc `APEX_App_Setting`, `APEX_Role`, `APEX_User_Role`, `APEX_Status_Color` từ Supabase trả về đúng dữ liệu thực.

- **Bước 1.3: Tạo `permissionUtils.ts` & tích hợp vào `useAppStore.ts`**
  - **File tạo mới:** `APEX.Electron/src/utils/permissionUtils.ts`
  - **File chỉnh sửa:** `APEX.Electron/src/store/useAppStore.ts`
  - **Chi tiết:** Lưu `roles`, `userRoles`, `appSettings`, `statusColors`, `language` (`'en' | 'vi'`) trong `useAppStore`. Xây dựng helper `hasPermission(user, roles, userRoles, flag)` mô phỏng `F_Permission.cs`.
  - **Kiểm tra:** Khi đổi user hoặc role, các cờ quyền (`canSetup`, `canApprove`, `projectAdd`, `userAdd`...) thay đổi tương ứng.

### Phase 2: Hoàn thiện Phân hệ User, Project & Setup
- **Bước 2.1: Sửa luồng Thêm / Sửa / Xóa / Refresh trong `UserView.tsx` & `EditUserModal.tsx`**
  - **File chỉnh sửa:** `APEX.Electron/src/components/users/UserView.tsx`, `APEX.Electron/src/components/users/EditUserModal.tsx`, `APEX.Electron/src/services/userService.ts`
  - **Chi tiết:**
    - Nối nút `Refresh` trong `UserView.tsx` gọi `initData()`.
    - Trong `EditUserModal.tsx`: kiểm tra `if (!user.id)` thì gọi `addUser(...)` kèm `selectedProjectIds`, ngược lại gọi `updateUser(user.id, updates, selectedProjectIds)` và cập nhật `replaceUserRoles`.
    - Bổ sung nút xóa user (`layout: 'delete'` hoặc `deleteUser`) có kiểm tra quyền `userDelete`.
  - **Kiểm tra:** Tạo user mới, gán 2 project -> reload trang vẫn còn nguyên user và project đã gán.

- **Bước 2.2: Đồng bộ dữ liệu thật cho `ProjectView.tsx`**
  - **File chỉnh sửa:** `APEX.Electron/src/components/projects/ProjectView.tsx`, `APEX.Electron/src/services/projectService.ts`
  - **Chi tiết:** Xóa mảng `projectsList` khởi tạo tĩnh; map trực tiếp từ `useAppStore().projects`. Nối nút `Refresh`, menu 3 chấm (`Edit Project`, `Delete Project`), và mở modal Edit dùng lại form Add Project (điền sẵn thông tin & member checklist).
  - **Kiểm tra:** Danh sách project khớp 100% bảng `APEX_Project` trên Supabase; sửa tên/thành viên cập nhật realtime.

- **Bước 2.3: Nối toàn bộ 5 tab của `SetupView.tsx` với Supabase**
  - **File chỉnh sửa:** `APEX.Electron/src/components/setup/SetupView.tsx`
  - **Chi tiết:**
    - Tab `Default`: load/save `mail`, `nas`, `email_domain` vào `APEX_App_Setting`.
    - Tab `Team`: CRUD `APEX_Team` và danh sách `APEX_Task_Type` theo từng team.
    - Tab `Role`: load danh sách `APEX_Role`, bind đầy đủ 19 checkbox quyền, lưu/xóa role.
    - Tab `TimeSheet`: Thêm/xóa `APEX_TimeSheetType` trực tiếp trên DB.
    - Tab `Status`: Nối `<input type="color">` cho nút `Pick color`, load màu khởi tạo từ `APEX_Status_Color` và áp dụng màu động cho toàn app.
  - **Kiểm tra:** Thay đổi màu trạng thái hoặc thêm TimeSheet Type, bấm Save, reload app thấy thay đổi được giữ nguyên.

### Phase 3: Hoàn thiện Nghiệp vụ Task, Plan & File Storage
- **Bước 3.1: Bổ sung Borrow, Share, TaskRead & Tính toán giờ/hiệu suất trong `taskService.ts`**
  - **File chỉnh sửa:** `APEX.Electron/src/services/taskService.ts`, `APEX.Electron/src/store/useAppStore.ts`
  - **Chi tiết:**
    - Thêm `fetchTaskHolds(taskIds)` tính tổng thời gian hold để trừ khỏi `hoursComplete`, tính `progress` & `performance`.
    - Thêm `markTaskAsRead(userId, taskId)` ghi vào `APEX_Task_Read` khi user mở chat/xem task -> cập nhật badge đỏ trên `Sidebar`.
    - Thêm `insertTaskBorrow(...)`, `approveTaskBorrow(...)` (`APEX_Task_Borrow`).
    - Thêm `fetchTaskShares(userId)`, `saveTaskShares(taskId, userIds)` (`APEX_Task_Share`).
    - Thêm `updateTaskOnlyCheck(taskId, checkOnly)` & `updateTaskOT(taskId, hoursOt, otNote)`.
  - **Kiểm tra:** Hold rồi Resume một task -> kiểm tra `APEX_Task_Hold` đóng bản ghi `end` và tính đúng giờ làm việc.

- **Bước 3.2: Nâng cấp `NewTaskDialog.tsx`, `PlanView.tsx`, `TaskMindmap.tsx` & `TaskDetailDrawers.tsx`**
  - **File chỉnh sửa:** `APEX.Electron/src/components/tasks/NewTaskDialog.tsx`, `TaskDetailDrawers.tsx`, `TaskMindmap.tsx`, `APEX.Electron/src/components/plan/PlanView.tsx`
  - **Chi tiết:**
    - `NewTaskDialog.tsx`: Khi tích `Borrow person`, hiện ô nhập lý do & người duyệt, ghi `APEX_Task_Borrow`; hiển thị `Current tasks` thực tế của người được chọn; hỗ trợ tạo Sub-task (`parent_id`).
    - `TaskDetailDrawers.tsx`: Cho phép chọn file từ máy (`<input type="file">`) -> upload lên `apex-task-file` qua `storageService` -> lưu URL vào `APEX_Task_File`; bấm vào file để tải/xem trước.
    - `PlanView.tsx`: Nối bộ lọc `Shared` lấy dữ liệu từ `APEX_Task_Share`, nối dropdown `Status` & `Project` đang bị tĩnh.
  - **Kiểm tra:** Upload file PDF/ảnh vào 1 task -> mở trên tab/máy khác tải được file đó.

### Phase 4: Hoàn thiện Message (Chat Realtime & Media), Leave & TimeSheet
- **Bước 4.1: Nối dữ liệu thật & Realtime cho `MessageView.tsx`**
  - **File chỉnh sửa:** `APEX.Electron/src/services/messageService.ts`, `APEX.Electron/src/components/messages/MessageView.tsx`, `APEX.Electron/src/store/useAppStore.ts`
  - **Chi tiết:**
    - Xóa mảng tin nhắn mẫu; khi chọn user bên trái -> gọi `getOrCreateDirectRoom(currentUser.id, targetUserId)` qua `APEX_Message_Direct`, tải `APEX_Message_Line` và `APEX_Message_File`.
    - Đăng ký `postgres_changes` trên bảng `APEX_Message_Line` & `APEX_Message_Room` trong `subscribeRealtime()`.
    - Nối nút `Paperclip` (upload ảnh/file lên bucket `apex-message` + `APEX_Message_File`), hiển thị gallery ảnh/file thật ở cột `Info` bên phải.
    - Nối nút `Mic` (dùng `MediaRecorder` API ghi âm `.webm` upload lên `apex-message`), nút ghim (`APEX_Message_Member.is_pinned`), sửa/xóa tin nhắn.
  - **Kiểm tra:** Mở 2 cửa sổ (Electron & Web) đăng nhập 2 user khác nhau -> nhắn tin & gửi ảnh qua lại hiển thị tức thì.

- **Bước 4.2: Hoàn thiện nghiệp vụ `LeaveView.tsx`**
  - **File chỉnh sửa:** `APEX.Electron/src/components/leave/LeaveView.tsx`, `APEX.Electron/src/services/leaveService.ts`
  - **Chi tiết:**
    - Nối `Refresh`, lọc `Year` và checkbox `Show approved`.
    - Ở tab `To review`, thêm nút `Approve` / `Reject` + ô nhập `reply` gọi `leaveService.updateLeaveStatus`.
    - Nối lịch tương tác trong modal `New leave` cho phép click chọn nhiều ngày, chỉnh `Full/Half` & giờ từng ngày, lưu nhiều dòng `APEX_Leave_Span` và danh sách `cc_id`.
    - Tính số ngày phép đã dùng / còn lại từ các đơn `approved` trong năm và hiển thị dữ liệu thật trong drawer `Leave left`.
  - **Kiểm tra:** User A tạo đơn nghỉ 2 ngày -> User B vào `To review` bấm Approve -> số phép còn lại của User A tự động giảm tương ứng.

- **Bước 4.3: Hoàn thiện nghiệp vụ `TimeSheetView.tsx`**
  - **File chỉnh sửa:** `APEX.Electron/src/components/timesheet/TimeSheetView.tsx`, `APEX.Electron/src/services/timesheetService.ts`
  - **Chi tiết:**
    - Tính ngày `Mon..Sun` động theo `Year` & `Week` (ISO Week); khi đổi tuần/năm tự động gọi `fetchTimeSheets(week, year)`.
    - Chế độ `User`: tải toàn bộ `APEX_TimeSheet` của tuần hiện tại, nhóm theo `team` của `users` thay vì dữ liệu mẫu `userModeGroups`.
    - Nút `×` xóa dòng gọi `deleteTimeSheet(rowId)` trên Supabase.
    - Nút `Send`: lưu Supabase + chèn `APEX_Notify` cho quản lý (và gọi Edge Function gửi mail nếu bật `MailEnabled`).
  - **Kiểm tra:** Nhập giờ tuần 48, bấm Save, chuyển sang chế độ `User` kiểm tra thấy đúng số giờ của nhân viên đó.

### Phase 5: Ngôn ngữ, Dark Mode, Electron NAS & Đồng bộ Mobile
- **Bước 5.1: Đa ngôn ngữ (`EN/VI`), Dark Mode & Export/Import Theme**
  - **File tạo mới:** `APEX.Electron/src/utils/i18n.ts`
  - **File chỉnh sửa:** `APEX.Electron/src/index.css`, `APEX.Electron/src/components/layout/Sidebar.tsx`, các View chính
  - **Chi tiết:** Áp dụng CSS variables / Tailwind `dark:` classes khi `isDarkMode = true`; nối Export/Import JSON theme tương thích file `theme-light.json`; thêm từ điển `EN/VI` cho menu và nhãn chính; thêm nút chuyển `Primary/Secondary` Supabase endpoint trong popup Settings.

- **Bước 5.2: Mở thư mục NAS qua Electron IPC & Đồng bộ sang `APEX.MobileApp`**
  - **File chỉnh sửa:** `APEX.Electron/electron/main.ts`, `APEX.Electron/electron/preload.ts`, `APEX.MobileApp/src/*`
  - **Chi tiết:** Expose `openNasPath(path)` qua Electron `shell.openPath`; copy toàn bộ `src/services`, `src/store`, `src/utils`, `src/types`, `src/components` sang `APEX.MobileApp`.

---

## 5. Chiến Lược Kiểm Thử & Xác Minh (Testing & Verification Strategy)

### 5.1 Kiểm tra biên dịch & đóng gói
```powershell
# Kiểm tra Desktop/Web (APEX.Electron)
cd d:\KHANHNGUYEN\Tools\nmkhanh\Rincovitch_Revit\APEX.Electron
npx tsc --noEmit
npm run build

# Kiểm tra Mobile (APEX.MobileApp)
cd d:\KHANHNGUYEN\Tools\nmkhanh\Rincovitch_Revit\APEX.MobileApp
npx tsc --noEmit
npm run build
npx cap sync
```

### 5.2 Checklist kiểm thử tích hợp (Manual Integration Testing)
1. **Realtime 2 chiều:** Mở song song `APEX.Electron` và `APEXApp` (hoặc trình duyệt Web ở `localhost:5173`), tạo Task mới, đổi trạng thái Hold/Complete -> kiểm tra UI cập nhật không cần F5 và có Desktop Alert khi mất focus.
2. **Storage & Chat:** Gửi ảnh/file trong `MessageView` và `TaskFilesDrawer` -> kiểm tra file xuất hiện trên Supabase Storage và mở xem được trên cả Mobile.
3. **Leave & TimeSheet:** Tạo đơn nghỉ nhiều ngày -> Duyệt -> Kiểm tra `Leave left`; nhập TimeSheet ở tuần bất kỳ -> kiểm tra chế độ `User` tổng hợp đúng theo Team.
4. **Permissions:** Chuyển sang user có role `User` thường -> kiểm tra các nút Admin (Setup, xóa User/Project) bị ẩn/khóa đúng theo `APEX_Role`.

---

## 6. Rủi Ro & Phương Án Dự Phòng (Risks & Rollback Plan)

| Rủi ro tiềm ẩn | Tác động | Phương án phòng ngừa & Rollback |
| :--- | :--- | :--- |
| **RLS / Policy trên Supabase Storage** chặn upload từ anon key | Không upload được file ảnh/voice từ app mới | Kiểm tra lại `StoragePublicUrl` và policy bucket trên Supabase dashboard; fallback lưu metadata đường dẫn NAS nội bộ nếu không có quyền Storage. |
| **Schema mismatch** giữa cột C# DTO và bảng Postgres thực tế | Query bị lỗi `400 Bad Request` | Đối chiếu kỹ từng trường trong `APEXApp/Supabase/Models/*.cs` trước khi viết query; bọc `try/catch` với thông báo lỗi rõ ràng qua Toast. |
| **Gửi mail thay thế Outlook COM** cần SMTP/API Key | Tính năng gửi mail khi Send TimeSheet chưa hoạt động ngay | Tách thành hàm độc lập; mặc định lưu DB + bắn `APEX_Notify` thành công trước (không bao giờ làm crash app), phần gửi email qua Edge Function có thể bật/tắt bằng cờ `MailEnabled`. |
| **Xung đột đồng bộ giữa `APEX.Electron` và `APEX.MobileApp`** | Mobile mất responsive hoặc lỗi build Capacitor | Giữ `MobileApp` dùng riêng `Sidebar`/navigation mobile (`BottomNav` + `Drawer`), chỉ đồng bộ `services`, `store`, `types`, `utils` và các view nội dung. Có thể `git checkout` hoặc khôi phục từ bản build `dist` trước đó nếu lỗi. |
