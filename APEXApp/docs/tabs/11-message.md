# Tab Message

## Mục đích
Chat thật giữa user APEX (cùng list tab User). File lên Storage; ảnh preview in-app; file khác mở trình duyệt.

## Trạng thái
Supabase live. Chọn account ở Settings = identity gửi tin. Máy khác: cùng app, user khác.

## File
| Vai trò | Path |
|---------|------|
| View | `Views/MessageView.xaml` |
| VM | `ViewModels/MessageViewModel.cs` |
| API | `Supabase/Functions/F_Supabase.Message.cs` |
| Schema | `SupabaseData/APEX_Message.md` |
| Theme | `UITheme/Message/` |

## Nút
Search list · **New group** / **Edit group** (đổi tên, thêm/xóa member, admin) · pin · search in chat · **Call trong app** (WebView2 Jitsi, nút trên header) · Hang up · Join/Decline · Forward trên từng tin · attach · send · mic · drag/drop · Ctrl+V.

Identity: email Outlook/UPN máy → user APEX. Combo User/Permission chỉ hiện với **AdminApp**.

Tin mới đi websocket (không poll 4s). Chỉ apply phòng mình đang member. Không Clear list khi live.

## Constraint
Không RLS public. `MsgCorner` 4. Không đụng Task chat dialog.
