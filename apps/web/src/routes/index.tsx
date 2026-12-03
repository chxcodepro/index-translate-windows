import { createFileRoute } from "@tanstack/react-router";
import {
  ArrowUpRight,
  Check,
  Copy,
  FileText,
  Languages,
  LoaderCircle,
  Power,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";

import type { BridgeStatus, ConnectionResult } from "@windows-app/electron";

import "#src/styles/bridge.css";

const labels = {
  starting: "正在启动",
  running: "本地服务已就绪",
  stopping: "正在停止",
  stopped: "服务已停止",
  error: "启动失败",
};
const channels = [
  { id: "bilibili", label: "B站 Index-Translate" },
  { id: "microsoft", label: "微软 Edge" },
  { id: "google", label: "Google" },
  { id: "volcengine", label: "火山引擎" },
  { id: "doubao", label: "豆包 AI" },
  { id: "doubao-volcengine", label: "豆包 · 火山引擎" },
  { id: "doubao-microsoft", label: "豆包 · 微软" },
] as const;
const accountLabels = {
  checking: "正在检测",
  signedOut: "未登录",
  signedIn: "已登录",
  expired: "登录已过期",
  unreachable: "无法检测",
};
const models = ["Index-Translate-35B-A3B", "Index-Translate-9B", "Index-Translate-2B"] as const;
const messageOf = (reason: unknown) =>
  (reason instanceof Error ? reason.message : String(reason)).replace(
    /^Error invoking remote method '[^']+': (?:Error: )?/,
    "",
  );

