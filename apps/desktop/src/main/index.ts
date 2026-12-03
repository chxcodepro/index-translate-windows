import { mkdirSync } from "node:fs";
import path from "node:path";

import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  Menu,
  nativeImage,
  nativeTheme,
  net,
  shell,
  Tray,
} from "electron";
import { z } from "zod";

import type { BridgeStatus, ConnectionResult, RelaySettings } from "@windows-app/electron";
import { desktopChannels, portSchema, rendererOrigin } from "@windows-app/electron";

import { TranslationBridge } from "#src/main/bridge.ts";
import { DoubaoSession } from "#src/main/doubao.ts";
import { setupIpc } from "#src/main/ipc.ts";
import { loadRelayEngine } from "#src/main/relay.ts";
import { parseLoopbackOrigin } from "#src/main/renderer-route.ts";
import { serveRenderer } from "#src/main/renderer.ts";
import {
  loadPort,
  loadRelay,
  log,
  logFile,
  savePort,
  saveRelay,
  setStartup,
  startupEnabled,
} from "#src/main/settings.ts";
import { createMainWindow } from "#src/main/window.ts";

app.setName("Index Translate");
const userData =
  app.commandLine.getSwitchValue("user-data-dir") ||
  path.join(app.getPath("appData"), "IndexTranslateBridge");
mkdirSync(userData, { recursive: true });
app.setPath("userData", userData);
app.setAppUserModelId("io.chxpro.indextranslatebridge");
nativeTheme.themeSource = "system";
const devOrigin = process.env.ELECTRON_RENDERER_URL
  ? parseLoopbackOrigin(process.env.ELECTRON_RENDERER_URL)
  : null;
let window: BrowserWindow | null = null;
let tray: Tray | null = null;
let bridge: TranslationBridge;
let doubao: DoubaoSession;
let quitting = false;
let workbench: BrowserWindow | null = null;
const assetDirectory = app.isPackaged
  ? path.join(process.resourcesPath, "assets")
  : path.join(import.meta.dirname, "../../assets");

const status = (): BridgeStatus => ({
  phase: bridge.phase,
  port: bridge.port,
  endpoint: bridge.endpoint,
  error: bridge.error,
  requests: bridge.requests,
  active: bridge.active,
  launchAtLogin: app.isPackaged && startupEnabled(),
  canSetStartup: app.isPackaged,
  version: app.getVersion(),
  relay: bridge.relaySettings,
  doubao: doubao.account,
});

const open = () => {
  if (window && !window.isDestroyed()) {
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
    return;
  }
  window = createMainWindow({
    devOrigin,
    preload: path.join(import.meta.dirname, "../preload/index.cjs"),
    url: devOrigin ?? rendererOrigin + "/",
    icon: path.join(assetDirectory, "icon.ico"),
  });
  window.on("closed", () => {
    window = null;
  });
};

const showError = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  log(message);
  dialog.showErrorBox("Index Translate", message);
};
const act = (operation: () => void | Promise<unknown>) => {
  void Promise.resolve().then(operation).catch(showError);
};
const copyEndpoint = async (protocol: "openai" | "deeplx" | "deepl" = "openai") => {
  const paths = { openai: "/v1/chat/completions", deeplx: "/translate", deepl: "/v2/translate" };
  await clipboard.writeText(`http://127.0.0.1:${bridge.port}${paths[protocol]}`);
};
const copy = () => act(() => copyEndpoint());
const openLogs = async () => {
  const error = await shell.openPath(logFile());
  if (error) throw new Error(error);
};

const openWorkbench = () => {
  if (bridge.phase !== "running") throw new Error("请先启动本地服务。");
  if (workbench && !workbench.isDestroyed()) {
    workbench.show();
    workbench.focus();
    return;
  }
  const origin = `http://127.0.0.1:${bridge.port}`;
  workbench = new BrowserWindow({
    width: 1080,
    height: 800,
    minWidth: 480,
    minHeight: 600,
    title: "翻译工作台",
    autoHideMenuBar: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  workbench.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  workbench.webContents.on("will-navigate", (event, target) => {
    if (new URL(target).origin !== origin) event.preventDefault();
  });
  workbench.on("closed", () => {
    workbench = null;
  });
  void workbench.loadURL(origin + "/index.html").catch(showError);
};
const setRelay = (settings: RelaySettings) => {
  saveRelay(settings);
  bridge.configureRelay(settings);
  update();
};

const update = () => {
  const state = status();
  const busy = state.phase === "starting" || state.phase === "stopping";
  const running = state.phase === "running";
  tray?.setImage(
    nativeImage.createFromPath(
      path.join(assetDirectory, running ? "tray.png" : "tray-stopped.png"),
    ),
  );
  tray?.setToolTip(
    "Index Translate · " +
      (running ? "运行中 · " + state.port : state.phase === "error" ? "启动失败" : "已停止"),
  );
  tray?.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: (running ? "服务运行中" : busy ? "正在切换服务" : "服务已停止") + " · " + state.port,
        enabled: false,
      },
      { type: "separator" },
      { label: "打开状态面板", click: open },
      { label: "翻译工作台", enabled: running, click: () => act(openWorkbench) },
      { label: "复制接口地址", click: copy },
      {
        label: running ? "停止服务" : "启动服务",
        enabled: !busy,
        click: () => act(() => (running ? bridge.stop() : bridge.start())),
      },
      { type: "separator" },
      {
        label: "开机自启",
        type: "checkbox",
        checked: state.launchAtLogin,
        enabled: state.canSetStartup,
        click: (item) =>
          act(() => {
            setStartup(item.checked);
            update();
          }),
      },
      { label: "打开日志", click: () => act(openLogs) },
      { type: "separator" },
      { label: "退出", click: () => app.quit() },
    ]),
  );
  window?.webContents.send(desktopChannels.changed, state);
};

