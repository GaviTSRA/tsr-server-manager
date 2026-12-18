import { createTRPCReact } from "@trpc/react-query";
import { AppRouter } from "@tsm/server";

export const trpc = createTRPCReact<AppRouter>();