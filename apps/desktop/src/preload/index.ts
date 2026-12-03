import { contextBridge, ipcRenderer } from "electron";

import type { DesktopApi } from "@windows-app/electron";
import {
  bridgeStatusSchema,
  connectionResultSchema,
  desktopBridgeGlobal,
  desktopChannels,
  versionsSchema,
} from "@windows-app/electron";

const desktop: DesktopApi = {
  versions: async () => versionsSchema.parse(await ipcRenderer.invoke(desktopChannels.versions)),
  status: async () => bridgeStatusSchema.parse(await ipcRenderer.invoke(desktopChannels.status)),
  start: async () => bridgeStatusSchema.parse(await ipcRenderer.invoke(desktopChannels.start)),
  stop: async () => bridgeStatusSchema.parse(await ipcRenderer.invoke(desktopChannels.stop)),
  setPort: async (port) =>
    bridgeStatusSchema.parse(await ipcRenderer.invoke(desktopChannels.port, port)),
  setStartup: async (enabled) =>
    bridgeStatusSchema.parse(await ipcRenderer.invoke(desktopChannels.startup, enabled)),
  copyEndpoint: (protocol) => ipcRenderer.invoke(desktopChannels.copy, protocol),
  testConnection: async () =>
    connectionResultSchema.parse(await ipcRenderer.invoke(desktopChannels.test)),
  openLogs: () => ipcRenderer.invoke(desktopChannels.logs),
  hide: () => ipcRenderer.invoke(desktopChannels.hide),
  setRelay: async (settings) =>
    bridgeStatusSchema.parse(await ipcRenderer.invoke(desktopChannels.relay, settings)),
  openWorkbench: () => ipcRenderer.invoke(desktopChannels.workbench),
  loginDoubao: async () =>
    bridgeStatusSchema.parse(await ipcRenderer.invoke(desktopChannels.doubaoLogin)),
  logoutDoubao: async () =>
    bridgeStatusSchema.parse(await ipcRenderer.invoke(desktopChannels.doubaoLogout)),
  onStatus: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, value: unknown) =>
      callback(bridgeStatusSchema.parse(value));
    ipcRenderer.on(desktopChannels.changed, listener);
    return () => {
      ipcRenderer.removeListener(desktopChannels.changed, listener);
    };
  },
};

contextBridge.exposeInMainWorld(desktopBridgeGlobal, desktop);
