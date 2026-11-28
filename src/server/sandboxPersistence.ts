/**
 * Durable storage for visitor sandboxes (the P07–P11 dashboard simulators).
 * One JSONB row per session cookie. Works with node-postgres (`pg.Pool`) in
 * production and PGlite in tests, since both expose `query(text, params)`.
 */

export interface Queryable {
  query(text: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}

export interface SandboxPersistence {
  load(sessionId: string): Promise<unknown | null>;
  save(sessionId: string, state: unknown): Promise<void>;
  pruneOlderThan(days: number): Promise<number>;
  ping(): Promise<void>;
}

export class PostgresSandboxPersistence implements SandboxPersistence {
  private readonly db: Queryable;

  constructor(db: Queryable) {
    this.db = db;
  }

  public async init(): Promise<void> {
    await this.db.query(`
      CREATE TABLE IF NOT EXISTS visitor_sandboxes (
        session_id TEXT PRIMARY KEY,
        state JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await this.db.query(
      'CREATE INDEX IF NOT EXISTS visitor_sandboxes_updated_at_idx ON visitor_sandboxes (updated_at)',
    );
  }

  public async load(sessionId: string): Promise<unknown | null> {
    const result = await this.db.query(
      'SELECT state FROM visitor_sandboxes WHERE session_id = $1',
      [sessionId],
    );
    return result.rows[0]?.state ?? null;
  }

  public async save(sessionId: string, state: unknown): Promise<void> {
    await this.db.query(
      `INSERT INTO visitor_sandboxes (session_id, state, updated_at)
       VALUES ($1, $2::jsonb, now())
       ON CONFLICT (session_id) DO UPDATE SET state = EXCLUDED.state, updated_at = now()`,
      [sessionId, JSON.stringify(state)],
    );
  }

  public async pruneOlderThan(days: number): Promise<number> {
    const result = await this.db.query(
      `WITH deleted AS (
         DELETE FROM visitor_sandboxes
         WHERE updated_at < now() - make_interval(days => $1::int)
         RETURNING 1
       )
       SELECT count(*)::int AS n FROM deleted`,
      [Math.max(1, Math.floor(days))],
    );
    return Number(result.rows[0]?.n ?? 0);
  }

  public async ping(): Promise<void> {
    await this.db.query('SELECT 1');
  }
}
