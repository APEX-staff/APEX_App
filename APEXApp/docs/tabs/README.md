# APEXApp — Tab threads

Cursor **không có API** tạo 10 Agent chat một lúc (không deeplink `agent?`, không hook spawn chat).

**Cách lười:** đừng mở 10 chat sẵn. Khi làm tab nào, `Ctrl+N` / New Agent, gõ `/apex-…` (command trong `.cursor/commands/`). Không cần dán prompt.

| Tab | Slash |
|-----|--------|
| Dashboard | `/apex-dashboard` |
| Task | `/apex-task` |
| TimeLine | `/apex-timeline` |
| User | `/apex-user` |
| Message | `/apex-message` |
| Project | `/apex-project` |
| Plan | `/apex-plan` |
| Notify | `/apex-notify` |
| Leave | `/apex-leave` |
| TimeSheet | `/apex-timesheet` |
| Settings | `/apex-settings` |

Mỗi tab có file mô tả riêng. Có thể `@` file markdown thay vì slash.

App WPF: `APEXApp/`. Nav: `MainWindow.xaml`. ViewModels gắn trong `APEX_VM.AttachModels`.

| Tab | Doc | Prompt mở thread |
|-----|-----|------------------|
| Dashboard | [01-dashboard.md](01-dashboard.md) | `Làm việc CHỈ tab Dashboard. Đọc APEXApp/docs/tabs/01-dashboard.md. Không sửa Task/User/Project trừ khi filter dùng chung bắt buộc.` |
| Task | [02-task.md](02-task.md) | `Làm việc CHỈ tab Task. Đọc APEXApp/docs/tabs/02-task.md.` |
| TimeLine | [03-timeline.md](03-timeline.md) | `Làm việc CHỈ tab TimeLine. Đọc APEXApp/docs/tabs/03-timeline.md.` |
| User | [04-user.md](04-user.md) | `Làm việc CHỈ tab User. Đọc APEXApp/docs/tabs/04-user.md.` |
| Message | [11-message.md](11-message.md) | `Làm việc CHỈ tab Message. Đọc APEXApp/docs/tabs/11-message.md.` |
| Project | [05-project.md](05-project.md) | `Làm việc CHỈ tab Project. Đọc APEXApp/docs/tabs/05-project.md.` |
| Plan | [06-plan.md](06-plan.md) | `Làm việc CHỈ tab Plan. Đọc APEXApp/docs/tabs/06-plan.md.` |
| Notify | [07-notify.md](07-notify.md) | `Làm việc CHỈ tab Notify. Đọc APEXApp/docs/tabs/07-notify.md.` |
| Leave | [08-leave.md](08-leave.md) | `Làm việc CHỈ tab Leave. Đọc APEXApp/docs/tabs/08-leave.md.` |
| TimeSheet | [09-timesheet.md](09-timesheet.md) | `Làm việc CHỈ tab TimeSheet. Đọc APEXApp/docs/tabs/09-timesheet.md.` |
| Settings | [10-settings.md](10-settings.md) | `Làm việc CHỈ Settings (popup + SettingsView). Đọc APEXApp/docs/tabs/10-settings.md.` |

Rule Cursor (glob): `.cursor/rules/apex-tab-*.mdc` — khi mở file của tab, agent nhận context tab đó.

Không enable RLS. Không DDL Supabase trừ khi user yêu cầu. Không revert width cột/card đã chốt trên Task.
