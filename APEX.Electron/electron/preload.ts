import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  showNotification: (title: string, body: string, data?: any): void => {
    ipcRenderer.send('show-notification', { title, body, data });
  },
  flashWindow: (flag: boolean): void => {
    ipcRenderer.send('flash-window', flag);
  },
  setBadge: (count: number): void => {
    ipcRenderer.send('set-badge', count);
  },
  openPath: (path: string): Promise<string> => {
    return ipcRenderer.invoke('open-path', path);
  },
  getSystemUser: (): Promise<string> => {
    return ipcRenderer.invoke('get-system-user');
  },
  sendRemoteControlEvent: (evt: any): void => {
    ipcRenderer.send('remote-control-event', evt);
  },
  stopRemoteControl: (): void => {
    ipcRenderer.send('remote-control-stop');
  },
  copyToNas: (payload: { folderPath: string; fileName: string; data: Uint8Array }): Promise<string> => {
    return ipcRenderer.invoke('copy-to-nas', payload);
  },
  isElectron: true
});
