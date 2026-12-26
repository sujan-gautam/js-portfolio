import express from "express";
import { pathToFileURL } from "node:url";
import { createTryoutRouter } from "./routes/tryoutRoutes.js";

// A separately deployable planning service: no portfolio database, session,
// legacy response interceptor or inference dependency is imported here.
const app = express();
app.disable("x-powered-by");
app.use("/api/tryout/v1", createTryoutRouter());
export default app;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.TRYOUT_API_PORT || 3002);
  const host = process.env.TRYOUT_API_HOST || "127.0.0.1";
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid TRYOUT_API_PORT.");
  app.listen(port, host, () => console.log(`Tryout planning API listening on http://${host}:${port}/api/tryout/v1`));
}
