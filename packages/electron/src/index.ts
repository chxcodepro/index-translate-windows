import { z } from "zod";

export const desktopBridgeGlobal = "desktop";

export const rendererHost = "app.localhost";
export const rendererOrigin = `https://${rendererHost}`;

export const desktopChannels = {
  versions: "desktop:versions",
  status: "bridge:status",
  changed: "bridge:changed",
  start: "bridge:start",
  stop: "bridge:stop",
  port: "bridge:port",
  startup: "bridge:startup",
  copy: "bridge:copy",
  test: "bridge:test",
  logs: "bridge:logs",
  hide: "bridge:hide",
  relay: "bridge:relay",
  workbench: "bridge:workbench",
  doubaoLogin: "doubao:login",
  doubaoLogout: "doubao:logout",
} as const;

export const portSchema = z.number().int().min(1024).max(65535);
export const relaySettingsSchema = z.object({
  channel: z
    .enum([
      "bilibili",
      "microsoft",
      "google",
      "volcengine",
      "doubao",
      "doubao-volcengine",
      "doubao-microsoft",
    ])
    .default("bilibili"),
  model: z
    .enum(["Index-Translate-35B-A3B", "Index-Translate-9B", "Index-Translate-2B"])
    .default("Index-Translate-35B-A3B"),
  fallback: z.boolean().default(true),
});
export type RelaySettings = z.infer<typeof relaySettingsSchema>;
export const doubaoAccountSchema = z.object({
  state: z.enum(["checking", "signedOut", "signedIn", "expired", "unreachable"]),
  detail: z.string(),
});
export type DoubaoAccount = z.infer<typeof doubaoAccountSchema>;
export const bridgeStatusSchema = z.object({
  phase: z.enum(["starting", "running", "stopping", "stopped", "error"]),
  port: portSchema,
  endpoint: z.string(),
  error: z.string(),
  requests: z.number(),
  active: z.number(),
  launchAtLogin: z.boolean(),
  canSetStartup: z.boolean(),
  version: z.string(),
  relay: relaySettingsSchema,
  doubao: doubaoAccountSchema,
});
export const connectionResultSchema = z.object({ ok: z.boolean(), message: z.string() });
export type BridgeStatus = z.infer<typeof bridgeStatusSchema>;
export type ConnectionResult = z.infer<typeof connectionResultSchema>;

export const versionsSchema = z.object({
  app: z.string(),
  chrome: z.string(),
  electron: z.string(),
  node: z.string(),
});

export type DesktopVersions = z.infer<typeof versionsSchema>;

export interface DesktopApi {
  versions: () => Promise<DesktopVersions>;
  status: () => Promise<BridgeStatus>;
  start: () => Promise<BridgeStatus>;
  stop: () => Promise<BridgeStatus>;
  setPort: (port: number) => Promise<BridgeStatus>;
  setStartup: (enabled: boolean) => Promise<BridgeStatus>;
  copyEndpoint: (protocol?: "openai" | "deeplx" | "deepl") => Promise<void>;
  testConnection: () => Promise<ConnectionResult>;
  openLogs: () => Promise<void>;
  hide: () => Promise<void>;
  setRelay: (settings: RelaySettings) => Promise<BridgeStatus>;
  openWorkbench: () => Promise<void>;
  loginDoubao: () => Promise<BridgeStatus>;
  logoutDoubao: () => Promise<BridgeStatus>;
  onStatus: (callback: (status: BridgeStatus) => void) => () => void;
}
