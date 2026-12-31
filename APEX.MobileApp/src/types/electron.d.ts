export interface NotifyNavPayload {
  tab?: string;
  notification?: any;
  taskId?: string;
  openMode?: 'chat' | 'files' | 'edit' | 'duplicate' | 'details';
  roomId?: string;
  borrowId?: string;
  meetingId?: string;
  leaveUserId?: string;
  highlightText?: string;
  date?: string;
}

export interface ElectronAPI {
  showNotification: (title: string, body: string, data?: any) => void;
  flashWindow: (flag: boolean) => void;
  setBadge: (count: number) => void;
  openPath: (path: string) => Promise<string>;
  getSystemUser: () => Promise<string>;
  sendRemoteControlEvent?: (evt: {
    type: 'move' | 'down' | 'up' | 'wheel' | 'keydown' | 'keyup';
    nx?: number;
    ny?: number;
    button?: number;
    deltaY?: number;
    keyCode?: number;
    monitorIndex?: number;
  }) => void;
  stopRemoteControl?: () => void;
  getMonitors?: () => Promise<Array<{
    index: number;
    name: string;
    x: number;
    y: number;
    width: number;
    height: number;
    is_primary: boolean;
    hmonitor?: number;
  }>>;
  resolveSharedMonitor?: (info: {
    label: string;
    width: number;
    height: number;
    displaySurface: string;
  }) => Promise<number | null>;
  copyToNas?: (payload: { folderPath: string; fileName: string; data: Uint8Array }) => Promise<string>;
  downloadUrlToNas?: (payload: {
    url: string;
    folderPath: string;
    fileName: string;
    skipIfExists?: boolean;
  }) => Promise<string>;
  openQuickReview?: () => void;
  closeQuickReview?: () => void;
  setQuickReviewOpacity?: (opacity: number) => void;
  setQuickReviewPin?: (pinned: boolean) => void;
  focusMainWindow?: (target?: string | NotifyNavPayload) => void;
  onNavigateTab?: (cb: (tab: string) => void) => () => void;
  onNavigatePayload?: (cb: (payload: NotifyNavPayload) => void) => () => void;
  isElectron: boolean;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}
