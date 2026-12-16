# Phương án triển khai APEX Desktop & Quick Review toàn công ty qua NAS (Phương án A)

> Trạng thái: **Đã lưu phương án — Chưa triển khai**

## 1. Mục tiêu
- Cài đặt hàng loạt lên toàn bộ máy công ty thông qua ổ NAS dùng chung (không cần quyền Admin trên từng máy).
- Tự động khởi động **APEX Quick Review (`300 × 800`)** ngay khi mở máy.
- Khi có bản cập nhật mới trên NAS, các máy tự đóng bản cũ, đồng bộ bản mới và mở lại ngay lập tức.

---

## 2. Cấu trúc thư mục trên ổ NAS dùng chung
Ví dụ đặt tại `\\NAS\APEX_App\Desktop\`:
```text
\\NAS\APEX_App\Desktop\
├── win-unpacked\              # Thư mục build từ `electron-builder --win dir`
│   ├── APEX.exe
│   ├── resources\
│   └── ...
├── version.txt                # Số phiên bản hiện tại (vd: 1.0.1)
└── Install_APEX_Startup.bat   # Script cài đặt 1 lần trên máy nhân viên
```

---

## 3. Cơ chế hoạt động trên máy nhân viên

### A. Cài đặt lần đầu (`Install_APEX_Startup.bat`)
Nhân viên chạy 1 lần (hoặc IT đẩy qua GPO/Login Script):
1. Tạo thư mục local `%LOCALAPPDATA%\APEX_App\` (không cần quyền Administrator).
2. Chạy `robocopy "\\NAS\APEX_App\Desktop\win-unpacked" "%LOCALAPPDATA%\APEX_App" /MIR /MT:8 /NFL /NDL /NJH /NJS`.
3. Copy `version.txt` từ NAS vào `%LOCALAPPDATA%\APEX_App\version.txt`.
4. Tạo shortcut trong thư mục Startup của Windows (`%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\APEX Quick Review.lnk`) trỏ vào `%LOCALAPPDATA%\APEX_App\APEX.exe` với tham số `--quick-review` (hoặc chạy qua `Launch_And_Sync.vbs` để kiểm tra bản mới trước khi mở).

### B. Tự động kiểm tra & cập nhật khi mở máy
Shortcut Startup chạy launcher kiểm tra nhanh:
- So sánh `%LOCALAPPDATA%\APEX_App\version.txt` với `\\NAS\APEX_App\Desktop\version.txt`.
- Nếu giống nhau → mở `%LOCALAPPDATA%\APEX_App\APEX.exe --quick-review` ngay lập tức.
- Nếu khác nhau → chạy `robocopy /MIR` đồng bộ các file thay đổi từ NAS về `%LOCALAPPDATA%\APEX_App\`, cập nhật `version.txt` local rồi mở app.

### C. Tự đóng & mở lại ngay khi đang chạy mà có bản mới
Trong `APEX.Electron/electron/main.ts` (khi chạy bản đóng gói):
1. Định kỳ mỗi `60–120 giây` (hoặc nhận tín hiệu broadcast realtime `app_update` từ Supabase) đọc `\\NAS\APEX_App\Desktop\version.txt`.
2. Nếu `nasVersion !== localVersion`:
   - Tạo script tạm (`.cmd`/`.vbs`) chạy nền: chờ `APEX.exe` thoát → `robocopy /MIR` từ NAS về `%LOCALAPPDATA%\APEX_App\` → ghi `version.txt` mới → khởi chạy lại `APEX.exe --quick-review`.
   - Gọi `app.exit(0)` để đóng app ngay lập tức cho script đồng bộ và mở lại bản mới.

---

## 4. Quy trình phát hành bản mới (trên máy Dev)
1. Chạy `npm run build` và `npx electron-builder --win dir` trong `APEX.Electron`.
2. Copy `dist-electron` / `release\win-unpacked` lên `\\NAS\APEX_App\Desktop\win-unpacked`.
3. Tăng số phiên bản trong `\\NAS\APEX_App\Desktop\version.txt`.
4. Toàn bộ máy đang bật tự động đóng, sync qua NAS và mở lại bản mới.
