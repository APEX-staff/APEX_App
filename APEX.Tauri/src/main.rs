#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::Deserialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, Manager, PhysicalPosition, UserAttentionType, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

const IPC_SHIM_JS: &str = include_str!("ipc_shim.js");
static RELAUNCH_SCHEDULED: AtomicBool = AtomicBool::new(false);
static LAST_BADGE_COUNT: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);

fn log_debug(msg: &str) {
    if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
        let dir = PathBuf::from(local_app).join("APEX_Tauri");
        let _ = fs::create_dir_all(&dir);
        let log_file = dir.join("debug.log");
        let ts = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        if let Ok(mut f) = fs::OpenOptions::new().create(true).append(true).open(log_file) {
            use std::io::Write;
            let _ = writeln!(f, "[{}] {}", ts, msg);
        }
    }
}

fn load_app_icon() -> Option<tauri::image::Image<'static>> {
    tauri::image::Image::from_bytes(include_bytes!("../icons/icon.png")).ok()
}

fn create_main_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        return Ok(win);
    }

    let mut builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("APEXApp")
        .inner_size(1400.0, 900.0)
        .min_inner_size(1200.0, 750.0)
        .center()
        .visible(true)
        .resizable(true)
        .disable_drag_drop_handler()
        .initialization_script(IPC_SHIM_JS);

    if let Some(icon) = load_app_icon() {
        builder = builder.icon(icon).map_err(|e| e.to_string())?;
    }

    let win = builder.build().map_err(|e| {
        let err = e.to_string();
        log_debug(&format!("create_main_window build error: {}", err));
        err
    })?;
    let win_for_focus = win.clone();
    win.on_window_event(move |ev| {
        if let tauri::WindowEvent::Focused(true) = ev {
            let _ = win_for_focus.request_user_attention(None);
        }
    });
    let _ = win.unminimize();
    let _ = win.show();
    let _ = win.set_focus();
    let count = LAST_BADGE_COUNT.load(Ordering::SeqCst);
    if count > 0 {
        let _ = win.set_overlay_icon(Some(create_red_badge_icon(count)));
    }
    log_debug("create_main_window OK");
    Ok(win)
}

fn create_quick_review_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    if let Some(win) = app.get_webview_window("quick-review") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        return Ok(win);
    }

    // Physical iPhone 14/15/16 size on 96-DPI desktop monitor (280 x 606)
    let win_w = 280.0;
    let win_h = 606.0;

    let mut builder = WebviewWindowBuilder::new(
        app,
        "quick-review",
        WebviewUrl::App("index.html?mode=quick-review".into()),
    )
    .title("APEX Quick Review (Tauri)")
    .inner_size(win_w, win_h)
    .min_inner_size(win_w, win_h)
    .max_inner_size(win_w, win_h)
    .resizable(false)
    .decorations(false)
    .always_on_top(true)
    .visible(true)
    .disable_drag_drop_handler()
    .initialization_script(IPC_SHIM_JS);

    if let Some(icon) = load_app_icon() {
        builder = builder.icon(icon).map_err(|e| e.to_string())?;
    }

    let win = builder.build().map_err(|e| e.to_string())?;

    // Dock to right edge, vertically centered
    if let Ok(Some(monitor)) = win.primary_monitor() {
        let scale = monitor.scale_factor();
        let size = monitor.size();
        let pos = monitor.position();
        let px_w = (win_w * scale) as i32;
        let px_h = (win_h * scale) as i32;
        let x = pos.x + (size.width as i32 - px_w - (8.0 * scale) as i32).max(0);
        let y = pos.y + ((size.height as i32 - px_h) / 2).max(0);
        let _ = win.set_position(PhysicalPosition::new(x, y));
    }

    let count = LAST_BADGE_COUNT.load(Ordering::SeqCst);
    if count > 0 {
        let _ = win.set_overlay_icon(Some(create_red_badge_icon(count)));
    }

    let _ = win.show();
    let _ = win.set_focus();
    Ok(win)
}

