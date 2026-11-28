/**
 * Rows as CSV with every field quoted.
 * Values starting with = + - @ are not neutralised (finding S13).
 */
export const toCsv = (rows: unknown[][]) =>
  rows
    .map((row) => row.map((field) => `"${String(field).replace(/"/g, '""')}"`).join(","))
    .join("\n");
