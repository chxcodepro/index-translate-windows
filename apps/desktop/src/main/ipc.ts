import { app, ipcMain } from "electron";
import { z } from "zod";

import type { BridgeStatus, ConnectionResult, RelaySettings } from "@windows-app/electron";
import { desktopChannels, portSchema, relaySettingsSchema } from "@windows-app/electron";

import { isTrustedUrl } from "#src/main/renderer-route.ts";

interface Actions {
  status: () => BridgeStatus;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  setPort: (port: number) => Promise<void>;
  setStartup: (enabled: boolean) => void;
  copyEndpoint: (protocol: "openai" | "deeplx" | "deepl") => Promise<void>;
  testConnection: () => Promise<ConnectionResult>;
  openLogs: () => Promise<void>;
  hide: () => void;
  setRelay: (settings: RelaySettings) => void;
  openWorkbench: () => void;
  loginDoubao: () => void;
  logoutDoubao: () => Promise<void>;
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
  handle(desktopChannels.copy, (value) =>
    actions.copyEndpoint(z.enum(["openai", "deeplx", "deepl"]).parse(value ?? "openai")),
  );
  handle(desktopChannels.test, actions.testConnection);
  handle(desktopChannels.logs, actions.openLogs);
  handle(desktopChannels.hide, actions.hide);
  handle(desktopChannels.relay, (value) => {
    actions.setRelay(relaySettingsSchema.parse(value));
    return actions.status();
  });
  handle(desktopChannels.workbench, actions.openWorkbench);
  handle(desktopChannels.doubaoLogin, () => {
    actions.loginDoubao();
    return actions.status();
  });
  handle(desktopChannels.doubaoLogout, async () => {
    await actions.logoutDoubao();
    return actions.status();
  });
};
