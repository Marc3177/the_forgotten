/**
 * Browser error reporting. The server says whether Sentry is configured; the
 * SDK is only downloaded when it is, so the default build stays lean.
 */
interface ClientConfig {
  sentryDsn: string | null;
  environment: string;
  release?: string;
}

export async function initClientMonitoring(): Promise<void> {
  try {
    const res = await fetch('/api/config', { credentials: 'same-origin' });
    if (!res.ok) return;
    const config = (await res.json()) as ClientConfig;
    if (!config.sentryDsn) return;
    const Sentry = await import('@sentry/browser');
    Sentry.init({
      dsn: config.sentryDsn,
      environment: config.environment,
      release: config.release,
      dataCollection: { userInfo: false, cookies: false },
    });
  } catch {
    // Monitoring must never break the app.
  }
}
