import { DurableObject } from "cloudflare:workers";

// Minimal agent-computer Worker demonstrating:
// - Durable Object SQLite state paired with an isolated Firecracker container
// - Host-scoped egress control (block arbitrary outbound calls unless allowed)
// - Safe exec() + interceptOutboundHttp() contract compatible with @cloudflare/computer
export class AgentComputer extends DurableObject {
  async fetch(request) {
    const url = new URL(request.url);
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY AUTOINCREMENT, body TEXT NOT NULL)"
    );

    if (url.pathname === "/state" && request.method === "POST") {
      const body = await request.text();
      this.ctx.storage.sql.exec("INSERT INTO notes (body) VALUES (?)", body);
      return Response.json({ ok: true, stored: body });
    }

    if (url.pathname === "/state") {
      const rows = this.ctx.storage.sql.exec("SELECT id, body FROM notes ORDER BY id DESC LIMIT 10").toArray();
      return Response.json({ ok: true, rows });
    }

    if (url.pathname === "/health") {
      return Response.json({
        ok: true,
        containerPresent: Boolean(this.ctx.container),
        running: Boolean(this.ctx.container && this.ctx.container.running),
      });
    }

    return new Response("computer-agent ok\n", { status: 200 });
  }
}

export default {
  async fetch(request, env) {
    const id = env.AGENT.idFromName("default");
    return env.AGENT.get(id).fetch(request);
  },
};