fn setup_tray(app: &AppHandle) -> Result<(), String> {
    let quick_item = MenuItem::with_id(app, "quick", "Quick Review (Tauri)", true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let sep1 = PredefinedMenuItem::separator(app).map_err(|e| e.to_string())?;
    let show_item =
        MenuItem::with_id(app, "show", "Show APEX", true, None::<&str>).map_err(|e| e.to_string())?;
    let hide_item =
        MenuItem::with_id(app, "hide", "Hide APEX", true, None::<&str>).map_err(|e| e.to_string())?;
    let sep2 = PredefinedMenuItem::separator(app).map_err(|e| e.to_string())?;
    let exit_item =
        MenuItem::with_id(app, "exit", "Exit", true, None::<&str>).map_err(|e| e.to_string())?;

    let menu = Menu::with_items(app, &[&quick_item, &sep1, &show_item, &hide_item, &sep2, &exit_item])
        .map_err(|e| e.to_string())?;

    let mut tray_builder = TrayIconBuilder::with_id("apex-tauri-tray")
        .tooltip("APEX Collaboration Platform (Tauri)")
        .menu(&menu)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "quick" => {
                let _ = create_quick_review_window(app);
            }
            "show" => {
                let _ = create_main_window(app);
            }
            "hide" => {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.hide();
                }
            }
            "exit" => {
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                if let Some(win) = app.get_webview_window("main") {
                    if win.is_visible().unwrap_or(false) {
                        let _ = win.hide();
                    } else {
                        let _ = win.unminimize();
                        let _ = win.show();
                        let _ = win.set_focus();
                    }
                } else {
                    let _ = create_main_window(app);
                }
            }
        });

    if let Some(icon) = load_app_icon() {
        tray_builder = tray_builder.icon(icon);
    }

    tray_builder.build(app).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn show_notification(app: AppHandle, title: String, body: String, data: Option<serde_json::Value>) {
    // Suppress Windows Toast notification when any APEX window is currently focused
    let main_focused = app
        .get_webview_window("main")
        .map(|w| w.is_focused().unwrap_or(false) && !w.is_minimized().unwrap_or(false))
        .unwrap_or(false);
    let quick_focused = app
        .get_webview_window("quick-review")
        .map(|w| w.is_focused().unwrap_or(false) && !w.is_minimized().unwrap_or(false))
        .unwrap_or(false);
    if main_focused || quick_focused {
        return;
    }

    // Use PowerShell Windows Toast fallback + Activated listener so clicking jumps to the exact notify target
    #[cfg(windows)]
    {
        let t = title.replace('\'', "''");
        let b = body.replace('\'', "''");
        let ps = format!(
            "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null; \
             $template = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02); \
             $nodes = $template.GetElementsByTagName('text'); \
             $nodes.Item(0).AppendChild($template.CreateTextNode('{}')) > $null; \
             $nodes.Item(1).AppendChild($template.CreateTextNode('{}')) > $null; \
             $toast = [Windows.UI.Notifications.ToastNotification]::new($template); \
             Register-ObjectEvent -InputObject $toast -EventName Activated -SourceIdentifier 'ApexToastAct' > $null; \
             Register-ObjectEvent -InputObject $toast -EventName Dismissed -SourceIdentifier 'ApexToastDis' > $null; \
             Register-ObjectEvent -InputObject $toast -EventName Failed -SourceIdentifier 'ApexToastFail' > $null; \
             [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('APEX Tauri').Show($toast); \
             $ev = Wait-Event -Timeout 45; \
             if ($ev -and $ev.SourceIdentifier -eq 'ApexToastAct') {{ Write-Output 'ACTIVATED' }}; \
             Get-EventSubscriber | Unregister-Event -ErrorAction SilentlyContinue;",
            t, b
        );
        let app_clone = app.clone();
        std::thread::spawn(move || {
            let out = Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", &ps])
                .creation_flags(CREATE_NO_WINDOW)
                .output();
            if let Ok(output) = out {
                let stdout = String::from_utf8_lossy(&output.stdout);
                if stdout.contains("ACTIVATED") {
                    log_debug("Toast Activated -> focusing main with payload");
                    emit_nav_to_main(&app_clone, None, data);
                }
            }
        });
    }

    if let Some(win) = app.get_webview_window("main") {
        let focused = win.is_focused().unwrap_or(false);
        let minimized = win.is_minimized().unwrap_or(false);
        if !focused || minimized {
            let _ = win.request_user_attention(Some(UserAttentionType::Critical));
        }
    }
}

#[tauri::command]
fn flash_window(app: AppHandle, flag: bool) {
    if let Some(win) = app.get_webview_window("main") {
        if flag {
            let _ = win.request_user_attention(Some(UserAttentionType::Critical));
        } else {
            let _ = win.request_user_attention(None);
        }
    }
}

fn glyph_3x5(ch: char) -> [u8; 5] {
    match ch {
        '0' => [0b111, 0b101, 0b101, 0b101, 0b111],
        '1' => [0b010, 0b110, 0b010, 0b010, 0b111],
        '2' => [0b111, 0b001, 0b111, 0b100, 0b111],
        '3' => [0b111, 0b001, 0b111, 0b001, 0b111],
        '4' => [0b101, 0b101, 0b111, 0b001, 0b001],
        '5' => [0b111, 0b100, 0b111, 0b001, 0b111],
        '6' => [0b111, 0b100, 0b111, 0b101, 0b111],
        '7' => [0b111, 0b001, 0b001, 0b010, 0b010],
        '8' => [0b111, 0b101, 0b111, 0b101, 0b111],
        '9' => [0b111, 0b101, 0b111, 0b001, 0b111],
        '+' => [0b000, 0b010, 0b111, 0b010, 0b000],
        _ => [0b000, 0b000, 0b000, 0b000, 0b000],
    }
}

fn create_red_badge_icon(count: u32) -> tauri::image::Image<'static> {
    // 32x32 vivid red circle (#ED1C24) with crisp centered white count digits
    let w = 32u32;
    let h = 32u32;
    let mut rgba = vec![0u8; (w * h * 4) as usize];
    for y in 0..h {
        for x in 0..w {
            let dx = x as f32 - 15.5;
            let dy = y as f32 - 15.5;
            let dist_sq = dx * dx + dy * dy;
            let idx = ((y * w + x) * 4) as usize;
            if dist_sq <= 225.0 {
                // #ED1C24 vivid red fill matching old APEXApp F_TaskBar
                rgba[idx] = 237;
                rgba[idx + 1] = 28;
                rgba[idx + 2] = 36;
                rgba[idx + 3] = 255;
            }
        }
    }

    let label = if count > 99 {
        "99+".to_string()
    } else {
        count.to_string()
    };
    let chars: Vec<char> = label.chars().collect();
    let scale: u32 = if chars.len() >= 3 { 2 } else { 3 };
    let glyph_w = 3 * scale;
    let glyph_h = 5 * scale;
    let spacing = if chars.len() >= 3 { 1 } else { 2 };
    let total_w = chars.len() as u32 * glyph_w + (chars.len().saturating_sub(1) as u32) * spacing;
    let start_x = (w - total_w) / 2;
    let start_y = (h - glyph_h) / 2;

    for (ci, ch) in chars.iter().enumerate() {
        let rows = glyph_3x5(*ch);
        let gx = start_x + ci as u32 * (glyph_w + spacing);
        for (ry, row) in rows.iter().enumerate() {
            for rx in 0..3u32 {
                if (row >> (2 - rx)) & 1 == 1 {
                    for sy in 0..scale {
                        for sx in 0..scale {
                            let px = gx + rx * scale + sx;
                            let py = start_y + ry as u32 * scale + sy;
                            if px < w && py < h {
                                let idx = ((py * w + px) * 4) as usize;
                                rgba[idx] = 255;
                                rgba[idx + 1] = 255;
                                rgba[idx + 2] = 255;
                                rgba[idx + 3] = 255;
                            }
                        }
                    }
                }
            }
        }
    }

    tauri::image::Image::new_owned(rgba, w, h)
}

