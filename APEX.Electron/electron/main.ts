import { app, BrowserWindow, ipcMain, Notification, Tray, Menu, nativeImage, shell, desktopCapturer, session, screen } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { exec, spawn, ChildProcessByStdio } from 'node:child_process';
import type { Writable } from 'node:stream';
import fs from 'node:fs';
import zlib from 'node:zlib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Allow Electron to launch GPU & renderer processes cleanly when run directly from a Windows SMB/NAS drive (Z:\)
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('disable-gpu-sandbox');

let mainWindow: BrowserWindow | null = null;
let quickReviewWindow: BrowserWindow | null = null;
let tray: Tray | null = null;

// Determine preload script location
function getPreloadPath(): string {
  const candidates = [
    path.join(__dirname, 'preload.cjs'),
    path.join(__dirname, 'preload.mjs'),
    path.join(__dirname, 'preload.js'),
    path.join(__dirname, '../dist-electron/preload.cjs'),
    path.join(__dirname, '../dist-electron/preload.mjs'),
    path.join(__dirname, '../dist-electron/preload.js')
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return path.join(__dirname, 'preload.mjs');
}

// Generate an RGBA PNG badge for taskbar overlay
function createBadgeImage(count: number): Electron.NativeImage {
  const width = 16;
  const height = 16;
  const rowSize = width * 4 + 1;
  const raw = Buffer.alloc(rowSize * height);

  for (let y = 0; y < height; y++) {
    raw[y * rowSize] = 0; // Filter: none
    for (let x = 0; x < width; x++) {
      const idx = y * rowSize + 1 + x * 4;
      const dx = x - 7.5;
      const dy = y - 7.5;
      const distSq = dx * dx + dy * dy;

      if (distSq <= 49) {
        if (distSq >= 36) {
          // White border circle
          raw[idx] = 255;
          raw[idx + 1] = 255;
          raw[idx + 2] = 255;
          raw[idx + 3] = 255;
        } else {
          // Vivid Red badge (#EF4444)
          raw[idx] = 239;
          raw[idx + 1] = 68;
          raw[idx + 2] = 68;
          raw[idx + 3] = 255;
        }
      } else {
        // Transparent
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
      }
    }
  }

  const deflated = zlib.deflateSync(raw);

  const crcTable = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[i] = c;
  }

  function crc32(buf: Buffer): number {
    let crc = -1;
    for (let i = 0; i < buf.length; i++) {
      crc = (crc >>> 8) ^ crcTable[(crc ^ buf[i]) & 0xff];
    }
    return (crc ^ -1) >>> 0;
  }

  function chunk(type: string, data: Buffer): Buffer {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crcBuf]);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const pngBuffer = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflated),
    chunk('IEND', Buffer.alloc(0))
  ]);

  return nativeImage.createFromBuffer(pngBuffer);
}

// Retrieve application icon with fallback
function getAppIcon(): Electron.NativeImage {
  const iconCandidates = [
    path.join(__dirname, '../dist/icon.png'),
    path.join(__dirname, '../dist/icon.ico'),
    path.join(__dirname, '../public/icon.png'),
    path.join(__dirname, 'icon.png'),
    path.join(process.cwd(), 'public/icon.png')
  ];

  for (const candidate of iconCandidates) {
    if (fs.existsSync(candidate)) {
      const img = nativeImage.createFromPath(candidate);
      if (!img.isEmpty()) return img;
    }
  }

  return createBadgeImage(0);
}

