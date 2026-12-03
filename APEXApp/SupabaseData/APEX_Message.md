# APEX_Message — chat giữa user

Bảng `APEX_Message_*` + bucket Storage `apex-message` (public URL). Không bật RLS trên bảng public (cùng kiểu `APEX_User` / `APEX_Task`).

## Bảng

- `APEX_Message_Room` — direct | group, `last_preview`, `last_at`
- `APEX_Message_Member` — `pinned`, `last_read_at`, `is_admin`
- `APEX_Message_Direct` — cặp `user_lo < user_hi` unique
- `APEX_Message_Line` — `kind`: text, image, video, audio, file, voice, link, call
- `APEX_Message_File` — `public_url`, `storage_path`, `file_kind`

## Storage

Buckets public, tách theo nhóm file (không nhồi data URI vào Postgres):

| Bucket | Path | Dùng cho |
|---|---|---|
| `apex-user` | `{userId}/avatar.png` | avatar user |
| `apex-project` | `{projectId}/cover.png` | ảnh project |
| `apex-task-chat` | `{taskId}/{guid}{ext}` | file chat task |
| `apex-task-file` | `{taskId}/{guid}{ext}` | file đính kèm task |
| `apex-message` | `{roomId}/{lineId}{ext}` | file Message |

Cột `image` / `storage_key` / `public_url` chỉ giữ URL. Load list kế thừa; realtime chỉ patch URL khi row đổi.

## Realtime

Publication: Room, Line, File, Member.
