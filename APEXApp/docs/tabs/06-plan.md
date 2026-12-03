# Tab Plan

## Mục đích
(Dự kiến) kế hoạch / calendar month cho resource hoặc task plan.

## Trạng thái
**Stub.** `PlanView.xaml` = Grid rỗng.

## File
- `APEXApp/Views/PlanView.xaml`
- `APEXApp/ViewModels/PlanViewModel.cs`
- `APEXApp/Models/APEX_M_Plan.cs`
- Nav `NavPlan`, icon `CalendarMonth`

## Data đề xuất
Task `PlannedStart`/`PlannedEnd`, user leave, timesheet. Chưa bind.

## Việc mở
Spec UI tháng, drag plan, conflict. Thread riêng, không implement Task complete cascade ở đây.
