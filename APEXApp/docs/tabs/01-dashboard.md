# Tab Dashboard

## Mục đích
Bảng tổng hợp **cùng tập task đã filter** với tab Task. KPI, pie status, cột project/performance/hours, types, week load, activity, honor top 10.

## Trạng thái
Đang dùng. UI iOS-lite trong `UITheme/Dashboard/` (bo 4px, không đổi `BDCorner` toàn app).

## File chính
| Vai trò | Path |
|---------|------|
| View | `APEXApp/Views/DashboardView.xaml` |
| VM | `APEXApp/ViewModels/DashboardViewModel.cs` |
| Model | `APEXApp/Models/APEX_M_Dashboard.cs` |
| Aggregate | `APEXApp/Functions/F_Dashboard.cs` |
| Filter chung | `APEXApp/Views/TaskFilterBar.xaml` (`ShowTools=False`, `DataContext={Binding Tasks}`) |
| Style | `APEXApp/UITheme/Dashboard/*` (Colors, Type, Surface, Kpi, Chart, Rank, Converters, DashGrow) |

## Data
- Nguồn: `TaskViewModel.FilteredTasks()` + `TaskViewModel.Model` (cùng filter table).
- `DashboardViewModel.Bind(TaskViewModel, APEX_M_Dashboard)` trong `APEX_VM`.
- `TaskViewModel.FilterChanged` → `Rebuild`.
- Lọc trên Dashboard **đồng bộ** Task vì bind cùng `APEX_M_Task`.

## UI
- Header: title, sample count, clock, P(close).
- 10 KPI (5 cột × 2 hàng), ring nhỏ.
- Hàng 1: Status pie + legend · Types (folder bars) · Week columns Mon–Sun.
- Hàng 2: Project columns · Performance bands · Hours Plan/Work/OT.
- Hàng 3: Activity feed (8 task) · Top 10 + podium nhỏ (bạc–vàng–đồng).
- Chart animate `DashGrow` (cột height, pie EndAngle).

## Ranking
Score assignee trong filter: performance 50% + complete rate 30% + avg progress 20%. Top 10.

## Constraint
- Chỉ sửa style Dashboard folder, **không** đổi font/corner control Task/User/Project.
- `DashCorner` = 4. `BDCorner` global = 4.
- Font dashboard: `DashSizeS/M/L` (12/14/17), không `FontSizeSmall` global.

## Việc mở
Làm dày/iOS hơn, chart, copy, empty state, không đụng filter Task trừ bug bind.
