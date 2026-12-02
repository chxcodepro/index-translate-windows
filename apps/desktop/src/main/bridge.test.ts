import { expect, test } from "vite-plus/test";

import { TranslationBridge, clientAgent, defaultModel } from "./bridge.ts";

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
    expect(JSON.parse(String(sent?.body))).toMatchObject({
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
      expect(JSON.parse(String(init.body))).toMatchObject({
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
