export class HelloContainer {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const c = this.ctx.container;
    if (!c) {
      return Response.json({ ok: false, error: "container runtime unavailable" }, { status: 503 });
    }
    if (url.pathname === "/__destroy") {
      await c.destroy();
      return Response.json({ ok: true, destroyed: true });
    }
    if (url.pathname === "/__logs") {
      const logs = typeof c.logs === "function" ? await c.logs(4096) : "";
      return Response.json({ ok: true, logs });
    }
    if (url.pathname === "/__snapshot") {
      const snap = await c.snapshotContainer({ name: "hello-smoke" });
      return Response.json({ ok: true, snapshot: snap });
    }
    if (!c.running) {
      c.start({
        cmd: ["/app/server"],
        env: { PORT: "8080" },
        enableInternet: false,
      });
      await c.setInactivityTimeout(5 * 60 * 1000);
    }
    return c.getTcpPort(8080).fetch(request);
  }
}

export default {
  fetch(request, env) {
    const stub = env.HELLO_CONTAINER.get(env.HELLO_CONTAINER.idFromName("default"));
    return stub.fetch(request);
  },
};
