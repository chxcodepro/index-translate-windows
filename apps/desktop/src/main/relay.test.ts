import path from "node:path";

import { expect, test } from "vite-plus/test";
import { z } from "zod";

import { TranslationBridge, defaultModel } from "./bridge.ts";
import { loadRelayEngine } from "./relay.ts";

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

const engineDirectory = path.join(import.meta.dirname, "../../../../vendor/relay-translate");
const streamUrl = "https://www.doubao.com/samantha/plugin/stream_article_translate";
const doubaoRequest = z.strictObject({
  raw_text: z.array(z.string()),
  target_lang: z.string(),
  translate_service: z.string(),
  scene: z.number().int().min(1).max(6),
  frontend_source: z.literal(1),
});
const deeplAnswer = z.object({
  provider: z.string(),
  translations: z.array(z.object({ text: z.string(), detected_source_language: z.string() })),
});
const failure = z.object({ message: z.string() });

// doubao.com is an external service that needs a signed-in account. The fakes reproduce its
// wire format: an SSE stream of `event:json` frames whose data.items carry the batch index,
// closed by `event:done`, or a single JSON object with HTTP 200 when it rejects the request.
const stream = (frames: string[], lineEnd = "\n") =>
  new Response(frames.map((frame) => frame.replaceAll("\n", lineEnd)).join(""), {
    headers: { "Content-Type": "text/event-stream; charset=utf-8" },
  });
const itemsFrame = (items: { index: number; res: string; detect_lang: string }[]) =>
  `id:0\nevent:json\ndata:${JSON.stringify({ code: 0, msg: "success", data: { items } })}\n\n`;
const doneFrame = "event:done\ndata:\n\n";
const intoChinese = (text: string) => text.replaceAll(/[A-Za-z]/g, "译");

const startRelay = async (doubao: Fetcher) => {
  const relay = await loadRelayEngine(
    engineDirectory,
    async (url) => {
      throw new Error(`Unexpected machine-translation request to ${url}`);
    },
    doubao,
    () => {},
  );
  const bridge = new TranslationBridge(
    0,
    async () => {
      throw new Error("Unexpected Index request");
    },
    () => {},
    relay,
  );
  bridge.configureRelay({ channel: "doubao", model: defaultModel, fallback: false });
  await bridge.start();
  return bridge;
};

const translate = (bridge: TranslationBridge, body: Record<string, unknown>) =>
  fetch(`http://127.0.0.1:${bridge.port}/v2/translate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

test("Doubao batches stay within its limits and answers are placed by their index", async () => {
  const sent: { url: string; init: RequestInit; body: z.infer<typeof doubaoRequest> }[] = [];
  const bridge = await startRelay(async (url, init) => {
    if (typeof init.body !== "string") throw new Error("Expected a JSON request body");
    const body = doubaoRequest.parse(JSON.parse(init.body));
    sent.push({ url, init, body });
    const items = body.raw_text.map((text, index) => ({
      index,
      res: intoChinese(text),
      detect_lang: "en",
    }));
    return stream([itemsFrame(items.toReversed()), doneFrame]);
  });
  const text = Array.from(
    { length: 40 },
    (_, index) => `Paragraph ${index} explains the bridge in plain words, ${"again ".repeat(40)}`,
  ).join("\n\n");
  try {
    const response = await translate(bridge, { text: [text], target_lang: "ZH", model: "doubao" });
    expect(response.status).toBe(200);
    const answer = deeplAnswer.parse(await response.json());
    expect(answer.provider).toBe("doubao");
    expect(answer.translations).toEqual([
      { text: intoChinese(text), detected_source_language: "EN" },
    ]);
    expect(sent.length).toBeGreaterThan(1);
    for (const { url, init, body } of sent) {
      expect(url).toBe(streamUrl);
      expect(init.credentials).toBe("include");
      expect(body).toMatchObject({ target_lang: "zh", translate_service: "1" });
      expect(body.raw_text.length).toBeLessThanOrEqual(50);
      expect(body.raw_text.join("").length).toBeLessThanOrEqual(10_000);
    }
  } finally {
    await bridge.stop();
  }
});

test("each Doubao channel selects its own engine", async () => {
  const services: string[] = [];
  const bridge = await startRelay(async (_url, init) => {
    if (typeof init.body !== "string") throw new Error("Expected a JSON request body");
    const body = doubaoRequest.parse(JSON.parse(init.body));
    services.push(body.translate_service);
    const items = [{ index: 0, res: `${body.target_lang} 你好`, detect_lang: "en" }];
    // CRLF framing, as a line-normalising proxy would deliver it.
    return stream([itemsFrame(items), doneFrame], "\r\n");
  });
  try {
    for (const [model, service] of [
      ["doubao/mt", "1"],
      ["doubao-volcengine/mt", "0"],
      ["doubao-microsoft/mt", "3"],
    ]) {
      const response = await translate(bridge, {
        text: ["Hello"],
        target_lang: "ZH-HANT",
        model,
      });
      expect(response.status).toBe(200);
      expect(deeplAnswer.parse(await response.json()).translations[0]?.text).toBe("zh-Hant 你好");
      expect(services.at(-1)).toBe(service);
    }
  } finally {
    await bridge.stop();
  }
});

test("Doubao rejections reach the client with their reason", async () => {
  let reply = () => new Response("");
  const bridge = await startRelay(async () => reply());
  const cases: [string, () => Response, string][] = [
    [
      "signed out",
      // Captured from the live endpoint without a session on 2026-12-03.
      () =>
        Response.json({
          code: 710012001,
          msg: "登录已过期，请重新登录",
          message: "login invalid",
          error: { code: 710012001, message: "登录已过期，请重新登录", locale: "zh" },
        }),
      "登录豆包",
    ],
    [
      "stream error frame",
      () =>
        stream([
          `event:err\ndata:${JSON.stringify({ code: 710020702, msg: "not a valid Language string", data: null })}\n\n`,
        ]),
      "710020702",
    ],
    ["stream cut short", () => stream([]), "中断"],
  ];
  try {
    for (const [, respond, reason] of cases) {
      reply = respond;
      const response = await translate(bridge, {
        text: ["Hello"],
        target_lang: "ZH",
        model: "doubao/mt",
      });
      expect(response.ok).toBe(false);
      expect(failure.parse(await response.json()).message).toContain(reason);
    }
  } finally {
    await bridge.stop();
  }
});
