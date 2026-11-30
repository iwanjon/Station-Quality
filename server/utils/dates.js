export const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** `YYYY-MM-DD` of the given date, in UTC. */
export const toUtcDateString = (date) => date.toISOString().split('T')[0];
