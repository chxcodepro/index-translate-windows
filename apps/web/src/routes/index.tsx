import { createFileRoute } from "@tanstack/react-router";
import { Check, Copy, FileText, Languages, LoaderCircle, Power, X } from "lucide-react";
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
        <div>
          <h1>Index Translate</h1>
          <span className="subtle">翻译代理</span>
        </div>
      </header>
      <section className="service-state" aria-label="服务状态">
        <div className="status-label">
          <span
            className={
              "status-dot " + (running ? "online" : state?.phase === "error" ? "failed" : "")
            }
          />
          <strong>{state ? labels[state.phase] : "正在读取状态"}</strong>
        </div>
        <button
          className="icon-button"
          aria-label={running ? "停止服务" : "启动服务"}
          title={running ? "停止服务" : "启动服务"}
          disabled={!state || switching}
          onClick={() => void run(() => (running ? desktop.stop() : desktop.start()))}
        >
          <Power size={18} />
        </button>
      </section>

      <section className="connection" aria-labelledby="endpoint-label">
        <label id="endpoint-label">API 接口地址</label>
        <div className="endpoint-box">
          <code>{state?.endpoint ?? "正在读取…"}</code>
          <button
            className="icon-button"
            aria-label={copied ? "已复制接口地址" : "复制接口地址"}
            title="复制接口地址"
            disabled={!state}
            onClick={() =>
              void run(async () => {
                await desktop.copyEndpoint();
                setCopied(true);
              })
            }
          >
            {copied ? <Check size={17} /> : <Copy size={17} />}
          </button>
        </div>
        <div className="model-row">
          <span>模型</span>
          <code>Index-Translate-35B-A3B</code>
        </div>
        <div className="model-row">
          <span>API Key</span>
          <code>1</code>
        </div>
      </section>
      <section className="settings" aria-label="运行设置">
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
            className="switch"
            checked={state?.launchAtLogin ?? false}
            disabled={busy || !state?.canSetStartup}
            onChange={(event) => void run(() => desktop.setStartup(event.target.checked))}
          />
        </label>
      </section>
      <div id="feedback" className="feedback" aria-live="polite">
        {changedPort && !validPort ? (
          <p className="error-message">端口需为 1024–65535 之间的整数。</p>
        ) : error || state?.error ? (
          <p className="error-message">{error || state?.error}</p>
        ) : result ? (
          <p className={result.ok ? "success-message" : "error-message"}>{result.message}</p>
        ) : testing ? (
          <p className="subtle">正在通过本地代理测试翻译…</p>
        ) : (
          <p className="subtle">
            {state
              ? "本次已处理 " +
                state.requests +
                " 次请求" +
                (state.active ? " · " + state.active + " 次进行中" : "")
              : ""}
          </p>
        )}
      </div>
      <div className="actions">
        <button
          className="primary-button"
          disabled={!running || testing || switching}
          onClick={() => void test()}
        >
          {testing && <LoaderCircle className="spinning" size={16} />}
          {testing ? "正在测试" : "测试连接"}
        </button>
        <button className="secondary-button" onClick={() => void run(() => desktop.hide())}>
          <X size={16} />
          转入后台
        </button>
      </div>
      <footer>
        <span>v{state?.version ?? "1.0.0"}</span>
        <button className="text-button" onClick={() => void run(() => desktop.openLogs())}>
          <FileText size={14} />
          查看日志
        </button>
      </footer>
    </main>
  );
};
export const Route = createFileRoute("/")({ component: HomePage });
