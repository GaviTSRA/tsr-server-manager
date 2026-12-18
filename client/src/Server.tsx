import { useEffect, useMemo, useState } from "react";
import {
  PlayCircle,
  Terminal,
  File,
  StopCircle,
  ArrowUpCircle,
  AlertCircle,
  Server as ServerIcon,
  Cpu,
  Settings,
  Users,
  Book,
  Rss,
  ChevronLeft,
  Sidebar,
  Package,
  ArrowDownCircle,
} from "react-feather";
import { Link, useNavigate } from "react-router-dom";
import { Error } from "./components/Error";
import { LimitsTab } from "./tabs/LimitsTab";
import { ConsoleTab } from "./tabs/ConsoleTab";
import { NetworkTab } from "./tabs/NetworkTab";
import { StartupTab } from "./tabs/StartupTab";
import { FilesTab } from "./tabs/FilesTab";
import { MoonLoader } from "react-spinners";
import { UsersTab } from "./tabs/UsersTab";
import { LogsTab } from "./tabs/LogsTab";
import { MinecraftPlayersTab } from "./tabs/custom/MinecraftPlayersTab";
import { AnimatePresence, motion } from "motion/react";
import { ServerControls } from "./components/ServerControls";
import { useServerQueryParams } from "./useServerQueryParams";
import { MinecraftModsTab } from "./tabs/custom/MinecraftMods";
import { FactorioModsTab } from "./tabs/custom/FactorioMods";
import { StatsResponse } from "../../server/src/generated/server";
import { trpc } from "./trpc";

type Tab = {
  id: string;
  title: string;
  icon: JSX.Element;
  tab: JSX.Element;
  custom?: boolean;
};

function ServerTab({
  tab,
  index,
  serverId,
  nodeId,
  selected,
}: {
  selected: boolean;
  tab: Tab;
  index: number;
  serverId: string;
  nodeId: string;
}) {
  return (
    <motion.div
      initial={{
        x: -50,
        opacity: 0,
      }}
      animate={{
        x: 0,
        opacity: 1,
      }}
      transition={{
        delay: index * 0.02,
      }}
      className={
        "w-full rounded border-neutral-400 border-l-2 cursor-pointer select-none transition-colors text-sm " +
        (selected
          ? "bg-neutral-150 border-l-primary-100"
          : "bg-neutral-200 hover:bg-neutral-300")
      }
    >
      <Link to={`/server/${nodeId}/${serverId}/${tab.id}`} key={tab.id}>
        <div className="mx-auto flex flex-row items-center gap-2 px-2 py-1">
          {tab.icon}
          <p>{tab.title}</p>
        </div>
      </Link>
    </motion.div>
  );
}

