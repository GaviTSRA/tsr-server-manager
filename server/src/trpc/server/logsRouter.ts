import { z } from "zod";
import type { LogsReadResponse } from "../../generated/server_logs.js";
import { nodeProcedure, router } from "../trpc.js";

export const logsRouter = router({
  read: nodeProcedure
    .meta({
      openapi: {
        method: "GET",
        path: "/server/{nodeId}/{serverId}/logs",
        protect: true,
      },
    })
    .input(z.object({ serverId: z.string() }))
    .output(
      z
        .custom<
          Omit<LogsReadResponse["entries"][number], "user_id"> & {
            user: string;
          }
        >()
        .array(),
    )
    .query(async ({ ctx, input }) => {
      const users = await ctx.db.query.User.findMany();
      const response = await ctx.node.grpc.server.logs.read({
        serverId: input.serverId,
        userId: ctx.user.id,
      });
      return response.entries.map((entry) => ({
        ...entry,
        user: users.find((user) => user.id === entry.userId)?.name ?? "",
      }));
    }),
});