#[tauri::command]
async fn set_badge(app: AppHandle, count: u32) {
    LAST_BADGE_COUNT.store(count, Ordering::SeqCst);
    let app_handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        // Keep window titles clean (no "(N)") — show vivid red #ED1C24 numbered overlay on BOTH main and quick-review taskbar icons
        let overlay = if count > 0 {
            Some(create_red_badge_icon(count))
        } else {
            None
        };
        if let Some(win) = app_handle.get_webview_window("main") {
            let _ = win.set_title("APEXApp");
            if let Err(e) = win.set_overlay_icon(overlay.clone()) {
                log_debug(&format!("main set_overlay_icon error: {}", e));
            }
        }
        if let Some(qwin) = app_handle.get_webview_window("quick-review") {
            let _ = qwin.set_title("APEX Quick Review");
            if let Err(e) = qwin.set_overlay_icon(overlay) {
                log_debug(&format!("quick-review set_overlay_icon error: {}", e));
            }
        }
    });
}

#[tauri::command]
fn log_js_error(msg: String) {
    log_debug(&msg);
}

#[tauri::command]
async fn open_path(target_path: String) -> String {
    log_debug(&format!("open_path called: {}", target_path));
    tauri::async_runtime::spawn_blocking(move || open_path_sync(target_path))
        .await
        .unwrap_or_else(|e| e.to_string())
}

fn open_path_sync(target_path: String) -> String {
    let trimmed = target_path.trim();
    if trimmed.is_empty() {
        return "Invalid path".to_string();
    }

    let lower = trimmed.to_lowercase();
    if lower.starts_with("http://") || lower.starts_with("https://") || lower.starts_with("mailto:") {
        log_debug(&format!("open_path URL: {}", trimmed));
        #[cfg(windows)]
        {
            use std::ffi::OsStr;
            use std::os::windows::ffi::OsStrExt;
            use windows_sys::Win32::UI::Shell::ShellExecuteW;
            use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

            let op: Vec<u16> = OsStr::new("open").encode_wide().chain(std::iter::once(0)).collect();
            let file: Vec<u16> = OsStr::new(trimmed).encode_wide().chain(std::iter::once(0)).collect();
            let res = unsafe {
                ShellExecuteW(
                    std::ptr::null_mut(),
                    op.as_ptr(),
                    file.as_ptr(),
                    std::ptr::null(),
                    std::ptr::null(),
                    SW_SHOWNORMAL,
                )
            } as isize;
            if res > 32 {
                return String::new();
            }
            let err = format!("ShellExecuteW failed with code {}", res);
            log_debug(&err);
            return err;
        }
        #[cfg(not(windows))]
        return String::new();
    }

    let win_path = trimmed.replace('/', "\\");
    let p = Path::new(&win_path);

    if p.exists() {
        #[cfg(windows)]
        {
            if p.is_file() {
                match Command::new("explorer.exe")
                    .arg(format!("/select,\"{}\"", win_path))
                    .spawn()
                {
                    Ok(_) => return String::new(),
                    Err(e) => return e.to_string(),
                }
            } else {
                match Command::new("explorer.exe").arg(&win_path).spawn() {
                    Ok(_) => return String::new(),
                    Err(e) => return e.to_string(),
                }
            }
        }
    } else {
        // Match F_Nas.FolderAsync: ensure directory exists before opening Explorer
        let looks_like_file = p
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| (2..=6).contains(&e.len()))
            .unwrap_or(false);
        if !looks_like_file {
            let _ = fs::create_dir_all(p);
        }
        #[cfg(windows)]
        {
            match Command::new("explorer.exe").arg(&win_path).spawn() {
                Ok(_) => return String::new(),
                Err(e) => return e.to_string(),
            }
        }
    }

    #[cfg(not(windows))]
    String::new()
}

fn is_email(v: &str) -> bool {
    v.contains('@') && v.contains('.')
}

#[tauri::command]
async fn get_system_user() -> String {
    tauri::async_runtime::spawn_blocking(|| {
        #[cfg(windows)]
        {
            // 1. whoami /upn
            if let Ok(out) = Command::new("whoami")
                .arg("/upn")
                .creation_flags(CREATE_NO_WINDOW)
                .output()
            {
                if out.status.success() {
                    let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
                    if is_email(&s) {
                        return s;
                    }
                }
            }

            // 2. Office 16.0 Identity Registry + 3. Outlook COM Accounts
            let ps = r#"
$regPath = "HKCU:\Software\Microsoft\Office\16.0\Common\Identity\Identities";
if (Test-Path $regPath) {
  Get-ChildItem $regPath -ErrorAction SilentlyContinue | ForEach-Object {
    $p = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue;
    foreach ($v in @($p.EmailAddress, $p.Email, $p.UPN)) {
      if ($v -and $v -match "@.+\.") { Write-Output $v.Trim(); exit 0 }
    }
  }
}
try {
  $ol = New-Object -ComObject Outlook.Application -ErrorAction Stop;
  foreach ($acc in $ol.Session.Accounts) {
    $smtp = $acc.SmtpAddress;
    if ($smtp -and $smtp -match "@.+\.") { Write-Output $smtp.Trim(); exit 0 }
  }
} catch {}
"#;
            if let Ok(out) = Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", ps])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
            {
                if out.status.success() {
                    let text = String::from_utf8_lossy(&out.stdout);
                    for line in text.lines() {
                        let trimmed = line.trim();
                        if is_email(trimmed) {
                            return trimmed.to_string();
                        }
                    }
                }
            }
        }

        if let Ok(u) = std::env::var("USERNAME").or_else(|_| std::env::var("USER")) {
            let trimmed = u.trim();
            if !trimmed.is_empty() {
                return trimmed.to_string();
            }
        }

        "UnknownUser".to_string()
    })
    .await
    .unwrap_or_else(|_| "UnknownUser".to_string())
}

