import { handleRequest } from "./handler";
import { D1Store } from "./store";
import type { Env } from "./types";

export default {
  fetch(request, env, ctx) {
    return handleRequest(request, env, {
      store: new D1Store(env.DB),
      fetch: (input, init) => fetch(input, init),
      now: Date.now,
      waitUntil: (p) => ctx.waitUntil(p),
      log: (msg, data) => console.log(JSON.stringify({ msg, ...data })),
    });
  },
} satisfies ExportedHandler<Env>;
