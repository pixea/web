import app from "../.open-next/worker.js";
export * from "../.open-next/worker.js";

export default {
  ...app,
  async fetch(request, env, ctx) {
    if (
      request.method !== "GET" ||
      !/^\/api\/(gallery|staff\/orders)\/[^/]+\/?$/.test(
        new URL(request.url).pathname,
      )
    )
      return app.fetch(request, env, ctx);

    let body;
    const response = await app.fetch(
      request,
      {
        ...env,
        streamAttachment(stream) {
          body = stream;
        },
      },
      ctx,
    );
    if (!body) return response;
    const headers = new Headers(response.headers);
    if (
      response.status !== 200 ||
      !headers.get("content-disposition")?.startsWith("attachment;")
    ) {
      await body.cancel();
      return response;
    }
    await response.body?.cancel();
    headers.delete("content-length");
    return new Response(body, { headers });
  },
};
