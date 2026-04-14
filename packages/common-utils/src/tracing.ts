import {
  context,
  propagation,
  ROOT_CONTEXT,
  SpanKind,
  SpanOptions,
  SpanStatusCode,
  trace,
  type Context,
  type Span,
} from '@opentelemetry/api';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { NodeSDK } from '@opentelemetry/sdk-node';

let tracingReady: Promise<void> | null = null;

function otlpTraceUrl(): string {
  const tracesEndpoint = process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT;

  if (tracesEndpoint) {
    return tracesEndpoint;
  }

  const baseEndpoint =
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT ?? 'http://localhost:4318';

  return baseEndpoint.endsWith('/v1/traces')
    ? baseEndpoint
    : `${baseEndpoint.replace(/\/$/, '')}/v1/traces`;
}

export async function initTracing(serviceName: string): Promise<void> {
  if (!tracingReady) {
    process.env.OTEL_SERVICE_NAME ??= serviceName;

    const sdk = new NodeSDK({
      traceExporter: new OTLPTraceExporter({
        url: otlpTraceUrl(),
      }),
      instrumentations: [
        getNodeAutoInstrumentations({
          '@opentelemetry/instrumentation-fs': {
            enabled: false,
          },
          '@opentelemetry/instrumentation-http': {
            ignoreIncomingRequestHook: (request) =>
              shouldIgnoreHttpUrl(readIncomingUrl(request)),
            ignoreOutgoingRequestHook: (request) =>
              shouldIgnoreOutgoingUrl(readOutgoingUrl(request)),
          },
        }),
      ],
    });

    tracingReady = Promise.resolve(sdk.start()).then(() => {
      const shutdown = () => {
        void sdk.shutdown().catch(() => undefined);
      };

      process.once('SIGINT', shutdown);
      process.once('SIGTERM', shutdown);
    });
  }

  await tracingReady;
}

function shouldIgnoreHttpUrl(url: string | undefined): boolean {
  if (!url) {
    return false;
  }

  return url.includes('/health') || url.includes('/metrics');
}

function shouldIgnoreOutgoingUrl(url: string | undefined): boolean {
  if (!url) {
    return false;
  }

  return url.includes('/v1/traces');
}

function readIncomingUrl(request: unknown): string | undefined {
  if (!request || typeof request !== 'object') {
    return undefined;
  }

  const candidate = request as { url?: unknown; originalUrl?: unknown };

  if (typeof candidate.originalUrl === 'string') {
    return candidate.originalUrl;
  }

  if (typeof candidate.url === 'string') {
    return candidate.url;
  }

  return undefined;
}

function readOutgoingUrl(request: unknown): string | undefined {
  if (typeof request === 'string') {
    return request;
  }

  if (!request || typeof request !== 'object') {
    return undefined;
  }

  const candidate = request as {
    href?: unknown;
    protocol?: unknown;
    host?: unknown;
    hostname?: unknown;
    port?: unknown;
    path?: unknown;
  };

  if (typeof candidate.href === 'string') {
    return candidate.href;
  }

  const protocol =
    typeof candidate.protocol === 'string' ? candidate.protocol : undefined;
  const host =
    typeof candidate.host === 'string'
      ? candidate.host
      : typeof candidate.hostname === 'string'
        ? candidate.hostname
        : undefined;
  const path = typeof candidate.path === 'string' ? candidate.path : undefined;

  if (!host) {
    return path;
  }

  const port =
    typeof candidate.port === 'number'
      ? String(candidate.port)
      : typeof candidate.port === 'string'
        ? candidate.port
        : undefined;
  const authority = port ? `${host}:${port}` : host;

  return `${protocol ?? 'http:'}//${authority}${path ?? ''}`;
}

export function injectTraceHeaders(
  headers: Record<string, string> = {},
): Record<string, string> {
  const carrier = { ...headers };

  propagation.inject(context.active(), carrier, {
    set(carrierRef, key, value) {
      carrierRef[key] = String(value);
    },
  });

  return carrier;
}

export function extractTraceContext(
  headers: Record<string, unknown> | undefined,
): Context {
  if (!headers) {
    return ROOT_CONTEXT;
  }

  const carrier = Object.entries(headers).reduce<Record<string, string>>(
    (accumulator, [key, value]) => {
      const normalized = normalizeCarrierValue(value);

      if (normalized) {
        accumulator[key] = normalized;
      }

      return accumulator;
    },
    {},
  );

  return propagation.extract(ROOT_CONTEXT, carrier);
}

export function withTraceContext<T>(
  traceContext: Context,
  callback: () => T,
): T {
  return context.with(traceContext, callback);
}

export async function runInSpan<T>(
  name: string,
  options: SpanOptions,
  callback: (span: Span) => Promise<T>,
  parentContext: Context = context.active(),
): Promise<T> {
  const tracer = trace.getTracer(
    process.env.OTEL_SERVICE_NAME ?? 'flash-sale-service',
  );

  return tracer.startActiveSpan(name, options, parentContext, async (span) => {
    try {
      const result = await callback(span);
      span.setStatus({ code: SpanStatusCode.OK });
      return result;
    } catch (error) {
      if (error instanceof Error) {
        span.recordException(error);
        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: error.message,
        });
      } else {
        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: 'Unknown tracing error',
        });
      }

      throw error;
    } finally {
      span.end();
    }
  });
}

export function createHttpTracingMiddleware(serviceName: string) {
  const tracer = trace.getTracer(serviceName);

  return (
    request: {
      method: string;
      originalUrl?: string;
      url?: string;
      path?: string;
      headers: Record<string, unknown>;
    },
    response: {
      statusCode: number;
      once: (event: string, listener: () => void) => void;
    },
    next: () => void,
  ) => {
    const parentContext = extractTraceContext(request.headers);
    const route = request.originalUrl ?? request.path ?? request.url ?? '/';
    const span = tracer.startSpan(
      `${request.method} ${route}`,
      {
        kind: SpanKind.SERVER,
        attributes: {
          'http.method': request.method,
          'http.route': route,
          'service.name': serviceName,
        },
      },
      parentContext,
    );

    let ended = false;
    const finish = () => {
      if (ended) {
        return;
      }

      ended = true;
      span.setAttribute('http.status_code', response.statusCode);
      if (response.statusCode >= 500) {
        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: `HTTP ${response.statusCode}`,
        });
      } else {
        span.setStatus({ code: SpanStatusCode.OK });
      }
      span.end();
    };

    response.once('finish', finish);
    response.once('close', finish);

    context.with(trace.setSpan(parentContext, span), next);
  };
}

function normalizeCarrierValue(value: unknown): string | undefined {
  if (typeof value === 'string') {
    return value;
  }

  if (Array.isArray(value) && value.length > 0) {
    const first = value[0];
    return Buffer.isBuffer(first) ? first.toString('utf8') : String(first);
  }

  if (Buffer.isBuffer(value)) {
    return value.toString('utf8');
  }

  if (value !== undefined && value !== null) {
    return String(value);
  }

  return undefined;
}