#[tauri::command]
fn copy_to_nas(folder_path: String, file_name: String, data: Vec<u8>) -> String {
    let folder = folder_path.trim();
    let name = file_name.trim();
    if folder.is_empty() || name.is_empty() {
        return "Invalid payload".to_string();
    }

    if let Err(e) = fs::create_dir_all(folder) {
        return e.to_string();
    }

    let dest = PathBuf::from(folder).join(name);
    if fs::write(&dest, &data).is_ok() {
        return String::new();
    }

    // Fallback with timestamp suffix if file is locked
    let p = Path::new(name);
    let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("file");
    let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("");
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let fallback_name = if ext.is_empty() {
        format!("{}_{}", stem, ts)
    } else {
        format!("{}_{}.{}", stem, ts, ext)
    };
    let fallback = PathBuf::from(folder).join(fallback_name);
    match fs::write(&fallback, &data) {
        Ok(_) => String::new(),
        Err(e) => e.to_string(),
    }
}

#[tauri::command]
async fn download_url_to_nas(
    url: String,
    folder_path: String,
    file_name: String,
    skip_if_exists: Option<bool>,
) -> String {
    let url_s = url.trim().to_string();
    let folder = folder_path.trim().to_string();
    let name = file_name.trim().to_string();
    let skip = skip_if_exists.unwrap_or(false);

    tauri::async_runtime::spawn_blocking(move || {
        if url_s.is_empty() || folder.is_empty() || name.is_empty() {
            return "Invalid download payload".to_string();
        }
        if let Err(e) = fs::create_dir_all(&folder) {
            let msg = format!("mkdir failed ({}): {}", folder, e);
            log_debug(&msg);
            return msg;
        }
        let dest = PathBuf::from(&folder).join(&name);
        if skip {
            if let Ok(meta) = fs::metadata(&dest) {
                if meta.len() > 0 {
                    return String::new();
                }
            }
        }
        let part = PathBuf::from(&folder).join(format!("{}.apexpart", name));
        let _ = fs::remove_file(&part);

        #[cfg(windows)]
        {
            let res = Command::new("curl.exe")
                .args([
                    "-sSL",
                    "--fail",
                    "--retry",
                    "2",
                    "--max-time",
                    "300",
                    "-o",
                    &part.to_string_lossy(),
                    &url_s,
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .output();
            match res {
                Ok(out) if out.status.success() => {
                    if let Ok(meta) = fs::metadata(&part) {
                        if meta.len() == 0 {
                            let _ = fs::remove_file(&part);
                            let msg = format!("Downloaded 0 bytes: {}", name);
                            log_debug(&msg);
                            return msg;
                        }
                    }
                    if dest.exists() {
                        if skip {
                            let _ = fs::remove_file(&part);
                            return String::new();
                        }
                        let _ = fs::remove_file(&dest);
                    }
                    if let Err(e) = fs::rename(&part, &dest) {
                        let _ = fs::remove_file(&part);
                        let msg = format!("rename failed ({}): {}", dest.display(), e);
                        log_debug(&msg);
                        return msg;
                    }
                    log_debug(&format!("download_url_to_nas OK: {}", dest.display()));
                    String::new()
                }
                Ok(out) => {
                    let _ = fs::remove_file(&part);
                    let err_txt = String::from_utf8_lossy(&out.stderr).trim().to_string();
                    let msg = if err_txt.is_empty() {
                        format!("curl exit {:?} for {}", out.status.code(), name)
                    } else {
                        err_txt
                    };
                    log_debug(&format!("download_url_to_nas ERR: {}", msg));
                    msg
                }
                Err(e) => {
                    let _ = fs::remove_file(&part);
                    let msg = format!("curl spawn error: {}", e);
                    log_debug(&format!("download_url_to_nas ERR: {}", msg));
                    msg
                }
            }
        }
        #[cfg(not(windows))]
        {
            "Unsupported OS".to_string()
        }
    })
    .await
    .unwrap_or_else(|e| e.to_string())
}

#[derive(serde::Serialize, Clone)]
struct MonitorInfo {
    index: usize,
    name: String,
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    is_primary: bool,
    hmonitor: isize,
}

#[derive(Clone)]
struct CachedMonitorSnapshot {
    updated_at: Instant,
    monitors: Vec<MonitorInfo>,
    vx: i32,
    vy: i32,
    vw: i32,
    vh: i32,
}

static MONITOR_CACHE: OnceLock<Mutex<Option<CachedMonitorSnapshot>>> = OnceLock::new();

#[cfg(windows)]
fn enum_win32_hmonitors() -> Vec<(isize, i32, i32, u32, u32, bool)> {
    use windows_sys::Win32::Foundation::{BOOL, LPARAM, RECT};
    use windows_sys::Win32::Graphics::Gdi::{
        EnumDisplayMonitors, GetMonitorInfoW, HDC, HMONITOR, MONITORINFO,
    };
    const MONITORINFOF_PRIMARY_FLAG: u32 = 1;

    unsafe extern "system" fn cb(
        hmon: HMONITOR,
        _hdc: HDC,
        _rect: *mut RECT,
        lparam: LPARAM,
    ) -> BOOL {
        let out = &mut *(lparam as *mut Vec<(isize, i32, i32, u32, u32, bool)>);
        let mut info: MONITORINFO = std::mem::zeroed();
        info.cbSize = std::mem::size_of::<MONITORINFO>() as u32;
        if GetMonitorInfoW(hmon, &mut info) != 0 {
            let r = info.rcMonitor;
            let w = (r.right - r.left).max(0) as u32;
            let h = (r.bottom - r.top).max(0) as u32;
            let primary = (info.dwFlags & MONITORINFOF_PRIMARY_FLAG) != 0;
            out.push((hmon as isize, r.left, r.top, w, h, primary));
        }
        1
    }

    let mut list: Vec<(isize, i32, i32, u32, u32, bool)> = Vec::new();
    unsafe {
        let _ = EnumDisplayMonitors(
            std::ptr::null_mut(),
            std::ptr::null(),
            Some(cb),
            (&mut list as *mut _) as LPARAM,
        );
    }
    list
}

fn refresh_monitor_cache(app: &AppHandle) -> CachedMonitorSnapshot {
    let primary_pos = app
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| (m.position().x, m.position().y, m.size().width, m.size().height));

    #[cfg(windows)]
    let win32_mons = enum_win32_hmonitors();
    #[cfg(not(windows))]
    let win32_mons: Vec<(isize, i32, i32, u32, u32, bool)> = Vec::new();

    let monitors: Vec<MonitorInfo> = app
        .available_monitors()
        .unwrap_or_default()
        .into_iter()
        .enumerate()
        .map(|(index, m)| {
            let pos = m.position();
            let sz = m.size();
            let is_primary = primary_pos
                .map(|p| p.0 == pos.x && p.1 == pos.y && p.2 == sz.width && p.3 == sz.height)
                .unwrap_or(index == 0);
            let hmonitor = win32_mons
                .iter()
                .find(|w| w.1 == pos.x && w.2 == pos.y && w.3 == sz.width && w.4 == sz.height)
                .map(|w| w.0)
                .unwrap_or(0);
            MonitorInfo {
                index,
                name: m.name().cloned().unwrap_or_else(|| format!("Monitor {}", index + 1)),
                x: pos.x,
                y: pos.y,
                width: sz.width,
                height: sz.height,
                is_primary,
                hmonitor,
            }
        })
        .collect();

    #[cfg(windows)]
    let (vx, vy, vw, vh) = unsafe {
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            GetSystemMetrics, SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN, SM_XVIRTUALSCREEN,
            SM_YVIRTUALSCREEN,
        };
        (
            GetSystemMetrics(SM_XVIRTUALSCREEN),
            GetSystemMetrics(SM_YVIRTUALSCREEN),
            GetSystemMetrics(SM_CXVIRTUALSCREEN).max(1),
            GetSystemMetrics(SM_CYVIRTUALSCREEN).max(1),
        )
    };
    #[cfg(not(windows))]
    let (vx, vy, vw, vh) = (0, 0, 1920, 1080);

    let snap = CachedMonitorSnapshot {
        updated_at: Instant::now(),
        monitors,
        vx,
        vy,
        vw,
        vh,
    };
    let cell = MONITOR_CACHE.get_or_init(|| Mutex::new(None));
    if let Ok(mut guard) = cell.lock() {
        *guard = Some(snap.clone());
    }
    snap
}

