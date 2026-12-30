import { TRPCClientError } from "@trpc/client";
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import {
  type CallOptions,
  ClientError,
  type ClientMiddlewareCall,
  createChannel,
  createClient,
  createClientFactory,
  Metadata,
} from "nice-grpc";
import { AuthDefinition } from "./generated/auth.js";
import { NodeDefinition } from "./generated/node.js";
import { ServerDefinition } from "./generated/server.js";
import { ServerLimitsDefinition } from "./generated/server_limits.js";
import { ServerLogsDefinition } from "./generated/server_logs.js";
import { ServerNetworkDefinition } from "./generated/server_network.js";
import { ServerPowerDefinition } from "./generated/server_power.js";
import { ServerStartupDefinition } from "./generated/server_startup.js";
import { ServerUsersDefinition } from "./generated/server_users.js";
import { db, nodes } from "./index.js";
import type { NodeType } from "./schema.js";
import * as schema from "./schema.js";

type ReturnTypeOf<T> = T extends (...args: any[]) => infer R ? R : never;

export type ConnectedNode = {
  id: string;
  name: string;
  token: string | undefined;
  grpc_token: string | undefined;
  usersSynced: boolean;
  //trpc: TRPCClient<NodeRouter>;
  grpc: ReturnTypeOf<typeof getGrpcClient>;
};

/*function getNodeClient(id: string, url: string) {
  return createTRPCClient<NodeRouter>({
    links: [
      splitLink({
        condition: (op) => op.type === "subscription",
        true: unstable_httpSubscriptionLink({
          transformer: SuperJSON,

          url,
          connectionParams: async () => {
            const token = nodes[id] ? nodes[id].token : undefined;
            return { token };
          },
        }),
        false: splitLink({
          condition: (op) => isNonJsonSerializable(op.input),
          true: httpLink({
            transformer: SuperJSON,

            url,
            headers: () => {
              const token = nodes[id] ? nodes[id].token : undefined;
              return {
                Authorization: `Bearer ${token}`,
              };
            },
          }),
          false: httpBatchLink({
            transformer: SuperJSON,
            url,
            headers: () => {
              const token = nodes[id] ? nodes[id].token : undefined;
              return {
                Authorization: `Bearer ${token}`,
              };
            },
          }),
        }),
      }),
    ],
  });
}*/

function createAuthMiddleware(getToken: () => string | undefined) {
  return async function* authMiddleware<Request, Response>(
    call: ClientMiddlewareCall<Request, Response>,
    options: CallOptions,
  ) {
    const token = getToken();
    const metadata = Metadata(options.metadata ?? {});
    if (token) {
      metadata.set("authorization", token);
    }
    return yield* call.next(call.request, { ...options, metadata });
  };
}

// TODO
function getGrpcClient(_url: string, getToken: () => string | undefined) {
  const channel = createChannel("host.docker.internal:8772");
  const authMiddleware = createAuthMiddleware(getToken);

  const authClient = createClient(AuthDefinition, channel);
  const nodeClient = createClientFactory()
    .use(authMiddleware)
    .create(NodeDefinition, channel);
  const serverClient = createClientFactory()
    .use(authMiddleware)
    .create(ServerDefinition, channel);
  const powerClient = createClientFactory()
    .use(authMiddleware)
    .create(ServerPowerDefinition, channel);
  const limitsClient = createClientFactory()
    .use(authMiddleware)
    .create(ServerLimitsDefinition, channel);
  const startupClient = createClientFactory()
    .use(authMiddleware)
    .create(ServerStartupDefinition, channel);
  const networkClient = createClientFactory()
    .use(authMiddleware)
    .create(ServerNetworkDefinition, channel);
  const logsClient = createClientFactory()
    .use(authMiddleware)
    .create(ServerLogsDefinition, channel);
  const usersClient = createClientFactory()
    .use(authMiddleware)
    .create(ServerUsersDefinition, channel);
  return {
    ...authClient,
    ...nodeClient,
    server: {
      ...serverClient,
      power: {
        ...powerClient,
      },
      limits: {
        ...limitsClient,
      },
      startup: {
        ...startupClient,
      },
      network: {
        ...networkClient,
      },
      logs: {
        ...logsClient,
      },
      users: {
        ...usersClient,
      },
    },
  };
}

