export const parseLatencyToSeconds = (latencyString?: string | null): number | null => {
  if (!latencyString || latencyString.toUpperCase() === "NA") return null;
  const value = parseFloat(latencyString);
  if (isNaN(value)) return null;

  if (latencyString.endsWith("h")) return value * 3600;
  if (latencyString.endsWith("d")) return value * 86400;
  if (latencyString.endsWith("m")) return value * 60;

  return value;
};

export const getTriangleColor = <T extends { latencyStrings: string[] }>(input: T): string => {
  const latenciesInSeconds = [
    parseLatencyToSeconds(input.latencyStrings[0]),
    parseLatencyToSeconds(input.latencyStrings[1]),
    parseLatencyToSeconds(input.latencyStrings[2]),
  ];

  const validLatencies = latenciesInSeconds.filter(
    (sec): sec is number => sec !== null
  );

  if (input.latencyStrings[0]?.toUpperCase() === "NA" || validLatencies.length === 0) {
    return "#222222"; // Black
  }

  const minLatencySec = Math.min(...validLatencies);

  if (minLatencySec < 10) return "#16a34a"; // Green
  if (minLatencySec < 60) return "#facc15"; // Yellow
  if (minLatencySec < 180) return "#fb923c"; // Orange
  if (minLatencySec < 1800) return "#ef4444"; // Red

  return "#222222"; // Black
};
