import React from "react";
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  getPaginationRowModel,
  getFilteredRowModel,
  useReactTable,
  type SortingState,
  type ColumnDef,
} from "@tanstack/react-table";
import { INDONESIAN_TABLE_LABELS, type DataTableLabels } from "./dataTableLabels";

const DEFAULT_PAGE_SIZES = [5, 10, 20, 50];

export interface DataTableProps<TData> {
  columns: (ColumnDef<TData> & { size?: number })[];
  data: TData[];
  globalFilter?: string;
  setGlobalFilter?: (value: string) => void;
  showGlobalSearch?: boolean;
  searchPlaceholder?: string;
  /** Sorting applied on first render. Default: none. */
  initialSorting?: SortingState;
  /**
   * When given, shows which rows are on screen above the table: "Showing 1-25 of 546", or
   * "Showing 1-25 of 71 (filtered from 546)" when the table holds fewer rows than {totalCount}.
   */
  totalCount?: number;
  /** What a row is, shown after the count (for example "stations"). Only used with totalCount. */
  itemName?: string;
  /** Rows per page to choose from. Default: 5, 10, 20, 50. */
  pageSizeOptions?: number[];
  /** Rows per page on first render. Default: 10. */
  initialPageSize?: number;
  /** Add an "All" choice that shows every row on one page. Default: no. */
  allowShowAll?: boolean;
  /** Wording of the buttons and messages; pass ENGLISH_TABLE_LABELS (dataTableLabels.ts) for an English page. */
  labels?: Partial<DataTableLabels>;
  /** The page already filters `data` itself: do not filter it again here, only show the search box. */
  manualGlobalFilter?: boolean;
  /**
   * For `data` that is refreshed while the user reads it. By default any new `data` goes back to
   * page 1. When this is given, the page is kept, and goes back to 1 only when this value or the
   * sorting changes: pass the search and filters as one string. Use it with manualGlobalFilter.
   */
  pageResetKey?: string;
}

// Komponen icon sorting dengan SVG dan Tailwind
const SortIcon = ({
  direction,
}: {
  direction: "asc" | "desc" | "none";
}) => {
  if (direction === "asc") {
    return (
      <svg
        className="inline-block w-6 h-6 ml-1 text-blue-600"
        fill="currentColor"
        viewBox="0 0 20 20"
      >
        <path d="M5 12l5-5 5 5H5z" />
      </svg>
    );
  }

  if (direction === "desc") {
    return (
      <svg
        className="inline-block w-6 h-6 ml-1 text-blue-600"
        fill="currentColor"
        viewBox="0 0 20 20"
      >
        <path d="M15 8l-5 5-5-5h10z" />
      </svg>
    );
  }

  return (
    <svg
      className="inline-block w-6 h-6 ml-1 text-gray-400"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      viewBox="0 0 24 24"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 9l6-6 6 6" />
      <path d="M6 15l6 6 6-6" />
    </svg>
  );
};

