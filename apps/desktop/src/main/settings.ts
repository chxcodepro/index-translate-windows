import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

import { app } from "electron";

import type { RelaySettings } from "@windows-app/electron";
import { portSchema, relaySettingsSchema } from "@windows-app/electron";

import { defaultPort } from "#src/main/bridge.ts";

export const settingsDirectory = () => app.getPath("userData");
export const logFile = () => path.join(settingsDirectory(), "bridge.log");
export const log = (message: string) => {
  mkdirSync(settingsDirectory(), { recursive: true });
  const file = logFile();
  if (existsSync(file) && statSync(file).size > 2_000_000) renameSync(file, `${file}.previous`);
  appendFileSync(file, `${new Date().toISOString()} ${message}\n`, "utf8");
};

export const loadPort = () => {
  const file = path.join(settingsDirectory(), "settings.json");
  if (!existsSync(file)) return defaultPort;
  try {
    const value: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (typeof value === "object" && value !== null && "port" in value)
      return portSchema.parse(value.port);
    throw new Error("port missing");
  } catch {
    log("Invalid saved port; using default port");
    return defaultPort;
  }
};

export const savePort = (port: number) => {
  mkdirSync(settingsDirectory(), { recursive: true });
  writeFileSync(
    path.join(settingsDirectory(), "settings.json"),
    JSON.stringify({ port }, null, 2),
    "utf8",
  );
};

const relayFile = () => path.join(settingsDirectory(), "channels.json");
export const loadRelay = (): RelaySettings => {
  if (!existsSync(relayFile())) return relaySettingsSchema.parse({});
  try {
    return relaySettingsSchema.parse(JSON.parse(readFileSync(relayFile(), "utf8")));
  } catch {
    log("Invalid saved channel settings; using default channel settings");
    return relaySettingsSchema.parse({});
  }
};
export const saveRelay = (settings: RelaySettings) => {
  mkdirSync(settingsDirectory(), { recursive: true });
  writeFileSync(relayFile(), JSON.stringify(relaySettingsSchema.parse(settings), null, 2), "utf8");
};

const executable = () => process.env.PORTABLE_EXECUTABLE_FILE ?? process.execPath;
const loginSettings = () => ({
  path: executable(),
  args: ["--autostart"],
  name: "IndexTranslateBridge",
});
export const startupEnabled = () =>
  app
    .getLoginItemSettings(loginSettings())
    .launchItems.some(
      (item) => item.name === "IndexTranslateBridge" && item.scope === "user" && item.enabled,
    );
export const setStartup = (enabled: boolean) => {
  if (!app.isPackaged) throw new Error("请在打包后的 EXE 中设置开机自启。");
  app.setLoginItemSettings({ ...loginSettings(), openAtLogin: enabled, enabled });
  if (startupEnabled() !== enabled)
    throw new Error("开机自启设置未生效，请检查 Windows 启动应用设置。");
  log(`Launch at login: ${enabled}`);
};
