# Tab TimeLine

## Mục đích
(Dự kiến) timeline / Gantt / lịch công việc theo thời gian, liên quan task.

## Trạng thái
**Stub.** View rỗng `<Grid/>`. ViewModel gần như placeholder.

## File
- `APEXApp/Views/TimeLineView.xaml` (+ `.xaml.cs`)
- `APEXApp/ViewModels/TimeLineViewModel.cs`
- `APEXApp/Models/APEX_M_TimeLine.cs` (nếu có)
- Nav: `NavTimeLine` trong `MainWindow.xaml`, icon `ChartTimeline`

## Data đề xuất
Dùng `APEX_M_Task.Tasks` hoặc filter chung với Task (cùng `ParentId`, `PlannedStart`/`PlannedEnd`). Chưa bind.

## Việc mở
Thiết kế UI, nguồn data, zoom ngày/tuần/tháng, overlap. Không implement Task CRUD ở thread này trừ API đọc cần cho timeline.
