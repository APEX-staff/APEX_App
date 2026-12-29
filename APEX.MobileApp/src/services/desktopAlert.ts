/**
 * Universal Desktop & Web Notification and Alert Service for APEX
 */

export interface DesktopAlertOptions {
  title: string;
  body: string;
  data?: any;
  badgeCount?: number;
  playChime?: boolean;
  flash?: boolean;
  onClick?: () => void;
}

/**
 * Checks if running inside the native Electron desktop environment
 */
export function isElectronEnvironment(): boolean {
  return typeof window !== 'undefined' && Boolean(window.electronAPI?.isElectron);
}

/**
 * Plays an unobtrusive, pleasant dual-tone chime (800Hz - 1200Hz)
 * synthesized natively using the Web Audio API without requiring any external audio files.
 */
export function playNotificationChime(volume = 0.25): void {
  try {
    if (typeof window === 'undefined') return;

    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;

    const ctx = new AudioContextClass();
    const now = ctx.currentTime;

    // Harmonic 1: 880Hz (A5 fundamental chime)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(880, now);

    gain1.gain.setValueAtTime(0.0001, now);
    gain1.gain.exponentialRampToValueAtTime(volume * 0.8, now + 0.02);
    gain1.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);

    osc1.connect(gain1);
    gain1.connect(ctx.destination);

    // Harmonic 2: 1175Hz (D6 bright acoustic chime shimmer)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(1174.66, now + 0.07);

    gain2.gain.setValueAtTime(0.0001, now);
    gain2.gain.setValueAtTime(0.0001, now + 0.07);
    gain2.gain.exponentialRampToValueAtTime(volume, now + 0.09);
    gain2.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);

    osc2.connect(gain2);
    gain2.connect(ctx.destination);

    // Trigger tones
    osc1.start(now);
    osc1.stop(now + 0.36);
    osc2.start(now + 0.07);
    osc2.stop(now + 0.46);

    // Auto cleanup AudioContext
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 600);
  } catch (err) {
    console.warn('[desktopAlert] Chime synthesis failed:', err);
  }
}

/**
 * Dispatches a native Electron notification or browser notification with optional chime and taskbar attention.
 */
export async function sendDesktopAlert(options: DesktopAlertOptions): Promise<void> {
  const {
    title,
    body,
    data,
    badgeCount,
    playChime = true,
    flash = true,
    onClick
  } = options;

  const isFocused = typeof document !== 'undefined' && document.hasFocus();

  // 1. Play chime audio if enabled
  if (playChime && !isFocused) {
    playNotificationChime();
  }

  // Always keep badge updated even when focused
  if (isElectronEnvironment() && window.electronAPI && typeof badgeCount === 'number') {
    window.electronAPI.setBadge(badgeCount);
  }

  // Suppress Windows desktop popup & taskbar flash when the app window is currently focused
  if (isFocused) {
    return;
  }

  // 2. Native Electron path
  if (isElectronEnvironment() && window.electronAPI) {
    window.electronAPI.showNotification(title, body, data);

    if (flash) {
      window.electronAPI.flashWindow(true);
    }
    return;
  }

  // 3. Web Browser fallback
  if (typeof window !== 'undefined' && 'Notification' in window) {
    try {
      if (Notification.permission === 'default') {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') return;
      }

      if (Notification.permission === 'granted') {
        const notif = new Notification(title, {
          body,
          data,
          icon: '/icon.png'
        });

        if (onClick) {
          notif.onclick = () => {
            window.focus();
            onClick();
          };
        }
      }
    } catch (err) {
      console.warn('[desktopAlert] Web notification failed:', err);
    }
  }
}

/**
 * Sets the desktop taskbar badge count or dock counter
 */
export function updateTaskbarBadge(count: number): void {
  if (isElectronEnvironment() && window.electronAPI) {
    window.electronAPI.setBadge(count);
  }
}

/**
 * Triggers or clears window frame flashing / taskbar attention
 */
export function flashAppWindow(flag = true): void {
  if (isElectronEnvironment() && window.electronAPI) {
    window.electronAPI.flashWindow(flag);
  }
}

/**
 * Requests the system shell to open a file/folder in Windows Explorer, or open a URL
 */
export async function openSystemExplorer(targetPath: string): Promise<string> {
  if (isElectronEnvironment() && window.electronAPI) {
    return await window.electronAPI.openPath(targetPath);
  }

  // Fallback in web browser
  if (typeof window !== 'undefined') {
    window.open(targetPath, '_blank');
    return '';
  }
  return 'Shell operation not supported in this environment';
}

/**
 * Detects current system user (Windows username or fallback)
 */
export async function fetchSystemUsername(): Promise<string> {
  if (isElectronEnvironment() && window.electronAPI) {
    return await window.electronAPI.getSystemUser();
  }
  return 'WebUser';
}
