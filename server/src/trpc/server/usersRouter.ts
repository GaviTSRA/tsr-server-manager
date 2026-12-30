import z from "zod";
import type {
  AddUserRequest,
  PermissionsResponse,
  PermissionsWriteRequest,
  RemoveUserRequest,
} from "../../generated/server_users.js";
import { nodeProcedure, router } from "../trpc.js";

// TODO openapi
export const usersRouter = router({
  permissions: nodeProcedure
    .meta({})
    .input(
      z.object({
        serverId: z.string(),
      }),
    )
    .output(z.custom<PermissionsResponse>())
    .query(async ({ ctx, input }) => {
      return await ctx.node.grpc.server.users.permissions({
        ...input,
        userId: ctx.user.id,
      });
    }),
  read: nodeProcedure
    .meta({})
    .input(z.object({ serverId: z.string() }))
    .output(
      z
        .object({
          id: z.string(),
          name: z.string(),
          permissions: z.string().array(),
          owner: z.boolean(),
          self: z.boolean(),
        })
        .array(),
    )
    .query(async ({ ctx, input }) => {
      const result = await ctx.node.grpc.server.users.read({
        serverId: input.serverId,
        userId: ctx.user.id,
      });
      const users = await ctx.db.query.User.findMany({
        columns: {
          id: true,
          name: true,
        },
      });
      return Object.entries(result.users).map(([id, user]) => ({
        ...user,
        name: users.find((entry) => entry.id === id)?.name ?? "<unknown user>",
      }));
    }),
  writePermissions: nodeProcedure
    .meta({})
    .input(z.custom<Omit<PermissionsWriteRequest, "userId">>())
    .mutation(async ({ ctx, input }) => {
      return await ctx.node.grpc.server.users.write({
        ...input,
        userId: ctx.user.id,
      });
    }),
  addUser: nodeProcedure
    .meta({})
    .input(z.custom<Omit<AddUserRequest, "userId">>())
    .mutation(async ({ ctx, input }) => {
      return await ctx.node.grpc.server.users.addUser({
        ...input,
        userId: ctx.user.id,
      });
    }),
  removeUser: nodeProcedure
    .meta({})
    .input(z.custom<Omit<RemoveUserRequest, "userId">>())
    .mutation(async ({ ctx, input }) => {
      return await ctx.node.grpc.server.users.removeUser({
        ...input,
        userId: ctx.user.id,
      });
    }),
});
