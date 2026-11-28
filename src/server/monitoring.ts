import * as Sentry from '@sentry/node';

/**
 * Server-side error reporting. Sentry is enabled only when SENTRY_DSN is set,
 * so local runs and forks without an account keep working unchanged.
 */
let enabled = false;

export interface MonitoringConfig {
  dsn: string | null;
  environment: string;
  release: string | undefined;
}

export function readMonitoringConfig(isProd: boolean): MonitoringConfig {
  return {
    dsn: process.env.SENTRY_DSN?.trim() || null,
    environment: process.env.SENTRY_ENVIRONMENT?.trim() || (isProd ? 'production' : 'development'),
    // Render exposes the deployed commit; fall back to an explicit value elsewhere.
    release: process.env.SENTRY_RELEASE?.trim() || process.env.RENDER_GIT_COMMIT?.slice(0, 12),
  };
}

export function initMonitoring(config: MonitoringConfig): void {
  if (!config.dsn) return;
  Sentry.init({
    dsn: config.dsn,
    environment: config.environment,
    release: config.release,
    tracesSampleRate: 0,
    // Don't send the session cookie or user details with error reports.
    dataCollection: { userInfo: false, cookies: false },
  });
  enabled = true;
}

export function captureError(err: unknown, context: string, extra?: Record<string, unknown>): void {
  console.error(`[${context}]`, err);
  if (enabled) {
    Sentry.captureException(err, { tags: { context }, extra });
  }
}

export async function flushMonitoring(timeoutMs = 2000): Promise<void> {
  if (enabled) await Sentry.flush(timeoutMs);
}

/** Host that browser error reports are sent to, for the CSP connect-src list. */
export function sentryIngestOrigin(dsn: string | null): string | null {
  if (!dsn) return null;
  try {
    const url = new URL(dsn);
    return `${url.protocol}//${url.host}`;
  } catch {
    return null;
  }
}
