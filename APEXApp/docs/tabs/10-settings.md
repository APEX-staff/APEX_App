# Settings (popup + SettingsView)

## Mục đích
Theme Light/Dark/custom, account switch, role/permission, avatar, export/import theme JSON (`%AppData%/APEXApp`).

## Trạng thái
**Popup** trên nav dưới (`NavSettings` + `PopupSettings`) là UI thật. `SettingsView.xaml` gần như stub (chỉ combo Theme) — **không** gắn nav full page.

## File
| Vai trò | Path |
|---------|------|
| Popup UI | `MainWindow.xaml` (khối Settings) |
| Stub page | `APEXApp/Views/SettingsView.xaml` |
| VM | `APEXApp/ViewModels/SettingsViewModel.cs` |
| Model | `APEXApp/Models/APEX_M_Settings.cs` |
| Theme store | `APEXApp/Functions/F_ThemeColors.cs` |
| Themes XAML | `UITheme/LightTheme.xaml`, `DarkTheme.xaml` |

## Hành vi
- Avatar: `PickAvatarCommand`.
- Theme: `SelectedTheme` → `F_ThemeColors.Apply`. ColorKeys gồm ThemeAction, status, chat, overlay. **Không** đưa Red vào ColorKeys (custom import không đè Red).
- Account + Role combos.
- Export/Import theme JSON.
- `StaysOpen=True` + `DismissOnClickAway` trên popup.

## Constraint
Không invert ThemeAction light/dark nhầm. HighlightText DataGrid dùng `BaseForegroundColor` (dashboard không đụng). Settings thread không đổi `BDCorner` / font Task.

## Việc mở
Gộp SettingsView vào popup hoặc page đầy đủ; color picker; last-theme.
