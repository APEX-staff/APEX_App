import { getSupabase } from '@/services/supabase';
import type { NotifyNavPayload } from '@/types/electron';

export const APEX_WEB_URL = 'https://apex-staff.github.io/APEX_App/';
const CHANNEL_NAME = 'apex-web-nav';

/**
 * Sends a deep-link navigation request to an already-open APEX Web tab for the same user.
 * Only opens a new browser tab if no Web tab acknowledges within 600ms.
 */
export async function openOrNavigateWeb(
  userId: string | undefined,
  params?: Record<string, string | undefined | null>
): Promise<'reused' | 'opened'> {
  const cleanParams: Record<string, string> = {};
  if (params) {
    Object.entries(params).forEach(([k, v]) => {
      if (v) cleanParams[k] = v;
    });
  }
  const qs = new URLSearchParams(cleanParams).toString();
  const url = qs ? `${APEX_WEB_URL}?${qs}` : APEX_WEB_URL;

  const openNewTab = () => {
    if (window.electronAPI?.openPath) {
      window.electronAPI.openPath(url);
    } else {
      window.open(url, 'apex_web_app', 'noopener');
    }
  };

  // Try navigating an already-open Web tab first via Supabase Realtime broadcast
  if (userId) {
    const reqId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const supabase = getSupabase();
    const reused = await new Promise<boolean>((resolve) => {
      let settled = false;
      const ch = supabase.channel(`${CHANNEL_NAME}-${userId}`, {
        config: { broadcast: { self: false } },
      });
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          supabase.removeChannel(ch);
        } catch {}
        resolve(ok);
      };
      const timer = setTimeout(() => finish(false), 600);
      ch.on('broadcast', { event: 'nav-ack' }, ({ payload }: any) => {
        if (payload?.reqId === reqId) finish(true);
      });
      ch.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          ch.send({
            type: 'broadcast',
            event: 'nav',
            payload: { reqId, userId, payload: cleanParams as NotifyNavPayload },
          });
        }
      });
    });
    if (reused) return 'reused';
  }

  openNewTab();
  return 'opened';
}

/**
 * Listener mounted on APEX Web (main app) so Quick Review / Desktop alerts
 * navigate the existing browser tab instead of opening duplicate tabs.
 */
export function subscribeWebNavBridge(
  userId: string,
  onNavigate: (payload: NotifyNavPayload) => void
): () => void {
  const supabase = getSupabase();
  const ch = supabase.channel(`${CHANNEL_NAME}-${userId}`, {
    config: { broadcast: { self: false } },
  });
  ch.on('broadcast', { event: 'nav' }, ({ payload }: any) => {
    if (!payload || payload.userId !== userId || !payload.reqId) return;
    ch.send({
      type: 'broadcast',
      event: 'nav-ack',
      payload: { reqId: payload.reqId },
    });
    try {
      window.focus();
    } catch {}
    if (payload.payload && typeof payload.payload === 'object') {
      onNavigate(payload.payload as NotifyNavPayload);
    }
  });
  ch.subscribe();
  return () => {
    try {
      supabase.removeChannel(ch);
    } catch {}
  };
}
