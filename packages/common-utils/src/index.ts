import { SpanKind } from '@opentelemetry/api';
import { injectTraceHeaders, runInSpan } from './tracing';

export function requiredEnv(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

export function numberEnv(name: string, fallback: number): number {
  const raw = process.env[name];

  if (!raw) {
    return fallback;
  }

  const parsed = Number(raw);

  return Number.isFinite(parsed) ? parsed : fallback;
}

export function servicePort(fallback: number): number {
  return numberEnv('PORT', fallback);
}

export function nowIso(): string {
  return new Date().toISOString();
}

export async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export function jsonHeaders(): HeadersInit {
  return {
    'content-type': 'application/json',
  };
}

export async function postJson<TResponse>(
  url: string,
  body: unknown,
): Promise<TResponse> {
  return runInSpan(
    `HTTP POST ${url}`,
    {
      kind: SpanKind.CLIENT,
      attributes: {
        'http.method': 'POST',
        'http.url': url,
      },
    },
    async () => {
      const traceHeaders = injectTraceHeaders({
        'content-type': 'application/json',
      });
      const response = await fetch(url, {
        method: 'POST',
        headers: traceHeaders,
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        const message = await response.text();
        throw new Error(`${response.status} ${response.statusText}: ${message}`);
      }

      return (await response.json()) as TResponse;
    },
  );
}

export { SpanKind };
export * from './tracing';
