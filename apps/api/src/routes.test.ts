import { describe, expect, it } from 'vitest';
import { HEALTH_PATH } from '@gm/contracts';
import { route } from './routes';

describe('gm-api routes', () => {
  it('answers the health check with the shared contract', () => {
    expect(route('GET', '/health')).toEqual({ status: 200, body: { status: 'ok', service: 'gm-api' } });
    expect(route('HEAD', '/health').status).toBe(200);
  });

  it('FU-88(5): the path does not end in z (Cloud Run keeps some of those for itself)', () => {
    expect(HEALTH_PATH).toBe('/health');
    expect(route('GET', '/healthz').status).toBe(404);
  });

  it('rejects other methods on the health check', () => {
    expect(route('POST', '/health')).toEqual({
      status: 405,
      body: { error: 'method_not_allowed' },
      headers: { allow: 'GET, HEAD' },
    });
  });

  it('returns 404 for anything else (no endpoints exist before A01)', () => {
    expect(route('GET', '/api/requests')).toEqual({ status: 404, body: { error: 'not_found' } });
  });
});
