# Tab Notify

In-app list for the current user. Rows come from `APEX_Notify` (Supabase trigger, not client insert). Click jumps to Message room or Task.

## File
- `APEXApp/Views/NotifyView.xaml`
- `APEXApp/ViewModels/NotifyViewModel.cs`
- `APEXApp/Models/APEX_M_Notify.cs`
- `APEXApp/SupabaseData/APEX_Notify.md`

## Kind
`message`, `task_assign`, `task_complete`, `task_check`, `task_recheck`, `task_start`, `task_chat`, `task_file`
