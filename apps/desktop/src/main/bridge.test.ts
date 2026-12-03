import { expect, test } from "vite-plus/test";

import { TranslationBridge, clientAgent, defaultModel } from "./bridge.ts";

const requestBody = (init?: RequestInit): unknown => {
  if (typeof init?.body !== "string") throw new Error("Expected a JSON request body");
  return JSON.parse(init.body);
};

test("browser requests use the public API headers and retain image input", async () => {
  let sent: RequestInit | undefined;
  let sentUrl = "";
  // The public API is external; its OpenAI response is fixed here.
  const bridge = new TranslationBridge(
    0,
    async (url, init) => {
      sent = init;
      sentUrl = url;
      return Response.json({ choices: [{ message: { content: "你好" } }] });
    },
    () => {},
  );
  await bridge.start();
  try {
    const content = [
      { type: "text", text: "Translate" },
      { type: "image_url", image_url: { url: "data:image/png;base64,example" } },
    ];
    const response = await fetch(bridge.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "chrome-extension://example",
        Authorization: "Bearer 1",
      },
      body: JSON.stringify({ model: defaultModel, messages: [{ role: "user", content }] }),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(sentUrl).toBe("https://index-translate.bilibili.com/v1/chat/completions");
    const headers = new Headers(sent?.headers);
    expect(headers.get("user-agent")).toBe(clientAgent);
    expect(headers.has("origin")).toBe(false);
    expect(headers.has("authorization")).toBe(false);
    expect(requestBody(sent)).toMatchObject({
      temperature: 0,
      chat_template_kwargs: { enable_thinking: false },
      messages: [{ role: "user", content }],
    });
  } finally {
    await bridge.stop();
  }
  expect(bridge.phase).toBe("stopped");
});

test("SSE bytes and explicit generation settings pass through unchanged", async () => {
  const sse = 'data: {"choices":[{"delta":{"content":"你好"}}]}\n\ndata: [DONE]\n\n';
  const bridge = new TranslationBridge(
    0,
    async (_url, init) => {
      expect(requestBody(init)).toMatchObject({
        temperature: 0.4,
        chat_template_kwargs: { enable_thinking: true },
        stream: true,
      });
      return new Response(sse, { headers: { "Content-Type": "text/event-stream" } });
    },
    () => {},
  );
  await bridge.start();
  try {
    const response = await fetch(bridge.endpoint, {
      method: "POST",
      body: JSON.stringify({
        model: defaultModel,
        stream: true,
        temperature: 0.4,
        chat_template_kwargs: { enable_thinking: true },
        messages: [],
      }),
    });
    expect(await response.text()).toBe(sse);
  } finally {
    await bridge.stop();
  }
});

test("Relay selection retains explicit Index models and the Responses payload", async () => {
  let sent: RequestInit | undefined;
  let sentUrl = "";
  let relayed = false;
  const bridge = new TranslationBridge(
    0,
    async (url, init) => {
      sentUrl = url;
      sent = init;
      return Response.json({ id: "response" });
    },
    () => {},
    {
      configure() {},
      async handle() {
        relayed = true;
      },
    },
  );
  bridge.configureRelay({ channel: "google", model: defaultModel, fallback: true });
  await bridge.start();
  const input = [
    {
      role: "user",
      content: [
        { type: "input_text", text: "Translate" },
        { type: "input_image", image_url: "data:image/png;base64,example" },
      ],
    },
  ];
  try {
    const response = await fetch(bridge.endpoint.replace("/chat/completions", "/responses"), {
      method: "POST",
      body: JSON.stringify({
        model: "Index-Translate-9B",
        input,
        temperature: 0.4,
        metadata: { job: "translation" },
        chat_template_kwargs: { enable_thinking: true },
      }),
    });
    expect(response.status).toBe(200);
    expect(relayed).toBe(false);
    expect(sentUrl).toBe("https://index-translate.bilibili.com/v1/responses");
    expect(requestBody(sent)).toEqual({
      model: "Index-Translate-9B",
      input,
      temperature: 0.4,
      metadata: { job: "translation" },
      chat_template_kwargs: { enable_thinking: true },
    });
  } finally {
    await bridge.stop();
  }
});

test("machine models reach Relay with the complete original messages", async () => {
  let body: unknown;
  let relayed = 0;
  const bridge = new TranslationBridge(
    0,
    async () => {
      throw new Error("Unexpected Index request");
    },
    () => {},
    {
      configure() {},
      async handle(_request, response, supplied) {
        relayed++;
        body = JSON.parse(supplied?.toString("utf8") ?? "null");
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ choices: [{ message: { content: "第一段\n\n第二段" } }] }));
      },
    },
  );
  await bridge.start();
  const messages = [
    { role: "system", content: "Translate into Chinese." },
    { role: "user", content: "First paragraph.\n\nSecond paragraph." },
  ];
  try {
    for (const model of ["google/mt", "doubao/mt", "doubao-volcengine/mt", "doubao-microsoft/mt"]) {
      const response = await fetch(bridge.endpoint, {
        method: "POST",
        body: JSON.stringify({ model, messages, stream: false }),
      });
      expect(response.status).toBe(200);
      expect(body).toEqual({ model, messages, stream: false });
    }
    expect(relayed).toBe(4);
    expect(bridge.requests).toBe(4);
  } finally {
    await bridge.stop();
  }
});
