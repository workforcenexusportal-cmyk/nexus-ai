import Redis from "ioredis";
import { ApiError } from "@/lib/http";

let client: Redis | null | undefined;

export function redisClient() {
  if (client !== undefined) return client;
  if (!process.env.REDIS_URL) {
    client = null;
    return client;
  }
  client = new Redis(process.env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1, enableOfflineQueue: false });
  return client;
}

const memoryBuckets = new Map<string, { count: number; resetAt: number }>();

function memoryRateLimit(key: string, limit: number, windowSeconds: number): boolean {
  const now = Date.now();
  if (memoryBuckets.size > 10_000) {
    for (const [bucketKey, bucket] of memoryBuckets) if (bucket.resetAt <= now) memoryBuckets.delete(bucketKey);
  }
  const bucket = memoryBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    memoryBuckets.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= limit;
}

/** Fixed-window limiter. Uses Redis when available and a process-local window otherwise. Returns false when over the limit. */
export async function rateLimit(key: string, limit = 60, windowSeconds = 60): Promise<boolean> {
  const redis = redisClient();
  if (redis) {
    try {
      const bucket = `nexus:rate:${key}`;
      const count = await redis.incr(bucket);
      if (count === 1) await redis.expire(bucket, windowSeconds);
      return count <= limit;
    } catch {
      // Redis is unreachable: fall through to the process-local limiter rather than failing open.
    }
  }
  return memoryRateLimit(key, limit, windowSeconds);
}

export async function throttle(key: string, limit = 60, windowSeconds = 60): Promise<void> {
  if (!(await rateLimit(key, limit, windowSeconds))) throw new ApiError("RATE_LIMITED", 429);
}

/** Best-effort caller identity for throttling unauthenticated endpoints. */
export function clientKey(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}
