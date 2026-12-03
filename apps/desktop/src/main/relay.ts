import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { z } from "zod";

import type { RelaySettings } from "@windows-app/electron";

type Handler = (request: IncomingMessage, response: ServerResponse, body?: Buffer) => Promise<void>;
type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
export interface RelayAdapter {
  handle: Handler;
  configure: (settings: RelaySettings) => void;
}

export async function loadRelayEngine(
  directory: string,
  fetcher: Fetcher,
  doubaoFetcher: Fetcher,
  log: (message: string) => void,
): Promise<RelayAdapter> {
  const load = async (file: string): Promise<unknown> =>
    import(pathToFileURL(path.join(directory, file)).href);
  const factory = z
    .object({
      createRelayHandler: z.custom<(options: { publicDirectory: string }) => Handler>(
        (value) => typeof value === "function",
      ),
    })
    .parse(await load("server.js"));
  const http = z
    .object({
      setUpstreamFetch: z.custom<(fetcher: Fetcher) => void>(
        (value) => typeof value === "function",
      ),
    })
    .parse(await load("src/http.js"));
  const doubao = z
    .object({
      setDoubaoFetch: z.custom<(fetcher: Fetcher) => void>((value) => typeof value === "function"),
    })
    .parse(await load("src/channels/doubao.js"));
  const logger = z
    .object({
      setLogSink: z.custom<(writer: (message: string) => void) => void>(
        (value) => typeof value === "function",
      ),
    })
    .parse(await load("src/logger.js"));
  const config = z
    .object({
      CONFIG: z.custom<Record<string, unknown>>(
        (value) => typeof value === "object" && value !== null && !Array.isArray(value),
      ),
    })
    .parse(await load("src/config.js")).CONFIG;
  http.setUpstreamFetch(fetcher);
  doubao.setDoubaoFetch(doubaoFetcher);
  logger.setLogSink(log);
  config.accessToken = "";
  return {
    handle: factory.createRelayHandler({ publicDirectory: path.join(directory, "public") }),
    configure(settings) {
      config.defaultMtChannel = settings.channel;
      config.defaultLlmChannel = "bilibili";
      config.bilibiliModel = settings.model;
      config.fallback = settings.fallback;
    },
  };
}
