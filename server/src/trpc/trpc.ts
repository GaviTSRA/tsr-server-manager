import { exit } from "node:process";
import { initTRPC, TRPCError } from "@trpc/server";
import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import { drizzle } from "drizzle-orm/node-postgres";
import jwt from "jsonwebtoken";
import SuperJSON from "superjson";
import type { OpenApiMeta } from "trpc-to-openapi";
import { z } from "zod";
import { nodes } from "../index.js";
import * as schema from "../schema.js";

const SECRET_KEY = process.env.SECRET_KEY;
if (!SECRET_KEY) {
  throw new Error("SECRET_KEY is not set");
}

export const createContext = async ({
  req,
  info,
}: CreateExpressContextOptions) => {
  let token = null;
  if (req.headers.authorization) {
    token = req.headers.authorization.split(" ")[1];
  } else if (info.connectionParams?.token) {
    token = info.connectionParams.token;
  }
  const DATABASE_URL = process.env.DATABASE_URL;
  if (!DATABASE_URL) {
    console.error("DATABASE_URL not set");
    exit();
  }

  const db = drizzle(DATABASE_URL, { schema });
  return {
    db,
    token,
  };
};
export type Context = Awaited<ReturnType<typeof createContext>>;
export type Meta = {} & OpenApiMeta;

export const t = initTRPC
  .context<typeof createContext>()
  .meta<Meta>()
  .create({
    sse: {
      ping: {
        enabled: true,
        intervalMs: 3_000,
      },
      client: {
        reconnectAfterInactivityMs: 5_000,
      },
    },
    transformer: SuperJSON,
  });

export const router = t.router;
export const publicProcedure = t.procedure;
export const authedProcedure = t.procedure.use(async ({ ctx, next }) => {
  if (!ctx.token) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "Not logged in",
    });
  }
  try {
    const res = jwt.verify(ctx.token, SECRET_KEY) as {
      id: string;
    };
    const user = await ctx.db.query.User.findFirst({
      where: (user, { eq }) => eq(user.id, res.id),
      columns: {
        password: false,
      },
    });
    if (!user) {
      throw new TRPCError({
        code: "UNAUTHORIZED",
        message: "User not found",
      });
    }
    return next({
      ctx: {
        user,
      },
    });
  } catch (e) {
    console.error("Failed to validate user:", e);
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "Internal error while validating user",
    });
  }
});
export const nodeProcedure = authedProcedure
  .input(z.object({ nodeId: z.string() }))
  .use(({ input, next }) => {
    if (!nodes[input.nodeId]) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Node not found",
      });
    }

    const node = nodes[input.nodeId];
    return next({
      ctx: {
        node,
      },
    });
  });
