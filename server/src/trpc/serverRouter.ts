import { inferProcedureInput, inferProcedureOutput } from "@trpc/server";
import { nodeProcedure, router } from "./trpc";
import { z } from "zod";
import { serverFilesRouter } from "./server/filesRouter";
import { startupRouter } from "./server/startupRouter";
import { networkRouter } from "./server/networkRouter";
import { limitsRouter } from "./server/limitsRouter";
import { powerRouter } from "./server/powerRouter";
import { usersRouter } from "./server/usersRouter";
import { logsRouter } from "./server/logsRouter";
import { NodeRouter } from "@tsm/node";
import { handleNodeError } from "../nodes";
import { customRouter } from "./server/customRouter";
import { ServerInfoResponse } from "../generated/server";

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
        for await (const stat of ctx.node.grpc.server.stats({ serverId: input.serverId, userId: ctx.user.id })) {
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
        for await (const line of ctx.node.grpc.server.consoleLogs({ serverId: input.serverId, userId: ctx.user.id })) {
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
    .input(
      z.custom<
        Omit<inferProcedureInput<NodeRouter["server"]["run"]>, "userId">
      >()
    )
    .output(z.custom<inferProcedureOutput<NodeRouter["server"]["run"]>>())
    .mutation(async ({ ctx, input }) => {
      try {
        return await ctx.node.trpc.server.run.mutate({
          ...input,
          userId: ctx.user.id,
        });
      } catch (err) {
        throw await handleNodeError(ctx.node, err);
      }
    }),
});
