import { Registry, collectDefaultMetrics, Counter, Histogram } from 'prom-client';

/**
 * Prometheus metrics registry.
 *
 * Exposes:
 *   - Default Node.js process metrics (memory, CPU, event loop lag, etc.)
 *   - http_requests_total  — counter labelled by method, route, status_code
 *   - http_request_duration_seconds — histogram for latency percentiles
 *
 * Consumed by GET /metrics → Prometheus scrape → Grafana dashboard.
 */
export const registry = new Registry();

// Built-in Node.js process metrics (heap, GC, event-loop, etc.)
collectDefaultMetrics({ register: registry });

export const httpRequestCounter = new Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests received',
  labelNames: ['method', 'route', 'status_code'] as const,
  registers: [registry],
});

export const httpRequestDuration = new Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request latency in seconds',
  labelNames: ['method', 'route', 'status_code'] as const,
  // Buckets cover 1 ms → 5 s, useful for p50/p95/p99
  buckets: [0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1, 2, 5],
  registers: [registry],
});
