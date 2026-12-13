import { nodeProcedure, router } from "../trpc";
import { z } from "zod";
import { StartupReadResponse, StartupWriteRequest } from "../../generated/server_startup";

export const startupRouter = router({
  read: nodeProcedure
    .meta({
      openapi: {
        method: "GET",
        path: "/server/{nodeId}/{serverId}/startup",
        protect: true,
      },
    })
    .input(
      z.object({
        serverId: z.string(),
      })
    )
    .output(
      z.custom<StartupReadResponse>()
    )
    .query(async ({ ctx, input }) => {
      return await ctx.node.grpc.server.startup.read({
        serverId: input.serverId,
        userId: ctx.user.id,
      });
    }),
  write: nodeProcedure
    .meta({
      openapi: {
        method: "POST",
        path: "/server/{nodeId}/{serverId}/startup",
        protect: true,
      },
    })
    .input(
      z.custom<
        Omit<
          StartupWriteRequest,
          "userId"
        >
      >()
    )
    .mutation(async ({ ctx, input }) => {
      return await ctx.node.grpc.server.startup.write({
        ...input,
        userId: ctx.user.id,
      });
    }),
});
