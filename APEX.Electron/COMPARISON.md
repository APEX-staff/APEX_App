# Báo Cáo Kiểm Tra Toàn Diện & Đối Chiếu Chi Tiết: App Cũ (`APEXApp` WPF) vs App Mới (`APEX.Electron` & `APEX.MobileApp`)

> Tài liệu này được kiểm tra lại **chi tiết từng ViewModel, từng `[RelayCommand]`, từng file `Functions/*.cs` và `Views/*.xaml`** trong `APEXApp` đối chiếu trực tiếp với code hiện tại của `APEX.Electron` & `APEX.MobileApp`.

---

## 1. Bảng Tổng Hợp Mức Độ Chuyển Đổi Theo Phân Hệ

| Phân hệ | App Cũ (`APEXApp`) | App Mới (`APEX.Electron` / `Mobile`) | Mức độ hoàn thiện |
| :--- | :--- | :--- | :---: |
| **1. Dashboard** | `DashboardViewModel.cs`, `F_Dashboard.cs` | `DashboardView.tsx` | **~85%** |
| **2. Task** | `TaskViewModel.cs` (5,000+ dòng) | `TaskView.tsx`, `TaskTable.tsx`, `TaskGrid.tsx`, `TaskMindmap.tsx`, `NewTaskDialog.tsx`, `TaskDetailDrawers.tsx` | **~55%** |
| **3. Plan** | `PlanViewModel.cs` | `PlanView.tsx` | **~70%** |
| **4. TimeLine** | `TimeLineViewModel.cs`, `TimeLineView.xaml` | *(Chưa có)* | **0%** |
| **5. User** | `UserViewModel.cs` | `UserView.tsx`, `UserTable.tsx`, `UserGrid.tsx`, `EditUserModal.tsx` | **~85%** |
| **6. Message** | `MessageViewModel.cs` (1,900+ dòng), `F_Voice.cs` | `MessageView.tsx` | **~40%** |
| **7. Project** | `ProjectViewModel.cs` | `ProjectView.tsx` | **~85%** |
| **8. Notify** | `NotifyViewModel.cs` | `NotifyView.tsx` | **~60%** |
| **9. Leave** | `LeaveViewModel.cs` | `LeaveView.tsx` | **~55%** |
| **10. Setup** | `SetupViewModel.cs`, `.Sheet.cs`, `.Status.cs` | `SetupView.tsx` | **~75%** |
| **11. TimeSheet** | `TimeSheetViewModel.cs` | `TimeSheetView.tsx` | **~75%** |
| **12. System / Utils** | `F_Cache`, `F_Holiday`, `F_Date`, `F_Machine`, `F_Nas`, `F_Lang`, `F_ThemeColors`, `F_TaskSort`, `F_Mail`, `F_TaskBar` | `Sidebar.tsx`, `desktopAlert.ts`, `permissionUtils.ts`, `i18n.ts` | **~40%** |

---

## 2. Danh Sách Chi Tiết Từng Công Năng Còn Thiếu / Khác Nhau

