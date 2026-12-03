# Tab TimeSheet

## Mục đích
(Dự kiến) chấm công / hours sheet theo user và ngày.

## Trạng thái
**Stub.** `TimeSheetView.xaml` = Grid rỗng. Nav icon `ClockOutline`.

## File
- `APEXApp/Views/TimeSheetView.xaml`
- `APEXApp/ViewModels/TimeSheetViewModel.cs`
- `APEXApp/Models/APEX_M_TimeSheet.cs`

## Data đề xuất
`HoursComplete`, `HoursOt`, `HoursPlanned` trên task; hoặc bảng timesheet riêng.

## Việc mở
Grid tuần, export. Không sửa Dashboard hours chart trừ cùng formula `F_Date`.
