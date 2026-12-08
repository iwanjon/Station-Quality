const trimmedString = (value) => {
  if (typeof value !== 'string') {
    throw new TypeError('Expected a string');
  }
  return value.trim();
};

/** Trims and guarantees a trailing slash. */
export function ensureTrailingSlash(path) {
  const clean = trimmedString(path);
  return clean.endsWith('/') ? clean : `${clean}/`;
}

/** Trims and removes one leading slash. */
export function ensureCleanStartingSlash(path) {
  const clean = trimmedString(path);
  return clean.startsWith('/') ? clean.slice(1) : clean;
}
