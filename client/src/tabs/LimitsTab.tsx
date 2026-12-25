import type { RestartPolicy } from "@tsm/server";
import { useEffect, useState } from "react";
import { MoonLoader } from "react-spinners";
import { ErrorDisplay } from "../components/ErrorDisplay";
import { UpsertDropdown } from "../components/UpsertDropdown";
import { UpsertInput } from "../components/UpsertInput";
import { trpc } from "../trpc";
import { useServerQueryParams } from "../useServerQueryParams";

export function LimitsTab() {
  const { nodeId, serverId } = useServerQueryParams();
  const { data: limits, error } = trpc.server.limits.read.useQuery(
    { serverId, nodeId },
    {
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      retry: 1,
    },
  );
  const writeLimits = trpc.server.limits.write.useMutation();

  const [cpuLimit, setCpuLimit] = useState(null as number | null);
  const [ramLimit, setRamLimit] = useState(null as number | null);
  const [restartPolicy, setRestartPolicy] = useState(
    null as RestartPolicy | null,
  );
  const [restartRetryCount, setRestartRetryCount] = useState(
    null as number | null,
  );

  useEffect(() => {
    if (!limits) return;
    setCpuLimit(limits.cpu);
    setRamLimit(limits.ram);
    setRestartPolicy(limits.restartPolicy);
    setRestartRetryCount(limits.restartRetryCount);
  }, [limits]);

  if (error) {
    return <ErrorDisplay error={error} />;
  }

  if (!cpuLimit || !ramLimit || !restartPolicy || !restartRetryCount) {
    return (
      <div className="w-full h-full flex items-center justify-center">
        <MoonLoader size={100} color={"#FFFFFF"} />
      </div>
    );
  }

  return (
    <div className="flex flex-col lg:flex-row gap-2">
      <div className="flex flex-col gap-2 w-full lg:w-1/2">
        <UpsertInput
          label="CPU Limit"
          description="Maximum amount of CPU the server may use"
          value={cpuLimit.toString()}
          type="text"
          mutate={(value) =>
            writeLimits.mutate({
              cpu: Number.parseFloat(value),
              serverId,
              nodeId,
            })
          }
          error={writeLimits.error}
          fetching={writeLimits.isPending}
          success={writeLimits.isSuccess}
        />
        <UpsertInput
          label="RAM Limit"
          description="Maximum amount of RAM the server may use"
          value={ramLimit.toString()}
          type="number"
          mutate={(value) =>
            writeLimits.mutate({
              ram: Number.parseInt(value, 10),
              serverId,
              nodeId,
            })
          }
          error={writeLimits.error}
          fetching={writeLimits.isPending}
          success={writeLimits.isSuccess}
        />
      </div>
      <div className="flex flex-col gap-2 w-full lg:w-1/2">
        <UpsertDropdown
          label="Restart Policy"
          description="The restart policy to use"
          values={[
            {
              value: "NO",
              label: "No",
              description: "Do not restart",
            },
            {
              value: "ON_FAILURE",
              label: "On Failure",
              description: "Restart when the process ends with a bad exit code",
            },
            {
              value: "UNLESS_STOPPED",
              label: "Unless Stopped",
              description: "Restart when the server wasn't stopped by the user",
            },
            {
              value: "ALWAYS",
              label: "Always",
              description: "Always restart",
            },
          ]}
          defaultValue={restartPolicy}
          mutate={(value) =>
            writeLimits.mutate({
              restartPolicy: value as RestartPolicy,
              serverId,
              nodeId,
            })
          }
          error={writeLimits.error}
          fetching={writeLimits.isPending}
          success={writeLimits.isSuccess}
        />
        <UpsertInput
          label="Restart Retry Count"
          description="How often to try restarting when using the on-failure restart policy"
          value={restartRetryCount.toString()}
          type="number"
          mutate={(value) =>
            writeLimits.mutate({
              restartRetryCount: Number.parseInt(value, 10),
              serverId,
              nodeId,
            })
          }
          error={writeLimits.error}
          fetching={writeLimits.isPending}
          success={writeLimits.isSuccess}
        />
      </div>
    </div>
  );
}
