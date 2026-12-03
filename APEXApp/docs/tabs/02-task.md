# Tab Task

## Mục đích
Quản lý task: list/grid, filter, workflow status, chat, file, progress, performance, duplicate/edit/delete. Cây giao `ParentId` (GIAO1→GIAON).

## Trạng thái
Tab chính, đang production.

## File chính
| Vai trò | Path |
|---------|------|
| View | `APEXApp/Views/TaskView.xaml` |
| Filter bar | `APEXApp/Views/TaskFilterBar.xaml` (`ShowTools` mặc định true) |
| VM | `APEXApp/ViewModels/TaskViewModel.cs` |
| Models | `APEXApp/Models/APEX_M_Task.cs`, `APEX_M_TaskItem.cs`, `APEX_M_TaskDialog.cs`, `APEX_M_TaskStatus.cs` |
| Calendar/hours | `APEXApp/Functions/F_TaskCalendar.cs`, `F_Date.cs`, `F_Permission.cs` |
| Dialogs | `APEXApp/UITheme/Control/Dialog.xaml` (form, chat, files, comment, delete) |
| Cards | `APEXApp/UITheme/Control/Card.xaml` (`TaskCard`, `TaskCardLarge`, `TaskRowActions`) |
| API | `APEXApp/Supabase/Functions/F_Supabase.cs`, live `F_Live` |

## Filter (chung Dashboard)
Search, Project combo, Status checkbox multi, AssignedToMe/ByMe, Today, Week, Month, Year, Refresh. New Task + Table/Grid chỉ trên Task.

`FilteredTasks()` + `FilterChanged` sau `RefreshVisibleTasks` / merge load.

Live: websocket từng dòng (task của mình / đã load). Đổi tháng chỉ fetch khoảng chưa có. Không reload full mỗi ping.

## Status
0 Complete · 1 New · 2 Start · 3 Check · 4 Recheck · 5 Hold.

Nút Start/Check/Recheck/Like/Chat **vẫn hiện** khi complete (disabled). Complete/Hold ẩn khi đã xong. Chat `OpenChat` return nếu status 0.

## Cascade cây ParentId
- **Delete**: `ChildrenOf` BFS, `layout=delete` cả nhánh (trong `Model.Tasks` đã load).
- **Complete**: comment trên root → complete mọi con chưa xóa/chưa complete (hours theo từng node, cùng review comment). Không cần `EnableComplete` trên con.

## UI đã chốt (đừng revert width)
Cột/card width hiện tại. Name table: Key trên, Name dưới, ellipsis. Grid: checkbox Only Check cùng hàng Key, sau Key.

## Dialog
Form task ~648 (300+300). Chat/files side 400. File new-task popup 300 × min 200, Add dưới phải. Popup progress/performance/files: `StaysOpen=False` local.

## Constraint
Không enable RLS. Không DDL trừ khi hỏi. Reaction chat: client `APEX_Task_Chat_Reaction` — SQL file user tự chạy nếu chưa có table.

## Việc mở
Workflow, overlap hold, live, filter date, grid/table polish — không đụng Dashboard style folder trừ `TaskFilterBar` dùng chung.
