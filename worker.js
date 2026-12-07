/* Cloudflare Workers entry point.
 *
 * The hospital app itself is unchanged: worker.js only translates between
 * the Workers fetch() model and the Node (req, res) model the app already
 * uses, and swaps the SQLite file for Durable Object SQLite storage.
 *
 * One Durable Object ("main") owns the whole database, so every request
 * sees the same data. Static files are served by Workers Assets.
 */
import app from "./server.js";

const { handle, bootDatabase, dumpDatabase } = app;

export class HMSDatabase {
  constructor(state, env) {
    this.state = state;
    this.sql = state.storage.sql;
    globalThis.__HMS_VARS__ = env;
    // Run schema/seed once, before the first request is served.
    state.blockConcurrencyWhile(async () => {
      globalThis.__HMS_SQL__ = this.sql;
      bootDatabase();
    });
  }

  async fetch(request) {
    globalThis.__HMS_SQL__ = this.sql;
    const url = new URL(request.url);

    // Internal: full snapshot for the nightly backup job.
    if (url.pathname === "/__backup") {
      return new Response(JSON.stringify(dumpDatabase()), {
        headers: { "content-type": "application/json" },
      });
    }

    const method = request.method;
    const body = method === "GET" || method === "HEAD" ? "" : await request.text();

    const req = {
      method,
      url: url.pathname + url.search,
      headers: Object.fromEntries(request.headers),
      on(event, fn) {
        if (event === "data" && body) fn(body);
        if (event === "end") fn();
        return this;
      },
    };

    return await new Promise((resolve) => {
      let status = 200;
      const headers = {};
      const chunks = [];
      let done = false;

      const finish = () => {
        if (done) return;
        done = true;
        const text = chunks.map((c) => (typeof c === "string" ? c : new TextDecoder().decode(c))).join("");
        resolve(new Response(text, { status, headers }));
      };

      const res = {
        setHeader(k, v) { headers[k] = v; },
        writeHead(code, h) {
          status = code;
          if (h && typeof h === "object") Object.assign(headers, h);
          return this;
        },
        write(c) { if (!done) chunks.push(c); },
        end(c) { if (!done && c !== undefined && c !== null) chunks.push(c); finish(); },
      };

      handle(req, res).catch((e) => {
        console.error("HMS handler error:", e && e.stack ? e.stack : e);
        chunks.length = 0;
        status = 500;
        headers["content-type"] = "application/json; charset=utf-8";
        chunks.push(JSON.stringify({ error: "Something went wrong. Please try again." }));
        finish();
      });
    });
  }
}

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
      const id = env.HMS_DB.idFromName("main");
      return await env.HMS_DB.get(id).fetch(request);
    } catch (e) {
      console.error("Worker failure:", e && e.stack ? e.stack : e);
      return new Response(JSON.stringify({ error: "Service temporarily unavailable. Please retry in a moment." }), {
        status: 503,
        headers: { "content-type": "application/json; charset=utf-8", "retry-after": "5" },
      });
    }
  },

  /* Nightly snapshot (01:30 Pakistan time = 20:30 UTC).
     Keeps the last 14 days in KV: no card, no extra service. */
  async scheduled(event, env) {
    try {
      const id = env.HMS_DB.idFromName("main");
      const res = await env.HMS_DB.get(id).fetch("https://hms.internal/__backup", { method: "POST" });
      if (!res.ok) return;
      const body = await res.text();
      const key = "daily/" + new Date().toISOString().slice(0, 10) + ".json";
      await env.HMS_BACKUPS.put(key, body);
      const list = await env.HMS_BACKUPS.list({ prefix: "daily/" });
      const names = list.keys.map((k) => k.name).sort();
      for (const n of names.slice(0, Math.max(0, names.length - 14))) {
        await env.HMS_BACKUPS.delete(n);
      }
    } catch (e) {
      console.error("Nightly backup failed:", e && e.stack ? e.stack : e);
    }
  },
};
