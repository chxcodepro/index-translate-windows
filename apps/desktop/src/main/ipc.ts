import { app, ipcMain } from "electron";
import { z } from "zod";

import type { BridgeStatus, ConnectionResult } from "@windows-app/electron";
import { desktopChannels, portSchema } from "@windows-app/electron";

import { isTrustedUrl } from "#src/main/renderer-route.ts";

interface Actions {
  status: () => BridgeStatus;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  setPort: (port: number) => Promise<void>;
  setStartup: (enabled: boolean) => void;
  copyEndpoint: () => void;
  testConnection: () => Promise<ConnectionResult>;
  openLogs: () => Promise<void>;
  hide: () => void;
}

export const setupIpc = (devOrigin: string | null, actions: Actions) => {
  const handle = (channel: string, action: (value: unknown) => unknown) => {
    ipcMain.handle(channel, (event, value: unknown) => {
      if (!isTrustedUrl(event.senderFrame?.url ?? "", devOrigin))
        throw new Error("Untrusted IPC sender");
      return action(value);
    });
  };
  handle(desktopChannels.versions, () => ({
    app: app.getVersion(),
    chrome: process.versions.chrome,
    electron: process.versions.electron,
    node: process.versions.node,
  }));
  handle(desktopChannels.status, actions.status);
  handle(desktopChannels.start, async () => {
    await actions.start();
    return actions.status();
  });
  handle(desktopChannels.stop, async () => {
    await actions.stop();
    return actions.status();
  });
  handle(desktopChannels.port, async (value) => {
    await actions.setPort(portSchema.parse(value));
    return actions.status();
  });
  handle(desktopChannels.startup, (value) => {
    actions.setStartup(z.boolean().parse(value));
    return actions.status();
  });
  handle(desktopChannels.copy, actions.copyEndpoint);
  handle(desktopChannels.test, actions.testConnection);
  handle(desktopChannels.logs, actions.openLogs);
  handle(desktopChannels.hide, actions.hide);
};
