import { z } from "zod";
import {
  type LimitsReadResponse,
  RestartPolicy,
} from "../../generated/server_limits.js";
import { nodeProcedure, router } from "../trpc.js";

export const limitsRouter = router({
  read: nodeProcedure
    .meta({
      openapi: {
        method: "GET",
        path: "/server/{nodeId}/{serverId}/limits",
        protect: true,
      },
    })
    .input(z.object({ serverId: z.string() }))
    .output(z.custom<LimitsReadResponse>())
    .query(async ({ ctx, input }) => {
      return await ctx.node.grpc.server.limits.read({
        serverId: input.serverId,
        userId: ctx.user.id,
      });
    }),
  write: nodeProcedure
    .meta({
      openapi: {
        method: "POST",
        path: "/server/{nodeId}/{serverId}/limits",
        protect: true,
      },
    })
    .input(
      z.object({
        serverId: z.string(),
        cpu: z.number().optional(),
        ram: z.number().optional(),
        restartPolicy: z.enum(RestartPolicy).optional(),
        restartRetryCount: z.number().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      console.info(input);
      return await ctx.node.grpc.server.limits.write({
        ...input,
        userId: ctx.user.id,
      });
    }),
});
