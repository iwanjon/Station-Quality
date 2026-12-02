import type { ColumnDef } from "@tanstack/react-table";

/** Narrows to columns that read a property of the row. */
export const hasAccessorKey = <T,>(
  column: ColumnDef<T>
): column is ColumnDef<T> & { accessorKey: string } =>
  "accessorKey" in column && typeof column.accessorKey === "string";

/**
 * Entries for ColumnVisibilityDropdown. A column whose header is not plain text can name itself
 * with `meta: { label: "..." }`.
 */
export const getColumnVisibilityOptions = <T,>(columns: ColumnDef<T>[]) =>
  columns.filter(hasAccessorKey).map((column) => ({
    key: column.accessorKey,
    label:
      typeof column.header === "string"
        ? column.header
        : (column.meta as { label?: string } | undefined)?.label ?? column.accessorKey,
  }));