const setPort = async (port: number) => {
  portSchema.parse(port);
  if (bridge.phase === "starting" || bridge.phase === "stopping")
    throw new Error("服务正在切换，请稍后重试。");
  if (port === bridge.port) return;
  const running = bridge.phase === "running";
  savePort(port);
  await bridge.stop();
  workbench?.close();
  bridge.port = port;
  bridge.error = "";
  bridge.phase = "stopped";
  if (running) await bridge.start();
  update();
};

const upstreamFailure = z.object({ error: z.object({ message: z.string() }) });
const testConnection = async (): Promise<ConnectionResult> => {
  if (bridge.phase !== "running") return { ok: false, message: "请先启动本地服务。" };
  try {
    const response = await fetch(bridge.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: bridge.relaySettings.channel === "bilibili" ? bridge.relaySettings.model : "auto",
        messages: [
          {
            role: "system",
            content: "Translate into Simplified Chinese. Output only the translation.",
          },
          { role: "user", content: "Hello" },
        ],
        max_tokens: 64,
        stream: false,
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) {
      const failure = upstreamFailure.safeParse(await response.json().catch(() => null));
      return {
        ok: false,
        message:
          "连接测试失败：" +
          (failure.success
            ? failure.data.error.message
            : "HTTP " + response.status + "，可打开日志查看详情。"),
      };
    }
    const data: unknown = await response.json();
    if (
      typeof data === "object" &&
      data !== null &&
      "choices" in data &&
      Array.isArray(data.choices)
    ) {
      const text: unknown = data.choices[0]?.message?.content;
      if (typeof text === "string" && text.trim())
        return { ok: true, message: "连接成功 · " + text.trim() };
    }
    return { ok: false, message: "上游已响应，翻译内容为空，请重试。" };
  } catch (error) {
    return {
      ok: false,
      message: "连接测试失败：" + (error instanceof Error ? error.message : String(error)),
    };
  }
};

const start = async () => {
  log("Index Translate " + app.getVersion() + " starting");
  const fetcher = (url: string, init: RequestInit) =>
    net.fetch(url, { ...init, bypassCustomProtocolHandlers: true });
  const engineDirectory = app.isPackaged
    ? path.join(process.resourcesPath, "relay-engine")
    : path.join(import.meta.dirname, "../../../../vendor/relay-translate");
  doubao = new DoubaoSession(log);
  const relay = await loadRelayEngine(engineDirectory, fetcher, doubao.fetch, log);
  bridge = new TranslationBridge(loadPort(), fetcher, log, relay);
  bridge.configureRelay(loadRelay());
  if (!devOrigin) serveRenderer({ rendererRoot: path.join(import.meta.dirname, "../renderer") });
  setupIpc(devOrigin, {
    status,
    start: () => bridge.start(),
    stop: () => bridge.stop(),
    setPort,
    setStartup: (enabled) => {
      setStartup(enabled);
      update();
    },
    copyEndpoint,
    testConnection,
    openLogs,
    setRelay,
    openWorkbench,
    loginDoubao: () => doubao.openLogin(),
    logoutDoubao: () => doubao.logout(),
    hide: () => {
      window?.close();
    },
  });
  tray = new Tray(path.join(assetDirectory, "tray-stopped.png"));
  tray.on("click", open);
  bridge.on("changed", update);
  doubao.on("changed", update);
  update();
  void doubao.refresh();
  await bridge.start();
  if (!process.argv.includes("--autostart")) open();
  else if (bridge.phase === "error")
    tray.displayBalloon({
      title: "Index Translate 启动失败",
      content: bridge.error,
      iconType: "error",
    });
};

if (app.requestSingleInstanceLock()) {
  app
    .whenReady()
    .then(start)
    .catch((error) => {
      showError(error);
      app.exit(1);
    });
  app.on("second-instance", () => {
    if (bridge) open();
  });
  app.on("activate", () => {
    if (bridge) open();
  });
  app.on("window-all-closed", () => {
    /* The tray owns the service lifetime. */
  });
  app.on("before-quit", (event) => {
    if (quitting || !bridge) return;
    event.preventDefault();
    quitting = true;
    void bridge.stop().finally(() => {
      tray?.destroy();
      app.quit();
    });
  });
} else app.quit();
