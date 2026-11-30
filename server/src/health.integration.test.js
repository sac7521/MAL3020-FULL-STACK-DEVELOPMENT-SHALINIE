const request = require('supertest');
const { createApp } = require('./app');

const app = createApp();

describe('Backend HTTP integration', () => {
  test('health endpoint responds', async () => {
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  test('protected account endpoint rejects a request without a token', async () => {
    const response = await request(app).get('/api/auth/me');

    expect(response.status).toBe(401);
  });
});