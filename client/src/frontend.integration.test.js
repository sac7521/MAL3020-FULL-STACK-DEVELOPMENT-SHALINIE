const webUrl = process.env.ILMARA_WEB_URL || 'http://localhost:4300';

describe('Frontend and API integration', () => {
  test('serves the Angular app', async () => {
    const response = await fetch(webUrl);
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(html).toMatch(/<ilmara-app/i);
  });

  test('forwards the health request to the API', async () => {
    const response = await fetch(`${webUrl}/api/health`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });
});