const HomePage = () => {
  const [state, setState] = useState<BridgeStatus | null>(null);
  const [port, setPort] = useState("");
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [result, setResult] = useState<ConnectionResult | null>(null);
  const [error, setError] = useState("");
  const [protocol, setProtocol] = useState<"openai" | "deeplx" | "deepl">("openai");
  const desktop = window.desktop;

  useEffect(() => {
    if (!desktop) return;
    let disposed = false;
    const update = (next: BridgeStatus) => {
      if (!disposed) setState(next);
    };
    const unsubscribe = desktop.onStatus(update);
    desktop
      .status()
      .then(update)
      .catch((reason: unknown) => {
        if (!disposed) setError(messageOf(reason));
      });
    return () => {
      disposed = true;
      unsubscribe();
    };
  }, [desktop]);
  useEffect(() => {
    if (state) setPort(String(state.port));
  }, [state?.port]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [copied]);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  };
  const test = async () => {
    if (!desktop) return;
    setTesting(true);
    setResult(null);
    try {
      setResult(await desktop.testConnection());
    } catch (reason) {
      setResult({ ok: false, message: messageOf(reason) });
    } finally {
      setTesting(false);
    }
  };
  const switching = busy || state?.phase === "starting" || state?.phase === "stopping";
  const running = state?.phase === "running";
  const changedPort = state && port !== String(state.port);
  const validPort = /^\d+$/.test(port) && Number(port) >= 1024 && Number(port) <= 65535;
  const endpoint = !state
    ? "正在读取…"
    : protocol === "openai"
      ? state.endpoint
      : "http://127.0.0.1:" + state.port + (protocol === "deeplx" ? "/translate" : "/v2/translate");
  const selectedModel = state?.relay.channel === "bilibili" ? state.relay.model : "auto";

  if (!desktop)
    return (
      <main className="bridge-panel">
        <h1>Index Translate</h1>
        <p>请运行 Windows 程序打开状态面板。</p>
      </main>
    );
  return (
    <main className="bridge-panel">
      <header className="app-heading">
        <div className="app-mark">
          <Languages size={24} strokeWidth={1.8} />
        </div>
        <div className="heading-text">
          <h1>Index Translate</h1>
          <div className="status-label">
            <span
              className={
                "status-dot " + (running ? "online" : state?.phase === "error" ? "failed" : "")
              }
            />
            {state ? labels[state.phase] : "正在读取状态"}
          </div>
        </div>
        <button
          className="secondary-button service-toggle"
          disabled={!state || switching}
          onClick={() => void run(() => (running ? desktop.stop() : desktop.start()))}
        >
          <Power size={16} />
          {running ? "停止服务" : "启动服务"}
        </button>
      </header>
      <div className="panel-columns">
        <section className="connection" aria-labelledby="endpoint-label">
          <div className="section-heading">
            <h2 id="endpoint-label">接入客户端</h2>
            <select
              aria-label="接口协议"
              value={protocol}
              onChange={(event) => {
                const value = event.target.value;
                if (value === "openai" || value === "deeplx" || value === "deepl") {
                  setProtocol(value);
                  setCopied(false);
                }
              }}
            >
              <option value="openai">OpenAI</option>
              <option value="deeplx">DeepLX</option>
              <option value="deepl">DeepL</option>
            </select>
          </div>
          <div className="endpoint-box">
            <code>{endpoint}</code>
          </div>
          <div className="connection-details">
            <div>
              <span>模型</span>
              <code>{selectedModel}</code>
            </div>
            <div>
              <span>API Key</span>
              <code>1</code>
            </div>
          </div>
          <button
            className="primary-button copy-button"
            aria-label={copied ? "已复制接口地址" : "复制接口地址"}
            disabled={!state || busy}
            onClick={() =>
              void run(async () => {
                await desktop.copyEndpoint(protocol);
                setCopied(true);
              })
            }
          >
            {copied ? <Check size={17} /> : <Copy size={17} />}
            {copied ? "已复制地址" : "复制接口地址"}
          </button>
          <div className="actions">
            <button
              className="secondary-button"
              disabled={!running || testing || switching}
              onClick={() => void test()}
            >
              {testing ? <LoaderCircle className="spinning" size={16} /> : <Power size={16} />}
              {testing ? "正在测试" : "测试连接"}
            </button>
            <button
              className="secondary-button"
              disabled={!running || switching}
              onClick={() => void run(() => desktop.openWorkbench())}
            >
              翻译工作台
              <ArrowUpRight size={16} />
            </button>
          </div>
          <div id="feedback" className="feedback" aria-live="polite">
            {changedPort && !validPort ? (
              <p className="error-message">端口需为 1024–65535 之间的整数。</p>
            ) : error || state?.error ? (
              <p className="error-message">{error || state?.error}</p>
            ) : testing ? (
              <p className="subtle">正在通过本地代理测试翻译…</p>
            ) : result ? (
              <p className={result.ok ? "success-message" : "error-message"}>{result.message}</p>
            ) : null}
          </div>
          <p className="request-count">
            {state
              ? "已处理 " +
                state.requests +
                " 次请求" +
                (state.active ? " · " + state.active + " 次进行中" : "")
              : "正在读取服务状态"}
          </p>
        </section>
        <section className="settings" aria-labelledby="settings-label">
          <h2 id="settings-label">服务设置</h2>
          <div className="field">
            <label htmlFor="channel">翻译渠道</label>
            <select
              id="channel"
              value={state?.relay.channel ?? "bilibili"}
              disabled={!state || switching}
              onChange={(event) => {
                const channel = channels.find((item) => item.id === event.target.value);
                if (state && channel)
                  void run(() => desktop.setRelay({ ...state.relay, channel: channel.id }));
              }}
            >
              {channels.map((channel) => (
                <option key={channel.id} value={channel.id}>
                  {channel.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="model">默认模型</label>
            <select
              id="model"
              value={state?.relay.channel === "bilibili" ? state.relay.model : "mt"}
              disabled={!state || switching || state.relay.channel !== "bilibili"}
              onChange={(event) => {
                const model = models.find((item) => item === event.target.value);
                if (state && model) void run(() => desktop.setRelay({ ...state.relay, model }));
              }}
            >
              {state?.relay.channel === "bilibili" ? (
                models.map((model) => <option key={model}>{model}</option>)
              ) : (
                <option value="mt">机器翻译</option>
              )}
            </select>
          </div>
          <div className="setting-row account-row">
            <span>豆包账号</span>
            <div className="account-controls">
              <span
                className={
                  "account-state " +
                  (state?.doubao.state === "signedIn"
                    ? "success-message"
                    : state?.doubao.state === "expired" || state?.doubao.state === "unreachable"
                      ? "error-message"
                      : "subtle")
                }
                title={state?.doubao.detail || undefined}
              >
                {state ? accountLabels[state.doubao.state] : "正在读取"}
              </span>
              <button
                className="small-button"
                disabled={!state || busy || state.doubao.state === "checking"}
                onClick={() =>
                  void run(() =>
                    state?.doubao.state === "signedIn"
                      ? desktop.logoutDoubao()
                      : desktop.loginDoubao(),
                  )
                }
              >
                {state?.doubao.state === "signedIn" ? "退出登录" : "登录"}
              </button>
            </div>
          </div>
          <label className="setting-row">
            <span>机器翻译回退</span>
            <input
              type="checkbox"
              role="switch"
              className="switch"
              checked={state?.relay.fallback ?? true}
              disabled={!state || switching}
              onChange={(event) => {
                if (state)
                  void run(() =>
                    desktop.setRelay({ ...state.relay, fallback: event.target.checked }),
                  );
              }}
            />
          </label>
          <div className="setting-row">
            <label htmlFor="port">监听端口</label>
            <div className="port-controls">
              <input
                id="port"
                type="number"
                min="1024"
                max="65535"
                inputMode="numeric"
                value={port}
                disabled={switching || !state}
                onChange={(event) => setPort(event.target.value)}
                aria-invalid={Boolean(changedPort && !validPort)}
                aria-describedby="feedback"
              />
              <button
                className="small-button"
                disabled={!changedPort || !validPort || switching}
                onClick={() =>
                  void run(async () => {
                    await desktop.setPort(Number(port));
                    setResult(null);
                  })
                }
              >
                应用
              </button>
            </div>
          </div>
          <label className="setting-row startup-row">
            <span>开机自启</span>
            <input
              type="checkbox"
              role="switch"
              className="switch"
              checked={state?.launchAtLogin ?? false}
              disabled={busy || !state?.canSetStartup}
              onChange={(event) => void run(() => desktop.setStartup(event.target.checked))}
            />
          </label>
        </section>
      </div>
      <footer>
        <span>v{state?.version ?? "1.1.0"}</span>
        <div className="footer-actions">
          <button className="text-button" onClick={() => void run(() => desktop.openLogs())}>
            <FileText size={14} />
            查看日志
          </button>
          <button className="secondary-button" onClick={() => void run(() => desktop.hide())}>
            <X size={15} />
            转入后台
          </button>
        </div>
      </footer>
    </main>
  );
};
export const Route = createFileRoute("/")({ component: HomePage });
