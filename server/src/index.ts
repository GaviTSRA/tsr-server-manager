import "dotenv/config";
import { readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { exit } from "node:process";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import compression from "compression";
import cors from "cors";
import { drizzle } from "drizzle-orm/node-postgres";
// import { EventSource } from "eventsource";
import express from "express";
// import {
//   createOpenApiExpressMiddleware,
//   generateOpenApiDocument,
// } from "trpc-to-openapi";
import { type ConnectedNode, registerNode } from "./nodes";
import * as schema from "./schema";
import { appRouter } from "./trpc/router";
import { createContext } from "./trpc/trpc";
import { ServersResponse_Server, ServerTypesResponse_Manifest } from "./generated/node";

if (typeof global !== "undefined") {
  //global.EventSource = EventSource;
}

export type Server = ServersResponse_Server;
export type ServerType = ServerTypesResponse_Manifest;
export type { ServerInfoResponse, StatsResponse } from "./generated/server";
export type { RestartPolicy } from "./generated/server_limits";
export type { AppRouter } from "./trpc/router";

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

const app = express();
app.use(cors());
app.use(compression());
app.use("/trpc", createExpressMiddleware({ router: appRouter, createContext }));
// app.use(
//   "/api",
//   createOpenApiExpressMiddleware({ router: appRouter, createContext })
// );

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
