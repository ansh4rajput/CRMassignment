import { createCsrfMiddleware, createStart } from "@tanstack/react-start";

const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

/*
 * Important:
 * Do not convert server-function errors into HTML here.
 * TanStack Start server functions are RPC requests and the client expects
 * TanStack's response format. Returning an HTML error document from middleware
 * can make a recoverable server-function error look like a broken page.
 *
 * Catastrophic document/SSR failures are handled in src/server.ts instead.
 */
export const startInstance = createStart(() => ({
  requestMiddleware: [csrfMiddleware],
}));
