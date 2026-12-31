// Optional Redis caching. Without a connection every read is a miss and writes are skipped.
import getRedisClient from '../config/redisClient.js';

/** Returns `{ value }` on a cache hit, otherwise `null`. Never throws. */
export async function readCache(client, key) {
  if (!client) return null;
  try {
    const cachedData = await client.get(key);
    if (cachedData) {
      console.log(`📦 Cache hit for ${key}`);
      return { value: JSON.parse(cachedData) };
    }
  } catch (err) {
    console.warn(`⚠️ Redis read failed for ${key}: ${err.message}`);
  }
  return null;
}

/** Stores `value` as JSON for `ttlSeconds`. Never throws. */
export async function writeCache(client, key, ttlSeconds, value) {
  if (!client) return;
  try {
    await client.setEx(key, ttlSeconds, JSON.stringify(value));
  } catch (err) {
    console.warn(`⚠️ Redis write failed for ${key}: ${err.message}`);
  }
}

/** Like `cached`, but answers `{ data, cached }`, where `cached` is true on a cache hit. */
export async function cachedEntry(key, ttlSeconds, fetcher) {
  const client = getRedisClient();

  const hit = await readCache(client, key);
  if (hit) return { data: hit.value, cached: true };

  const data = await fetcher();
  await writeCache(client, key, ttlSeconds, data);
  return { data, cached: false };
}

/** Returns the cached value for `key`, or calls `fetcher` and caches its result. */
export async function cached(key, ttlSeconds, fetcher) {
  return (await cachedEntry(key, ttlSeconds, fetcher)).data;
}
