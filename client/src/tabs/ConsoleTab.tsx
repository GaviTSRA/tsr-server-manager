import type { ServerInfoResponse, StatsResponse } from "@tsm/server";
import Ansi from "ansi-to-react";
import { type KeyboardEvent, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Check, Cpu, Rss, Server } from "react-feather";
import { FaCircleCheck, FaRegCircle } from "react-icons/fa6";
import { GoSkipFill } from "react-icons/go";
import { MoonLoader } from "react-spinners";
import { Virtuoso } from "react-virtuoso";
import { VictoryArea, VictoryAxis, VictoryChart, VictoryTheme } from "victory";
import { Container } from "../components/Container";
import { ErrorDisplay, type ErrorType } from "../components/ErrorDisplay";
import { Input } from "../components/Input";
import { ProgressBar } from "../components/ProgressBar";
import { Spinner } from "../components/Spinner";
import { trpc } from "../trpc";
import { useServerQueryParams } from "../useServerQueryParams";
import { range } from "../util";

export function ConsoleTab({
  stats,
  statsError,
  logs,
  logsError,
  server,
}: {
  stats: StatsResponse[];
  statsError: ErrorType | null;
  logs: string[];
  logsError: ErrorType | null;
  server: ServerInfoResponse | undefined;
}) {
  const { nodeId, serverId } = useServerQueryParams();

  const [cpuUsage, setCpuUsage] = useState(0);
  const [cpuLimit, setCpuLimit] = useState(undefined as number | undefined);
  const [ramUsage, setRamUsage] = useState(0);
  const [ramLimit, setRamLimit] = useState(undefined as number | undefined);
  const [networkIn, setNetworkIn] = useState(0);
  const [networkOut, setNetworkOut] = useState(0);

  const { data: limits } = trpc.server.limits.read.useQuery(
    { serverId, nodeId },
    {
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      retry: 1,
    },
  );

  useEffect(() => {
    if (!limits) return;
    setCpuLimit(limits.cpu * 100);
    setRamLimit(limits.ram);
  }, [limits]);

  useEffect(() => {
    if (!stats || stats.length === 0) return;
    const latestStats = stats[stats.length - 1];
    if (latestStats.cpu) setCpuUsage(Math.round(latestStats.cpu * 100) / 100);
    if (latestStats.ram)
      setRamUsage(
        Math.round((latestStats.ram / 1024 / 1024 / 1024) * 100) / 100,
      );
    if (latestStats.networkIn) {
      setNetworkIn(Math.round(latestStats.networkIn / 1024));
    }
    if (latestStats.networkOut) {
      setNetworkOut(Math.round(latestStats.networkOut / 1024));
    }
    if (!limits || (!limits.ram && latestStats.ram)) {
      setRamLimit(
        Math.round((latestStats.ram / 1024 / 1024 / 1024) * 100) / 100,
      );
    }
  }, [stats, limits]);

  const [command, setCommand] = useState("");

  const runCommand = trpc.server.run.useMutation();

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault();
      runCommand.mutate(
        { /*command, serverId,*/ nodeId },
        {
          onSuccess: () => setCommand(""),
        },
      );
    }
  };

  const axisStyle = {
    axis: {
      stroke: "#292929",
    },
    tickLabels: {
      fill: "#555",
    },
    grid: {
      stroke: "#292929",
    },
  };

  const displayedStats = useMemo(() => {
    return stats.sort((a, b) =>
      (a.timestamp ?? 0) > (b.timestamp ?? 0) ? 1 : -1,
    );
  }, [stats]);

  const chartHeight = 230;

  return (
    <div className="w-full h-full flex flex-col lg:grid lg:grid-rows-[0fr_3fr_1fr] 2xl:flex 2xl:flex-row">
      <svg style={{ height: 0, width: 0 }}>
        <defs>
          <linearGradient id="cpuGradient" gradientTransform="rotate(90)">
            <stop offset="0%" stopColor="#66F" stopOpacity={0.8} />
            <stop offset="100%" stopColor="#66F" stopOpacity={0.2} />
          </linearGradient>
          <linearGradient id="ramGradient" gradientTransform="rotate(90)">
            <stop offset="0%" stopColor="#6F6" stopOpacity={0.8} />
            <stop offset="100%" stopColor="#6F6" stopOpacity={0.2} />
          </linearGradient>
          <linearGradient id="networkInGradient" gradientTransform="rotate(90)">
            <stop offset="0%" stopColor="#0CC" stopOpacity={0.8} />
            <stop offset="100%" stopColor="#0CC" stopOpacity={0.2} />
          </linearGradient>
          <linearGradient
            id="networkOutGradient"
            gradientTransform="rotate(90)"
          >
            <stop offset="0%" stopColor="#F90" stopOpacity={0.8} />
            <stop offset="100%" stopColor="#F90" stopOpacity={0.2} />
          </linearGradient>
        </defs>
      </svg>
      <div className="bg-neutral-150 border-neutral-400 border-x border-t mt-auto w-full 2xl:w-2/3 h-full rounded flex flex-col relative">
        {logsError ? (
          <Container className="h-full rounded-b-none!" expanded={true}>
            <ErrorDisplay error={logsError} />
          </Container>
        ) : (
          <>
            {server && server.installSteps.length !== 0 && (
              <div className="absolute w-full h-full bg-black/90 rounded z-10 px-4 py-2 flex flex-col items-center justify-center">
                <div className="text-left flex flex-col gap-1">
                  {server.installSteps.map((step) => {
                    let icon = <FaRegCircle size={16} />;
                    if (step.status === "WAITING") {
                      icon = (
                        <FaRegCircle
                          size={16}
                          className="text-secondary-text"
                        />
                      );
                    } else if (step.status === "SKIPPED") {
                      icon = (
                        <GoSkipFill size={16} className="text-secondary-text" />
                      );
                    } else if (step.status === "ACTIVE") {
                      icon = <Spinner size={16} />;
                    } else if (step.status === "COMPLETE") {
                      icon = (
                        <FaCircleCheck size={16} className="text-success" />
                      );
                    }
                    return (
                      <div className="flex flex-col" key={step.id}>
                        <div className="flex flex-row items-center gap-2">
                          {icon}
                          <p className="text-white">{step.text}</p>
                        </div>
                        {step.type === "PROGRESS" &&
                          step.status !== "WAITING" &&
                          step.status !== "SKIPPED" && (
                            <ProgressBar progress={step.progress ?? 0} />
                          )}
                        <div>
                          {step.logs.map((log) => (
                            <p
                              className="text-secondary-text pl-6 text-xs"
                              key={log}
                            >
                              {log}
                            </p>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            <Virtuoso
              className="pb-4"
              style={{ height: "100%", width: "100%" }}
              totalCount={logs.length}
              increaseViewportBy={{ top: 200, bottom: 400 }}
              followOutput="smooth"
              itemContent={(index) => (
                <div className="px-2 font-mono leading-tight text-xs whitespace-pre-wrap wrap-break-word text-white">
                  <Ansi useClasses>{logs[index]}</Ansi>
                </div>
              )}
            />
          </>
        )}

        <div className="sticky bottom-0 mt-auto h-fit flex flex-row">
          <Input
            placeholder="Enter a command..."
            value={command}
            onValueChange={(value) => setCommand(value)}
            onKeyDown={handleKeyDown}
            className="rounded-bl peer"
          />
          <div className="px-1 flex items-center bg-neutral-300 rounded-br border-b-2 border-neutral-400 peer-focus:border-primary-100 transition-colors duration-300">
            {runCommand.isPending && <MoonLoader size={20} color="white" />}
            {runCommand.error && (
              <ErrorDisplay error={runCommand.error} size="small" />
            )}
            {runCommand.isSuccess && (
              <Check size={20} color={"green"} strokeWidth={4} />
            )}
          </div>
        </div>
      </div>
      <div className="2xl:mx-4 w-full mt-4 2xl:mt-0 2xl:w-1/3 flex flex-col gap-2 h-full">
        {statsError ? (
          <Container expanded={true} className="h-full">
            <ErrorDisplay error={statsError} />
          </Container>
        ) : stats ? (
          <div className="flex flex-col lg:flex-row 2xl:flex-col place-content-between h-full gap-4">
            <Container
              className="p-0!"
              title={
                <div className="flex flex-row items-center w-full gap-2">
                  <Cpu size={16} />
                  <p className="font-bold">CPU Usage</p>
                  <div className="ml-auto flex flex-row gap-2">
                    <p>{Number.isNaN(cpuUsage) ? 0 : cpuUsage} %</p>
                    {cpuLimit && (
                      <p className="text-secondary-text">/ {cpuLimit} %</p>
                    )}
                  </div>
                </div>
              }
            >
              <VictoryChart
                theme={VictoryTheme.clean}
                height={chartHeight}
                padding={{ top: 20, bottom: 20, left: 50, right: 20 }}
              >
                <VictoryAxis
                  dependentAxis
                  tickValues={
                    cpuLimit
                      ? range(0, cpuLimit, cpuLimit >= 400 ? 100 : 50)
                      : undefined
                  }
                  tickFormat={(value) => `${value}%`}
                  style={axisStyle}
                />
                <VictoryArea
                  data={displayedStats
                    .filter((el) => el.cpu !== null)
                    .map((stat, i) => ({ x: i, y: stat.cpu }))}
                  style={{
                    data: {
                      fill: "url(#cpuGradient)",
                      stroke: "#66F",
                      strokeWidth: 2,
                    },
                  }}
                />
              </VictoryChart>
            </Container>
            <Container
              className="p-0!"
              title={
                <div className="flex flex-row items-center w-full gap-2">
                  <Server size={16} />
                  <p className="font-bold">RAM Usage</p>
                  <div className="ml-auto flex flex-row gap-2">
                    <p>{Number.isNaN(ramUsage) ? 0 : ramUsage} GB</p>
                    {ramLimit && (
                      <p className="text-secondary-text">
                        / {ramLimit / 1024} GB
                      </p>
                    )}
                  </div>
                </div>
              }
            >
              <div className="px-2">
                <VictoryChart
                  theme={VictoryTheme.clean}
                  padding={{ top: 20, bottom: 20, left: 50, right: 20 }}
                  height={chartHeight}
                >
                  <VictoryAxis
                    dependentAxis
                    tickValues={
                      ramLimit
                        ? range(
                            0,
                            ramLimit * 1024 * 1024,
                            (ramLimit >= 4096
                              ? ramLimit >= 8192
                                ? 2048
                                : 1024
                              : 512) *
                              1024 *
                              1024,
                          )
                        : undefined
                    }
                    tickFormat={(value) => `${value / 1024 / 1024 / 1024} GB`}
                    style={axisStyle}
                  />
                  <VictoryArea
                    data={displayedStats.map((stat, i) => ({
                      x: i,
                      y: stat.ram,
                    }))}
                    style={{
                      data: {
                        fill: "url(#ramGradient)",
                        stroke: "#6F6",
                        strokeWidth: 2,
                      },
                    }}
                  />
                </VictoryChart>
              </div>
            </Container>
            <Container
              className="p-0!"
              title={
                <div className="flex flex-row items-center w-full gap-2">
                  <Rss size={16} />
                  <p className="font-bold">Network Usage</p>
                  <div className="ml-auto flex flex-row gap-2">
                    <div className="flex flex-row items-center">
                      <p>{networkIn} KB</p>
                      <ArrowDown />
                    </div>
                    <div className="ml-2 flex flex-row items-center">
                      <p>{networkOut} KB</p>
                      <ArrowUp />
                    </div>
                  </div>
                </div>
              }
            >
              <div className="px-2">
                <VictoryChart
                  theme={VictoryTheme.clean}
                  padding={{ top: 20, bottom: 20, left: 70, right: 20 }}
                  height={chartHeight}
                >
                  <VictoryAxis
                    dependentAxis
                    tickFormat={(value) => `${Math.round(value / 1024)} KB`}
                    style={axisStyle}
                  />
                  <VictoryArea
                    data={displayedStats.map((stat, i) => ({
                      x: i,
                      y: stat.networkOut,
                    }))}
                    style={{
                      data: {
                        fill: "url(#networkOutGradient)",
                        stroke: "#F90",
                        strokeWidth: 2,
                      },
                    }}
                  />
                  <VictoryArea
                    data={displayedStats.map((stat, i) => ({
                      x: i,
                      y: stat.networkIn,
                    }))}
                    style={{
                      data: {
                        fill: "url(#networkInGradient)",
                        stroke: "#0CC",
                        strokeWidth: 2,
                      },
                    }}
                  />
                </VictoryChart>
              </div>
            </Container>
          </div>
        ) : (
          <Container
            expanded={true}
            className="h-full w-full flex items-center justify-center"
          >
            <MoonLoader color={"#FFFFFF"} />
          </Container>
        )}
      </div>
    </div>
  );
}
