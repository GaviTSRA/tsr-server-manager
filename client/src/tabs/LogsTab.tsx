import {
  columnSizingFeature,
  createColumnHelper,
  type Row,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { inferProcedureOutput } from "@trpc/server";
import type { AppRouter } from "@tsm/server";
import { useRef } from "react";
import { Check, X } from "react-feather";
import { MoonLoader } from "react-spinners";
import { Container } from "../components/Container";
import { ErrorDisplay } from "../components/ErrorDisplay";
import { trpc } from "../trpc";
import { useServerQueryParams } from "../useServerQueryParams";

type Log = inferProcedureOutput<AppRouter["server"]["logs"]["read"]>[number];

export function LogsTab() {
  const { nodeId, serverId } = useServerQueryParams();
  const { data: logs, error } = trpc.server.logs.read.useQuery(
    { serverId, nodeId },
    {
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      retry: 1,
    },
  );

  const features = tableFeatures({
    columnSizingFeature,
  });

  const columnHelper = createColumnHelper<typeof features, Log>();

  const columns = columnHelper.columns([
    columnHelper.accessor("success", {
      size: 35,
      header: () => <p></p>,
      cell: (cell) => (
        <div>
          {cell.getValue() ? (
            <Check className="text-success" size={16} />
          ) : (
            <X className="text-danger" size={16} />
          )}
        </div>
      ),
    }),
    columnHelper.accessor("user", {
      size: 120,
      header: () => <p className="py-1">User</p>,
      cell: (cell) => cell.getValue(),
    }),
    columnHelper.accessor("timestamp", {
      size: 180,
      header: () => <p>Date</p>,
      cell: (cell) => {
        const value = cell.getValue();
        if (value) {
          return new Date(value).toLocaleString();
        }
        return "Invalid Date";
      },
    }),
    columnHelper.accessor("log", {
      size: 600,
      header: () => <p>Log</p>,
      cell: (cell) => cell.getValue(),
    }),
  ]);

  const table = useTable<typeof features, Log>({
    features,
    columns,
    data: logs ?? [],
  });

  const { rows } = table.getRowModel();

  //The virtualizer needs to know the scrollable container element
  const tableContainerRef = useRef<HTMLDivElement>(null);

  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    estimateSize: () => 33, //estimate row height for accurate scrollbar dragging
    getScrollElement: () => tableContainerRef.current,
    //measure dynamic row height, except in firefox because it measures table border height incorrectly
    measureElement:
      typeof window !== "undefined" &&
      navigator.userAgent.indexOf("Firefox") === -1
        ? (element) => element?.getBoundingClientRect().height
        : undefined,
    overscan: 5,
  });

  if (error) {
    return <ErrorDisplay error={error} />;
  }

  if (!logs) {
    return (
      <div className="w-full h-full flex items-center justify-center">
        <MoonLoader size={100} color={"#FFFFFF"} />
      </div>
    );
  }

  return (
    <Container
      className="overflow-auto relative h-full p-0!"
      expanded={true}
      innerRef={tableContainerRef}
    >
      <table className="grid">
        <thead className="grid sticky top-0 z-10 bg-neutral-150">
          {table.getHeaderGroups().map((headerGroup) => (
            <tr key={headerGroup.id} className="flex w-full items-center">
              {headerGroup.headers.map((header) => {
                return (
                  <th
                    key={header.id}
                    className="flex items-center text-sm border-r h-full last:border-r-0 border-neutral-100 px-2 py-1"
                    style={{
                      width: header.getSize(),
                    }}
                  >
                    <table.FlexRender header={header} />
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody
          className="grid relative w-full"
          style={{
            height: `${rowVirtualizer.getTotalSize()}px`,
          }}
        >
          {rowVirtualizer.getVirtualItems().map((virtualRow) => {
            const row = rows[virtualRow.index] as Row<typeof features, Log>;
            return (
              <tr
                data-index={virtualRow.index}
                ref={(node) => rowVirtualizer.measureElement(node)}
                key={row.id}
                className="flex absolute w-full border-b last:border-b-0 border-neutral-100"
                style={{
                  transform: `translateY(${virtualRow.start}px)`,
                }}
              >
                {row.getAllCells().map((cell) => {
                  return (
                    <td
                      key={cell.id}
                      className="flex text-xs items-center border-r last:border-r-0 border-neutral-100 px-1.5 py-0.75"
                      style={{
                        width: cell.column.getSize(),
                      }}
                    >
                      <table.FlexRender cell={cell} />
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </Container>
  );
}
