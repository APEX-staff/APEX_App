# Tab User

## Mục đích
CRUD user, role, search, table/grid, soft-delete / purge theo permission.

## Trạng thái
Đang dùng.

## File
| Vai trò | Path |
|---------|------|
| View | `APEXApp/Views/UserView.xaml` |
| VM | `APEXApp/ViewModels/UserViewModel.cs` |
| Model | `APEXApp/Models/APEX_M_User.cs`, `APEX_M_UserItem.cs` |
| Dialog | `Dialog.xaml` templates `DialogUserForm`, delete user |
| Card | `UserCard`, `UserCardDialog`, `UserCardAvatar` |
| API | `F_Supabase.GetUsersAsync`, roles, user_roles |

## UI
- Refresh, Search, Add User (`CanWrite`), Table/Grid toggle.
- DataGrid + card grid (`IsGridView`).
- Form: Name, Email, Team, Position, Permission combo.
- Delete/restore theo `layout` + `F_Permission` / `CanPurge`.

## Load
`LoadCommand` on Loaded. Skip reload nếu đã có users (trừ Refresh). Live tick trong `APEX_VM` gọi load user khi không busy.

## Constraint
Admin/App admin rules trong `F_Permission`. Không xóa admin app tùy tiện. Team filter non-admin.

## Việc mở
Form, role UX, grid card, không sửa Task workflow.
