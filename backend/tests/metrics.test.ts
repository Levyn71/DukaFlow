import { describe, expect, it } from 'vitest';
import request from 'supertest';

import { buildApp } from '../src/app';

const app = buildApp();

describe('metrics', () => {
  it('exposes Prometheus metrics including the database and build gauges', async () => {
    const response = await request(app).get('/metrics').expect(200);

    expect(response.headers['content-type']).toContain('text/plain');
    expect(response.text).toContain('dukaflow_build_info');
    expect(response.text).toMatch(/dukaflow_db_up [01]/);
    expect(response.text).toContain('dukaflow_db_query_duration_seconds');
    expect(response.text).toContain('process_cpu_seconds_total');
  });

  it('instruments API requests with a bounded route label', async () => {
    await request(app).get('/api/products/42').expect(401);

    const response = await request(app).get('/metrics').expect(200);
    expect(response.text).toContain('dukaflow_http_requests_total');
    // Numeric ids are collapsed so a busy API cannot explode the series count.
    expect(response.text).toContain('route="/api/products/:id"');
  });
});
