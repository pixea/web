// Miniflare entry point only. Observe the actual bucket calls made by the
// bundled Worker, without counting fixture writes or changing its responses.
import worker from "../.open-next/test-bundle/worker.js";
export * from "../.open-next/test-bundle/worker.js";

const head = [];
const get = [];
export default {
  ...worker,
  fetch(request, env, ctx) {
    if (new URL(request.url).pathname === "/__gallery-reads") {
      return Response.json({ head: head.splice(0), get: get.splice(0) });
    }
    const PHOTOS = {
      head(key, ...args) {
        head.push(key);
        return env.PHOTOS.head(key, ...args);
      },
      get(key, ...args) {
        get.push(key);
        return env.PHOTOS.get(key, ...args);
      },
    };
    return worker.fetch(request, { ...env, PHOTOS }, ctx);
  },
};