fn get_cached_monitors(app: &AppHandle) -> CachedMonitorSnapshot {
    let cell = MONITOR_CACHE.get_or_init(|| Mutex::new(None));
    if let Ok(guard) = cell.lock() {
        if let Some(ref snap) = *guard {
            if snap.updated_at.elapsed() < Duration::from_millis(2000) && !snap.monitors.is_empty()
            {
                return snap.clone();
            }
        }
    }
    refresh_monitor_cache(app)
}

#[tauri::command]
fn get_monitors(app: AppHandle) -> Vec<MonitorInfo> {
    refresh_monitor_cache(&app).monitors
}

#[tauri::command]
fn resolve_shared_monitor(
    app: AppHandle,
    label: String,
    width: u32,
    height: u32,
    display_surface: String,
) -> Option<usize> {
    let snap = refresh_monitor_cache(&app);
    let mons = &snap.monitors;
    let mon_summary: Vec<String> = mons
        .iter()
        .map(|m| {
            format!(
                "[{}]{}:hmon={}:({},{}) {}x{}{}",
                m.index,
                m.name,
                m.hmonitor,
                m.x,
                m.y,
                m.width,
                m.height,
                if m.is_primary { "*" } else { "" }
            )
        })
        .collect();

    let low = label.trim().to_lowercase();
    let mut matched: Option<(usize, &str)> = None;

    // 1. Chromium/WebView2 format: "screen:<id>:<window_or_sub>"
    if let Some(rest) = low.strip_prefix("screen:") {
        let first_num = rest.split(':').next().unwrap_or("").trim();
        if let Ok(id_val) = first_num.parse::<isize>() {
            if let Some(m) = mons.iter().find(|m| m.hmonitor != 0 && m.hmonitor == id_val) {
                matched = Some((m.index, "hmonitor"));
            } else if id_val >= 0 && (id_val as usize) < mons.len() {
                let m = &mons[id_val as usize];
                if width == 0 || (m.width == width && m.height == height) {
                    matched = Some((m.index, "screen_idx"));
                }
            }
        }
    }

    // 2. Human-readable label format: "Screen 2", "Display 2", "Monitor 2" (1-based)
    if matched.is_none() {
        for prefix in ["screen ", "display ", "monitor "] {
            if let Some(rest) = low.strip_prefix(prefix) {
                let digits: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
                if let Ok(n) = digits.parse::<usize>() {
                    if n >= 1 && n <= mons.len() {
                        let m = &mons[n - 1];
                        if width == 0 || (m.width == width && m.height == height) {
                            matched = Some((m.index, "label_1based"));
                            break;
                        }
                    }
                }
            }
        }
    }

    // 3. Unique resolution fallback (only when unambiguous!)
    if matched.is_none() && width > 0 && height > 0 && (display_surface.is_empty() || display_surface == "monitor") {
        let matches: Vec<&MonitorInfo> = mons
            .iter()
            .filter(|m| m.width == width && m.height == height)
            .collect();
        if matches.len() == 1 {
            matched = Some((matches[0].index, "unique_res"));
        }
    }

    log_debug(&format!(
        "SCREEN_SHARE label={:?} size={}x{} surface={:?} matched={:?} mons=[{}]",
        label,
        width,
        height,
        display_surface,
        matched,
        mon_summary.join(", ")
    ));
    matched.map(|(idx, _)| idx)
}

