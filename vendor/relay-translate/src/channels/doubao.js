import { CONFIG } from "../config.js";
import { upstreamFetch, UpstreamError } from "../http.js";

const ID = "doubao";
const STREAM_URL = "https://www.doubao.com/samantha/plugin/stream_article_translate";
// translate_service goes on the wire as a string; "1" is Doubao AI. The endpoint's "0" and
// "3" engines return the same text as the volcengine and microsoft channels, which reach
// those translators without a Doubao sign-in.
const SERVICE = "1";

// The server rejects batches past 100 items and truncates the output of batches past
// 10,000 characters; 50 items keeps a two-times margin under the item limit.
const MAX_ITEMS = 50;
const MAX_CHARS = 10_000;
// The whole batch streams back through one response, and the AI engine needs well over
// the machine-translation timeout to finish a 10,000-character batch.
const TIMEOUT_MS = 120_000;
// 2 is the AI reader scene. The server only accepts a number here: "2" answers 710010202.
const SCENE = 2;
const LOGIN_EXPIRED = 710012001;
const STREAM_ERROR = 710020702;

const LANGUAGES = [
  "en",
  "ar",
  "de",
  "es",
  "es-ES",
  "fil",
  "fr",
  "id",
  "it",
  "ja",
  "ko",
  "ms",
  "pt",
  "ru",
  "th",
  "uz",
  "vi",
  "zh",
  "zh-Hant",
];

let request;
export function setDoubaoFetch(fetcher) {
  request = fetcher;
}

function toDoubaoLang(tag) {
  if (tag === "zh-Hans") return "zh";
  if (LANGUAGES.includes(tag)) return tag;
  if (tag === "es-es") return "es-ES";
  if (tag === "tl") return "fil";
  const base = tag.split("-")[0];
  return LANGUAGES.includes(base) ? base : undefined;
}

function splitBatches(texts) {
  const batches = [];
  let start = 0;
  while (start < texts.length) {
    let end = start;
    let chars = 0;
    // A single over-long item still forms its own batch: the server truncates it, which
    // beats dropping it.
    while (
      end < texts.length &&
      end - start < MAX_ITEMS &&
      (end === start || chars + texts[end].length <= MAX_CHARS)
    ) {
      chars += texts[end].length;
      end++;
    }
    batches.push(texts.slice(start, end));
    start = end;
  }
  return batches;
}

function parseEvents(body) {
  const events = [];
  let event;
  let data = [];
  const dispatch = () => {
    if (data.length === 0) return;
    events.push({ event: event ?? "message", data: data.join("\n") });
    event = undefined;
    data = [];
  };
  for (const line of body.split(/\r\n|\r|\n/)) {
    if (line === "") {
      dispatch();
      continue;
    }
    if (line.startsWith(":")) continue;
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") event = value;
    else if (field === "data") data.push(value);
  }
  dispatch();
  return events;
}

function parseJson(text) {
  try {
    const value = JSON.parse(text);
    return typeof value === "object" && value !== null ? value : undefined;
  } catch {
    return undefined;
  }
}

function serverError(code, message) {
  if (code === LOGIN_EXPIRED) {
    return new UpstreamError("豆包未登录或登录已过期，请在 Index Translate 面板登录豆包账号。", {
      channel: ID,
      code: "doubao_login_required",
      detail: message,
    });
  }
  const reason = [code === undefined ? "" : `错误码 ${code}`, message ?? ""].filter(Boolean);
  return new UpstreamError(`豆包翻译失败${reason.length ? `：${reason.join("，")}` : ""}`, {
    channel: ID,
    code: "upstream_bad_response",
    detail: message,
  });
}

async function translateChunk(texts, target, signal) {
  const response = await upstreamFetch(STREAM_URL, {
    method: "POST",
    accept: "*/*",
    body: JSON.stringify({
      raw_text: texts,
      target_lang: target,
      translate_service: SERVICE,
      scene: SCENE,
      frontend_source: 1,
    }),
    channel: ID,
    signal,
    timeoutMs: TIMEOUT_MS,
    fetcher: request,
    credentials: "include",
  });
  let body;
  try {
    body = await response.text();
  } catch (error) {
    throw new UpstreamError(`豆包翻译流读取失败: ${error?.message || error}`, {
      channel: ID,
      code: "upstream_unreachable",
    });
  }

  // Rejections (sign-in, over-limit batches, malformed requests) arrive as one JSON object
  // with HTTP 200 instead of a stream.
  if (body.trimStart().startsWith("{")) {
    const frame = parseJson(body);
    throw serverError(frame?.code, frame?.msg);
  }

  const items = new Map();
  let done = false;
  for (const event of parseEvents(body)) {
    if (event.event === "done") {
      done = true;
      continue;
    }
    const frame = parseJson(event.data);
    if (event.event === "err") throw serverError(frame?.code ?? STREAM_ERROR, frame?.msg);
    if (event.event !== "json" || !frame) continue;
    if (typeof frame.code === "number" && frame.code !== 0) {
      throw serverError(frame.code, frame.msg);
    }
    for (const item of Array.isArray(frame.data?.items) ? frame.data.items : []) {
      if (!Number.isInteger(item?.index) || typeof item.res !== "string") continue;
      if (items.has(item.index)) continue;
      items.set(item.index, {
        text: item.res,
        detectedSourceLanguage: typeof item.detect_lang === "string" ? item.detect_lang : undefined,
      });
    }
  }

  // Answers carry their batch index and are placed by it, not by arrival order.
  const missing = texts.filter((_, index) => !items.has(index)).length;
  if (missing > 0) {
    throw new UpstreamError(done ? `豆包缺少 ${missing} 段译文` : "豆包翻译流在完成前中断", {
      channel: ID,
      code: "upstream_bad_response",
    });
  }
  return texts.map((_, index) => items.get(index));
}

export const doubao = {
  id: ID,
  kind: "mt",
  label: "豆包 AI 翻译",
  vendor: "Doubao",
  supports: { batch: true, html: false, autoDetect: true, maxBatch: MAX_ITEMS },
  defaultChunkChars: () => CONFIG.mtChunkChars,

  async translateBatch({ texts, target, signal }) {
    const lang = toDoubaoLang(target);
    if (!lang) {
      throw new UpstreamError(`豆包翻译不支持目标语言 ${target}`, {
        channel: ID,
        statusCode: 400,
        code: "unsupported_language",
      });
    }
    const results = [];
    for (const batch of splitBatches(texts)) {
      results.push(...(await translateChunk(batch, lang, signal)));
    }
    return results;
  },
};
