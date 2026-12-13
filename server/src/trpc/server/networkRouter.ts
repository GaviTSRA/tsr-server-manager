import { nodeProcedure, router } from "../trpc";
import { z } from "zod";
import { NetworkReadResponse, NetworkWriteRequest } from "../../generated/server_network";

export const networkRouter = router({
  read: nodeProcedure
    .meta({
      openapi: {
        method: "GET",
        path: "/server/{nodeId}/{serverId}/network",
        protect: true,
      },
    })
    .input(z.object({ serverId: z.string() }))
    .output(
      z.custom<NetworkReadResponse>()
    )
    .query(async ({ ctx, input }) => {
      return await ctx.node.grpc.server.network.read({
        serverId: input.serverId,
        userId: ctx.user.id,
      });
    }),
  write: nodeProcedure
    .meta({
      openapi: {
        method: "POST",
        path: "/server/{nodeId}/{serverId}/network",
        protect: true,
      },
    })
    .input(
      z.custom<
        Omit<
          NetworkWriteRequest,
          "userId"
        >
      >()
    )
    .mutation(async ({ ctx, input }) => {
      return await ctx.node.grpc.server.network.write({
        ...input,
        userId: ctx.user.id,
      });
    }),
});
