# APEX Mobile Application (Android & iOS)

> Bản build Mobile chính thức cho hệ thống APEX Collaboration & Task Management, được xây dựng trên nền tảng **React 18 + TypeScript + Vite + Tailwind CSS + Capacitor Native**, kế thừa 100% giao diện, visual style chuẩn WPF và toàn bộ business logic cùng dữ liệu Realtime Supabase.

---

## 📱 Đặc điểm & Kiến trúc Mobile

### 1. Safe Area Insets & Màn hình hiển thị
- Tích hợp `viewport-fit=cover` và các biến CSS `env(safe-area-inset-top)`, `env(safe-area-inset-bottom)`, `env(safe-area-inset-left)`, `env(safe-area-inset-right)`.
- Tránh notch tai thỏ, Dynamic Island trên iPhone và camera đục lỗ trên các dòng Android hiện đại.

### 2. Responsive Navigation linh hoạt
- **Màn hình lớn / Tablet (>= 768px):** Giữ nguyên chuẩn 1:1 WPF 70px sidebar truyền thống với đầy đủ các stackpanel top/middle/bottom và avatar switcher.
- **Màn hình điện thoại (< 768px):**
  - **Top App Bar:** Tích hợp logo APEX, tên phân hệ hiện tại, Realtime connection status, chuông thông báo và avatar người dùng.
  - **Bottom Navigation Bar:** Truy cập nhanh 1-chạm vào các tab cốt lõi (`Dashboard`, `Task` kèm badge số lượng, `Plan`, `Message`, và nút `More`).
  - **Collapsible Mobile Drawer:** Trượt mượt mà từ cạnh trái, hiển thị đầy đủ 10 phân hệ: `Dashboard`, `Task`, `Plan`, `User`, `Message`, `Project`, `Notify`, `Leave`, `Setup`, `TimeSheet`.
  - **User Profile & Settings Sheet:** Tinh chỉnh Theme (Light/Dark), đổi User, Permission (AdminApp, UserApp, ManagerApp), Language (English/Tiếng Việt), Export/Import theme.

### 3. Tích hợp Supabase Realtime & Dual-Account
- **Primary Endpoint:** `https://cvecpplwoduujrvoduku.supabase.co`
- **Secondary Endpoint:** `https://enmhmvlngohnyjyqcuvn.supabase.co`
- Hỗ trợ chuyển đổi endpoint động trong thời gian thực qua proxy wrapper `getSupabase()`, lắng nghe realtime websocket channel cho thông báo và cập nhật tác vụ tức thì.

### 4. Capacitor Native Capabilities
- `@capacitor/core`: Xử lý nền tảng native (`Capacitor.isNativePlatform()`).
- `@capacitor/status-bar`: Đồng bộ màu status bar theo theme (#1E40AF trên Android).
- `@capacitor/splash-screen`: Khởi động splash screen và đóng mượt mà sau khi React render xong.
- `@capacitor/local-notifications`: Bắn thông báo đẩy cục bộ trên thiết bị khi có task mới hoặc realtime notification.
- `@capacitor/app`: Bắt sự kiện phím Back phần cứng trên Android để điều hướng thông minh hoặc xác nhận thoát ứng dụng.

---

## 🛠 Hướng dẫn phát triển & Build

### 1. Khởi động môi trường Dev
```bash
npm run dev
# Hoặc chạy file Run-Mobile-Dev.bat
```

### 2. Build Web Bundle & Sync sang Native (Android / iOS)
```bash
npm run build:mobile
# Hoặc chạy Sync-Mobile.bat
```

### 3. Mở và biên dịch trên Android Studio
```bash
npx cap open android
```
- Mở project tại thư mục `android/`.
- Nhấn **Run** hoặc **Build APK / App Bundle** (`Build > Build Bundle(s) / APK(s) > Build APK(s)`).

### 4. Mở và biên dịch trên Xcode (macOS cho iOS)
```bash
npx cap open ios
```
- Mở workspace tại `ios/App/App.xcworkspace`.
- Chọn Simulator hoặc thiết bị thật và nhấn **Product > Build** / **Run**.

---

## 📦 Cấu trúc thư mục

```
APEX.MobileApp/
├── android/                   # Native Android Project (Gradle, AndroidManifest, Java, Assets)
│   ├── app/
│   │   ├── src/main/
│   │   │   ├── AndroidManifest.xml
│   │   │   ├── java/com/rincovitch/apex/MainActivity.java
│   │   │   └── assets/public/
├── ios/                       # Native iOS Project (Xcode workspace, Podfile, App)
│   ├── App/
│   │   ├── App.xcodeproj
│   │   ├── App.xcworkspace
│   │   └── Podfile
├── src/
│   ├── components/            # 100% kế thừa giao diện từ APEX.Electron
│   │   ├── layout/Sidebar.tsx # Responsive Mobile Drawer + Bottom Bar + 70px WPF Sidebar
│   │   ├── dashboard/
│   │   ├── tasks/
│   │   ├── plan/
│   │   ├── users/
│   │   ├── messages/
│   │   ├── projects/
│   │   ├── notifications/
│   │   ├── leave/
│   │   ├── setup/
│   │   └── timesheet/
│   ├── services/              # Supabase dual-account, realtime & Capacitor local notifications
│   ├── store/                 # Zustand store quản lý state
│   ├── types/                 # TypeScript typings
│   ├── App.tsx                # Tích hợp Capacitor lifecycle & dynamic views
│   └── index.css              # Safe-area utilities & theme styling
├── capacitor.config.ts        # Cấu hình Capacitor (appId: com.rincovitch.apex, appName: APEX)
├── vite.config.ts             # Cấu hình Vite cho mobile bundle
├── package.json
└── README.md
```