#[derive(Deserialize)]
struct RemoteControlEvent {
    #[serde(rename = "type")]
    evt_type: String,
    nx: Option<f64>,
    ny: Option<f64>,
    button: Option<i32>,
    #[serde(rename = "deltaY")]
    delta_y: Option<f64>,
    #[serde(rename = "keyCode")]
    key_code: Option<u8>,
    #[serde(rename = "monitorIndex")]
    monitor_index: Option<usize>,
}

#[tauri::command]
fn remote_control_event(app: AppHandle, evt: RemoteControlEvent) {
    #[cfg(windows)]
    unsafe {
        use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
            SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, INPUT_MOUSE, KEYBDINPUT, KEYEVENTF_KEYUP,
            MOUSEEVENTF_ABSOLUTE, MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP,
            MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP, MOUSEEVENTF_MOVE, MOUSEEVENTF_RIGHTDOWN,
            MOUSEEVENTF_RIGHTUP, MOUSEEVENTF_VIRTUALDESK, MOUSEEVENTF_WHEEL, MOUSEINPUT,
        };
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            GetSystemMetrics, SetCursorPos, SM_CXSCREEN, SM_CYSCREEN,
        };

        // Use cached monitor list + virtual desktop metrics so mousemove runs in microseconds without OS enumeration
        let snap = get_cached_monitors(&app);
        let target_mon = evt
            .monitor_index
            .and_then(|idx| snap.monitors.get(idx))
            .or_else(|| snap.monitors.iter().find(|m| m.is_primary))
            .or_else(|| snap.monitors.first());

        let (ox, oy, w, h) = target_mon
            .map(|m| (m.x as f64, m.y as f64, m.width as f64, m.height as f64))
            .unwrap_or_else(|| {
                (
                    0.0,
                    0.0,
                    GetSystemMetrics(SM_CXSCREEN) as f64,
                    GetSystemMetrics(SM_CYSCREEN) as f64,
                )
            });

        let px = (ox + evt.nx.unwrap_or(0.0) * w).round() as i32;
        let py = (oy + evt.ny.unwrap_or(0.0) * h).round() as i32;

        // Convert physical pixel to virtual desktop normalized [0..65535] for SendInput
        let vx = snap.vx as f64;
        let vy = snap.vy as f64;
        let vw = (snap.vw as f64).max(1.0);
        let vh = (snap.vh as f64).max(1.0);
        let abs_x = (((px as f64 - vx) * 65535.0) / (vw - 1.0).max(1.0)).round() as i32;
        let abs_y = (((py as f64 - vy) * 65535.0) / (vh - 1.0).max(1.0)).round() as i32;

        let make_mouse_input = |dx: i32, dy: i32, mouse_data: u32, flags: u32| -> INPUT {
            INPUT {
                r#type: INPUT_MOUSE,
                Anonymous: INPUT_0 {
                    mi: MOUSEINPUT {
                        dx,
                        dy,
                        mouseData: mouse_data,
                        dwFlags: flags,
                        time: 0,
                        dwExtraInfo: 0,
                    },
                },
            }
        };

        let abs_move_flag = MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK;

        match evt.evt_type.as_str() {
            "move" => {
                let inp = make_mouse_input(abs_x, abs_y, 0, abs_move_flag);
                let sent = SendInput(1, &inp, std::mem::size_of::<INPUT>() as i32);
                if sent == 0 {
                    let ok = SetCursorPos(px, py);
                    if ok == 0 {
                        log_debug(&format!(
                            "RC move FAILED mon={:?} x={} y={} SendInput=0 SetCursorPos=0",
                            evt.monitor_index, px, py
                        ));
                    }
                }
            }
            "down" => {
                let btn = evt.button.unwrap_or(0);
                let btn_flag = match btn {
                    1 => MOUSEEVENTF_MIDDLEDOWN,
                    2 => MOUSEEVENTF_RIGHTDOWN,
                    _ => MOUSEEVENTF_LEFTDOWN,
                };
                let inputs = [
                    make_mouse_input(abs_x, abs_y, 0, abs_move_flag),
                    make_mouse_input(abs_x, abs_y, 0, btn_flag),
                ];
                let sent = SendInput(2, inputs.as_ptr(), std::mem::size_of::<INPUT>() as i32);
                let ok_pos = if sent == 0 { SetCursorPos(px, py) } else { 1 };
                log_debug(&format!(
                    "RC down btn={} mon={:?} x={} y={} monOrigin=({},{}) size={}x{} SendInput={}/2 fallbackPos={}",
                    btn, evt.monitor_index, px, py, ox as i32, oy as i32, w as i32, h as i32, sent, ok_pos
                ));
            }
            "up" => {
                let btn = evt.button.unwrap_or(0);
                let btn_flag = match btn {
                    1 => MOUSEEVENTF_MIDDLEUP,
                    2 => MOUSEEVENTF_RIGHTUP,
                    _ => MOUSEEVENTF_LEFTUP,
                };
                let inputs = [
                    make_mouse_input(abs_x, abs_y, 0, abs_move_flag),
                    make_mouse_input(abs_x, abs_y, 0, btn_flag),
                ];
                let _ = SendInput(2, inputs.as_ptr(), std::mem::size_of::<INPUT>() as i32);
            }
            "wheel" => {
                let delta = if evt.delta_y.unwrap_or(0.0) > 0.0 {
                    -120i32
                } else {
                    120i32
                };
                let inp = make_mouse_input(0, 0, delta as u32, MOUSEEVENTF_WHEEL);
                let _ = SendInput(1, &inp, std::mem::size_of::<INPUT>() as i32);
            }
            "keydown" => {
                if let Some(vk) = evt.key_code {
                    let inp = INPUT {
                        r#type: INPUT_KEYBOARD,
                        Anonymous: INPUT_0 {
                            ki: KEYBDINPUT {
                                wVk: vk as u16,
                                wScan: 0,
                                dwFlags: 0,
                                time: 0,
                                dwExtraInfo: 0,
                            },
                        },
                    };
                    let _ = SendInput(1, &inp, std::mem::size_of::<INPUT>() as i32);
                }
            }
            "keyup" => {
                if let Some(vk) = evt.key_code {
                    let inp = INPUT {
                        r#type: INPUT_KEYBOARD,
                        Anonymous: INPUT_0 {
                            ki: KEYBDINPUT {
                                wVk: vk as u16,
                                wScan: 0,
                                dwFlags: KEYEVENTF_KEYUP,
                                time: 0,
                                dwExtraInfo: 0,
                            },
                        },
                    };
                    let _ = SendInput(1, &inp, std::mem::size_of::<INPUT>() as i32);
                }
            }
            _ => {}
        }
    }
    #[cfg(not(windows))]
    let _ = evt;
}

