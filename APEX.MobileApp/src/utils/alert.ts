/**
 * Sound & Desktop Notification Utilities
 */

// Synthesize pleasant chime using Web Audio API
export function playNotificationSound(): void {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;

    const ctx = new AudioContextClass();
    const now = ctx.currentTime;

    // Two harmonic chimes (note 1: 587.33Hz (D5), note 2: 880Hz (A5))
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(587.33, now);
    gain1.gain.setValueAtTime(0.15, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.35);

    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(880, now + 0.12);
    gain2.gain.setValueAtTime(0.2, now + 0.12);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.12);
    osc2.stop(now + 0.6);
  } catch (err) {
    console.warn('Audio alert not supported or blocked by browser policy:', err);
  }
}

// Request permission and display native Desktop Notification
export function triggerDesktopNotification(title: string, body?: string): void {
  try {
    // Suppress Windows desktop notification when the app window is focused
    if (typeof document !== 'undefined' && document.hasFocus()) {
      return;
    }

    // 1. Electron bridge if available
    const win = window as any;
    if (win.electronAPI?.showNotification) {
      win.electronAPI.showNotification({ title, body });
      return;
    }

    // 2. Standard Web Notification API
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'granted') {
        new Notification(title, {
          body: body || '',
          icon: '/favicon.ico'
        });
      } else if (Notification.permission !== 'denied') {
        Notification.requestPermission().then((permission) => {
          if (permission === 'granted') {
            new Notification(title, {
              body: body || '',
              icon: '/favicon.ico'
            });
          }
        });
      }
    }
  } catch (err) {
    console.warn('Desktop notification error:', err);
  }
}

export function notifyAlert(title: string, body?: string): void {
  playNotificationSound();
  triggerDesktopNotification(title, body);
}