### 2.1 Phân hệ `Task` (`TaskViewModel.cs` — phần lớn nhất của app cũ)
- [ ] **6 loại Reaction trên Task (`ReactLike`, `Love`, `Haha`, `Wow`, `Sad`, `Angry`):** App mới mới chỉ có nút `Like` (`ThumbsUp`), thiếu popup chọn 6 cảm xúc cho Task (`APEX_Task_Reaction`).
- [ ] **6 loại Reaction trên từng tin nhắn Task Chat (`APEX_Task_Chat_Reaction`):** App cũ có `ReactChatLike/Love/Haha/Wow/Sad/Angry`, app mới chưa có.
- [ ] **Sửa Task (`EditTask`) & Nhân bản Task (`DuplicateTask`):** App mới mới có tạo mới (`NewTaskDialog`), chưa mở lại được form để sửa thông tin Task đã tạo hoặc nhân bản Task.
- [ ] **Popup & Cập nhật `Progress` (`OpenProgress`, `SaveProgressPopupAsync`, `SaveProgressAsync`):** Ô tròn Progress trên `TaskTable`/`TaskGrid` ở app mới chỉ hiển thị, chưa bấm vào để cập nhật % tiến độ được.
- [ ] **Popup & Cập nhật `Performance` (`OpenPerformance`, `SavePerformanceAsync`):** Ô tròn Performance chưa bấm để chỉnh sửa/đánh giá được.
- [ ] **Modal `Share Task` (`OpenShareAsync`, `SaveShareAsync`):** Chưa có nút mở modal chọn danh sách nhân sự chia sẻ task (`APEX_Task_Share` + `is_read_only`).
- [ ] **3 nút mở thư mục NAS (`OpenNasMarkupFolderAsync`, `OpenNasDrawingFolderAsync`, `OpenNasFolderAsync`):** App cũ cho mở thẳng thư mục Markup, Drawing và Folder dự án trên ổ NAS; app mới chưa gắn nút gọi `window.electronAPI.openPath()`.
- [ ] **Kéo-thả & Dán (`Ctrl+V`) file vào Form và Task Chat (`DropFormFiles`, `QueueFiles`, `DropChatFilesAsync`, `PasteChatAsync`):** App mới chưa hỗ trợ kéo thả file vào form `NewTaskDialog` khi tạo task và chưa hỗ trợ dán ảnh chụp màn hình (`Ctrl+V`) trực tiếp vào `TaskChatDrawer`.
- [ ] **Image Viewer Lightbox (`OpenChatMedia`, `CloseImageViewer`, `PrevImage`, `NextImage`):** Xem ảnh phóng to kèm nút chuyển Trước/Sau trong Task Chat chưa có.
- [ ] **Gửi & Duyệt Borrow Person (`APEX_Task_Borrow`):** `NewTaskDialog` mới có ô nhập lý do `borrowReason` trên UI, chưa gọi `taskService.insertTaskBorrow()` khi bấm Save.
- [ ] **Tính giờ Hold thực tế (`APEX_Task_Hold`) & Nhập OT (`hours_ot`, `ot_note`):** Chưa trừ tổng thời gian Hold vào `hours_complete` và chưa có giao diện nhập giờ tăng ca / ghi chú OT.
- [ ] **Sub-task (`parent_id`) & Mindmap tương tác:** `TaskMindmap` mới chỉ vẽ cây đọc (read-only), chưa có thao tác thêm sub-task, đổi trạng thái hay thao tác trực tiếp trên node.
- [ ] **Sắp xếp chuẩn `F_TaskSort.cs` & Đếm badge Task chưa đọc từ `APEX_Task_Read`:** App cũ sắp xếp theo rule `F_TaskSort` và đếm badge theo `APEX_Task_Read`, app mới đang đếm số task chưa hoàn thành.

---

