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
  }) => void;
  stopRemoteControl?: () => void;
  copyToNas?: (payload: { folderPath: string; fileName: string; data: Uint8Array }) => Promise<string>;
  openQuickReview?: () => void;
  closeQuickReview?: () => void;
  setQuickReviewOpacity?: (opacity: number) => void;
  setQuickReviewPin?: (pinned: boolean) => void;
  focusMainWindow?: (tab?: string) => void;
  onNavigateTab?: (cb: (tab: string) => void) => () => void;
  isElectron: boolean;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}
