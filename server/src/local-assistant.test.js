const request = require('supertest');
const jwt = require('jsonwebtoken');

jest.mock('./models', () => ({
  User: { findById: jest.fn() },
  Course: { find: jest.fn() },
  Assignment: {},
  Submission: {},
  Announcement: {},
  Message: {},
}));

const { createApp } = require('./app');
const { User } = require('./models');
const app = createApp();
const originalApiKey = process.env.GEMINI_API_KEY;
const originalFetch = global.fetch;

afterEach(() => {
  global.fetch = originalFetch;
  if (originalApiKey === undefined) {
    delete process.env.GEMINI_API_KEY;
  } else {
    process.env.GEMINI_API_KEY = originalApiKey;
  }
  jest.clearAllMocks();
});

function authenticateStudent() {
  const student = { id: 'student-1', name: 'Student', role: 'student' };
  User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(student) });
  return jwt.sign({ id: student.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');
}

describe('AI assistant API', () => {
  test('returns an explicit setup error when Gemini is not configured', async () => {
    delete process.env.GEMINI_API_KEY;

    const response = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${authenticateStudent()}`)
      .send({ message: 'Help me study' });

    expect(response.status).toBe(503);
    expect(response.body.error).toMatch(/GEMINI_API_KEY/);
  });

  test('validates prompts before querying courses or contacting the provider', async () => {
    process.env.GEMINI_API_KEY = 'test-key';

    const response = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${authenticateStudent()}`)
      .send({ message: '   ' });

    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/valid conversation history/);
    const { Course } = require('./models');
    expect(Course.find).not.toHaveBeenCalled();
  });

  test('sends only server-verified course context to Gemini', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    const { Course } = require('./models');
    const courseQuery = { select: jest.fn().mockResolvedValue([{ code: 'BIO101', title: 'Biology' }]) };
    Course.find.mockReturnValue(courseQuery);
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ candidates: [{ content: { parts: [{ text: 'Study the cell structure.' }] } }] }),
    });

    const response = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${authenticateStudent()}`)
      .send({
        message: 'Help me study.',
        courses: [{ code: 'PRIVATE', title: 'Unverified course' }],
      });

    expect(response.status).toBe(200);
    expect(response.body.answer).toBe('Study the cell structure.');
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/models/gemini-2.5-flash:generateContent'),
      expect.objectContaining({ headers: expect.objectContaining({ 'x-goog-api-key': 'test-key' }) }),
    );
    const requestBody = JSON.parse(global.fetch.mock.calls[0][1].body);
    const systemInstruction = requestBody.systemInstruction.parts[0].text;
    expect(systemInstruction).toContain('BIO101: Biology');
    expect(systemInstruction).not.toContain('Unverified course');
  });
});