#[tauri::command]
fn remote_control_stop() {
    // Native Win32 calls need no background PowerShell helper to stop
}

#[tauri::command]
async fn open_quick_review(app: AppHandle) {
    log_debug("open_quick_review called");
    let app_handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Err(e) = create_quick_review_window(&app_handle) {
            log_debug(&format!("open_quick_review error: {}", e));
        }
    });
}

#[tauri::command]
async fn close_quick_review(app: AppHandle) {
    log_debug("close_quick_review called");
    let app_handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(win) = app_handle.get_webview_window("quick-review") {
            let _ = win.close();
            log_debug("close_quick_review closed window");
        }
    });
}

#[tauri::command]
fn set_quick_review_opacity(app: AppHandle, opacity: f64) {
    let clamped = opacity.clamp(0.25, 1.0);
    #[cfg(windows)]
    if let Some(win) = app.get_webview_window("quick-review") {
        if let Ok(hwnd) = win.hwnd() {
            unsafe {
                use windows_sys::Win32::UI::WindowsAndMessaging::{
                    GetWindowLongPtrW, SetLayeredWindowAttributes, SetWindowLongPtrW,
                    GWL_EXSTYLE, LWA_ALPHA, WS_EX_LAYERED,
                };
                let hwnd_raw = hwnd.0 as _;
                let ex_style = GetWindowLongPtrW(hwnd_raw, GWL_EXSTYLE);
                if (ex_style & (WS_EX_LAYERED as isize)) == 0 {
                    SetWindowLongPtrW(hwnd_raw, GWL_EXSTYLE, ex_style | (WS_EX_LAYERED as isize));
                }
                let alpha = (clamped * 255.0).round() as u8;
                SetLayeredWindowAttributes(hwnd_raw, 0, alpha, LWA_ALPHA);
            }
        }
    }
    #[cfg(not(windows))]
    let _ = (app, clamped);
}

#[tauri::command]
fn set_quick_review_pin(app: AppHandle, pinned: bool) {
    if let Some(win) = app.get_webview_window("quick-review") {
        let _ = win.set_always_on_top(pinned);
    }
}

fn emit_nav_to_main(app: &AppHandle, tab: Option<String>, payload: Option<serde_json::Value>) {
    let existed = app.get_webview_window("main").is_some();
    let app_handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        match create_main_window(&app_handle) {
            Ok(win) => {
                let nav_val = payload.or_else(|| tab.clone().map(|t| serde_json::json!({ "tab": t })));
                if let Some(val) = nav_val {
                    if let Ok(json_str) = serde_json::to_string(&val) {
                        let js = format!(
                            "if (window.__APEX_NAV_READY__ && window.__APEX_EMIT_FROM_RUST__) {{ window.__APEX_EMIT_FROM_RUST__('navigate-payload', {0}); }} else {{ window.__APEX_PENDING_NAV__ = {0}; }}",
                            json_str
                        );
                        if existed {
                            let _ = win.eval(&js);
                        } else {
                            // Freshly created main window: inject early & retry so payload is never dropped while React boots
                            let win_clone = win.clone();
                            let js_clone = js.clone();
                            std::thread::spawn(move || {
                                for delay in [600u64, 900, 1200, 1600] {
                                    std::thread::sleep(Duration::from_millis(delay));
                                    let _ = win_clone.eval(&js_clone);
                                }
                            });
                        }
                    }
                } else if let Some(t) = tab {
                    if let Ok(json_tab) = serde_json::to_string(&t) {
                        let js = format!(
                            "window.__APEX_EMIT_FROM_RUST__ && window.__APEX_EMIT_FROM_RUST__('navigate-tab', {});",
                            json_tab
                        );
                        let _ = win.eval(&js);
                    }
                }
            }
            Err(e) => log_debug(&format!("focus_main_window error: {}", e)),
        }
    });
}

#[tauri::command]
async fn focus_main_window(
    app: AppHandle,
    tab: Option<String>,
    payload: Option<serde_json::Value>,
) {
    log_debug(&format!(
        "focus_main_window called tab={:?} has_payload={}",
        tab,
        payload.is_some()
    ));
    emit_nav_to_main(&app, tab, payload);
}