### 2.2 Phân hệ `Message` (`MessageViewModel.cs`)
- [ ] **Reply tin nhắn, Quote & Nhảy tới tin nhắn gốc (`Reply`, `ClearReply`, `JumpToReply`, `JumpToLine`):** Chưa có nút Reply từng dòng và click vào trích dẫn để cuộn tới tin nhắn gốc.
- [ ] **Gắn thẻ `@mention` (`PickTag`):** Chưa có gợi ý danh sách thành viên khi gõ `@` trong nhóm chat.
- [ ] **Sửa tin nhắn, Xóa tin nhắn & Ghim tin nhắn trong phòng (`StartEdit`, `SaveEditAsync`, `DeleteLine`, `ConfirmDeleteAsync`, `TogglePinMessageAsync`):** Chưa có menu thao tác trên từng tin nhắn.
- [ ] **Chuyển tiếp tin nhắn & file (`OpenForward`, `OpenForwardFile`, `ConfirmForwardAsync`):** Chưa chuyển tiếp được tin nhắn/file sang user hoặc nhóm khác.
- [ ] **Kéo-thả & Dán ảnh `Ctrl+V` (`DropFilesAsync`, `PasteAsync`):** Chưa hỗ trợ dán ảnh trực tiếp từ clipboard vào ô nhập tin nhắn.
- [ ] **Ghi âm Voice (`VoiceAsync` / `F_Voice.cs`) & Gọi Audio/Video (`CallAsync`, `JoinCall`, `DismissCall`, `HangupCall`):** Các nút `Mic`, `Phone`, `Video` mới là icon tĩnh, chưa có ghi âm `MediaRecorder` và luồng Incoming/Outgoing Call.
- [ ] **Quản lý Group nâng cao (`OpenEditGroupAsync`, `StartRename`, `CommitRenameAsync`, `OpenAddMemberAsync`, `ChangeGroupIconAsync`, `TogglePinAsync`):** Chưa có UI đổi tên nhóm, đổi ảnh đại diện nhóm, thêm/xóa thành viên sau khi tạo, và ghim hội thoại lên đầu danh sách.
- [ ] **Tìm kiếm trong hội thoại (`ToggleChatSearch`) & Lọc tab Media (`Videos`, `Files`, `Audio`, `Links`, `Voice`):** Nút `Search` trong header chat chưa mở thanh tìm nội dung tin nhắn; click vào `Videos/Files/Audio/Links/Voice` ở cột Info chưa mở danh sách chi tiết; chưa có Lightbox xem ảnh (`PrevImage`/`NextImage`).
- [ ] **Task Threads trong MessageView (`OpenTaskMembersAsync`, `AttachTaskAsync`, `PasteTaskAsync`, `SendTaskAsync`):** App cũ cho xem/chat các luồng Task ngay trong tab Message.

---

### 2.3 Phân hệ `Leave` (`LeaveViewModel.cs`)
- [ ] **Sửa đơn, Rút đơn & Xóa đơn (`OpenEdit`, `WithdrawAsync`, `DeleteAsync`):** App mới mới chỉ tạo đơn mới (`Pending`), chưa sửa lại đơn nháp, chưa rút đơn đã gửi và chưa xóa đơn.
- [ ] **Lưu nháp (`SaveAsync`) vs Gửi đơn (`SendFormAsync`, `SendSelectedAsync`):** Nút `Save` trong modal New Leave chưa lưu nháp không gửi.
- [ ] **Popup nhập lý do Từ chối (`OpenReject`, `ConfirmRejectAsync`):** Khi bấm `Reject` ở `To review`, app mới chưa mở popup nhập lý do `reply`.
- [ ] **Thêm/Xóa nhiều khoảng thời gian nghỉ (`AddSpan`, `RemoveSpan`) & Chuyển tháng trên lịch (`ShiftMonth`, `PickDay`):** Lịch modal đang cố định tháng `11/2026` và chỉ chọn 1 ngày thay vì cho chuyển tháng (`<` / `>`) và click chọn nhiều ngày tạo nhiều `APEX_Leave_Span`.
- [ ] **Lưu danh sách `CC` (`cc_id`):** Checkbox `CC` trong modal mới chỉ hiển thị 4 user đầu, chưa lưu vào database.
- [ ] **Drawer `Leave left` (`OpenBalance`):** Đang hiển thị số phép tĩnh (`11` hoặc `15`) và ô Search trong drawer chưa lọc theo tên nhân viên.

---

### 2.4 Phân hệ `Notify` (`NotifyViewModel.cs`)
- [ ] **Click thông báo nhảy thẳng đến đối tượng (`OpenAsync`):** Bấm vào thông báo mới đánh dấu đã đọc (`is_read = true`), chưa chuyển tab và mở đúng Task / Phòng Chat / Đơn Leave tương ứng.
- [ ] **Duyệt / Từ chối mượn nhân sự ngay từ Notify (`ApproveBorrowAsync`, `RejectBorrowAsync`, `CloseBorrowReview`):** App cũ có modal duyệt `APEX_Task_Borrow` ngay khi nhận thông báo mượn người.
- [ ] **Banner thông báo nổi trong app (`DismissBanner`):** Chưa có thanh banner nổi phía trên khi có thông báo khẩn cấp.

---

