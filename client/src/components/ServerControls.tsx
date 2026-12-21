import clsx from "clsx";
import type React from "react";
import { Play, Square } from "react-feather";
import { MoonLoader } from "react-spinners";
import { trpc } from "../trpc";

export function ServerControls({
  serverId,
  nodeId,
  status,
}: {
  serverId: string;
  nodeId: string;
  status:
    | "UNSPECIFIED"
    | "CREATED"
    | "RUNNING"
    | "PAUSED"
    | "RESTARTING"
    | "REMOVING"
    | "EXITED"
    | "DEAD"
    | "STOPPING";
}) {
  const startServer = trpc.server.power.start.useMutation();
  const stopServer = trpc.server.power.stop.useMutation();
  const killServer = trpc.server.power.kill.useMutation();

  const genericClassName =
    "cursor-pointer bg-neutral-300 border-neutral-100 border text-sm rounded px-1 py-1 w-full h-full flex flex-row gap-1 items-center text-center transition-colors";

  let controls: React.ReactNode = <p>Unhandled: {status}</p>;
  if (startServer.isPending || stopServer.isPending || killServer.isPending) {
    controls = (
      <div className={clsx("justify-center", { [genericClassName]: true })}>
        <MoonLoader size={16} color={"#fff"} />
      </div>
    );
  } else if (
    status === "UNSPECIFIED" ||
    status === "CREATED" ||
    status === "EXITED"
  ) {
    controls = (
      <div
        onClick={() => startServer.mutate({ serverId, nodeId })}
        className={clsx("hover:bg-green-800", { [genericClassName]: true })}
      >
        <Play size={16} />
        <p>Start</p>
      </div>
    );
  } else if (status === "RUNNING") {
    controls = (
      <div
        onClick={() => stopServer.mutate({ serverId, nodeId })}
        className={clsx("hover:bg-danger", { [genericClassName]: true })}
      >
        <Square size={16} />
        <p>Stop</p>
      </div>
    );
  }

  return (
    <div className="text-lg w-full">
      {controls}
      {/*
      <X
        size={40}
        className={
          `p-2 rounded-r-lg border-neutral-400 border-1 ` +
          (killButtonEnabled
            ? "bg-neutral-300 hover:bg-danger"
            : "bg-neutral-150")
        }
        onClick={() => {
          if (killButtonEnabled) {
            killServer.mutate({ serverId, nodeId });
          }
        }}
      /> */}
    </div>
  );
}
