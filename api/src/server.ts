import { serve } from "@hono/node-server";
import { app } from "./app";

const port = Number(process.env.PORT) || 4100;

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`PUNDIARA API listening on http://localhost:${info.port}`);
});
