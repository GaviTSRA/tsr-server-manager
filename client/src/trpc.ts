import { createTRPCReact } from "@trpc/react-query";
import type { AppRouter } from "@tsm/server";

export const trpc = createTRPCReact<AppRouter>();
