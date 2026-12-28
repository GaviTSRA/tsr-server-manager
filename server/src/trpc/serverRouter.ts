import { z } from "zod";
import type { ServerInfoResponse } from "../generated/server.js";
import { handleNodeError } from "../nodes.js";
import { customRouter } from "./server/customRouter.js";
import { serverFilesRouter } from "./server/filesRouter.js";
import { limitsRouter } from "./server/limitsRouter.js";
import { logsRouter } from "./server/logsRouter.js";
import { networkRouter } from "./server/networkRouter.js";
import { powerRouter } from "./server/powerRouter.js";
import { startupRouter } from "./server/startupRouter.js";
import { usersRouter } from "./server/usersRouter.js";
import { nodeProcedure, router } from "./trpc.js";

export const serverRouter = router({
  power: powerRouter,
  files: serverFilesRouter,
  network: networkRouter,
  startup: startupRouter,
  limits: limitsRouter,
  users: usersRouter,
  logs: logsRouter,
  custom: customRouter,
  server: nodeProcedure
    .meta({
      openapi: {
        method: "GET",
        path: "/server/{nodeId}/{serverId}",
        protect: true,
      },
    })
    .input(z.object({ serverId: z.string() }))
    .output(z.custom<ServerInfoResponse>())
    .query(async ({ input, ctx }) => {
      try {
        return await ctx.node.grpc.server.info({
          serverId: input.serverId,
          userId: ctx.user.id,
        });
      } catch (err) {
        throw await handleNodeError(ctx.node, err);
      }
    }),
  status: nodeProcedure
    .input(z.object({ serverId: z.string() }))
    .subscription(async function* ({ ctx, input }) {
      try {
        for await (const stat of ctx.node.grpc.server.stats({
          serverId: input.serverId,
          userId: ctx.user.id,
        })) {
          yield stat;
        }
      } catch (err) {
        throw await handleNodeError(ctx.node, err);
      }
    }),
  consoleLogs: nodeProcedure
    .input(z.object({ serverId: z.string() }))
    .subscription(async function* ({ ctx, input }) {
      try {
        for await (const line of ctx.node.grpc.server.consoleLogs({
          serverId: input.serverId,
          userId: ctx.user.id,
        })) {
          yield line.log;
        }
      } catch (err) {
        throw await handleNodeError(ctx.node, err);
      }
    }),
  run: nodeProcedure
    .meta({
      openapi: {
        method: "POST",
        path: "/server/{nodeId}/{serverId}/run",
        protect: true,
      },
    })
    /*.input(
      z.custom<
        Omit<inferProcedureInput<NodeRouter["server"]["run"]>, "userId">
      >(),
    )
    .output(z.custom<inferProcedureOutput<NodeRouter["server"]["run"]>>())*/
    .mutation(async (_) => {
      /*try {
        return await ctx.node.trpc.server.run.mutate({
          ...input,
          userId: ctx.user.id,
        });
      } catch (err) {
        throw await handleNodeError(ctx.node, err);
      }*/
    }),
});