// Create and configure main application window
function createMainWindow(): BrowserWindow {
  console.log('Creating main window...');
  const icon = getAppIcon();

  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1400,
    minHeight: 800,
    title: 'APEXApp',
    frame: true,
    autoHideMenuBar: true,
    show: true,
    center: true,
    icon: icon,
    backgroundColor: '#F3F3F3',
    webPreferences: {
      preload: getPreloadPath(),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false
    }
  });
  mainWindow.setMenuBarVisibility(false);
  mainWindow.removeMenu();

  mainWindow.show();
  mainWindow.focus();

  mainWindow.webContents.on('did-finish-load', () => {
    console.log('APEX UI loaded successfully');
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
      mainWindow.setAlwaysOnTop(true);
      setTimeout(() => {
        mainWindow?.setAlwaysOnTop(false);
      }, 500);
    }
  });

  mainWindow.webContents.on('did-fail-load', (_, errorCode, errorDescription) => {
    console.error('Failed to load APEX UI:', errorCode, errorDescription);
  });

  // Clear taskbar flashing on focus
  mainWindow.on('focus', () => {
    mainWindow?.flashFrame(false);
  });

  // In dev mode, load Vite dev URL. In production, load dist/index.html
  const devUrl = process.env.VITE_DEV_SERVER_URL || (process.env.NODE_ENV === 'development' ? 'http://localhost:5173' : undefined);
  if (devUrl) {
    console.log('Loading dev URL:', devUrl);
    mainWindow.loadURL(devUrl);
  } else {
    const indexPath = path.join(__dirname, '../dist/index.html');
    console.log('Loading production file:', indexPath);
    mainWindow.loadFile(indexPath);
  }

  // Initialize System Tray
  try {
    createSystemTray(mainWindow);
  } catch (trayErr) {
    console.error('Tray init error (non-fatal):', trayErr);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  return mainWindow;
}

function createQuickReviewWindow(): BrowserWindow {
  if (quickReviewWindow && !quickReviewWindow.isDestroyed()) {
    if (quickReviewWindow.isMinimized()) quickReviewWindow.restore();
    quickReviewWindow.show();
    quickReviewWindow.focus();
    return quickReviewWindow;
  }

  const workArea = screen.getPrimaryDisplay().workArea;
  // Physical real-life iPhone 14/15/16 screen size on 96-DPI desktop monitor (6.1" => ~280 x 606 px, exact 390:844 ratio)
  const winWidth = 280;
  const winHeight = 606;
  const x = Math.max(workArea.x, workArea.x + workArea.width - winWidth - 8);
  const y = Math.max(workArea.y, workArea.y + Math.floor((workArea.height - winHeight) / 2));

  quickReviewWindow = new BrowserWindow({
    width: winWidth,
    height: winHeight,
    minWidth: winWidth,
    maxWidth: winWidth,
    minHeight: winHeight,
    maxHeight: winHeight,
    resizable: false,
    x,
    y,
    frame: false,
    alwaysOnTop: true,
    title: 'APEX Quick Review',
    icon: getAppIcon(),
    backgroundColor: '#F3F3F3',
    webPreferences: {
      preload: getPreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL || (process.env.NODE_ENV === 'development' ? 'http://localhost:5173' : undefined);
  if (devUrl) {
    const sep = devUrl.includes('?') ? '&' : '?';
    quickReviewWindow.loadURL(`${devUrl}${sep}mode=quick-review`);
  } else {
    const indexPath = path.join(__dirname, '../dist/index.html');
    quickReviewWindow.loadFile(indexPath, { query: { mode: 'quick-review' } });
  }

  quickReviewWindow.show();
  quickReviewWindow.focus();

  quickReviewWindow.webContents.on('did-finish-load', () => {
    if (quickReviewWindow && !quickReviewWindow.isDestroyed()) {
      quickReviewWindow.show();
      quickReviewWindow.focus();
    }
  });

  quickReviewWindow.on('closed', () => {
    quickReviewWindow = null;
  });

  return quickReviewWindow;
}

// Create System Tray with Show/Hide/Exit menu
function createSystemTray(win: BrowserWindow) {
  if (tray) return;

  const icon = getAppIcon();
  tray = new Tray(icon);
  tray.setToolTip('APEX Collaboration Platform');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Quick Review (300px)',
      click: () => {
        createQuickReviewWindow();
      }
    },
    { type: 'separator' },
    {
      label: 'Show APEX',
      click: () => {
        if (win.isMinimized()) win.restore();
        win.show();
        win.focus();
      }
    },
    {
      label: 'Hide APEX',
      click: () => {
        win.hide();
      }
    },
    { type: 'separator' },
    {
      label: 'Exit',
      click: () => {
        app.quit();
      }
    }
  ]);

  tray.setContextMenu(contextMenu);

  tray.on('click', () => {
    if (win.isVisible()) {
      win.hide();
    } else {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
  });

  // 8. Quick Review Desktop Widget
  ipcMain.on('open-quick-review', () => {
    createQuickReviewWindow();
  });

  ipcMain.on('close-quick-review', () => {
    if (quickReviewWindow && !quickReviewWindow.isDestroyed()) {
      quickReviewWindow.close();
    }
  });

  ipcMain.on('set-quick-review-opacity', (_event, opacity: number) => {
    if (quickReviewWindow && !quickReviewWindow.isDestroyed()) {
      const clamped = Math.min(1, Math.max(0.25, Number(opacity) || 1));
      quickReviewWindow.setOpacity(clamped);
    }
  });

  ipcMain.on('set-quick-review-pin', (_event, pinned: boolean) => {
    if (quickReviewWindow && !quickReviewWindow.isDestroyed()) {
      quickReviewWindow.setAlwaysOnTop(Boolean(pinned));
    }
  });

  ipcMain.on('focus-main-window', (_event, tab?: string) => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      createMainWindow();
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
      if (tab) {
        mainWindow.webContents.send('navigate-tab', tab);
      }
    }
  });
}