fn spawn_nas_watcher(app: AppHandle) {
    // Strictly watch the path.txt belonging to the SAME parent folder as this running exe:
    //   APP\Version 0.0.0.5\APEX.exe       -> watches APP\path.txt
    //   APP_TAURI\Version 0.0.0.0\APEX.exe -> watches APP_TAURI\path.txt
    let current_exe = std::env::current_exe().ok();
    let cfg_path: Option<PathBuf> = current_exe
        .as_ref()
        .and_then(|exe| exe.parent())
        .and_then(|ver_dir| ver_dir.parent())
        .map(|root| root.join("path.txt"));

    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(15));
        if RELAUNCH_SCHEDULED.load(Ordering::SeqCst) {
            break;
        }
        let Some(ref cur) = current_exe else { continue };
        let Some(ref cfg) = cfg_path else { continue };
        if !cfg.exists() {
            continue;
        }
        let cur_norm = fs::canonicalize(cur)
            .unwrap_or_else(|_| cur.clone())
            .to_string_lossy()
            .to_lowercase();

        let Ok(raw) = fs::read_to_string(cfg) else {
            continue;
        };
        let target = raw.trim_start_matches('\u{feff}').trim();
        if target.is_empty() {
            continue;
        }
        let target_path = Path::new(target);
        if !target_path.exists() {
            continue;
        }
        let target_norm = fs::canonicalize(target_path)
            .unwrap_or_else(|_| target_path.to_path_buf())
            .to_string_lossy()
            .to_lowercase();

        if target_norm != cur_norm {
            RELAUNCH_SCHEDULED.store(true, Ordering::SeqCst);
            let has_main = app.get_webview_window("main").is_some();
            let has_quick = app.get_webview_window("quick-review").is_some();
            let mut args: Vec<&str> = Vec::new();
            if has_quick {
                args.push("--quick-review");
            }
            if has_main || !has_quick {
                args.push("--open-main");
            }

            log_debug(&format!(
                "Auto-update detected: {} -> {} (args: {:?})",
                cur_norm, target_norm, args
            ));

            #[cfg(windows)]
            {
                use std::process::Stdio;
                // Do NOT combine CREATE_NO_WINDOW with DETACHED_PROCESS (invalid/mutually exclusive on Windows).
                // Wait for our PID to exit cleanly so single-instance lock is released, then launch target.
                const CREATE_NEW_PROCESS_GROUP: u32 = 0x00000200;
                let cur_pid = std::process::id();
                let ps_target = target.replace('\'', "''");
                let ps_args = args
                    .iter()
                    .map(|a| format!("'{}'", a.replace('\'', "''")))
                    .collect::<Vec<_>>()
                    .join(",");
                let ps_log = std::env::var("LOCALAPPDATA")
                    .map(|d| format!("{}\\APEX_Tauri\\debug.log", d).replace('\'', "''"))
                    .unwrap_or_default();
                let launch_cmd = if ps_args.is_empty() {
                    format!("Start-Process -FilePath '{}'", ps_target)
                } else {
                    format!(
                        "Start-Process -FilePath '{}' -ArgumentList @({})",
                        ps_target, ps_args
                    )
                };
                let ps_script = format!(
                    "Wait-Process -Id {} -Timeout 10 -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 500; try {{ {}; Add-Content -Path '{}' -Value \"[$([DateTimeOffset]::UtcNow.ToUnixTimeSeconds())] Relaunch OK: {}\" }} catch {{ Add-Content -Path '{}' -Value \"[$([DateTimeOffset]::UtcNow.ToUnixTimeSeconds())] Relaunch ERR: $_\" }}",
                    cur_pid, launch_cmd, ps_log, ps_target, ps_log
                );
                match Command::new("powershell.exe")
                    .args([
                        "-NoProfile",
                        "-NonInteractive",
                        "-WindowStyle",
                        "Hidden",
                        "-Command",
                        &ps_script,
                    ])
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .creation_flags(CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP)
                    .spawn()
                {
                    Ok(child) => log_debug(&format!("Relaunch helper spawned pid={}", child.id())),
                    Err(e) => log_debug(&format!("Relaunch helper spawn ERROR: {}", e)),
                }
            }
            std::thread::sleep(Duration::from_millis(500));
            app.exit(0);
            break;
        }
    });
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            log_debug(&format!("single-instance triggered args={:?}", args));
            let open_quick = args.iter().any(|a| a == "--quick-review");
            let app_handle = app.clone();
            let _ = app.run_on_main_thread(move || {
                if open_quick {
                    if let Err(e) = create_quick_review_window(&app_handle) {
                        log_debug(&format!("single-instance quick error: {}", e));
                    }
                } else if let Err(e) = create_main_window(&app_handle) {
                    log_debug(&format!("single-instance main error: {}", e));
                }
            });
        }))
        .setup(|app| {
            let args: Vec<String> = std::env::args().collect();
            let open_quick = args.iter().any(|a| a == "--quick-review");
            let open_main = args.iter().any(|a| a == "--open-main") || !open_quick;

            let handle = app.handle();
            let _ = setup_tray(handle);
            if open_main {
                let _ = create_main_window(handle);
            }
            if open_quick {
                let _ = create_quick_review_window(handle);
            }
            spawn_nas_watcher(handle.clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            log_js_error,
            show_notification,
            flash_window,
            set_badge,
            open_path,
            get_system_user,
            copy_to_nas,
            download_url_to_nas,
            remote_control_event,
            remote_control_stop,
            get_monitors,
            resolve_shared_monitor,
            open_quick_review,
            close_quick_review,
            set_quick_review_opacity,
            set_quick_review_pin,
            focus_main_window,
        ])
        .run(tauri::generate_context!())
        .expect("error while running APEX Tauri");
}
