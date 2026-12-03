# Báo Cáo Rà Soát Toàn Diện & Kế Hoạch Chuẩn Hóa 1:1 Theo App Cũ (`APEXApp` C# WPF -> `APEX.Electron` & `APEX.MobileApp`)

> Tài liệu này là kết quả đọc và đối chiếu từng dòng mã nguồn giữa **App cũ (`APEXApp` C# WPF)** — bao gồm toàn bộ `Supabase\Models\*.cs`, `Supabase\Functions\*.cs`, `SupabaseData\*.json`, `Functions\*.cs`, `ViewModels\*.cs`, `Views\*.xaml`, `UITheme\**\*.xaml` — với **App mới (`APEX.Electron` & `APEX.MobileApp`)** để liệt kê **tất cả mọi điểm sai lệch, thiếu sót, sai cột DB, sai mã trạng thái, sai công thức và khác biệt UI/UX** trước khi cập nhật code.

---

## 1. Tổng Quan & Mục Tiêu (Overview & Objectives)

### 1.1 Mục tiêu
- Sửa triệt để **100% lỗi sai lệch Schema Database (PostgREST HTTP 400)**, **sai mã trạng thái Task (`0..5`)** và **sai bảng kiến trúc (như Task Chat dùng `APEX_Message_Room` thay vì `APEX_Task_Chat`)** đang khiến dữ liệu giữa app mới và app cũ không tương thích hoặc bị lỗi khi ghi.
- Bổ sung và chuẩn hóa toàn bộ công thức nghiệp vụ (`F_Date`, `F_Dashboard`, `F_TaskSort`, `F_TaskCalendar`, `F_Permission`, `F_Presence`, `F_Color`), các hộp thoại (Dialogs/Popups), phân quyền và Realtime 25 bảng để đạt độ chính xác **1:1 tuyệt đối** so với `APEXApp`.
- Đồng bộ hoàn toàn giữa `APEX.Electron` (Desktop/Web) và `APEX.MobileApp` (Android/iOS).

### 1.2 Tiêu chí hoàn thành (Acceptance Criteria)
- Mọi thao tác đọc/ghi từ `APEX.Electron` & `APEX.MobileApp` đều tương thích 2 chiều với `APEXApp` đang chạy song song trên cùng database Supabase (không gây lệch status, không lỗi HTTP 400, không mất trường dữ liệu).
- Toàn bộ công thức tính giờ làm việc (`08:30–12:30` & `13:30–17:30`), giờ Hold, OT, Performance, P(CLOSE), Top 10 Score, Leave Quota, Team Remaining % khớp 100% với C#.
- `tsc --noEmit` & `vite build` đạt **0 lỗi** trên cả `APEX.Electron` và `APEX.MobileApp`.

---

## 2. Khảo Sát Hiện Trạng: Toàn Bộ Điểm Chưa Đúng So Với App Cũ (Exhaustive Audit)

### PHẦN A: 15 LỖI NGHIÊM TRỌNG VỀ SCHEMA DATABASE, MÃ STATUS & KIẾN TRÚC (CRITICAL)

#### A1. Đảo ngược mã `Task Status` (`0..5` chuẩn C# vs `0..6` sai ở TSX)
- **Chuẩn `APEXApp` (`APEX_M_TaskStatus.cs:23-44`, `F_Color.cs:31-39`):**
  - `0` = **`Complete`** (`#15803D`)
  - `1` = **`New`** (`#22C55E`)
  - `2` = **`Start`** (`#7E22CE`)
  - `3` = **`Checked`** (`#C2410C`)
  - `4` = **`ReChecked`** (`#1D4ED8`)
  - `5` = **`Hold`** (`#DC2626`)
  - *(Tuyệt đối KHÔNG có mã `6` hay `-1`).*
- **Đang sai ở `APEX.Electron`:**
  - `taskService.ts:45-53, 95, 148, 192`, `useAppStore.ts:395-402, 440`, `DashboardView.tsx`, `TaskFilterBar.tsx`, `PlanView.tsx`, `TaskTable.tsx`, `TaskGrid.tsx`, `Sidebar.tsx:44` đang gán: `0='New'`, `5='Complete'`, `6='Hold'`!
  - **Hậu quả:** Mọi Task đã hoàn thành (`status=0`) trên Supabase bị hiển thị thành `New`; mọi Task đang Hold (`status=5`) bị hiển thị thành `Complete` (100%); bấm Complete ghi `status=5` (biến thành Hold bên app cũ); bấm Hold ghi `status=6` (mã rác làm lỗi app cũ). Ngoài ra `MindmapNodeCard.tsx` dùng bộ mã `0..5` khác màu, còn `stores/taskStore.ts` (dead store) dùng `1..3`.

#### A2. Sai kiến trúc bảng cho **Task Chat** (`APEX_Message_Room` vs `APEX_Task_Chat`)
- **Chuẩn `APEXApp` (`TaskViewModel.cs:3258-3275`, `MessageViewModel.cs:1669-1732`):** Khi mở chat của 1 Task, `APEXApp` tạo/mở phòng trong **`APEX_Message_Room`** với `kind = "task"`, `task_id = task.Id`, thêm thành viên vào **`APEX_Message_Member`**, và lưu tin nhắn/file vào **`APEX_Message_Line`** & **`APEX_Message_File`**.
- **Đang sai ở `APEX.Electron` (`taskService.ts:262-305`, `TaskDetailDrawers.tsx`):** Đang truy vấn bảng `APEX_Task_Chat` và còn chọn sai cột `message, text` (bảng `APEX_Task_Chat` chỉ có cột `body` -> lỗi HTTP 400), dẫn đến tin nhắn Task Chat giữa app cũ và app mới hoàn toàn không nhìn thấy nhau!

#### A3. Bảng `APEX_Task_Hold` (`APEX_TaskHoldDto.cs:5-24`)
- **Cột chuẩn:** `id`, `task_id`, `caused_by_task_id`, `status` (lưu status trước khi hold), `start`, `end`.
- **Đang sai (`taskService.ts:166-195`):**
  1. Insert cột `user_id` (**không tồn tại** -> lỗi HTTP 400).
  2. Không lưu `status` cũ vào `APEX_Task_Hold.status`, và khi Resume luôn gán cứng `status = 2` thay vì khôi phục `openHold.status` (hoặc `started_at != null ? 2 : 1`).
  3. Khi Resume không cộng bù giờ hold vào `planned_end` (`F_Date.AddWorkHours(planEnd, holdHours)`).
  4. Không có hàm `GetTaskHoldsAsync` để tính `HoldHoursTotal` và `HoldHistory`.

#### A4. Bảng `APEX_Task_File` (`APEX_TaskFileDto.cs:5-24`)
- **Cột chuẩn:** `id`, `task_id`, `file_name`, `storage_key`, `file_group`, `created_at`.
- **Đang sai (`taskService.ts:307-367`):**
  1. `insertTaskFile` ghi `user_id`, `file_path`, `file_size` (**cả 3 cột đều không tồn tại** -> lỗi HTTP 400), bỏ sót `storage_key` và `file_group`.
  2. `fetchTaskFiles` đọc `r.file_path || r.url` thay vì `r.storage_key` -> toàn bộ file thật từ app cũ bị rỗng link!

#### A5. Bảng `APEX_Task_Reaction` (`APEX_TaskFileDto.cs:26-39`)
- **Cột chuẩn:** `id`, `task_id`, `user_id`, `kind` (`NOT NULL`: `"like" | "love" | "haha" | "wow" | "sad" | "angry"`).
- **Đang sai (`taskService.ts:197-214`):** Ghi cột `created_at` (**không tồn tại**) và thiếu cột bắt buộc `kind` -> lỗi HTTP 400! Không xóa reaction cũ trước khi insert mới, không bắn `APEX_Notify (kind='like')`, và không xóa reaction khi Task đổi trạng thái (`TaskViewModel.cs:1323`).

#### A6. Bảng `APEX_Task_Read` (`APEX_TaskChatDto.cs:47-60`)
- **Cột chuẩn:** `user_id`, `task_id`, `chat_read_at`, `file_read_at`.
- **Đang sai (`taskService.ts:228-260, 369-377`):**
  1. `markTaskAsRead` upsert cột `seen_at` (**không tồn tại trên `APEX_Task_Read`** -> lỗi HTTP 400; `seen_at` là cột của `APEX_Task`).
  2. `fetchTaskMeta` cắt cứng `taskIds.slice(0, 100)` và đếm **tổng số** file/chat thay vì đếm **số lượng chưa đọc** (`created_at > chat_read_at` / `file_read_at`).

#### A7. Bảng `APEX_Task_Borrow` (`APEX_TaskBorrowDto.cs:5-30`)
- **Cột chuẩn:** `id`, `task_id`, `requester_id`, `user_id`, `approver_id`, `reason`, `status`, `task_name`, `project_name`, `update_at`.
- **Đang sai (`taskService.ts:379-395`):** Ghi sai tên cột `borrowed_user_id` thay vì `user_id`, thiếu `task_name` & `project_name`, và hàm `insertTaskBorrow` chưa được gọi ở bất kỳ đâu.

#### A8. Bảng `APEX_Message_Room`, `APEX_Message_Member`, `APEX_Message_Line`, `APEX_Message_File` (`APEX_MessageDto.cs`)
- **`APEX_Message_Room`** (chuẩn: `id, kind, title, last_preview, last_at, create_by_id, created_at, update_at, image, task_id`):
  - `messageService.ts` đang dùng sai hàng loạt cột không tồn tại: `updated_at` (L44, L138, L153, L187), `name` (L63, L150, L187), `is_group` (L64, L151, L187), `last_message` (L66, L137) -> **tất cả đều gây lỗi HTTP 400**! Đồng thời chưa lọc bỏ các phòng `kind === 'task'` khỏi danh sách chat cá nhân/nhóm.
- **`APEX_Message_Member`** (chuẩn: `room_id, user_id, is_admin, pinned, last_read_at, created_at`):
  - `messageService.ts:164, 195` insert cột `joined_at` (**không tồn tại** -> lỗi HTTP 400) và bỏ qua `is_admin, pinned, last_read_at`.
- **`APEX_Message_Line`** (chuẩn: `id, room_id, user_id, kind, body, created_at, is_pinned, reply_to_id, edited_at`):
  - `messageService.ts:80, 91, 124` và `MessageView.tsx:123` đọc/ghi cột `text` (**không tồn tại** -> lỗi HTTP 400) thay vì `body` + `kind`!
- **`APEX_Message_File`** (chuẩn: `id, line_id, room_id, file_name, mime, bytes, storage_path, public_url, file_kind, created_at`):
  - `messageService.ts:225-234` & `MessageView.tsx:179-185` ghi cột `kind: 'photo'` (**không tồn tại**; cột đúng là `file_kind: 'image' | 'video' | 'audio' | 'file'`), lưu nhầm `publicUrl` vào `storage_path`, thiếu `public_url`, `mime`, `bytes`.

#### A9. Bảng `APEX_Notify` (`APEX_NotifyDto.cs:5-45`)
- **Cột chuẩn:** `id, created_at, update_at, send_to_id, create_by_id, kind, title, body, is_read, task_id, room_id, line_id, borrow_id`.
- **Đang sai (`notifyService.ts:21-22`, `useAppStore.ts:706-707`):** Ghi đè mất `row.title` thật trong DB và đọc `row.message` (**không tồn tại**; cột đúng là `row.body`) khiến toàn bộ nội dung thông báo bị rỗng `""`! Bỏ rơi `create_by_id`, `line_id`, `borrow_id`.

#### A10. Bảng `APEX_TimeSheet` & `APEX_TimeSheetType` (`APEX_TimeSheetDto.cs:5-45`)
- **Cột chuẩn `APEX_TimeSheet`:** `id, user_id, project_id, year, week, mon, tue, wed, thu, fri, sat, sun, kind` *(trong đó `kind` lưu **UUID `id`** của `APEX_TimeSheetType`, KHÔNG phải chuỗi tên)*!
- **Đang sai (`timesheetService.ts:42, 52, 56-105`):**
  1. Đọc/ghi các cột `type`, `total`, `updated_at` (**cả 3 cột đều không tồn tại** -> `upsertTimeSheet` lỗi HTTP 400!).
  2. `fetchTimeSheetTypes` chỉ lấy `type`, làm mất `id` UUID nên không ánh xạ được `APEX_TimeSheet.kind`.

#### A11. Bảng `APEX_Team` & `APEX_Task_Type` (`APEX_TeamDto.cs`, `APEX_TaskTypeDto.cs`)
- **Cột chuẩn:** `APEX_Team` chỉ có `(id, name, nas_path)`. `APEX_Task_Type` có `(id, name, team, team_id, sort)`.
- **Đang sai (`setupService.ts:96-109`):** `upsertTeam` ghi cột `task_types: JSON.stringify(...)` vào `APEX_Team` (**cột `task_types` không tồn tại** -> lỗi HTTP 400) và hoàn toàn không ghi/xóa dòng nào trên bảng `APEX_Task_Type`!

#### A12. Bảng `APEX_Status_Color` (`APEX_StatusColorDto.cs:5-24`)
- **Cột chuẩn:** `id, category ('task' | 'user'), code, name, color, order_num` (unique conflict: `category,code`).
- **Đang sai (`setupService.ts:184-201`):** Đọc/upsert cột `status` với `onConflict: 'status'` (**không tồn tại** -> lỗi HTTP 400).

#### A13. Bảng `APEX_Leave` & `APEX_Leave_Span` (`APEX_LeaveDto.cs`)
- **Cột chuẩn:** `APEX_Leave.kind` lưu chữ thường (`"annual" | "sick" | "unpaid" | "public" | "personal" | "parental" | "compassionate"`), `status` có `"draft" | "pending" | "approved" | "rejected"`, `cc_id` lưu chuỗi GUID cách nhau dấu phẩy, `reply` lưu ghi chú từ chối hoặc cờ `"mail_approver"`/`"mail_done"`.
- **Đang sai (`leaveService.ts`):** Lưu `kind` viết hoa (`'Annual'`), `spanMap.set(s.leave_id, ...)` ghi đè làm mất các ngày nghỉ khi 1 đơn có nhiều `APEX_Leave_Span`, tab `To review` tải toàn bộ đơn của cả công ty (kể cả `draft` của người khác), thiếu `cc_id`, thiếu `draft`.

#### A14. Bảng `APEX_User_Time` (`APEX_UserTimeDto.cs`)
- **Chuẩn `APEXApp` (`F_Supabase.TypeTime.cs:9-216`):** Ghi nhận giờ bật máy đầu ngày (`first_on`) và giờ tắt máy sau 17:30 (`last_off`) vào `APEX_User_Time` và hiển thị vào tooltip `WeekTimeTip` của từng user.
- **Đang sai:** Chưa tồn tại trong `APEX.Electron` / `APEX.MobileApp`.

#### A15. Lỗi nghiêm trọng riêng trên `APEX.MobileApp` (`APEX.MobileApp\src\App.tsx:20-53`)
- `APEX.MobileApp\src\App.tsx` **quên gọi `initData()` trong `useEffect`**! Do đó bản Mobile khi mở lên hoàn toàn **không tải dữ liệu từ Supabase và không bật Realtime**, chỉ hiển thị dữ liệu giả `INITIAL_*`! Ngoài ra `APEX.MobileApp` thiếu toggle class `dark`, badge Task vẫn gán cứng `2`, thiếu kiểm tra `can('can_setup')`, ngôn ngữ không nối store và thiếu chọn Database Primary/Secondary.

---

### PHẦN B: RÀ SOÁT CHI TIẾT TỪNG PHÂN HỆ (12 MODULES & CORE)

#### 1. Phân hệ `Task` & `Plan` (`TaskViewModel.cs`, `PlanViewModel.cs`, `F_Date.cs`, `F_TaskSort.cs`, `F_TaskCalendar.cs`)
1. **Quy tắc tách biệt Task tự giao (`self = AssignedToId == me && AssignedById == me`, `TaskViewModel.cs:2216-2251`):**
   - Trong `APEXApp` (khi user không có quyền `see_tasks`):
     - Tab **Task**: **Ẩn hoàn toàn** các task tự giao (`if (self) return false`).
     - Tab **Plan > Of me**: **Chỉ hiển thị** các task tự giao (`AssignedToId == me && AssignedById == me`).
     - Tab **Plan > Shared**: Chỉ hiển thị task người khác share **cho mình** (`user_id == me`), không bao gồm task mình share đi (`create_by_id == me`), và tự gọi `GetTasksByIdsAsync` tải bù các task được share nằm ngoài danh sách hiện tại.
   - Ở `taskFilterUtils.ts:96-108`: Đang trộn lẫn task giao việc và task cá nhân ở cả 2 màn hình; `PlanView` dùng chung state filter trong `useAppStore` làm ảnh hưởng sang `TaskView` & `DashboardView` (trong C# `Plan` có instance `APEX_M_Task` độc lập).
2. **Bộ lọc Status & Khoảng thời gian (`TaskFilterBar.xaml`, `F_TaskCalendar.cs:120-207`):**
   - Status trong C# là **Multi-select CheckBox** (mặc định tích chọn `1..5` và **bỏ tích `0 = Complete`** để ẩn task đã xong). App mới đang là single-select dropdown mặc định hiện tất cả.
   - Lọc ngày `Today` / `Week` / `Month` / `Year` trong C# kiểm tra giao thoa khoảng `[start, end]` của task (`today >= start && today <= end`). App mới chỉ kiểm tra từng mốc rời rạc nên task kéo dài Thứ 2 -> Thứ 6 bị biến mất khi lọc `Today` vào Thứ 4! Mặc định `filterMonth`/`filterYear` trong `useAppStore.ts:340-342` đang gán cứng `'11'` và `'2026'` thay vì tháng/năm hiện tại.
   - Ô Search thiếu tìm theo `folder` (Task type) và `statusName`.
   - Nút `New Task` và toggle `AssignedByMe / AssignedToMe` chưa ẩn khi `!can('can_assign')`.
   - Dropdown `Project` chưa loại bỏ các project ảo `layout == 'timesheet'` và chưa cho gõ tìm kiếm trực tiếp.
3. **Nhóm & Sắp xếp bảng/grid (`F_TaskSort.cs`, `APEX_M_ProjectItem.cs`):**
   - C# nhóm theo tiêu đề `R{RevitVersion} - {Key} - {Name}` và sắp xếp theo: `CheckOnly DESC` -> `ProjectGroupTitle ASC` -> `RootId ASC` -> `Depth ASC` (thụt lề `Depth * 16px`) -> `Name ASC`. App mới chưa format tiêu đề nhóm theo RevitVersion/Key, không sắp xếp và không thụt lề task con.
   - Ở `TaskTable.tsx`: Cột `By` luôn cố định chữ `By` nhưng lại hiển thị tên `assignedToName` (người nhận)! Chuẩn C#: khi xem `AssignedToMe` hiện cột **`By`** (`AssignedByUser`), khi xem `AssignedByMe` đổi thành cột **`To`** (`AssignedToUser`).
   - Cột `Only Check` trong bảng C# là `IsReadOnly="True"` (mặc định `false`), app mới đang mặc định `?? true` và cho bấm sửa trực tiếp không kiểm tra quyền.
   - Giá trị mặc định khi rỗng ở `TaskTable.tsx` / `TaskGrid.tsx` đang gán giả `'17:30 19/11/2026'`, `7.5`, `'NN'` thay vì `'-'`.
   - Ở `TaskGrid.tsx`: Bấm vào mũi tên tiêu đề nhóm Project chưa xổ thẻ thông tin chi tiết Project (`TaskProjectHeader`).
4. **Công thức Giờ làm việc, Hoàn thành, OT & Performance (`F_Date.cs`, `TaskViewModel.cs`):**
   - Ngày chuẩn trong `F_Date.cs` là **8.0h/ngày** (`08:30–12:30` + `13:30–17:30`), tự bỏ qua T7/CN trừ khi bật `CountWeekend` (nếu làm cuối tuần tự gán `hours_ot = hours`, `ot_note = "Working on the weekend"`). App mới đang gán cứng `7.5`!
   - Khi Complete Task (`SaveCommentAsync`, `TaskViewModel.cs:503-572`): C# tự động hoàn thành toàn bộ **task con**, tính `hours_complete = WorkHours(from, now, weekend)`, tính `hours_ot = OvertimeHours(from, now)` (số giờ sau `17:30`), set `status = 0`, `progress = 100`.
   - Công thức `HoursReport`: `status == 0 ? Math.Max(0, hours_complete - holdHoursTotal) : (checkOnly ? root.hours_planned : hours_planned)`.
   - Công thức `Performance`: `Clamp(Round(planned / actualRegularHours * 100), 0, 200)`.
   - Kiểm tra trùng lịch bận (`FillOverlapBusy` / `GetRemainingWorkIntervals`): chặn giao trùng giờ cho task `CheckOnly == false` (trừ khoảng giờ đã tách sang sub-task `CheckOnly == true`).
5. **Hành động trên dòng Task, Popups & Menu 3 chấm (`Card.xaml`, `Popup.xaml`, `ToogleButton.xaml`):**
   - Thanh icon trên dòng/card thiếu nút `Recheck`, `Complete`, `Hold/Resume` trực tiếp; thiếu kiểm tra quyền theo vai trò (`isTo`, `isBy`, `ShareReadOnly`, `status`).
   - Menu 3 chấm chuẩn C# chỉ gồm **`Edit`, `Share`, `Duplicate`, `Delete`** (có hộp thoại xác nhận `DialogTaskDelete` xóa đệ quy cả cây con bằng HTTP DELETE). App mới chưa có `Edit`, `Share`, `Duplicate` và xóa không hỏi xác nhận.
   - Thiếu **Popup kéo thanh trượt `Progress`** (cho người nhận việc) và **Popup xem/sửa `Performance` & `ReviewComment`** (cho người giao việc).
   - Thiếu **6 biểu cảm Reaction** (`like, love, haha, wow, sad, angry`) trên Task và trên tin nhắn Task Chat.
   - Thiếu click vào Tên Task để mở ngay cửa sổ Chat của Task đó; thiếu hiển thị nhãn `OT {HoursOt}` và bộ 4 Tooltips chi tiết (`TaskTooltip`, `HoldTooltip`, `HoursTooltip`, `OtTooltip`).
6. **Hộp thoại `NewTaskDialog.tsx` (`DialogTaskForm`):**
   - Đang **vứt bỏ không lưu** các trường trên form khi bấm Submit: `taskType` (`folder`), `area`, `startDate/hourStart/minuteStart` (`plannedStart`), `endDate/hourEnd/minuteEnd` (`plannedEnd`), `dayCount` và `borrowReason`!
   - Ngày mặc định đang gán cứng `'11/19/2026'`, không tự tính `PlannedEnd` theo `Day` + `CountWeekend`, không tải `APEX_Task_Type` theo Team của người nhận, không lọc danh sách `AssignedTo` theo thành viên dự án (`APEX_Project_User`) / Team / trạng thái nghỉ phép.
   - Nút `Paperclip` đính kèm file và kéo-thả file vào form, nút `Open Markup` NAS chưa hoạt động.
   - Cột phải `Current tasks` chưa lọc bỏ task đã xong (`status != 0`), thiếu giờ kế hoạch và nút `Pause/Play` trực tiếp.
   - Panel **Borrow Person** 300px bên trái (chọn nhân sự khác team theo nhóm, tự tìm `BorrowApprover`, lưu `APEX_Task_Borrow`, bắn notify `borrow`, chờ duyệt realtime) chưa có.
   - Trong `TaskFilesDrawer`: thiếu phân nhóm file theo vòng đời (`Queue`, `New`, `Check_R1`, `Recheck_R1`...), thiếu 2 nút mở NAS (`Open Markup`, `Open Drawing`) và tự copy file lên NAS.
7. **`TaskMindmap.tsx` & `TimeLineView`:**
   - `TaskMindmap.tsx` dùng `useNodesState(initialNodes)` không có `useEffect` cập nhật khi `tasks` hoặc `orientation` đổi -> lọc task hoặc bấm đổi Hướng Ngang/Dọc bị đơ không cập nhật sơ đồ! Thiếu lấy node cha tổ tiên khi lọc, thiếu thu gọn/mở rộng nhánh (`Expand/Collapse`).
   - `TimeLineView` (stub `NavTimeLine` ẩn trên Sidebar) chưa khai báo để đồng bộ cấu trúc.

---

#### 2. Phân hệ `Dashboard` (`F_Dashboard.cs`, `DashboardView.xaml` vs `DashboardView.tsx`)
1. **Sai công thức `P(CLOSE)` (`Confidence`, `F_Dashboard.cs:47-67`):** Chuẩn C# tính trọng số `(doneRate * 0.42 + progRate * 0.28 + perfRate * 0.30) * 100`. App mới đang lấy `doneCount / total * 100`.
2. **Sai trung bình `PERF`:** C# chỉ tính trung bình trên các task có `Performance > 0`; app mới chia cho tổng tất cả task.
3. **Sai `HOURS`:** Do `hoursReport` bị gán bằng `hours_planned`, số giờ `Work` đang luôn bằng `Plan`.
4. **Sai bảng `Types` (`FolderBars`):** C# thống kê **Top 6 `task.folder` (Task Types)**; app mới đang vẽ cứng 2 thanh `ONLY CHECK` và `STANDARD TASK`!
5. **Sai biểu đồ `Projects`, `Performance`, `Hours`:**
   - `Projects`: chưa sắp xếp giảm dần, cắt 4 thay vì 8 dự án, chiều cao cột đang gán cứng `h-12` thay vì tỉ lệ theo `peak`!
   - `Performance`: điều kiện `< 30` và `>= 31` làm **rơi mất các task có `performance === 30`**, thiếu 5 màu đặc trưng.
   - `Hours`: chiều cao cột `Plan` và `Work` đang gán cứng `h-12`.
6. **Sai `Activity` & `Top 10 Leaderboard`:**
   - Bố cục hàng cuối chuẩn C# là tỉ lệ `2 : 1` (`Activity` 8 dòng mới nhất sắp xếp theo `CompletedAt ?? StartedAt ?? PlannedEnd ?? CreatedAt`; `Top 10` chiếm 1/3).
   - Bục Podium Top 10 đang **thiếu vị trí số `03` (Hạng Đồng)**, và điểm xếp hạng đang lấy `doneCount` thay vì công thức điểm `(perf/150*50) + (rate*30) + (prog/100*20)` kèm chỉ số `PRF`.

---

#### 3. Phân hệ `Message` (`MessageViewModel.cs`, `MessageView.xaml` vs `MessageView.tsx`)
1. **Lỗi chọn Group & tạo phòng rỗng:** Bấm vào user bên trái gọi ngay `getOrCreateDirectRoom` tạo phòng rác trong DB dù chưa nhắn gì (C# chỉ tạo khi thực sự gửi tin/gọi/ghim); bấm vào Group nhưng Header và cột Info bên phải vẫn hiển thị tên của User chat đơn trước đó! Danh sách Users chưa ẩn chính mình (`currentUser`).
2. **Danh sách hội thoại:** Thiếu ghim hội thoại (`APEX_Message_Member.pinned`, tối đa 10 ghim), thiếu đếm badge tin chưa đọc (`last_at > last_read_at`), thiếu nhãn thời gian (`Age`), và ô Search chưa tìm theo tên Group / nội dung tin nhắn cuối.
3. **Header & Cột Info:** Thiếu tìm kiếm tin nhắn trong phòng (`ToggleChatSearch`), thiếu đổi tên nhóm & upload ảnh đại diện nhóm (`apex-message/group/{id}`), thiếu thu gọn/kéo giãn độ rộng cột Info, thiếu quản lý thêm/xóa thành viên & quyền `is_admin` (trong modal New Group có checkbox `admin` nhưng không truyền đi khi lưu!), và 5 mục `Videos, Files, Audio, Links, Voice` đang gán cứng số `0`.
4. ** Menu trên từng tin nhắn & Pinned Bar:** Thiếu thanh tin nhắn đã ghim đầu phòng; thiếu menu `Reply` (trích dẫn & cuộn tới tin gốc), `Edit` (sửa tin nhắn), `Pin/Unpin`, `Forward` (chuyển tiếp nhiều người/nhóm kèm lời nhắn), `Download`, `Delete` (xác nhận xóa).
5. **Khung soạn thảo, Voice, Call & Lightbox:**
   - Thiếu hàng đợi đính kèm nhiều file (`DraftFiles` có xem trước), kéo-thả file, dán ảnh chụp màn hình `Ctrl+V`, gợi ý `@mention` khi gõ `@`, và nút cuộn nhanh xuống cuối.
   - Nút `Mic` (ghi âm giọng nói inline `kind='voice'`) và nút `Phone` / `Video` (tạo cuộc gọi Jitsi `https://meet.jit.si/APEX{roomId}` + banner người gọi đến `Join / Decline`) hoàn toàn chưa gắn sự kiện.
   - Thiếu trình xem `DialogImageViewer` (xem ảnh, video, audio, PDF, Word/Excel/PPT ngay trong app với phím mũi tên Trái/Phải).

---

#### 4. Phân hệ `Notify` (`NotifyViewModel.cs`, `NotifyView.xaml` vs `NotifyView.tsx`)
1. **Click mở đối tượng đích (`OpenCommand`):** Bấm thông báo chưa tự chuyển tab mở đúng Task / Phòng Chat / Leave / TimeSheet tương ứng.
2. **Phản hồi tự động `"received"` (`NotifyReceivedAsync`):** Khi đọc thông báo từ người khác, C# tự gửi lại 1 thông báo `kind = "received"` (`"{Name} received"`). App mới chưa có.
3. **Luồng Duyệt / Từ chối Mượn người (`Borrow Review`):** Thiếu 2 nút `Approve / Reject` ngay trên dòng thông báo `kind == "borrow"` và thiếu popup toàn cục tự bật lên khi có yêu cầu mượn nhân sự mới.
4. **Floating Banner & Bộ lọc:** Thiếu stack tối đa 4 thẻ thông báo nổi góc trên phải màn hình (tự ẩn sau 10s, dừng đếm khi di chuột vào). Bộ lọc tab của `NotifyView.tsx` đang sai danh mục (thiếu `Other`, phân loại `SourceTab` sai khiến thông báo `like/assign/share/borrow` không vào mục `Task`), chưa sắp xếp tin chưa đọc lên đầu, và thiếu hiển thị tên người gửi (`FromName`).

---

#### 5. Phân hệ `Leave` (`LeaveViewModel.cs`, `LeaveView.xaml` vs `LeaveView.tsx`)
1. **4 Nhóm trạng thái động (`Draft`, `Pending`, `Rejected`, `Approved`):** `LeaveView.tsx` đang gán cứng duy nhất dòng tiêu đề `Approved [3]` cho mọi bảng/grid thay vì chia 4 nhóm động (và Kanban 4 cột ngang ở chế độ Grid).
2. **Đầy đủ 6 thao tác đơn nghỉ:** Nút `Save` trong modal đang chỉ đóng cửa sổ mà **không lưu nháp (`draft`)**! Thiếu sửa đơn (`Edit` cho đơn `draft`/`rejected`), gửi đơn nháp (`Send`), rút đơn đang chờ (`Withdraw` về `draft`), xóa đơn nháp (`Delete`), và thiếu **Modal nhập lý do từ chối (`RejectNote`)** khi bấm `Reject` (đồng thời chỉ người trùng `approver_id` mới được duyệt).
3. **Lịch chọn nhiều ngày & 4 khung giờ (`APEX_Leave_Span`) + 7 loại phép:**
   - Lịch trong modal đang khóa chết ở `"November 2026"` (2 nút `<` `>` không có sự kiện) và chỉ chọn được 1 ngày! Cần mở chọn nhiều ngày bất kỳ, mỗi ngày 1 dòng `Full day (08:30–17:30)`, `Morning (08:30–12:30)`, `Afternoon (13:30–17:30)` hoặc `Custom (HH:mm - HH:mm)`.
   - Đủ 7 loại phép chữ thường (`annual`, `sick`, `unpaid`, `public`, `personal`, `parental`, `compassionate`; tự ẩn `annual` khi hết phép).
   - Lọc danh sách `Approver` theo quyền `can_approve`, danh sách `CC` theo quyền `can_cc` và lưu `cc_id` thật.
4. **Tính phép năm (`DayWeight`), Team Remaining % & chặn `< 50%`:**
   - Chỉ trừ phép năm trên đơn `approved` + `kind == 'annual'` theo trọng số (`>=7h` = 1 ngày, `>=3h` = 0.5 ngày).
   - Tính % quân số team còn lại thực tế theo từng ngày xin nghỉ (`teamPercent` hiện đang gán cứng `25`), chặn gửi đơn nếu quân số còn lại `< 50%`, và hiển thị tooltip những ai trùng lịch nghỉ (`Also away: ...`).
   - Drawer `Leave left`: tính phép tồn thực tế cho tất cả các team động (hiện đang gán cứng 4 team và số `11` / `15`).
   - Bổ sung badge đỏ số đơn chờ mình duyệt trên icon `Leave` ở Sidebar và bắn `APEX_Notify` khi gửi/duyệt/từ chối đơn.

---

#### 6. Phân hệ `TimeSheet` (`TimeSheetViewModel.cs`, `TimeSheetView.xaml` vs `TimeSheetView.tsx`)
1. **Tuần/Năm hiện tại & Tiêu đề cột động:** Khởi tạo theo ISO Week/Year của ngày hôm nay (thay vì cứng `2026 / W47`) và cập nhật động ngày trên 7 tiêu đề cột `Mon dd/MM` .. `Sun dd/MM` (hiện đang gán cứng chuỗi `"Mon 16/11"` .. `"Sun 22/11"`!).
2. **Dropdown Project & Type thật + Tự động điền dòng:**
   - Dropdown Project đang gán cứng 4 thẻ `<option>` và khi chọn không cập nhật `projectId`! Dropdown Type đang đọc mảng cứng `typeOptions` mà bỏ quên `typesList` tải từ DB!
   - Tự động sinh sẵn các dòng cho tuần hiện tại gồm: các dòng đã lưu + các dự án user có Task hoạt động trong tuần + dự án ảo `APEX` (mặc định `LEARNING`; team vẽ `MODEL/PT/REO` mặc định `DRAFTING`, còn lại `DESIGN`).
3. **Làm tròn 0.5h, Chặn trùng `(Project, Type)` & Lỗi tính tổng T7/CN:**
   - Làm tròn lên bội số `0.5h` (`Math.Ceiling(val * 2) / 2`), chặn lưu 2 dòng trùng cùng Project + Type, bỏ qua dòng trống khi lưu.
   - Chế độ `User` chỉ hiển thị cho Admin (`CanPickUser`), và sửa lỗi dòng 643 của `TimeSheetView.tsx` đang **cộng thiếu Thứ 7 (`sat`) và Chủ Nhật (`sun`)** trong tổng tuần!
   - Bổ sung Tooltip chi tiết giờ làm thực tế theo từng ngày từ Task (trừ giờ `CheckOnly` con và giờ `Hold`, cộng `OT`).
   - Nút `Send`: lưu dữ liệu + tạo thông báo/gửi bảng HTML TimeSheet cho `"Vu Do"`.

---

#### 7. Phân hệ `User`, `Project`, `Setup` & `System / Sidebar`
1. **`UserView` & `EditUserModal`:**
   - Lọc ẩn user `location` bắt đầu bằng `"Aus"` khỏi bảng nhân sự; nếu không có `see_all` chỉ thấy nhân sự cùng Team; hiển thị ảnh đại diện thật `<img src={avatar}>` + upload avatar lên `apex-user/{id}/avatar.png`.
   - Chấm trạng thái 5 mức chuẩn `F_Presence` (`Free` xanh, `Busy` đỏ khi đang chạy task status 2/4, `Leave` cam khi đang trong ca nghỉ phép được duyệt, `Offline` xám xanh, `Delete` xám đậm) kèm tooltip lịch làm việc `WeekTimeTip`.
   - Không mở modal sửa khi click bừa vào dòng nếu không có quyền `user_edit`; thêm menu 3 chấm (`Edit`, `Delete`, `Delete permanently`) bảo vệ tài khoản Admin và hộp thoại xác nhận xóa; hỗ trợ chọn **nhiều Role (`APEX_User_Role`)** và hậu tố `@domain` tự động.
2. **`ProjectView`:**
   - Ẩn các project ảo `layout == 'timesheet'`; ẩn các cột năm trống `[ 0 ]` ở chế độ Grid; hiển thị đúng `Project number` (`row.number`), ngày tạo (`row.created_at`), tiêu đề `{Key} - {Name}`, tooltip danh sách thành viên và upload ảnh bìa dự án (`apex-project/{id}/cover.png`).
   - Sửa ô Checkbox "Select All", ô "Search" thành viên đang bị liệt (không có `value`/`onChange`) và hiển thị động mọi Team trong modal Add/Edit Project; kiểm tra quyền `project_add` / `project_edit` / `project_delete`.
3. **`SetupView`:**
   - Ẩn 2 tab `TimeSheet` và `Status` nếu không phải `AdminApp`.
   - Tab `Default`: tự lưu ngay khi gạt `Mail`/`NAS`; khi đổi `Email domain` xác nhận và cập nhật đồng loạt đuôi email user.
   - Tab `Team`: lưu/cập nhật/xóa đúng vào bảng `APEX_Task_Type` (theo `team_id` và `sort`), có hộp thoại cảnh báo khi xóa Team.
   - Tab `Role`: bổ sung **Add Role**, **Rename Role**, **Delete Role** và gom nhóm quyền trực quan.
   - Tab `TimeSheet`: nối mục `Timesheet projects` đọc/ghi thật vào bảng `APEX_Project` (`layout = 'timesheet'`).
   - Tab `Status`: lưu chuẩn schema `(category, code, name, color, order_num)` và áp dụng ngay màu sắc ra toàn bộ UI.
4. **`Sidebar`, Bảo mật máy (`F_Machine`), Realtime 25 bảng, Toast, Theme & i18n:**
   - Tự nhận diện email người dùng máy Windows (`whoami /upn` / Registry Office trong Electron IPC) để đăng nhập đúng tài khoản `APEX_User` (không reset cứng về `"Nhan Nguyen"` mỗi lần bấm Refresh!).
   - **Khóa bảo mật:** Ẩn hoàn toàn ô chuyển đổi `User`, `Permission` và `Database` đối với nhân viên thường (chỉ hiển thị khi `OperatorIsAdminApp == true`).
   - Sửa lỗi rò rỉ (leak) nhân bản kênh WebSocket mỗi lần gọi `initData()` và mở rộng lắng nghe đủ các bảng Realtime mà không làm mất `fileCount`/`chatCount`/`hasLike`.
   - Sửa lỗi `permissionUtils.ts` (`admin_app` có dấu gạch dưới, không cấp nhầm full quyền super-admin cho `'lead'`).
   - Bổ sung **Global Toast/Snackbar** (10s), **Export/Import Theme JSON** (kèm lưu `localStorage`/disk), hỗ trợ đủ 3 ngôn ngữ **`en` / `vi` / `ja`**, và vẽ số lượng lên icon badge Taskbar Electron.

---

## 3. Thiết Kế Kiến Trúc & Giải Pháp Chuẩn Hóa (Architecture & Design Decisions)

```mermaid
flowchart TD
    subgraph UI["UI Layer (Desktop Electron / Web / Mobile Capacitor)"]
        Shell["App Shell: Sidebar + Global Toast + Notify Banner + Borrow Review + Lightbox"]
        Views["11 Views: Dashboard | Task | Plan | TimeLine(stub) | User | Message | Project | Notify | Leave | Setup | TimeSheet"]
    end

    subgraph Logic["Domain & Formula Engine (src/utils/)"]
        FDate["dateUtils.ts (F_Date: 8h workday, Hold/OT/Performance)"]
        FDash["dashboardUtils.ts (F_Dashboard: KPIs, FolderBars, Confidence, Top10)"]
        FPerm["permissionUtils.ts (F_Permission: RoleGrants, AdminApp guard)"]
        FSort["taskSortUtils.ts & taskFilterUtils.ts (F_TaskSort & F_TaskCalendar)"]
        FLang["i18n.ts (EN / VI / JA + Theme variables)"]
    end

    subgraph Store["State & Realtime Single-Instance Manager"]
        AppStore["useAppStore.ts (Single Realtime Channel 25 tables + Presence + Plan isolated filter)"]
    end

    subgraph Services["Schema-Verified Supabase Services (src/services/)"]
        TaskSvc["taskService (Status 0..5, Task_Hold, Task_File, Task_Reaction, Task_Read, Borrow, Share)"]
        MsgSvc["messageService (Direct, Group & Task Rooms, Lines, Files, Pins)"]
        HR["leaveService & timesheetService (Multi-Span, Kind UUID, Quotas)"]
        CoreSvc["userService, projectService, setupService, notifyService, storageService"]
    end

    UI --> Logic
    UI --> AppStore
    AppStore --> Services
    Logic --> AppStore
```

### Nguyên tắc chuẩn hóa
1. **Dọn dẹp triệt để Store thừa:** Xóa bỏ hoặc hợp nhất `src/stores/{authStore,notifyStore,taskStore}.ts` và `OtherViews.tsx` để chỉ còn **1 nguồn trạng thái duy nhất** (`useAppStore.ts`), tránh xung đột schema.
2. **Chuẩn hóa hằng số `TaskStatus` (`0..5`) tại 1 nơi duy nhất:** Định nghĩa `TASK_STATUS = { COMPLETE: 0, NEW: 1, START: 2, CHECKED: 3, RECHECKED: 4, HOLD: 5 }` và dùng xuyên suốt mọi service/component.
3. **Thống nhất Task Chat qua `messageService`:** Mở Task Chat sẽ gọi `messageService.openOrCreateTaskRoom(task)` (`kind: 'task', task_id: task.id`), đảm bảo 100% tin nhắn chat giữa C# WPF và Electron/Mobile thông suốt.

---

## 4. Kế Hoạch Triển Khai Từng Bước Để Update Code (Step-by-step Implementation Roadmap)

### Phase 1: Sửa Toàn Bộ Schema Database, Mã Status `0..5` & Store Core (Ưu tiên P0)
- **Bước 1.1:** Tạo `src/utils/statusConstants.ts` & `src/utils/dateUtils.ts` (`F_Date`: ca sáng `08:30–12:30`, ca chiều `13:30–17:30`, `workHours`, `addWorkHours`, `overtimeHours`, `calcPerformance`, ISO week chuẩn).
- **Bước 1.2:** Viết lại các hàm bị lệch cột DB trong `src/services/`:
  - `taskService.ts`: chuẩn hóa status `0..5`, đọc đúng `progress`/`review_comment`/`borrow_info`/`layout`, phân trang `>1000` dòng, sửa cột `APEX_Task_Hold` (`status, start, end`), `APEX_Task_File` (`storage_key, file_group`), `APEX_Task_Reaction` (`kind`), `APEX_Task_Read` (`chat_read_at, file_read_at`), `APEX_Task_Borrow` (`user_id, task_name, project_name`), `APEX_Task_Share` (`user_id == me`).
  - `messageService.ts`: sửa cột `APEX_Message_Room` (`kind, title, last_preview, last_at, update_at, image, task_id`), `APEX_Message_Member` (`is_admin, pinned, last_read_at`), `APEX_Message_Line` (`kind, body, is_pinned, reply_to_id, edited_at`), `APEX_Message_File` (`file_kind, public_url, storage_path, mime, bytes`), thêm `openOrCreateTaskRoom`.
  - `notifyService.ts`: đọc đúng `row.title`, `row.body`, `create_by_id`, `line_id`, `borrow_id`, `limit(200)` và thêm `insertNotify`.
  - `leaveService.ts`: hỗ trợ `draft`, chữ thường `kind`, mảng `spans` (`APEX_Leave_Span` 1-nhiều), `cc_id`, lọc đúng quyền `To review` + tải `coverage`.
  - `timesheetService.ts`: lấy `{ id, type }` từ `APEX_TimeSheetType`, lưu `kind` (UUID) và bỏ `type/total/updated_at` trên `APEX_TimeSheet`.
  - `userService.ts`, `projectService.ts`, `setupService.ts`: map đủ `avatar`/`image`, `number`, `created_at`, `layout`, sửa `APEX_Task_Type` tách khỏi `APEX_Team`, sửa `APEX_Status_Color` (`category, code, name, color, order_num`), thêm `APEX_User_Time`.
- **Bước 1.3:** Nâng cấp `useAppStore.ts` + `permissionUtils.ts` + Global Toast:
  - Giữ `currentUser` đã đăng nhập khi Refresh, nhận diện user máy qua Electron `get-system-user` (`whoami /upn`), khóa User/Permission/DB switcher chỉ cho `AdminApp`.
  - Hủy kênh cũ trước khi `subscribeRealtime()`, mở rộng lắng nghe đủ các bảng mà không ghi đè mất `fileCount`/`chatCount`/`hasLike`, tách bộ lọc riêng cho `Plan`.

### Phase 2: Chuẩn Hóa 1:1 Phân Hệ `Task`, `Plan` & `Dashboard`
- **Bước 2.1:** Cập nhật `taskFilterUtils.ts` & `TaskFilterBar.tsx`: tách `self`-assigned sang `Plan > Of me`, multi-select Status (mặc định bỏ `0=Complete`), lọc khoảng ngày `[start, end]`, khởi tạo tháng/năm hiện tại, ẩn nút theo `can_assign`.
- **Bước 2.2:** Cập nhật `TaskTable.tsx` & `TaskGrid.tsx`: nhóm `R{Revit} - {Key} - {Name}`, sắp xếp `F_TaskSort` + thụt lề sub-task, đổi động cột `By`/`To`, mở chat khi bấm tên Task, thêm `PopupProgress` & `PopupPerformance`, 6 biểu cảm Reaction, đúng bộ nút inline + menu 3 chấm (`Edit, Share, Duplicate, Delete` có confirm xóa cả cây con).
- **Bước 2.3:** Cập nhật `NewTaskDialog.tsx` & `TaskDetailDrawers.tsx`: hỗ trợ cả 3 chế độ `New / Edit / Duplicate`, lưu đủ `folder, area, plannedStart, plannedEnd, hoursPlanned`, tự tính `EndDay` + kiểm tra trùng lịch bận, đính kèm/kéo-thả file + nút mở NAS, panel `Current tasks` có nút Hold/Resume, panel `Borrow person`, hộp thoại `Share Task`, và nối `TaskChatDrawer` sang phòng `APEX_Message_Room (kind='task')` kèm đính kèm/paste ảnh + Lightbox.
- **Bước 2.4:** Cập nhật `TaskMindmap.tsx` (thêm `useEffect` đồng bộ nodes/edges, giữ node cha, expand/collapse) và `DashboardView.tsx` (chuẩn công thức `Confidence`, `FolderBars` Top 6 types, Projects Top 8 chiều cao tỉ lệ, Podium đủ `01-02-03` & điểm xếp hạng).

### Phase 3: Chuẩn Hóa 1:1 Phân Hệ `Message` & `Notify`
- **Bước 3.1:** Nâng cấp `MessageView.tsx`: tạo phòng 1-1 lazy khi gửi tin, sửa lỗi hiển thị khi chọn Group, ghim hội thoại (max 10), đếm tin chưa đọc, thanh Pinned Messages, menu từng tin nhắn (`Reply`, `Edit`, `Pin`, `Forward`, `Download`, `Delete`), hàng đợi nhiều file + kéo-thả + `Ctrl+V` dán ảnh, `@mention` popup, ghi âm `Mic` (`MediaRecorder`), gọi Jitsi (`Phone`/`Video` + Incoming Call banner), quản lý thành viên/đổi tên/ảnh Group, mở rộng 6 mục Media ở cột Info + `DialogImageViewer`.
- **Bước 3.2:** Nâng cấp `NotifyView.tsx` & Banner toàn cục: phân loại đúng 6 tab (`All, Task, TimeSheet, Leave, Message, Other`), sắp xếp chưa đọc lên đầu, hiển thị `FromName`, click nhảy thẳng đến Task/Room/Leave/TimeSheet + gửi xác nhận `"received"`, duyệt/từ chối `Borrow` trực tiếp và hiển thị Floating Banner góc phải.

### Phase 4: Chuẩn Hóa 1:1 Phân Hệ `Leave` & `TimeSheet`
- **Bước 4.1:** Nâng cấp `LeaveView.tsx`: chia 4 nhóm trạng thái động (`Draft, Pending, Rejected, Approved`) trên cả Table & Kanban Grid, đủ 6 thao tác (`Edit, Save Draft, Send, Withdraw, Approve, Reject có modal lý do, Delete`), lịch chuyển tháng chọn nhiều ngày + 4 ca (`Full, Morning 08:30-12:30, Afternoon 13:30-17:30, Custom`), 7 loại phép, chọn `Approver`/`CC` theo quyền, tính chuẩn `DayWeight`, `Team Remaining %` (chặn `<50%`), drawer `Leave left` thực tế và badge Sidebar.
- **Bước 4.2:** Nâng cấp `TimeSheetView.tsx`: tuần/năm hiện tại + tiêu đề ngày `Mon..Sun` động, dropdown Project (`layout='timesheet'` + dự án có task) & Type thật, tự điền dòng tuần theo Task & Team, làm tròn `0.5h`, chặn trùng `(Project, Type)`, sửa lỗi cộng thiếu T7/CN ở chế độ `User`, khóa quyền tab `User`, thêm Tooltip phân tích giờ Task theo ngày và hoàn thiện nút `Send`.

### Phase 5: Chuẩn Hóa `User`, `Project`, `Setup`, Đa Ngôn Ngữ (`EN/VI/JA`), Theme & Đồng Bộ `APEX.MobileApp`
- **Bước 5.1:** Hoàn thiện `UserView`/`EditUserModal` (5 trạng thái Presence `Free/Busy/Leave/Offline/Delete`, lọc Aus & Team, upload Avatar, multi-role `APEX_User_Role`, hậu tố domain, bảo vệ xóa Admin), `ProjectView` (ẩn `layout='timesheet'`, lưu `number`, upload cover, sửa Select All & Search thành viên) và `SetupView` (CRUD Role, lưu `APEX_Task_Type`, `Timesheet projects`, áp dụng màu `statusColors` toàn app).
- **Bước 5.2:** Hoàn thiện Export/Import Theme JSON + biến màu Dark Mode toàn diện, từ điển 3 ngôn ngữ (`en`, `vi`, `ja`), sửa `APEX.MobileApp/src/App.tsx` (gọi `initData()`, Dark mode) & `APEX.MobileApp/src/components/layout/Sidebar.tsx`, biên dịch và đồng bộ Capacitor Android/iOS.

---

## 5. Chiến Lược Kiểm Thử & Xác Minh (Testing & Verification Strategy)

1. **Kiểm tra tĩnh & Build:**
   ```powershell
   cd d:\KHANHNGUYEN\Tools\nmkhanh\Rincovitch_Revit\APEX.Electron
   npx tsc --noEmit && npm run build

   cd d:\KHANHNGUYEN\Tools\nmkhanh\Rincovitch_Revit\APEX.MobileApp
   npx tsc --noEmit && npm run build && npx cap sync
   ```
2. **Kiểm thử tương thích chéo với `APEXApp` (Cross-App Compatibility):**
   - Tạo Task, Start -> Hold -> Resume -> Complete bên `APEX.Electron`, mở `APEXApp` kiểm tra đúng mã màu/trạng thái (`0=Complete`, `5=Hold`) và `planned_end` được cộng bù giờ hold.
   - Nhắn tin & gửi ảnh trong Task Chat từ `APEXApp` -> hiển thị tức thì trong `TaskChatDrawer` của `APEX.Electron` và `APEX.MobileApp`.
   - Lưu TimeSheet, tạo đơn Leave nhiều ngày, thêm Task Type và đổi màu Status -> tất cả query trả về HTTP `200/201/204` (0 lỗi `400 Bad Request` trong DevTools Network).

---

## 6. Rủi Ro & Phương Án Dự Phòng (Risks & Rollback Plan)

- **Rủi ro dữ liệu cũ bị ghi sai mã status (`5`/`6`) trong quá trình thử nghiệm trước:** Khi chuẩn hóa về `0..5`, nếu có bản ghi thử nghiệm mang `status = 6`, ánh xạ an toàn `status === 6 ? 5 : status` khi đọc để không gây crash UI.
- **Rủi ro quyền truy cập ổ mạng LAN/NAS (`X:\`) trên Web/Mobile:** Chỉ kích hoạt nút mở thư mục/copy file NAS khi `isElectronEnvironment() && appSettings.nas` khả dụng; trên Web và Mobile ẩn hoặc fallback tải từ Supabase Storage.
- **Phương án Rollback:** Mọi thay đổi chỉ thực hiện bên trong `APEX.Electron` và `APEX.MobileApp` (tuyệt đối không chạm vào `APEXApp`), có thể khôi phục từng module độc lập qua Git nếu phát sinh xung đột.