export function Server() {
  const { nodeId, serverId, tab } = useServerQueryParams();
  const [queryEnabled, setQueryEnabled] = useState(true);
  const { data: server, error } = trpc.server.server.useQuery(
    { nodeId, serverId },
    {
      enabled: serverId !== undefined && queryEnabled,
      retry: 1,
      refetchInterval: 1000,
    }
  );
  const { data: serverTypes, error: serverTypesError } =
    trpc.serverTypes.useQuery();

  const [customTabs, setCustomTabs] = useState([] as string[]);

  useEffect(() => {
    if (server && server.type && serverTypes) {
      const type = serverTypes
        .find((type) => type.nodeId === nodeId)
        ?.serverTypes.find((type) => type.id === server.type);
      /*if (type && type.tabs) {
        setCustomTabs(type.tabs);
      } else {
        setCustomTabs([]);
      }*/
    }
  }, [server, serverTypes, nodeId]);

  useEffect(() => {
    if (error) {
      setQueryEnabled(false);
    }
  }, [error]);

  // const [status, setStatus] = useState("");
  const [statusIcon, setStatusIcon] = useState(null as JSX.Element | null);
  const [logs, setLogs] = useState([] as string[]);
  const [stats, setStats] = useState([] as StatsResponse[]);
  const [wasOffline, setWasOffline] = useState(
    server ? server.status !== "RUNNING" : false
  );
  const [sidebarOpen, setSidebarOpen] = useState(true);

  useEffect(() => {
    if (!server) return;
    if (server.status === "RUNNING") {
      if (wasOffline) {
        resetLogs();
      }
      setWasOffline(false);
    } else {
      setWasOffline(true);
    }
    switch (server.status) {
      case "UNSPECIFIED":
        setStatusIcon(<Settings size={24} className="text-gray-500" />);
        // setStatus("Not Configured");
        break;
      case "CREATED":
      case "EXITED":
        setStatusIcon(<StopCircle size={24} className="text-red-600" />);
        // setStatus("Stopped");
        break;
      case "RUNNING":
        setStatusIcon(<PlayCircle size={24} className="text-success" />);
        // setStatus("Running");
        break;
      case "RESTARTING":
        setStatusIcon(<ArrowUpCircle size={24} className="text-gray-500" />);
        // setStatus("Restarting");
        break;
      case "DEAD":
        setStatusIcon(<AlertCircle size={24} className="text-red-600" />);
        // setStatus("Dead");
        break;
      case "STOPPING":
        setStatusIcon(<ArrowDownCircle size={24} className="text-red-600" />);
        // setStatus("Dead");
        break;
    }
  }, [server]);

  const { error: statsError } =
    trpc.server.status.useSubscription(
      { serverId, nodeId },
      {
        onData: (data) => {
          setStats((prev) => {
            let prevEntries = prev;
            if (prev.length > 200) {
              prevEntries = prev.slice(prev.length - 200, prev.length);
            }
            return [
              ...prevEntries,
              data,
            ];
          });
        },
        onError: (err) => {
          console.error(err);
        },
      }
    );
  const { reset: resetLogs, error: logsError } =
    trpc.server.consoleLogs.useSubscription(
      { serverId, nodeId },
      {
        onData: (data) => {
          setLogs((prev) => {
            let prevEntries = prev;
            if (prev.length > 1000) {
              prevEntries = prev.slice(prev.length - 1000, prev.length);
            }
            return [
              ...prevEntries,
              ...data.split("\n").filter((el) => el !== ""),
            ];
          });
        },
        onError: (err) => {
          console.error(err);
        },
      }
    );

  const tabs: Tab[] = useMemo(
    () => [
      {
        id: "console",
        title: "Console",
        icon: <Terminal size={16} />,
        tab: (
          <ConsoleTab
            stats={stats}
            statsError={statsError}
            logs={logs}
            logsError={logsError}
            server={server}
          />
        ),
      },
      {
        id: "files",
        title: "Files",
        icon: <File size={16} />,
        tab: <FilesTab />,
      },
      {
        id: "network",
        title: "Network",
        icon: <ServerIcon size={16} />,
        tab: <NetworkTab />,
      },
      {
        id: "startup",
        title: "Startup",
        icon: <PlayCircle size={16} />,
        tab: <StartupTab serverType={server?.type} />,
      },
      {
        id: "limits",
        title: "Limits",
        icon: <Cpu size={16} />,
        tab: <LimitsTab />,
      },
      {
        id: "users",
        title: "Users",
        icon: <Users size={16} />,
        tab: <UsersTab />,
      },
      {
        id: "logs",
        title: "Logs",
        icon: <Book size={16} />,
        tab: <LogsTab />,
      },
      {
        id: "mc-players",
        title: "Players",
        icon: <Rss size={16} />,
        tab: <MinecraftPlayersTab server={server} />,
        custom: true,
      },
      {
        id: "mc-mods",
        title: "Mods",
        icon: <Package size={16} />,
        tab: <MinecraftModsTab server={server} />,
        custom: true,
      },
      {
        id: "factorio-mods",
        title: "Mods",
        icon: <Package size={16} />,
        tab: <FactorioModsTab server={server} />,
        custom: true,
      },
    ],
    [server, stats, statsError, logs, logsError]
  );

  const selectedTab = useMemo(
    () => tabs.find((data) => data.id === tab),
    [tabs, tab]
  );

  const navigate = useNavigate();

  if (error) {
    return <Error error={error} />;
  }
  if (serverTypesError) {
    return <Error error={serverTypesError} />;
  }

  return (
    <div className="w-full flex flex-row h-full bg-neutral-100 text-primary-text">
      <AnimatePresence>
        {sidebarOpen && (
          <motion.div
            key="sidebar"
            className="h-full flex flex-col bg-neutral-200 border-r border-neutral-400"
            initial={{ opacity: 0, width: 0 }}
            animate={{ opacity: 1, width: "12rem" }}
            exit={{ opacity: 0, width: 0 }}
          >
            <div className="p-2 rounded-sm flex flex-col gap-2 ">
              <div className="flex flex-row items-center">
                <ChevronLeft
                  size={24}
                  onClick={() => navigate("/")}
                  className="cursor-pointer"
                />
                <Sidebar
                  size={24}
                  className="ml-auto cursor-pointer"
                  onClick={() => setSidebarOpen(!sidebarOpen)}
                />
              </div>
              {!server && (
                <div className="w-full py-1 flex items-center justify-center">
                  <MoonLoader size={24} color={"#FFFFFF"} />
                </div>
              )}
              {server && (
                <div>
                  <div className="flex flex-row items-center gap-2 mb-4">
                    <p className="text-2xl mr-auto">{server.name}</p>
                    {statusIcon}
                  </div>
                  <ServerControls
                    serverId={serverId}
                    nodeId={nodeId}
                    status={server.status}
                  />
                </div>
              )}
            </div>
            <div className="w-full h-full gap-1 flex flex-col items-center p-2">
              {tabs
                .filter((tab) => !tab.custom)
                .map((data, index) => {
                  if (data.custom) return;
                  return (
                    <ServerTab
                      selected={data.id === tab}
                      tab={data}
                      key={index}
                      index={index}
                      nodeId={nodeId}
                      serverId={serverId}
                    />
                  );
                })}
              {tabs.filter((tab) => tab.custom && customTabs.includes(tab.id))
                .length > 0 && (
                <motion.div
                  className="w-full flex flex-row gap-1 items-center"
                  initial={{
                    x: -50,
                    opacity: 0,
                  }}
                  animate={{
                    x: 0,
                    opacity: 1,
                  }}
                  transition={{
                    delay: tabs.filter((tab) => !tab.custom).length * 0.02,
                  }}
                >
                  <div className="w-full border-b-2 border-neutral-400"></div>
                  <p className="text-neutral-500">Custom</p>
                  <div className="w-full border-b-2 border-neutral-400"></div>
                </motion.div>
              )}
              {tabs
                .filter((tab) => tab.custom && customTabs.includes(tab.id))
                .map((data, index) => {
                  return (
                    <ServerTab
                      selected={data.id === tab}
                      tab={data}
                      key={index}
                      index={index + tabs.filter((tab) => !tab.custom).length}
                      nodeId={nodeId}
                      serverId={serverId}
                    />
                  );
                })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {!sidebarOpen && (
        <Sidebar
          size={30}
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="flex m-2"
        />
      )}
      {!selectedTab && (
        <Error
          error={{
            data: { httpStatus: 404, code: "NOT_FOUND" },
            message: "",
            shape: undefined,
          }}
        />
      )}
      {selectedTab && (
        <div className="w-full h-screen box-border overflow-y-auto p-4">
          {selectedTab.tab}
        </div>
      )}
    </div>
  );
}
