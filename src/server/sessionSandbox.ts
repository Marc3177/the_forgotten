import crypto from 'node:crypto';
import { SocialHubManager } from './p07SocialEngine.ts';
import { ProgressionManager } from './p08ProgressionEngine.ts';
import { ExpansionContentManager } from './p09ExpansionEngine.ts';
import { ProductionHardeningManager } from './p10HardeningEngine.ts';
import { ReleaseLaunchManager } from './p11ReleaseEngine.ts';

/**
 * The P07–P11 dashboards drive simulators (social/bans, wallet, content bundles,
 * hardening drills, release tracks). They used to share one global instance, so
 * any visitor could ban, reset or roll back for everyone. Each visitor now gets
 * an isolated, in-memory sandbox keyed by a session cookie.
 */
export interface VisitorSandbox {
  social: SocialHubManager;
  progression: ProgressionManager;
  expansion: ExpansionContentManager;
  hardening: ProductionHardeningManager;
  release: ReleaseLaunchManager;
  lastSeenMs: number;
}

export const SESSION_COOKIE = 'fsid';
const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{22,64}$/;

export function newSessionId(): string {
  return crypto.randomBytes(18).toString('base64url');
}

export function isValidSessionId(id: unknown): id is string {
  return typeof id === 'string' && SESSION_ID_PATTERN.test(id);
}

export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) {
      return part.slice(eq + 1).trim();
    }
  }
  return undefined;
}

function createSandbox(nowMs: number): VisitorSandbox {
  return {
    social: new SocialHubManager(),
    progression: new ProgressionManager({ inMemoryOnly: true }),
    expansion: new ExpansionContentManager(),
    hardening: new ProductionHardeningManager(),
    release: new ReleaseLaunchManager(),
    lastSeenMs: nowMs,
  };
}

export class SessionSandboxStore {
  // Map iteration order is insertion order; re-inserting on access keeps it LRU.
  private readonly sandboxes = new Map<string, VisitorSandbox>();

  private readonly maxSessions: number;
  private readonly idleTtlMs: number;

  constructor(maxSessions = 2000, idleTtlMs = 60 * 60 * 1000) {
    this.maxSessions = maxSessions;
    this.idleTtlMs = idleTtlMs;
  }

  public get(sessionId: string, nowMs = Date.now()): VisitorSandbox {
    let sandbox = this.sandboxes.get(sessionId);
    if (sandbox) {
      this.sandboxes.delete(sessionId);
    } else {
      sandbox = createSandbox(nowMs);
      while (this.sandboxes.size >= this.maxSessions) {
        const oldest = this.sandboxes.keys().next().value;
        if (oldest === undefined) break;
        this.sandboxes.delete(oldest);
      }
    }
    sandbox.lastSeenMs = nowMs;
    this.sandboxes.set(sessionId, sandbox);
    return sandbox;
  }

  /** Returns the sandbox only if it already exists, without creating one. */
  public peek(sessionId: string): VisitorSandbox | undefined {
    return this.sandboxes.get(sessionId);
  }

  public sweep(nowMs = Date.now()): number {
    let removed = 0;
    for (const [id, sandbox] of this.sandboxes) {
      if (nowMs - sandbox.lastSeenMs > this.idleTtlMs) {
        this.sandboxes.delete(id);
        removed += 1;
      }
    }
    return removed;
  }

  public get size(): number {
    return this.sandboxes.size;
  }
}
