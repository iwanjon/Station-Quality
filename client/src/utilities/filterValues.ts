export type FilterValues = Record<string, string[] | Date | null>;

export function selectedOptions(value: FilterValues[string] | undefined): string[] {
  return Array.isArray(value) ? value : [];
}
