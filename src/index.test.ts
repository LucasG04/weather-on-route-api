// Env vars must be set before the module is evaluated (dynamic import below)
process.env.JWT_SECRET = 'test-jwt-secret-for-testing-only-32x';
process.env.API_SECRET = 'test-api-secret-for-testing-only-32x';
process.env.ALLOWED_ORIGINS = 'http://localhost';
process.env.STAGE = 'dev';

import { describe, test, expect, mock, beforeAll } from 'bun:test';

mock.module('./api', () => ({
  getWeather: mock(() =>
    Promise.resolve({
      temperature: 20,
      condition: { text: 'Sunny', icon: '//cdn.icon', code: 1000 },
      time: '12:00',
      date: '2024-01-01',
      hour: 12,
    })
  ),
  getDirections: mock(() =>
    Promise.resolve({
      weight_name: 'auto',
      weight: 3600,
      duration: 3600,
      duration_text: '1 h 0 min',
      distance: 50000,
      distance_text: '50.0 km',
      geometry: '',
      timedWaypoints: [],
      depart_at: '2024-01-01T12:00',
    })
  ),
  getSearch: mock(() =>
    Promise.resolve([{ place_name: 'Berlin, Germany', center: [13.4, 52.5] }])
  ),
  getGeo: mock(() => Promise.resolve({ lat: 52.5, lon: 13.4 })),
}));

const supertest = (await import('supertest')).default;
const { app } = await import('./index');

const request = supertest(app);

const AUTH_HEADERS = {
  referer: 'http://localhost',
};

describe('POST /api/auth/session', () => {
  test('returns a JWT token with valid referer', async () => {
    const res = await request.post('/api/auth/session').set(AUTH_HEADERS);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('token');
    expect(typeof res.body.token).toBe('string');
  });

  test('rejects requests without an allowed referer', async () => {
    const res = await request
      .post('/api/auth/session')
      .set({ referer: 'http://evil.com' });

    expect(res.status).toBe(403);
    expect(res.body.error).toBe('Invalid referrer');
  });
});

describe('POST /api/proxy/:service', () => {
  let token: string;

  beforeAll(async () => {
    const res = await request.post('/api/auth/session').set(AUTH_HEADERS);
    token = res.body.token;
  });

  test('rejects requests with no token', async () => {
    const res = await request.post('/api/proxy/weather').send({ lat: '52.5', lon: '13.4' });

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('No token provided');
  });

  test('rejects requests with an invalid token', async () => {
    const res = await request
      .post('/api/proxy/weather')
      .set({ Authorization: 'Bearer invalidtoken' })
      .send({ lat: '52.5', lon: '13.4' });

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Invalid or expired token');
  });

  test('rejects unknown service', async () => {
    const res = await request
      .post('/api/proxy/unknown')
      .set({ Authorization: `Bearer ${token}` })
      .send({});

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid service');
  });

  test('proxies weather service with valid token', async () => {
    const res = await request
      .post('/api/proxy/weather')
      .set({ Authorization: `Bearer ${token}` })
      .send({ lat: '52.5', lon: '13.4', datetime: '2024-01-01T12:00:00Z' });

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('temperature');
  });

  test('proxies search service with valid token', async () => {
    const res = await request
      .post('/api/proxy/search')
      .set({ Authorization: `Bearer ${token}` })
      .send({ query: 'Berlin', language: 'en' });

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  test('proxies direction service with valid token', async () => {
    const res = await request
      .post('/api/proxy/direction')
      .set({ Authorization: `Bearer ${token}` })
      .send({ mode: 'driving', coords: [[13.4, 52.5], [13.5, 52.6]], departAt: '2024-01-01T12:00' });

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('duration');
  });

  test('proxies geo service with valid token', async () => {
    const res = await request
      .post('/api/proxy/geo')
      .set({ Authorization: `Bearer ${token}` })
      .send({});

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ lat: 52.5, lon: 13.4 });
  });
});
