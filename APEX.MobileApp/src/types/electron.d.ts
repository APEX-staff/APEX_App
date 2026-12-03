export interface ElectronAPI {
  showNotification: (title: string, body: string, data?: any) => void;
  flashWindow: (flag: boolean) => void;
  setBadge: (count: number) => void;
  openPath: (path: string) => Promise<string>;
  getSystemUser: () => Promise<string>;
  isElectron: boolean;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}