export async function registerNode(node: NodeType) {
  console.info(`[${node.name}] Registering...`);

  nodes[node.id] = {
    id: node.id,
    name: node.name,
    token: undefined,
    grpc_token: undefined,
    usersSynced: false,
    //trpc: getNodeClient(node.id, node.url),
    grpc: getGrpcClient(node.url, () => nodes[node.id].grpc_token),
  };

  checkNode(node);
}

async function checkNode(node: NodeType) {
  console.info(`[${node.name}] Checking...`);
  /*if (nodes[node.id].token === undefined) {
    console.info(`[${node.name}] Getting token...`);
    try {
      const dbNode = await db.query.Node.findFirst({
        where: (Node, { eq }) => eq(Node.id, node.id),
        columns: { password: true },
      });
      const token = await nodes[node.id].trpc.authenticate.mutate({
        password: dbNode?.password ?? node.password,
      });
      nodes[node.id].token = token;
    } catch (error) {
      handleNodeError(nodes[node.id], error, node);
      return;
    }
  }*/

  if (nodes[node.id].grpc_token === undefined) {
    console.info(`[${node.name}] Getting grpc token...`);
    try {
      const dbNode = await db.query.Node.findFirst({
        where: (Node, { eq }) => eq(Node.id, node.id),
        columns: { password: true },
      });
      const token = await nodes[node.id].grpc.authenticate({
        password: dbNode?.password ?? node.password,
      });
      nodes[node.id].grpc_token = token.token;
    } catch (error) {
      handleNodeError(nodes[node.id], error, node);
      return;
    }
  }

  /*if (!nodes[node.id].usersSynced) {
    console.info(`[${node.name}] Syncing users...`);
    try {
      const users = await db.query.User.findMany();
      await nodes[node.id].trpc.syncUsers.mutate(users);
      nodes[node.id].usersSynced = true;
    } catch (err) {
      await db
        .update(schema.Node)
        .set({ state: "SYNC_ERROR" })
        .where(eq(schema.Node.id, node.id));
      console.info(err);
      return;
    }
  }*/

  try {
    console.info(`[${node.name}] Pinging...`);
    //await nodes[node.id].trpc.ping.query();
    await nodes[node.id].grpc.ping({});
    await db
      .update(schema.Node)
      .set({ state: "CONNECTED" })
      .where(eq(schema.Node.id, node.id));
    console.info(`[${node.name}] Connected!`);
  } catch (error) {
    handleNodeError(nodes[node.id], error, node);
    return;
  }

  setTimeout(async () => {
    checkNode(node);
  }, 5000);
}

export async function handleNodeError(
  node: ConnectedNode,
  error: unknown,
  dbNode: NodeType | undefined = undefined,
) {
  console.info(`[${node.name}] ERR: ${error}`);
  let errorHandled = false;

  if (
    (error instanceof TRPCClientError && error.message === "fetch failed") ||
    (error instanceof ClientError &&
      error.message.includes("No connection established"))
  ) {
    errorHandled = true;
    await db
      .update(schema.Node)
      .set({ state: "CONNECTION_ERROR" })
      .where(eq(schema.Node.id, node.id))
      .returning();
    const data = await db.query.Node.findFirst({
      where: (Node, { eq }) => eq(Node.id, node.id),
      columns: { url: true },
    });
    nodes[node.id] = {
      id: node.id,
      name: node.name,
      token: error instanceof TRPCClientError ? undefined : node.token,
      grpc_token: error instanceof ClientError ? undefined : node.grpc_token,
      usersSynced: false,
      //trpc: getNodeClient(node.id, data?.url ?? ""),
      grpc: getGrpcClient(data?.url ?? "", () => nodes[node.id].grpc_token),
    };
  } else if (
    (error instanceof TRPCClientError || error instanceof ClientError) &&
    error.message.includes("NODE_UNAUTHORIZED")
  ) {
    errorHandled = true;
    await db
      .update(schema.Node)
      .set({ state: "AUTHENTICATION_ERROR" })
      .where(eq(schema.Node.id, node.id));
    nodes[node.id].token =
      error instanceof TRPCClientError ? undefined : nodes[node.id].token;
    nodes[node.id].grpc_token =
      error instanceof ClientError ? undefined : nodes[node.id].grpc_token;
    nodes[node.id].usersSynced = false;
  }

  if (dbNode) {
    setTimeout(async () => {
      checkNode(dbNode);
    }, 5000);
  }

  if (!errorHandled) {
    return error;
  }
  return new TRPCError({
    code: "INTERNAL_SERVER_ERROR",
    message: "Failed to communicate with node",
    cause: error,
  });
}
