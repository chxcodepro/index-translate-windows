import { pathToFileURL } from "node:url";

import { net, protocol } from "electron";

import { parseRendererUrl, rendererFile } from "#src/main/renderer-route.ts";

const contentSecurityPolicy = [
  "default-src 'self'",
  "img-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join("; ");

export const serveRenderer = ({ rendererRoot }: { rendererRoot: string }) => {
  protocol.handle("https", async (request) => {
    const url = parseRendererUrl(request.url);
    if (!url) return net.fetch(request, { bypassCustomProtocolHandlers: true });
    const file = rendererFile(url, rendererRoot);
    if (!file) return new Response("Not found", { status: 404 });
    const response = await net.fetch(pathToFileURL(file).href);
    const headers = new Headers(response.headers);
    headers.set("content-security-policy", contentSecurityPolicy);
    return new Response(response.body, { headers, status: response.status });
  });
};
