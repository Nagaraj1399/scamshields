import "dotenv/config";
import express from "express";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createServer as createViteServer } from "vite";
import { attachLiveGuardWebSocket } from "./server/liveGuard.ts";
import { createApiRouter } from "./server/routes.ts";

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);

  app.use(express.json({ limit: "25mb" }));

  // Mount API routes
  app.use("/api", createApiRouter());

  // Direct download routes for Kaggle submission archives (no secrets included)
  const ALLOWED_DOWNLOADS: Record<string, string> = {
    "scamshield-repo.zip": path.resolve(process.cwd(), "kaggle-submission", "scamshield-repo.zip"),
    "scamshield-code.zip": path.resolve(process.cwd(), "kaggle-submission", "scamshield-code.zip"),
    "writeup-files.zip": path.resolve(process.cwd(), "kaggle-submission", "writeup-files.zip"),
  };
  app.get("/downloads/:filename", (req, res) => {
    const targetPath = ALLOWED_DOWNLOADS[req.params.filename];
    if (!targetPath || !fs.existsSync(targetPath)) {
      res.status(404).json({ error: "Download file not found" });
      return;
    }
    res.download(targetPath, req.params.filename);
  });

  const server = http.createServer(app);
  attachLiveGuardWebSocket(server);

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: "spa",
      plugins: [
        {
          name: "disable-hmr-ws-client",
          enforce: "post",
          transform(code, id) {
            if (id.includes("vite/dist/client/client.mjs")) {
              return code.replace(
                /createConnection:\s*\(\)\s*=>\s*new WebSocket\([^)]*\)/g,
                "createConnection: () => ({ readyState: 1, OPEN: 1, addEventListener() {}, removeEventListener() {}, send() {}, close() {} })"
              );
            }
          },
        },
      ],
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`ScamShield server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
