// Local-only test backend: atomic single-use rotation, shared by two Web processes.
const http = require("node:http");
let mode = "success",
  consumed = false,
  calls = 0,
  pending = [];
const reply = (res, status, body) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
};
http
  .createServer(async (req, res) => {
    if (req.url === "/stats") return reply(res, 200, { calls, consumed });
    if (req.url.startsWith("/reset")) {
      mode =
        new URL(req.url, "http://localhost").searchParams.get("mode") ??
        "success";
      consumed = false;
      calls = 0;
      pending = [];
      return reply(res, 200, { ok: true });
    }
    if (req.url === "/release") {
      const release = pending;
      pending = [];
      release.forEach((fn) => fn());
      return reply(res, 200, { ok: true });
    }
    if (req.url === "/api/auth/logout")
      return reply(res, 200, { success: true });
    if (req.url !== "/api/auth/refresh") return reply(res, 404, {});
    let body = "";
    for await (const chunk of req) body += chunk;
    const credential = JSON.parse(body).refreshToken;
    calls++;
    const winner = !consumed && credential === "offline-rotating-old";
    if (mode === "success" && winner) consumed = true; // Atomic, before any await.
    if (mode === "success")
      await new Promise((resolve) => pending.push(resolve));
    if (mode === "transient")
      return reply(res, 503, { message: "Unavailable" });
    if (mode === "terminal" || !winner)
      return reply(res, 401, { message: "Invalid session" });
    reply(res, 200, {
      user: {
        id: "offline-user",
        name: "Fixture",
        email: "fixture@example.invalid",
        role: "MEMBER",
      },
      accessToken: "offline-rotated-access",
      refreshToken: "offline-rotated-refresh",
      accessTokenExpiresAt: new Date(Date.now() + 900000).toISOString(),
    });
  })
  .listen(4112, "127.0.0.1");
