# APEX_Notify

Inbox per user. Triggers write rows; app only reads / marks read. RLS off (same as other APEX_*).

## Columns
`send_to_id`, `create_by_id`, `kind`, `title`, `body`, `is_read`, `task_id`, `room_id`, `line_id`

## Triggers
- `APEX_Message_Line` insert → other room members (`kind=message`)
- `APEX_Task` insert/reassign/status → assignee or assigner
- `APEX_Task_Chat` / `APEX_Task_File` insert → assignee + assigner (not sender)
