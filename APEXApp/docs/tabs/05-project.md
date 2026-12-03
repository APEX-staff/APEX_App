# Tab Project

## Mục đích
CRUD project (key, name, revit, avatar), search, table/grid, soft-delete.

## Trạng thái
Đang dùng.

## File
| Vai trò | Path |
|---------|------|
| View | `APEXApp/Views/ProjectView.xaml` |
| VM | `APEXApp/ViewModels/ProjectViewModel.cs` |
| Model | `APEXApp/Models/APEX_M_Project.cs`, `APEX_M_ProjectItem.cs` |
| Card | `ProjectCard`, dialog project |
| API | `F_Supabase.GetProjectsAsync` / patch |

## UI
Refresh, Search, Add Project (`CanWrite`), Table/Grid. Group DataGrid. Form/delete dialogs.

## Liên kết Task
`TaskViewModel` load projects vào `Model.Projects` cho filter/new task. Sửa project list có thể ảnh hưởng combo Task — giữ `Key` ổn định.

## Constraint
Không xóa cứng nếu task còn phụ thuộc (kiểm tra hiện tại trong VM nếu có). Width card/cột đã set thì giữ.

## Việc mở
Form project, image, grouping. Không đụng Dashboard KPI.
