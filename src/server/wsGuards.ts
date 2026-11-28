/**
 * Small, dependency-free guards for the public match WebSocket.
 */

/** Token bucket: `ratePerSec` sustained, bursts up to `burst`. */
export class TokenBucket {
  private tokens: number;
  private lastRefillMs: number;
  private readonly ratePerSec: number;
  private readonly burst: number;

  constructor(ratePerSec: number, burst: number, nowMs = Date.now()) {
    this.ratePerSec = ratePerSec;
    this.burst = burst;
    this.tokens = burst;
    this.lastRefillMs = nowMs;
  }

  public take(nowMs = Date.now()): boolean {
    const elapsedSec = Math.max(0, (nowMs - this.lastRefillMs) / 1000);
    this.lastRefillMs = nowMs;
    this.tokens = Math.min(this.burst, this.tokens + elapsedSec * this.ratePerSec);
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

/**
 * Browsers always send Origin on WebSocket upgrades. Allow the server's own host
 * (covers any domain the service is reached on) plus an explicit allowlist.
 * Non-browser clients without an Origin are allowed: Origin checks only stop
 * other websites from opening sockets with a visitor's cookies.
 */
export function isAllowedOrigin(
  origin: string | undefined,
  host: string | undefined,
  allowlist: ReadonlySet<string>,
): boolean {
  if (!origin) return true;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (host && parsed.host === host) return true;
  return allowlist.has(parsed.origin);
}

export function parseOriginAllowlist(raw: string | undefined): Set<string> {
  const set = new Set<string>();
  for (const entry of (raw ?? '').split(',')) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    try {
      set.add(new URL(trimmed).origin);
    } catch {
      // ignore malformed entries
    }
  }
  return set;
}

/** Counts open sockets per client IP. */
export class ConnectionCounter {
  private readonly counts = new Map<string, number>();
  private readonly maxPerKey: number;

  constructor(maxPerKey: number) {
    this.maxPerKey = maxPerKey;
  }

  public tryAcquire(key: string): boolean {
    const current = this.counts.get(key) ?? 0;
    if (current >= this.maxPerKey) return false;
    this.counts.set(key, current + 1);
    return true;
  }

  public release(key: string): void {
    const current = this.counts.get(key) ?? 0;
    if (current <= 1) this.counts.delete(key);
    else this.counts.set(key, current - 1);
  }
}

/**
 * Client IP for rate limiting.
 * - `clientIpHeader` set (e.g. `cf-connecting-ip` on Render, which sits behind
 *   Cloudflare): use that single header, which the edge overwrites.
 * - Otherwise behind one trusted proxy (Cloud Run): the right-most
 *   X-Forwarded-For entry is the one the proxy appended.
 */
export function resolveClientIp(
  headers: Record<string, string | string[] | undefined>,
  socketAddress: string | undefined,
  trustProxy: boolean,
  clientIpHeader?: string,
): string {
  if (clientIpHeader) {
    const raw = headers[clientIpHeader.toLowerCase()];
    const value = (Array.isArray(raw) ? raw[0] : raw)?.trim();
    if (value) return value;
  }
  return clientIpFrom(headers['x-forwarded-for'], socketAddress, trustProxy);
}

export function clientIpFrom(
  forwardedFor: string | string[] | undefined,
  socketAddress: string | undefined,
  trustProxy: boolean,
): string {
  if (trustProxy && forwardedFor) {
    const raw = Array.isArray(forwardedFor) ? forwardedFor.join(',') : forwardedFor;
    const parts = raw.split(',').map((p) => p.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return socketAddress ?? 'unknown';
}
