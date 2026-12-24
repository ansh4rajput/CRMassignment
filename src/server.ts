import "./lib/error-capture";
import { withCrmRequest } from "./lib/crm-request.server";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (module) => (module.default ?? module) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

function isServerFunctionRequest(request: Request): boolean {
  const pathname = new URL(request.url).pathname;
  return pathname === "/_serverFn" || pathname.startsWith("/_serverFn/");
}

function isDocumentRequest(request: Request): boolean {
  if (request.method !== "GET" || isServerFunctionRequest(request)) return false;

  const destination = request.headers.get("sec-fetch-dest");
  if (destination && destination !== "document" && destination !== "iframe") {
    return false;
  }

  const accept = request.headers.get("accept") ?? "";
  return accept.includes("text/html");
}

// h3 can turn an in-handler SSR throw into a normal JSON 500 response such as
// {"unhandled":true,"message":"HTTPError"}. Only replace that response for
// real HTML document requests. Never rewrite server-function/RPC responses.
async function normalizeCatastrophicSsrResponse(
  request: Request,
  response: Response,
): Promise<Response> {
  if (!isDocumentRequest(request) || response.status < 500) return response;

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));

  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    return withCrmRequest(async () => {
      try {
        const handler = await getServerEntry();
        const response = await handler.fetch(request, env, ctx);
        return await normalizeCatastrophicSsrResponse(request, response);
      } catch (error) {
        console.error(error);

        // Let the runtime/TanStack preserve the correct protocol for RPC/API
        // requests. An HTML document is only appropriate for a browser page load.
        if (!isDocumentRequest(request)) {
          throw error;
        }

        return new Response(renderErrorPage(), {
          status: 500,
          headers: { "content-type": "text/html; charset=utf-8" },

    });
    }
    });
  },
};