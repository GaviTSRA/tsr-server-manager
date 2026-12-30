import "dotenv/config";
import { readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import { exit } from "node:process";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import compression from "compression";
import cors from "cors";
import { drizzle } from "drizzle-orm/node-postgres";
// import { EventSource } from "eventsource";
import express from "express";
import type {
  ServersResponse_Server,
  ServerTypesResponse_Manifest,
} from "./generated/node.js";
// import {
//   createOpenApiExpressMiddleware,
//   generateOpenApiDocument,
// } from "trpc-to-openapi";
import { type ConnectedNode, registerNode } from "./nodes.js";
import * as schema from "./schema.js";
import { appRouter } from "./trpc/router.js";
import { createContext } from "./trpc/trpc.js";

if (typeof global !== "undefined") {
  //global.EventSource = EventSource;
}

export type Server = ServersResponse_Server;
export type ServerType = ServerTypesResponse_Manifest;
export type { ServerInfoResponse, StatsResponse } from "./generated/server.js";
export type { RestartPolicy } from "./generated/server_limits.js";
export type {
  PermissionsResponse,
  UserPermissions,
} from "./generated/server_users.js";
export type { AppRouter } from "./trpc/router.js";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("DATABASE_URL not set");
  exit();
}

export const db = drizzle(DATABASE_URL, { schema });
export const nodes: { [id: string]: ConnectedNode } = {};

const dbNodes = await db.query.Node.findMany();
for (const node of dbNodes) {
  await registerNode(node);
}

// TODO
// const openApiDocument = generateOpenApiDocument(appRouter, {
//   title: "tRPC OpenAPI",
//   version: "1.0.0",
//   baseUrl: "http://localhost:3000/api",
// });
// writeFileSync("./openapi.json", JSON.stringify(openApiDocument));

const clientDir = path.resolve("client/dist");

const app = express();
app.use(cors());
app.use(compression());
app.use("/trpc", createExpressMiddleware({ router: appRouter, createContext }));
// app.use(
//   "/api",
//   createOpenApiExpressMiddleware({ router: appRouter, createContext })
// );
app.use(express.static(clientDir));
app.get("/{*splat}", (_req, res) =>
  res.sendFile(path.join(clientDir, "index.html")),
);

if (process.env.HTTPS === "true") {
  const server = https.createServer(
    {
      key: readFileSync("private-key.pem"),
      cert: readFileSync("certificate.pem"),
    },
    app,
  );
  console.info("HTTPS Enabled");
  server.listen(3000);
} else {
  const server = http.createServer({}, app);
  server.listen(3000);
}
