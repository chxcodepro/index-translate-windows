import { EventEmitter, once } from "node:events";
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";

import type { RelaySettings } from "@windows-app/electron";

import type { RelayAdapter } from "./relay.ts";

export const defaultPort = 18765;
export const defaultModel = "Index-Translate-35B-A3B";
export const upstreamBase = "https://index-translate.bilibili.com/v1";
export const clientAgent = "Index-Translate-Client/1.0";
const models = [defaultModel, "Index-Translate-9B", "Index-Translate-2B"];
const paths = new Set(["/chat/completions", "/completions", "/responses"]);
type Phase = "starting" | "running" | "stopping" | "stopped" | "error";
type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
type Logger = (message: string) => void;

const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export class TranslationBridge extends EventEmitter {
  phase: Phase = "stopped";
  error = "";
  requests = 0;
  active = 0;
  private server: Server | null = null;
  private controllers = new Set<AbortController>();

  port: number;
  private fetcher: Fetcher;
  private log: Logger;
  relaySettings: RelaySettings = { channel: "bilibili", model: defaultModel, fallback: true };
  private relay?: RelayAdapter;
  constructor(port: number, fetcher: Fetcher, log: Logger, relay?: RelayAdapter) {
    super();
    this.port = port;
    this.fetcher = fetcher;
    this.log = log;
    this.relay = relay;
  }

  configureRelay(settings: RelaySettings) {
    this.relaySettings = settings;
    this.relay?.configure(settings);
    this.changed();
  }

  get endpoint() {
    return `http://127.0.0.1:${this.port}/v1/chat/completions`;
  }
  private changed() {
    this.emit("changed");
  }

  async start() {
    if (this.server || this.phase === "stopping") return;
    this.phase = "starting";
    this.error = "";
    this.changed();
    const server = createServer((request, response) => {
      void this.handle(request, response);
    });
    this.server = server;
    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(this.port, "127.0.0.1", () => {
          server.removeListener("error", reject);
          resolve();
        });
      });
      const address = server.address();
      if (address && typeof address === "object") this.port = address.port;
      server.on("error", (error) => {
        this.error = messageOf(error);
        this.log(`Listener error: ${this.error}`);
        this.changed();
      });
      this.phase = "running";
      this.log(`Listening on 127.0.0.1:${this.port}`);
    } catch (error) {
      this.server = null;
      this.phase = "error";
      this.error =
        object(error) && error.code === "EADDRINUSE"
          ? `端口 ${this.port} 已被占用，请更换端口后启动。`
          : `启动失败：${messageOf(error)}`;
      this.log(this.error);
    }
    this.changed();
  }

  async stop() {
    const server = this.server;
    if (!server || this.phase === "starting" || this.phase === "stopping") return;
    this.phase = "stopping";
    this.changed();
    for (const controller of this.controllers) controller.abort();
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
    this.server = null;
    this.phase = "stopped";
    this.error = "";
    this.log("Service stopped");
    this.changed();
  }

  private json(response: ServerResponse, status: number, value: unknown) {
    response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
    response.end(JSON.stringify(value));
  }

  private async handle(request: IncomingMessage, response: ServerResponse) {
    response.setHeader("Access-Control-Allow-Origin", "*");
    response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    response.setHeader("Access-Control-Allow-Headers", "*");
    response.setHeader("Access-Control-Allow-Private-Network", "true");
    response.setHeader("Access-Control-Max-Age", "86400");
    const pathname = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
    if (request.method === "OPTIONS") {
      response.writeHead(204);
      response.end();
      return;
    }
    if (request.method === "GET" && ["/v1/models", "/models"].includes(pathname)) {
      this.json(response, 200, {
        object: "list",
        data: [
          ...models,
          ...(this.relay
            ? [
                "auto",
                "bilibili/llm",
                "microsoft/mt",
                "google/mt",
                "volcengine/mt",
                "doubao/mt",
                "doubao-volcengine/mt",
                "doubao-microsoft/mt",
              ]
            : []),
        ].map((id) => ({
          id,
          object: "model",
          owned_by: id.includes("/") || id === "auto" ? "Relay" : "IndexTeam",
        })),
      });
      return;
    }
    if (request.method === "GET" && ["/", "/health"].includes(pathname)) {
      this.json(response, 200, {
        service: "Index Translate Bridge",
        status: this.phase,
        port: this.port,
      });
      return;
    }
    const route = pathname.startsWith("/v1/") ? pathname.slice(3) : pathname;
    if (this.relay && !paths.has(route)) {
      if (request.method === "POST") {
        this.requests++;
        this.active++;
        this.changed();
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          this.active--;
          this.changed();
        };
        response.once("finish", finish);
        response.once("close", finish);
      }
      await this.relay.handle(request, response);
      return;
    }
    if (request.method !== "POST" || !paths.has(route)) {
      this.json(response, 404, { error: { message: "接口不存在。" } });
      return;
    }
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(new Error("上游响应超时（120 秒）")),
      120_000,
    );
    this.controllers.add(controller);
    response.on("close", () => {
      if (!response.writableFinished) controller.abort();
    });
    this.requests += 1;
    this.active += 1;
    this.changed();
    const started = Date.now();
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of request) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      let payload: unknown;
      try {
        payload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        this.json(response, 400, { error: { message: "请求体需要有效的 JSON。" } });
        return;
      }
      if (!object(payload)) {
        this.json(response, 400, { error: { message: "请求体需要 JSON 对象。" } });
        return;
      }
      const model = typeof payload.model === "string" ? payload.model : "";
      const channelModel =
        /^(?:microsoft|google|volcengine|doubao(?:-volcengine|-microsoft)?|mt|llm|upstream|custom)(?:\/|$)/i.test(
          model,
        );
      const defaultMachine =
        (!model || model === "auto") && this.relaySettings.channel !== "bilibili";
      if (this.relay && route !== "/responses" && (channelModel || defaultMachine)) {
        await this.relay.handle(request, response, Buffer.from(JSON.stringify(payload)));
        return;
      }
      if (!model || model === "auto" || /^(?:bilibili|bili)(?:\/|$)/i.test(model))
        payload.model = this.relaySettings.model;
      const template = object(payload.chat_template_kwargs) ? payload.chat_template_kwargs : {};
      payload.chat_template_kwargs = { enable_thinking: false, ...template };
      if (payload.temperature === undefined || payload.temperature === null)
        payload.temperature = 0;
      const upstream = await this.fetcher(`${upstreamBase}${route}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": clientAgent },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const contentType = upstream.headers.get("content-type") ?? "application/json";
      if (!upstream.ok && !contentType.includes("json")) {
        await upstream.body?.cancel();
        this.json(response, upstream.status, {
          error: { message: `上游返回 HTTP ${upstream.status}，请稍后重试。` },
        });
      } else {
        response.writeHead(upstream.status, {
          "Content-Type": contentType,
          "Cache-Control": "no-cache",
          "X-Accel-Buffering": "no",
          ...(upstream.headers.has("retry-after")
            ? { "Retry-After": upstream.headers.get("retry-after") ?? "" }
            : {}),
        });
        const reader = upstream.body?.getReader();
        if (reader) {
          try {
            while (!response.destroyed) {
              const { done, value } = await reader.read();
              if (done) break;
              if (!response.write(Buffer.from(value)))
                await once(response, "drain", { signal: controller.signal });
            }
          } finally {
            reader.releaseLock();
          }
        }
        response.end();
      }
      this.log(`POST ${route} ${upstream.status} ${Date.now() - started}ms`);
    } catch (error) {
      if (!response.destroyed) {
        const message = controller.signal.aborted
          ? "连接已取消或上游响应超时，请重试。"
          : `连接上游失败：${messageOf(error)}`;
        if (response.headersSent) response.destroy();
        else this.json(response, 502, { error: { message } });
        this.log(message);
      }
    } finally {
      clearTimeout(timeout);
      this.controllers.delete(controller);
      this.active -= 1;
      this.changed();
    }
  }
}