function DataTable<TData extends object>({
  columns,
  data,
  globalFilter: globalFilterProp,
  setGlobalFilter: setGlobalFilterProp,
  showGlobalSearch = true,
  searchPlaceholder = "Cari",
  initialSorting,
  totalCount,
  itemName,
  pageSizeOptions = DEFAULT_PAGE_SIZES,
  initialPageSize = 10,
  allowShowAll = false,
  labels: labelOverrides,
  manualGlobalFilter = false,
  pageResetKey,
}: DataTableProps<TData>) {
  "use no memo"; // TanStack Table exposes mutable state through a stable table instance.
  const labels = { ...INDONESIAN_TABLE_LABELS, ...labelOverrides };
  const [sorting, setSorting] = React.useState<SortingState>(initialSorting ?? []);

  // Gunakan state internal hanya jika prop tidak diberikan
  const [internalGlobalFilter, setInternalGlobalFilter] =
    React.useState<string>("");

  // Gunakan globalFilter dari prop jika ada, jika tidak gunakan state internal
  const globalFilterValue =
    globalFilterProp !== undefined
      ? globalFilterProp
      : internalGlobalFilter;

  const setGlobalFilterValue =
    setGlobalFilterProp !== undefined
      ? setGlobalFilterProp
      : setInternalGlobalFilter;

  const [pagination, setPagination] = React.useState({
    pageIndex: 0,
    pageSize: initialPageSize,
  });
  const goToFirstPage = () => setPagination((current) => ({ ...current, pageIndex: 0 }));

  // With a pageResetKey the table does not reset the page itself (see autoResetPageIndex below).
  const keepPage = pageResetKey !== undefined;
  const [lastResetKey, setLastResetKey] = React.useState(pageResetKey);
  const lastPageIndex = Math.max(Math.ceil(data.length / pagination.pageSize) - 1, 0);
  if (pageResetKey !== lastResetKey) {
    setLastResetKey(pageResetKey);
    goToFirstPage();
  } else if (keepPage && pagination.pageIndex > lastPageIndex) {
    // A refresh left fewer rows: show the last page instead of an empty one.
    setPagination({ ...pagination, pageIndex: lastPageIndex });
  }

  // "All": one page that holds every row, however many there are after filtering.
  const [showAll, setShowAll] = React.useState(false);
  const effectivePagination = showAll
    ? { pageIndex: 0, pageSize: Math.max(data.length, 1) }
    : pagination;

  const [pageInput, setPageInput] = React.useState("");

  // eslint-disable-next-line react-hooks/incompatible-library -- This component opts out of memoization above.
  const table = useReactTable({
    data,
    columns,
    state: {
      sorting,
      globalFilter: globalFilterValue,
      pagination: effectivePagination,
    },
    onSortingChange: (updater) => {
      setSorting(updater);
      if (keepPage) goToFirstPage();
    },
    onGlobalFilterChange: setGlobalFilterValue,
    onPaginationChange: setPagination,
    autoResetPageIndex: !keepPage,
    manualFiltering: manualGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  const handlePageInput = (value: string) => {
    setPageInput(value);

    const page = Number(value);
    const pageCount = table.getPageCount();

    if (
      Number.isInteger(page) &&
      page >= 1 &&
      page <= pageCount
    ) {
      table.setPageIndex(page - 1);
    }
  };

  // Compute cumulative left offsets so multiple sticky columns stack
  // side-by-side instead of overlapping at left: 0.
  const stickyLeftOffsets = React.useMemo(() => {
    const offsets: Record<string, number> = {};
    let cumulative = 0;
    table.getAllLeafColumns().forEach((column) => {
      const meta = column.columnDef.meta as { sticky?: boolean } | undefined;
      if (meta?.sticky) {
        offsets[column.id] = cumulative;
        const size = (column.columnDef as { size?: number }).size;
        cumulative += typeof size === "number" ? size : 0;
      }
    });
    return offsets;
  }, [table]);

  return (
    <div className="w-full min-w-0 max-w-full overflow-x-hidden">
      {/* Global Search Input */}
      {showGlobalSearch && (
        <div className="mb-4 w-full min-w-0 max-w-full">
          <input
            type="text"
            placeholder={searchPlaceholder}
            value={globalFilterValue ?? ""}
            onChange={(e) => setGlobalFilterValue(e.target.value)}
            className="w-full max-w-xl border border-gray-300 px-3 py-2 rounded text-sm"
          />
        </div>
      )}

      {totalCount !== undefined && (() => {
        const matching = table.getFilteredRowModel().rows.length;
        const { pageIndex, pageSize } = table.getState().pagination;
        const from = matching === 0 ? 0 : pageIndex * pageSize + 1;
        const to = Math.min(matching, (pageIndex + 1) * pageSize);
        const n = (value: number) => value.toLocaleString("en-US");
        return (
          <p className="mb-2 text-sm text-gray-600">
            {labels.showing}{" "}
            <strong>
              {n(from)}–{n(to)}
            </strong>{" "}
            {labels.of} {n(matching)}
            {itemName ? ` ${itemName}` : ""}
            {matching !== totalCount && ` (${labels.filteredFrom} ${n(totalCount)})`}
          </p>
        );
      })()}

      {/* Single native horizontal scroll viewport for the DataTable */}
      <div
        className="block w-full min-w-0 max-w-full overflow-x-auto overflow-y-hidden overscroll-x-contain"
        style={{
          width: "100%",
          maxWidth: "100%",
          boxSizing: "border-box",
          scrollbarGutter: "stable",
          WebkitOverflowScrolling: "touch",
        }}
      >
        <table className="w-max min-w-full border border-gray-300 text-center">
          <thead className="bg-gray-50">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => {
                  const isSticky = (header.column.columnDef.meta as { sticky?: boolean } | undefined)?.sticky;
                  const stickyLeft = stickyLeftOffsets[header.column.id] ?? 0;
                  return (
                    <th
                      key={header.id}
                      colSpan={header.colSpan}
                      className={`border border-gray-300 p-2 text-sm font-semibold select-none ${
                        header.column.getCanSort() ? "cursor-pointer" : ""
                      } ${isSticky ? "sticky bg-gray-100 z-20 shadow-[2px_0_4px_-1px_rgba(0,0,0,0.1)]" : ""}`}
                      style={{
                        width: (
                          header.column.columnDef as ColumnDef<TData> & {
                            size?: number;
                          }
                        ).size
                          ? `${(
                              header.column.columnDef as ColumnDef<TData> & {
                                size?: number;
                              }
                            ).size}px`
                          : "auto",
                        minWidth: (
                          header.column.columnDef as ColumnDef<TData> & {
                            size?: number;
                          }
                        ).size
                          ? `${(
                              header.column.columnDef as ColumnDef<TData> & {
                                size?: number;
                              }
                            ).size}px`
                          : "auto",
                        left: isSticky ? `${stickyLeft}px` : undefined,
                      }}
                      onClick={
                        header.column.getCanSort()
                          ? header.column.getToggleSortingHandler()
                          : undefined
                      }
                    >
                      {header.isPlaceholder
                        ? null
                        : flexRender(
                            header.column.columnDef.header,
                            header.getContext()
                          )}

                      {header.column.getCanSort() && (
                        <SortIcon
                          direction={
                            (header.column.getIsSorted() as
                              | "asc"
                              | "desc"
                              | false) || "none"
                          }
                        />
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>

          <tbody>
            {table.getRowModel().rows.length > 0 ? (
              table.getRowModel().rows.map((row) => (
                <tr key={row.id} className="hover:bg-gray-50">
                  {row.getVisibleCells().map((cell) => {
                    const meta = cell.column.columnDef.meta as { sticky?: boolean; noPadding?: boolean } | undefined;
                    const isSticky = meta?.sticky;
                    const noPadding = meta?.noPadding;
                    const stickyLeft = stickyLeftOffsets[cell.column.id] ?? 0;
                    // A column may colour its whole cell: meta.cellStyle(row) gives the cell's style.
                    const cellStyle = (
                      cell.column.columnDef.meta as { cellStyle?: (row: TData) => React.CSSProperties } | undefined
                    )?.cellStyle?.(row.original);
                    return (
                      <td
                        key={cell.id}
                        className={`border border-gray-300 text-sm align-middle text-center ${
                          noPadding ? "p-0" : "p-2"
                        } ${
                          isSticky ? "sticky bg-white z-10 shadow-[2px_0_4px_-1px_rgba(0,0,0,0.1)]" : ""
                        }`}
                        style={{ left: isSticky ? `${stickyLeft}px` : undefined, ...cellStyle }}
                      >
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext()
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))
            ) : (
              <tr>
                <td
                  colSpan={columns.length}
                  className="text-center p-4 text-gray-500"
                >
                  {labels.noData}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Controls */}
      <div className="flex flex-wrap items-center justify-center gap-2 py-8">
        <button
          className="border border-gray-300 px-2 py-1 rounded disabled:opacity-50"
          onClick={() => table.previousPage()}
          disabled={!table.getCanPreviousPage()}
        >
          {labels.previous}
        </button>

        <span>
          {labels.page}{" "}
          <strong>
            {table.getState().pagination.pageIndex + 1} {labels.of}{" "}
            {table.getPageCount()}
          </strong>
        </span>

        <button
          className="border border-gray-300 px-2 py-1 rounded disabled:opacity-50"
          onClick={() => table.nextPage()}
          disabled={!table.getCanNextPage()}
        >
          {labels.next}
        </button>

        <div className="flex items-center gap-2 ml-2">
          <label htmlFor="page-input" className="text-sm">
            {labels.goToPage}
          </label>

          <input
            id="page-input"
            type="number"
            min={1}
            max={Math.max(table.getPageCount(), 1)}
            value={pageInput}
            onChange={(e) => handlePageInput(e.target.value)}
            placeholder={String(
              table.getState().pagination.pageIndex + 1
            )}
            className="w-20 border border-gray-300 px-2 py-1 rounded"
          />
        </div>

        <select
          value={showAll ? "all" : pagination.pageSize}
          onChange={(e) => {
            if (e.target.value === "all") {
              setShowAll(true);
              return;
            }
            setShowAll(false);
            table.setPageSize(Number(e.target.value));
          }}
          className="border border-gray-300 p-1 rounded ml-2"
        >
          {pageSizeOptions.map((size) => (
            <option key={size} value={size}>
              {labels.show} {size}
            </option>
          ))}
          {allowShowAll && (
            <option value="all">
              {labels.show} {labels.all} ({data.length.toLocaleString("en-US")})
            </option>
          )}
        </select>
      </div>
    </div>
  );
}

export default DataTable;
