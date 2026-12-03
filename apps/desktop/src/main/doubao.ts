import { EventEmitter } from "node:events";

import { BrowserWindow, session } from "electron";
import type { Cookie, Session } from "electron";
import { z } from "zod";

import type { DoubaoAccount } from "@windows-app/electron";

const origin = "https://www.doubao.com";
const loginUrl = `${origin}/chat/`;
const probeUrl = `${origin}/samantha/plugin/user_settings/get?frontend_source=1`;
const partition = "persist:doubao";
const loginCookies = ["sessionid", "sid_tt", "uid_tt"];
const loginExpired = 710012001;
const probeSchema = z.object({ code: z.number(), msg: z.string().optional() });
const windowPreferences = {
  partition,
  sandbox: true,
  contextIsolation: true,
  nodeIntegration: false,
};
type Logger = (message: string) => void;

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export class DoubaoSession extends EventEmitter {
  account: DoubaoAccount = { state: "checking", detail: "" };
  private readonly session: Session;
  private readonly agent: string;
  private readonly log: Logger;
  private window: BrowserWindow | null = null;
  private generation = 0;

  constructor(log: Logger) {
    super();
    this.log = log;
    this.session = session.fromPartition(partition);
    // The default agent advertises Electron and the app name, which sites read as an
    // embedded webview; sign-in and translation present the Chrome this window runs.
    this.agent = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome.split(".")[0]}.0.0.0 Safari/537.36`;
    this.session.setUserAgent(this.agent);
  }

  fetch = (url: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    headers.set("User-Agent", this.agent);
    return this.session.fetch(url, { ...init, headers, bypassCustomProtocolHandlers: true });
  };

  private set(account: DoubaoAccount) {
    this.account = account;
    this.emit("changed");
  }

  async refresh() {
    const run = ++this.generation;
    let account: DoubaoAccount;
    try {
      const cookies = await this.session.cookies.get({ domain: "doubao.com" });
      const names = new Set(cookies.filter((cookie) => cookie.value).map((cookie) => cookie.name));
      if (!loginCookies.every((name) => names.has(name))) {
        if (run === this.generation) this.set({ state: "signedOut", detail: "" });
        return;
      }
      if (run === this.generation) this.set({ state: "checking", detail: "" });
      const response = await this.fetch(probeUrl, {
        credentials: "include",
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(15_000),
      });
      const probe = probeSchema.safeParse(response.ok ? await response.json() : null);
      account = !probe.success
        ? { state: "unreachable", detail: `豆包返回 HTTP ${response.status}` }
        : probe.data.code === 0
          ? { state: "signedIn", detail: "" }
          : probe.data.code === loginExpired
            ? { state: "expired", detail: probe.data.msg ?? "" }
            : { state: "unreachable", detail: `错误码 ${probe.data.code} ${probe.data.msg ?? ""}` };
    } catch (error) {
      account = { state: "unreachable", detail: messageOf(error) };
    }
    if (run !== this.generation) return;
    this.log(`Doubao account: ${account.state}`);
    this.set(account);
  }

  openLogin() {
    if (this.window && !this.window.isDestroyed()) {
      this.window.show();
      this.window.focus();
      return;
    }
    const window = new BrowserWindow({
      width: 1100,
      height: 780,
      title: "登录豆包",
      autoHideMenuBar: true,
      webPreferences: windowPreferences,
    });
    this.window = window;
    window.webContents.setWindowOpenHandler(({ url }) =>
      url.startsWith("https://")
        ? {
            action: "allow",
            overrideBrowserWindowOptions: {
              autoHideMenuBar: true,
              webPreferences: windowPreferences,
            },
          }
        : { action: "deny" },
    );
    const signedIn = (_event: Electron.Event, cookie: Cookie, _cause: string, removed: boolean) => {
      if (removed || !loginCookies.includes(cookie.name)) return;
      void this.refresh().then(() => {
        if (this.account.state === "signedIn" && !window.isDestroyed()) window.close();
      });
    };
    this.session.cookies.on("changed", signedIn);
    window.on("closed", () => {
      this.session.cookies.removeListener("changed", signedIn);
      this.window = null;
      void this.refresh();
    });
    window.loadURL(loginUrl).catch((error: unknown) => {
      this.log(`Doubao sign-in page failed to load: ${messageOf(error)}`);
    });
  }

  async logout() {
    this.window?.close();
    await this.session.clearStorageData();
    this.generation++;
    this.log("Doubao account signed out");
    this.set({ state: "signedOut", detail: "" });
  }
}