### 2.5 Phân hệ `TimeLine` (`TimeLineViewModel.cs`, `TimeLineView.xaml`)
- [ ] **Toàn bộ phân hệ TimeLine:** App cũ có `TimeLineView` hiển thị lịch trình / Gantt theo thời gian; app mới chưa có màn hình này.

---

### 2.6 Phân hệ `Setup`, `Project`, `User`, `TimeSheet`, `Plan` & `Dashboard`
- [ ] **`Setup > Role`:** Chưa có nút **Add Role** và **Delete Role** (`AddRoleAsync`, `DeleteRoleAsync`) và nhóm quyền `SelectGrant`.
- [ ] **`Setup > Team`:** Task types đang lưu dưới dạng JSON trên `APEX_Team`, chưa đồng bộ 2 chiều vào bảng `APEX_Task_Type`.
- [ ] **`Setup > TimeSheet`:** Mục `Timesheet projects` (`AddSheetProject`, `DeleteSheetProject`) mới lưu state tạm, chưa lưu xuống DB.
- [ ] **`Setup > Status`:** Bảng `TaskTable`/`TaskGrid`/`UserTable` chưa đọc bảng màu động từ `useAppStore().statusColors` để áp dụng ngay sau khi lưu ở Setup.
- [ ] **`Project`:** Chưa có chọn/upload ảnh đại diện Project (`PickAvatarAsync` lên bucket `apex-project`).
- [ ] **`User`:** `EditUserModal` chưa hỗ trợ gán nhiều Role (`APEX_User_Role`) mà đang chọn 1 chuỗi `User/Manager/Admin`.
- [ ] **`TimeSheet`:** Chưa có tính năng liên kết/gợi ý giờ từ Task (`GetTaskLinksAsync`); nút `Send` chưa bắn `APEX_Notify` cho quản lý hoặc gửi email qua Edge Function.
- [ ] **`Plan`:** Đã lọc `Shared`/`Of me`, `Status`, `Project`, `Search`, nhưng chưa lọc theo `Today`, `Week`, `Month`, `Year`.
- [ ] **`Dashboard`:** Chưa tính công thức `Performance` & `P(CLOSE)` theo ngày lễ (`F_Holiday.cs`) và giờ làm việc thực tế trừ giờ nghỉ trưa (`F_Date.cs`).

---

### 2.7 Hệ Thống, Tiện Ích Nền & Giao Diện (`Functions/*.cs`, `SettingsViewModel.cs`)
- [ ] **Export / Import Theme JSON (`ExportTheme`, `ImportTheme` / `F_ThemeColors.cs`):** Hai nút trong popup Avatar ở `Sidebar.tsx` chưa gắn sự kiện xuất/nhập file JSON.
- [ ] **Dark Mode toàn diện:** Các view nội dung vẫn dùng nhiều class `bg-white`, `bg-[#F3F3F3]`, `text-black` cố định nên khi bật `Dark` ở Sidebar mới đổi màu nền khung ngoài.
- [ ] **Đa ngôn ngữ toàn app (`F_Lang.cs`):** `i18n.ts` mới dịch các mục ở `Sidebar`, chưa dịch nhãn/nút bên trong 10 phân hệ.
- [ ] **Nhận diện máy & Bảo mật đăng nhập (`F_Machine.cs`):** Chưa có màn hình Login / xác thực tài khoản; hiện đang cho chọn tự do user trong popup Settings.
- [ ] **Cache Offline (`F_Cache.cs`):** Chưa lưu cache cục bộ (`localStorage` / `IndexedDB`) để mở app tức thì khi mất mạng hoặc mạng chậm.
- [ ] **Tính giờ làm việc chuẩn (`F_Date.cs`, `F_Holiday.cs`):** App cũ tính giờ kế hoạch/thực tế tự động bỏ qua giờ nghỉ trưa, cuối tuần và ngày lễ Việt Nam; app mới chưa chuyển bộ hàm tính ngày giờ này.
- [ ] **Tích hợp Desktop Taskbar (`F_TaskBar.cs`):** Chưa hiển thị thanh tiến trình (progress bar) trên icon Taskbar Windows khi đang chạy task.
