import crypto from 'node:crypto';
import { SocialHubManager } from './p07SocialEngine.ts';
import { ProgressionManager } from './p08ProgressionEngine.ts';
import { ExpansionContentManager } from './p09ExpansionEngine.ts';
import { ProductionHardeningManager } from './p10HardeningEngine.ts';
import { ReleaseLaunchManager } from './p11ReleaseEngine.ts';
import type { SandboxPersistence } from './sandboxPersistence.ts';

/**
 * The P07–P11 dashboards drive simulators (social/bans, wallet, content bundles,
 * hardening drills, release tracks). Each visitor gets an isolated sandbox keyed
 * by a session cookie, so nobody can ban, reset or roll back for anyone else.
 * With a persistence backend, sandboxes survive restarts and redeploys.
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
const SANDBOX_STATE_VERSION = 1;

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

export function exportSandbox(sandbox: VisitorSandbox): Record<string, unknown> {
  return {
    v: SANDBOX_STATE_VERSION,
    social: sandbox.social.exportState(),
    progression: sandbox.progression.exportState(),
    expansion: sandbox.expansion.exportState(),
    hardening: sandbox.hardening.exportState(),
    release: sandbox.release.exportState(),
  };
}

export function importSandbox(sandbox: VisitorSandbox, data: unknown): void {
  if (typeof data !== 'object' || data === null) return;
  const stored = data as Record<string, unknown>;
  if (stored.v !== SANDBOX_STATE_VERSION) return;
  sandbox.social.importState(stored.social);
  sandbox.progression.importState(stored.progression);
  sandbox.expansion.importState(stored.expansion);
  sandbox.hardening.importState(stored.hardening);
  sandbox.release.importState(stored.release);
}

export interface SandboxStoreOptions {
  maxSessions?: number;
  idleTtlMs?: number;
  persistence?: SandboxPersistence | null;
  onError?: (err: unknown, context: string) => void;
}

export class SessionSandboxStore {
  // Map iteration order is insertion order; re-inserting on access keeps it LRU.
  private readonly sandboxes = new Map<string, VisitorSandbox>();
  // Sandboxes changed since the last flush. Held separately so an LRU eviction
  // never drops unsaved changes.
  private readonly dirty = new Map<string, VisitorSandbox>();
  private readonly loading = new Map<string, Promise<void>>();
  private readonly maxSessions: number;
  private readonly idleTtlMs: number;
  private readonly persistence: SandboxPersistence | null;
  private readonly onError: (err: unknown, context: string) => void;
  private flushing: Promise<void> | null = null;

  constructor(options: SandboxStoreOptions = {}) {
    this.maxSessions = options.maxSessions ?? 2000;
    this.idleTtlMs = options.idleTtlMs ?? 60 * 60 * 1000;
    this.persistence = options.persistence ?? null;
    this.onError = options.onError ?? ((err, context) => console.error(`[sandbox] ${context}`, err));
  }

  public get persistent(): boolean {
    return this.persistence !== null;
  }

  /**
   * Loads a visitor's saved sandbox into memory before a request uses it.
   * Concurrent requests for the same session share one database read.
   */
  public async ensureLoaded(sessionId: string): Promise<void> {
    if (this.sandboxes.has(sessionId) || this.dirty.has(sessionId) || !this.persistence) return;
    const pending = this.loading.get(sessionId);
    if (pending) return pending;

    const persistence = this.persistence;
    const task = (async () => {
      try {
        const stored = await persistence.load(sessionId);
        if (stored && !this.sandboxes.has(sessionId)) {
          const sandbox = createSandbox(Date.now());
          importSandbox(sandbox, stored);
          this.insert(sessionId, sandbox);
        }
      } catch (err) {
        // Serve a fresh sandbox rather than failing the request.
        this.onError(err, 'load failed');
      } finally {
        this.loading.delete(sessionId);
      }
    })();
    this.loading.set(sessionId, task);
    return task;
  }

  public get(sessionId: string, nowMs = Date.now()): VisitorSandbox {
    let sandbox = this.sandboxes.get(sessionId) ?? this.dirty.get(sessionId);
    if (sandbox) {
      this.sandboxes.delete(sessionId);
    } else {
      sandbox = createSandbox(nowMs);
    }
    sandbox.lastSeenMs = nowMs;
    this.insert(sessionId, sandbox);
    return sandbox;
  }

  /** Returns the sandbox only if it is already in memory, without creating one. */
  public peek(sessionId: string): VisitorSandbox | undefined {
    return this.sandboxes.get(sessionId) ?? this.dirty.get(sessionId);
  }

  /** Records that a sandbox changed and needs saving on the next flush. */
  public markDirty(sessionId: string): void {
    if (!this.persistence) return;
    const sandbox = this.sandboxes.get(sessionId);
    if (sandbox) this.dirty.set(sessionId, sandbox);
  }

  /** Writes every changed sandbox to storage. Safe to call repeatedly. */
  public async flush(): Promise<number> {
    if (!this.persistence) return 0;
    if (this.flushing) await this.flushing;
    const batch = Array.from(this.dirty.entries());
    if (batch.length === 0) return 0;
    this.dirty.clear();

    const persistence = this.persistence;
    let saved = 0;
    this.flushing = (async () => {
      for (const [id, sandbox] of batch) {
        try {
          await persistence.save(id, exportSandbox(sandbox));
          saved += 1;
        } catch (err) {
          // Keep it for the next flush unless it changed again meanwhile.
          if (!this.dirty.has(id)) this.dirty.set(id, sandbox);
          this.onError(err, 'save failed');
        }
      }
    })();
    try {
      await this.flushing;
    } finally {
      this.flushing = null;
    }
    return saved;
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

  public get pendingWrites(): number {
    return this.dirty.size;
  }

  private insert(sessionId: string, sandbox: VisitorSandbox): void {
    this.sandboxes.delete(sessionId);
    while (this.sandboxes.size >= this.maxSessions) {
      const oldest = this.sandboxes.keys().next().value;
      if (oldest === undefined) break;
      this.sandboxes.delete(oldest);
    }
    this.sandboxes.set(sessionId, sandbox);
  }
}