// Register IPC handlers
function setupIpcHandlers() {
  // 1. Desktop Notification
  ipcMain.on('show-notification', (_event, { title, body, data }) => {
    // Suppress OS toast notification when user is actively focused on an APEX window
    const anyFocused =
      (mainWindow && !mainWindow.isDestroyed() && mainWindow.isFocused() && !mainWindow.isMinimized()) ||
      (quickReviewWindow && !quickReviewWindow.isDestroyed() && quickReviewWindow.isFocused() && !quickReviewWindow.isMinimized());
    if (anyFocused) {
      return;
    }

    if (Notification.isSupported()) {
      const notif = new Notification({
        title: title || 'APEX Alert',
        body: body || '',
        icon: getAppIcon()
      });

      notif.on('click', () => {
        if (mainWindow) {
          if (mainWindow.isMinimized()) mainWindow.restore();
          if (!mainWindow.isVisible()) mainWindow.show();
          mainWindow.focus();
        }
      });

      notif.show();

      // Trigger taskbar flashing and attention if unfocused or minimized
      if (mainWindow && (!mainWindow.isFocused() || mainWindow.isMinimized())) {
        mainWindow.flashFrame(true);
        (mainWindow as any).requestUserAttention?.('critical');
      }
    }
  });

  // 2. Window Flashing
  ipcMain.on('flash-window', (_event, flag: boolean) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.flashFrame(flag);
      if (flag) {
        (mainWindow as any).requestUserAttention?.('critical');
      }
    }
  });

  // 3. Taskbar Overlay Badge
  ipcMain.on('set-badge', (_event, count: number) => {
    if (app.setBadgeCount) {
      app.setBadgeCount(count || 0);
    }

    if (process.platform === 'win32' && mainWindow && !mainWindow.isDestroyed()) {
      if (!count || count <= 0) {
        mainWindow.setOverlayIcon(null, '');
      } else {
        const badgeIcon = createBadgeImage(count);
        mainWindow.setOverlayIcon(badgeIcon, `${count} unread notifications`);
      }
    }
  });

  // 4. Shell Operations (Open Explorer for NAS/folder or external links)
  ipcMain.handle('open-path', async (_event, targetPath: string): Promise<string> => {
    try {
      if (!targetPath || typeof targetPath !== 'string') {
        return 'Invalid path';
      }

      const trimmed = targetPath.trim();

      // External HTTP/HTTPS/Mailto link
      if (/^(https?|mailto):/i.test(trimmed)) {
        await shell.openExternal(trimmed);
        return '';
      }

      // Windows filesystem or NAS UNC path
      const winPath = trimmed.replace(/\//g, '\\');
      if (fs.existsSync(winPath)) {
        const stat = fs.statSync(winPath);
        if (stat.isDirectory()) {
          const err = await shell.openPath(winPath);
          return err;
        } else {
          shell.showItemInFolder(winPath);
          return '';
        }
      } else {
        // Match F_Nas.FolderAsync: ensure target directory exists before opening Explorer
        const hasExt = /\.[a-z0-9]{2,6}$/i.test(winPath);
        if (!hasExt) {
          try {
            fs.mkdirSync(winPath, { recursive: true });
          } catch {
            // ignore if parent share is unreachable; shell.openPath will report error
          }
        }
        const err = await shell.openPath(winPath);
        return err;
      }
    } catch (err: any) {
      return err?.message || String(err);
    }
  });

  // 5. System / Outlook User Detection (matching F_Machine.OutlookEmail)
  ipcMain.handle('get-system-user', async (): Promise<string> => {
    const isEmail = (v?: string | null) => Boolean(v && v.includes('@') && v.includes('.'));

    // 1. whoami /upn
    try {
      const upn = await new Promise<string | null>((resolve) => {
        exec('whoami /upn', { timeout: 2000 }, (err, stdout) => {
          const val = !err && stdout ? stdout.trim() : '';
          resolve(isEmail(val) ? val : null);
        });
      });
      if (upn) return upn;
    } catch {
      // ignore
    }

    // 2. Office 16.0 Identity Registry + 3. Outlook COM Accounts (Windows)
    if (process.platform === 'win32') {
      try {
        const psScript = [
          '$regPath = "HKCU:\\Software\\Microsoft\\Office\\16.0\\Common\\Identity\\Identities";',
          'if (Test-Path $regPath) {',
          '  Get-ChildItem $regPath -ErrorAction SilentlyContinue | ForEach-Object {',
          '    $p = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue;',
          '    foreach ($v in @($p.EmailAddress, $p.Email, $p.UPN)) {',
          '      if ($v -and $v -match "@.+\\.") { Write-Output $v.Trim(); exit 0 }',
          '    }',
          '  }',
          '}',
          'try {',
          '  $ol = New-Object -ComObject Outlook.Application -ErrorAction Stop;',
          '  foreach ($acc in $ol.Session.Accounts) {',
          '    $smtp = $acc.SmtpAddress;',
          '    if ($smtp -and $smtp -match "@.+\\.") { Write-Output $smtp.Trim(); exit 0 }',
          '  }',
          '} catch {}',
        ].join(' ');
        const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
        const outlookEmail = await new Promise<string | null>((resolve) => {
          exec(`powershell -NoProfile -NonInteractive -EncodedCommand ${encoded}`, { timeout: 8000 }, (err, stdout) => {
            const line = !err && stdout ? stdout.split(/\r?\n/).map((s) => s.trim()).find((s) => isEmail(s)) : undefined;
            resolve(line || null);
          });
        });
        if (outlookEmail) return outlookEmail;
      } catch {
        // ignore
      }
    }

    const envUser = process.env.USERNAME || process.env.USER;
    if (envUser && envUser.trim()) {
      return envUser.trim();
    }

    try {
      const userInfo = os.userInfo();
      if (userInfo?.username && userInfo.username.trim()) {
        return userInfo.username.trim();
      }
    } catch {
      // ignore
    }

    return await new Promise<string>((resolve) => {
      exec('whoami', (err2, stdout2) => {
        if (!err2 && stdout2 && stdout2.trim()) {
          const raw = stdout2.trim();
          const parts = raw.split('\\');
          return resolve(parts[parts.length - 1]);
        }
        resolve('UnknownUser');
      });
    });
  });

  // 6. Native Remote Control (Windows user32.dll via persistent PowerShell stdin)
  let inputProc: ChildProcessByStdio<Writable, null, null> | null = null;
  const ensureInputHelper = (): ChildProcessByStdio<Writable, null, null> | null => {
    if (process.platform !== 'win32') return null;
    if (inputProc && !inputProc.killed) return inputProc;
    const psScript = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class ApexInput {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, int dx, int dy, int dwData, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
}
"@
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $p = $line.Split(' ')
  switch ($p[0]) {
    'M'  { [ApexInput]::SetCursorPos([int]$p[1], [int]$p[2]) | Out-Null }
    'LD' { [ApexInput]::SetCursorPos([int]$p[1], [int]$p[2]) | Out-Null; [ApexInput]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero) }
    'LU' { [ApexInput]::SetCursorPos([int]$p[1], [int]$p[2]) | Out-Null; [ApexInput]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero) }
    'RD' { [ApexInput]::SetCursorPos([int]$p[1], [int]$p[2]) | Out-Null; [ApexInput]::mouse_event(0x0008, 0, 0, 0, [UIntPtr]::Zero) }
    'RU' { [ApexInput]::SetCursorPos([int]$p[1], [int]$p[2]) | Out-Null; [ApexInput]::mouse_event(0x0010, 0, 0, 0, [UIntPtr]::Zero) }
    'W'  { [ApexInput]::mouse_event(0x0800, 0, 0, [int]$p[1], [UIntPtr]::Zero) }
    'KD' { [ApexInput]::keybd_event([byte][int]$p[1], 0, 0, [UIntPtr]::Zero) }
    'KU' { [ApexInput]::keybd_event([byte][int]$p[1], 0, 2, [UIntPtr]::Zero) }
  }
}
`;
    const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
    const proc = spawn('powershell.exe', ['-NoProfile', '-NoLogo', '-NonInteractive', '-EncodedCommand', encoded], {
      stdio: ['pipe', 'ignore', 'ignore'],
      windowsHide: true,
    });
    inputProc = proc;
    proc.on('exit', () => {
      if (inputProc === proc) inputProc = null;
    });
    return proc;
  };

  const stopInputHelper = () => {
    if (inputProc && !inputProc.killed) {
      try {
        inputProc.stdin.end();
        inputProc.kill();
      } catch {
        // ignore
      }
    }
    inputProc = null;
  };

  ipcMain.on('remote-control-event', (_event, evt: {
    type: 'move' | 'down' | 'up' | 'wheel' | 'keydown' | 'keyup';
    nx?: number;
    ny?: number;
    button?: number;
    deltaY?: number;
    keyCode?: number;
  }) => {
    const proc = ensureInputHelper();
    if (!proc || !proc.stdin.writable) return;
    const primary = screen.getPrimaryDisplay();
    const dipX = primary.bounds.x + (evt.nx ?? 0) * primary.bounds.width;
    const dipY = primary.bounds.y + (evt.ny ?? 0) * primary.bounds.height;
    const pt = screen.dipToScreenPoint({ x: Math.round(dipX), y: Math.round(dipY) });
    if (evt.type === 'move') {
      proc.stdin.write(`M ${pt.x} ${pt.y}\n`);
    } else if (evt.type === 'down') {
      proc.stdin.write(`${evt.button === 2 ? 'RD' : 'LD'} ${pt.x} ${pt.y}\n`);
    } else if (evt.type === 'up') {
      proc.stdin.write(`${evt.button === 2 ? 'RU' : 'LU'} ${pt.x} ${pt.y}\n`);
    } else if (evt.type === 'wheel') {
      const wheelDelta = (evt.deltaY ?? 0) > 0 ? -120 : 120;
      proc.stdin.write(`W ${wheelDelta}\n`);
    } else if (evt.type === 'keydown' && typeof evt.keyCode === 'number') {
      proc.stdin.write(`KD ${evt.keyCode}\n`);
    } else if (evt.type === 'keyup' && typeof evt.keyCode === 'number') {
      proc.stdin.write(`KU ${evt.keyCode}\n`);
    }
  });

  ipcMain.on('remote-control-stop', stopInputHelper);
  app.on('will-quit', stopInputHelper);

  // 7. Copy dropped file to NAS folder (creates directory if missing)
  ipcMain.handle('copy-to-nas', async (_event, payload: { folderPath: string; fileName: string; data: Uint8Array }): Promise<string> => {
    try {
      const folder = (payload?.folderPath || '').trim();
      const name = (payload?.fileName || '').trim();
      if (!folder || !name || !payload?.data) return 'Invalid payload';
      fs.mkdirSync(folder, { recursive: true });
      const destPath = path.join(folder, name);
      try {
        fs.writeFileSync(destPath, Buffer.from(payload.data));
        return '';
      } catch {
        const ext = path.extname(name);
        const base = path.basename(name, ext);
        const ts = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(2, 14);
        const fallback = path.join(folder, `${base}_${ts}${ext}`);
        fs.writeFileSync(fallback, Buffer.from(payload.data));
        return '';
      }
    } catch (err: any) {
      return err?.message || String(err);
    }
  });

  // 8. Quick Review Desktop Widget
  ipcMain.on('open-quick-review', () => {
    createQuickReviewWindow();
  });

  ipcMain.on('close-quick-review', () => {
    if (quickReviewWindow && !quickReviewWindow.isDestroyed()) {
      quickReviewWindow.close();
    }
  });

  ipcMain.on('set-quick-review-opacity', (_event, opacity: number) => {
    if (quickReviewWindow && !quickReviewWindow.isDestroyed()) {
      const clamped = Math.min(1, Math.max(0.25, Number(opacity) || 1));
      quickReviewWindow.setOpacity(clamped);
    }
  });

  ipcMain.on('set-quick-review-pin', (_event, pinned: boolean) => {
    if (quickReviewWindow && !quickReviewWindow.isDestroyed()) {
      quickReviewWindow.setAlwaysOnTop(Boolean(pinned));
    }
  });

  ipcMain.on('focus-main-window', (_event, tab?: string) => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      createMainWindow();
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
      if (tab) {
        mainWindow.webContents.send('navigate-tab', tab);
      }
    }
  });
}

// Single instance lock
const isDev = process.env.NODE_ENV !== 'production' || !!process.env.VITE_DEV_SERVER_URL;
const gotTheLock = isDev || app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  if (!isDev) {
    app.on('second-instance', (_event, argv) => {
      if (argv.includes('--quick-review')) {
        createQuickReviewWindow();
        return;
      }
      if (!mainWindow || mainWindow.isDestroyed()) {
        createMainWindow();
      }
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        if (!mainWindow.isVisible()) mainWindow.show();
        mainWindow.focus();
      }
    });
  }

  app.whenReady().then(() => {
    console.log('Electron app is ready!');
    if (process.platform === 'win32') {
      try {
        app.setAppUserModelId('com.rincovitch.apex');
      } catch (e) {
        console.error('setAppUserModelId error:', e);
      }
    }

    try {
      Menu.setApplicationMenu(null);
      session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
        try {
          const sources = await desktopCapturer.getSources({ types: ['screen'] });
          callback({ video: sources[0] });
        } catch {
          callback({});
        }
      });
      const openQuick = process.argv.includes('--quick-review');
      const openMain = process.argv.includes('--open-main') || !openQuick;
      if (openMain) {
        createMainWindow();
      }
      if (openQuick) {
        createQuickReviewWindow();
      }
      setupIpcHandlers();

      // Auto-close & relaunch immediately whenever local dist build updates OR NAS path.txt points to a newer exe
      const watchedIndex = path.join(__dirname, '../dist/index.html');
      const watchedMain = path.join(__dirname, 'main.js');
      const nasPathCandidates = [
        'Z:\\00. TOOLS\\00.R&D\\APP\\path.txt',
        path.join(path.dirname(path.dirname(process.execPath)), 'path.txt'),
      ];
      let relaunchScheduled = false;

      if (!process.env.VITE_DEV_SERVER_URL && fs.existsSync(watchedIndex)) {
        const initialIndexMtime = fs.statSync(watchedIndex).mtimeMs;
        const initialMainMtime = fs.existsSync(watchedMain) ? fs.statSync(watchedMain).mtimeMs : 0;
        const watchTimer = setInterval(() => {
          if (relaunchScheduled) return;
          try {
            const curIndex = fs.existsSync(watchedIndex) ? fs.statSync(watchedIndex).mtimeMs : initialIndexMtime;
            const curMain = fs.existsSync(watchedMain) ? fs.statSync(watchedMain).mtimeMs : initialMainMtime;
            if (curIndex > initialIndexMtime || curMain > initialMainMtime) {
              relaunchScheduled = true;
              clearInterval(watchTimer);
              setTimeout(() => {
                app.relaunch({ args: process.argv.slice(1) });
                app.exit(0);
              }, 1200);
            }
          } catch {
            // ignore transient file-write errors during rebuild
          }
        }, 2000);
      }

      // Watch shared NAS path.txt so updating path.txt automatically closes & relaunches all 30 machines
      if (app.isPackaged) {
        const currentExeNorm = path.resolve(process.execPath).toLowerCase();
        const nasTimer = setInterval(() => {
          if (relaunchScheduled) return;
          try {
            for (const cfgPath of nasPathCandidates) {
              if (!fs.existsSync(cfgPath)) continue;
              const targetExe = fs.readFileSync(cfgPath, 'utf8').replace(/^\uFEFF/, '').trim();
              if (!targetExe) continue;
              const targetNorm = path.resolve(targetExe).toLowerCase();
              if (targetNorm !== currentExeNorm && fs.existsSync(targetExe)) {
                relaunchScheduled = true;
                clearInterval(nasTimer);
                const hasMain = Boolean(mainWindow && !mainWindow.isDestroyed());
                const hasQuick = Boolean(quickReviewWindow && !quickReviewWindow.isDestroyed());
                const forwardArgs: string[] = [];
                if (hasQuick) forwardArgs.push('--quick-review');
                if (hasMain || !hasQuick) forwardArgs.push('--open-main');

                // Release single-instance lock BEFORE exiting and wait ~2s before launching new exe
                // so the new instance never collides with the outgoing process lock/userData.
                try {
                  app.releaseSingleInstanceLock();
                } catch {
                  // ignore
                }
                const argStr = forwardArgs.join(' ');
                const cmdLine = `ping -n 3 127.0.0.1 >nul & start "" "${targetExe}"${argStr ? ' ' + argStr : ''}`;
                const child = spawn('cmd.exe', ['/c', cmdLine], {
                  detached: true,
                  stdio: 'ignore',
                  windowsHide: true,
                });
                child.unref();
                app.exit(0);
                return;
              }
            }
          } catch {
            // ignore offline NAS errors
          }
        }, 15000);
      }
    } catch (err) {
      console.error('Error creating window or IPC:', err);
    }
  });

  // 8. Quick Review Desktop Widget
  ipcMain.on('open-quick-review', () => {
    createQuickReviewWindow();
  });

  ipcMain.on('close-quick-review', () => {
    if (quickReviewWindow && !quickReviewWindow.isDestroyed()) {
      quickReviewWindow.close();
    }
  });

  ipcMain.on('set-quick-review-opacity', (_event, opacity: number) => {
    if (quickReviewWindow && !quickReviewWindow.isDestroyed()) {
      const clamped = Math.min(1, Math.max(0.25, Number(opacity) || 1));
      quickReviewWindow.setOpacity(clamped);
    }
  });

  ipcMain.on('set-quick-review-pin', (_event, pinned: boolean) => {
    if (quickReviewWindow && !quickReviewWindow.isDestroyed()) {
      quickReviewWindow.setAlwaysOnTop(Boolean(pinned));
    }
  });

  ipcMain.on('focus-main-window', (_event, tab?: string) => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      createMainWindow();
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
      if (tab) {
        mainWindow.webContents.send('navigate-tab', tab);
      }
    }
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createMainWindow();
  }
});
