const request = require('supertest');
jest.mock('bcryptjs', () => ({
  hash: jest.fn().mockResolvedValue('hashed-password'),
  compare: jest.fn(),
}));
jest.mock('./models', () => ({
  User: {
    create: jest.fn(),
    findOne: jest.fn(),
    findById: jest.fn(),
    find: jest.fn(),
    countDocuments: jest.fn(),
  },
  Course: {
    create: jest.fn(),
    find: jest.fn(),
    findById: jest.fn(),
    findByIdAndUpdate: jest.fn(),
    db: { readyState: 1 },
  },
  TimetableEntry: {
    find: jest.fn(),
    findOne: jest.fn(),
    findById: jest.fn(),
    findByIdAndDelete: jest.fn(),
    create: jest.fn(),
    deleteMany: jest.fn(),
  },
  Assignment: { find: jest.fn(), deleteMany: jest.fn() },
  Submission: { find: jest.fn(), deleteMany: jest.fn() },
  Announcement: { find: jest.fn(), deleteMany: jest.fn() },
  Message: { deleteMany: jest.fn() },
  CampusAlert: { create: jest.fn(), findById: jest.fn(), deleteMany: jest.fn() },
  ActivityLog: { create: jest.fn(), find: jest.fn() },
}));

const { createApp } = require('./app');
const { User, Course, TimetableEntry, Assignment, Submission, Announcement, Message, CampusAlert, ActivityLog } = require('./models');
const bcrypt = require('bcryptjs');

describe('ILMARA API health', () => {
  const app = createApp();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('reports the API as ready', async () => {
    const response = await request(app).get('/api/health');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  test('exposes the OpenAPI document', async () => {
    const response = await request(app).get('/api/openapi.json');
    expect(response.status).toBe(200);
    expect(response.body.openapi).toBe('3.0.3');
    expect(response.body.paths['/auth/login']).toBeDefined();
  });

  test('returns activity logs only for courses available to the signed-in user', async () => {
    const jwt = require('jsonwebtoken');
    const student = { id: 'student-1', name: 'Student', role: 'student' };
    const logs = [{ action: 'campus_alert.published', summary: 'Published campus alert: Update' }];
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(student) });
    Course.find.mockReturnValue({ select: jest.fn().mockResolvedValue([{ id: 'course-1' }]) });
    ActivityLog.find.mockReturnValue({
      sort: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue(logs) }),
    });
    const token = jwt.sign({ id: student.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(app)
      .get('/api/activity')
      .set('Authorization', 'Bearer ' + token);

    expect(response.status).toBe(200);
    expect(response.body).toEqual(logs);
    expect(Course.find).toHaveBeenCalledWith({ students: student.id });
    expect(ActivityLog.find).toHaveBeenCalledWith({ course: { $in: ['course-1'] } });
  });

  test('lets administrators review the complete audit history', async () => {
    const jwt = require('jsonwebtoken');
    const admin = { id: 'admin-1', name: 'Admin', role: 'admin' };
    const logs = [{ action: 'campus_alert.published', summary: 'Published campus alert: Update' }];
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(admin) });
    ActivityLog.find.mockReturnValue({
      sort: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue(logs) }),
    });
    const token = jwt.sign({ id: admin.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(app)
      .get('/api/activity')
      .set('Authorization', 'Bearer ' + token);

    expect(response.status).toBe(200);
    expect(response.body).toEqual(logs);
    expect(ActivityLog.find).toHaveBeenCalledWith({});
    expect(Course.find).not.toHaveBeenCalled();
  });

  test('persists and broadcasts an audit entry when an administrator publishes an alert', async () => {
    const jwt = require('jsonwebtoken');
    const admin = { id: 'admin-1', name: 'Admin', role: 'admin' };
    const course = { id: 'course-1', code: 'BIO101', title: 'Biology' };
    const alert = {
      id: 'alert-1',
      populate: jest.fn().mockResolvedValue({ id: 'alert-1', title: 'Class update' }),
    };
    const emit = jest.fn();
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(admin) });
    Course.findById.mockResolvedValue(course);
    CampusAlert.create.mockResolvedValue(alert);
    ActivityLog.create.mockResolvedValue({
      action: 'campus_alert.published',
      summary: 'Published campus alert: Class update',
    });
    const token = jwt.sign({ id: admin.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');
    const appWithSocket = createApp({ to: jest.fn(() => ({ emit })) });

    const response = await request(appWithSocket)
      .post('/api/continuity/alerts')
      .set('Authorization', 'Bearer ' + token)
      .send({ course: 'course-1', title: 'Class update', message: 'Please check the course page.' });

    expect(response.status).toBe(201);
    expect(ActivityLog.create).toHaveBeenCalledWith(expect.objectContaining({
      course: course.id,
      courseCode: course.code,
      actorName: admin.name,
      action: 'campus_alert.published',
      alertId: alert.id,
    }));
    expect(emit).toHaveBeenCalledWith('campus-alert:new', response.body);
    expect(emit).toHaveBeenCalledWith('activity:new', expect.objectContaining({
      action: 'campus_alert.published',
    }));
  });

  test('persists and broadcasts an audit entry when an administrator changes alert status', async () => {
    const jwt = require('jsonwebtoken');
    const admin = { id: 'admin-1', name: 'Admin', role: 'admin' };
    const course = { id: 'course-1', code: 'BIO101', title: 'Biology' };
    const alert = {
      id: 'alert-1',
      title: 'Class update',
      course,
      status: 'active',
      save: jest.fn().mockResolvedValue(undefined),
      populate: jest.fn().mockResolvedValue({ id: 'alert-1', status: 'resolved' }),
    };
    const emit = jest.fn();
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(admin) });
    CampusAlert.findById.mockResolvedValue(alert);
    ActivityLog.create.mockResolvedValue({
      action: 'campus_alert.status_changed',
      summary: 'Marked campus alert as resolved: Class update',
    });
    const token = jwt.sign({ id: admin.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');
    const appWithSocket = createApp({ to: jest.fn(() => ({ emit })) });

    const response = await request(appWithSocket)
      .patch('/api/continuity/alerts/alert-1/status')
      .set('Authorization', 'Bearer ' + token)
      .send({ status: 'resolved' });

    expect(response.status).toBe(200);
    expect(alert.status).toBe('resolved');
    expect(ActivityLog.create).toHaveBeenCalledWith(expect.objectContaining({
      action: 'campus_alert.status_changed',
      summary: 'Marked campus alert as resolved: Class update',
      alertId: alert.id,
    }));
    expect(emit).toHaveBeenCalledWith('activity:new', expect.objectContaining({
      action: 'campus_alert.status_changed',
    }));
  });

  test('always creates student accounts, even if another role is requested', async () => {
    User.create.mockResolvedValue({
      id: 'student-1',
      name: 'Student',
      email: 'student@ilmara.edu.my',
      role: 'student',
    });

    const response = await request(app).post('/api/auth/register').send({
      name: 'Student',
      email: 'student@ilmara.edu.my',
      password: 'Password1!',
      role: 'admin',
    });

    expect(response.status).toBe(201);
    expect(User.create).toHaveBeenCalledWith(expect.objectContaining({ role: 'student' }));
    expect(response.body.user.role).toBe('student');
  });

  test('allows administrators to create private user accounts with hashed passwords', async () => {
    const jwt = require('jsonwebtoken');
    const admin = { id: 'admin-1', name: 'Admin', role: 'admin' };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(admin) });
    User.create.mockResolvedValue({
      id: 'teacher-1',
      name: 'New Teacher',
      email: 'teacher@ilmara.edu.my',
      role: 'lecturer',
    });
    const token = jwt.sign({ id: admin.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(app)
      .post('/api/users')
      .set('Authorization', 'Bearer ' + token)
      .send({
        name: '  New Teacher ',
        email: ' Teacher@Ilmara.edu.my ',
        password: 'Securepass1!',
        role: 'lecturer',
      });

    expect(response.status).toBe(201);
    expect(bcrypt.hash).toHaveBeenCalledWith('Securepass1!', 12);
    expect(User.create).toHaveBeenCalledWith({
      name: 'New Teacher',
      email: 'teacher@ilmara.edu.my',
      passwordHash: 'hashed-password',
      role: 'lecturer',
    });
    expect(response.body).toEqual({
      id: 'teacher-1',
      name: 'New Teacher',
      email: 'teacher@ilmara.edu.my',
      role: 'lecturer',
    });
    expect(response.body.passwordHash).toBeUndefined();
  });

  test('does not allow students to create user accounts', async () => {
    const jwt = require('jsonwebtoken');
    const student = { id: 'student-1', name: 'Student', role: 'student' };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(student) });
    const token = jwt.sign({ id: student.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(app)
      .post('/api/users')
      .set('Authorization', 'Bearer ' + token)
      .send({
        name: 'New Teacher',
        email: 'teacher@ilmara.edu.my',
        password: 'Securepass1!',
        role: 'lecturer',
      });

    expect(response.status).toBe(403);
    expect(User.create).not.toHaveBeenCalled();
  });

  test('validates administrator-created user account fields', async () => {
    const jwt = require('jsonwebtoken');
    const admin = { id: 'admin-1', name: 'Admin', role: 'admin' };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(admin) });
    const token = jwt.sign({ id: admin.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(app)
      .post('/api/users')
      .set('Authorization', 'Bearer ' + token)
      .send({ name: 'New Teacher', email: 'not-an-email', password: 'short', role: 'lecturer' });

    expect(response.status).toBe(400);
    expect(User.create).not.toHaveBeenCalled();
  });

  test('does not disclose account role when password is incorrect', async () => {
    User.findOne.mockResolvedValue({
      id: 'teacher-1',
      name: 'Teacher',
      email: 'teacher@ilmara.edu.my',
      passwordHash: 'hashed-password',
      role: 'lecturer',
    });
    bcrypt.compare.mockResolvedValue(false);

    const response = await request(app).post('/api/auth/login').send({
      email: 'teacher@ilmara.edu.my',
      password: 'password123',
    });

    expect(response.status).toBe(401);
    expect(response.body.error).toBe('Email or password is incorrect');
    expect(response.body.user).toBeUndefined();
  });

  test('requires university email and a strong password for public registration', async () => {
    const invalidEmail = await request(app).post('/api/auth/register').send({
      name: 'Student',
      email: 'student@example.edu',
      password: 'Password1!',
    });
    const weakPassword = await request(app).post('/api/auth/register').send({
      name: 'Student',
      email: 'student@ilmara.edu.my',
      password: 'password',
    });

    expect(invalidEmail.status).toBe(400);
    expect(weakPassword.status).toBe(400);
    expect(User.create).not.toHaveBeenCalled();
    expect(bcrypt.hash).not.toHaveBeenCalled();
  });

  test('allows administrators to reset a user password using the strong password policy', async () => {
    const jwt = require('jsonwebtoken');
    const admin = { id: 'admin-1', name: 'Admin', role: 'admin' };
    const target = { passwordHash: 'old-hash', save: jest.fn().mockResolvedValue(undefined) };
    User.findById.mockImplementation(id => id === admin.id
      ? { select: jest.fn().mockResolvedValue(admin) }
      : target);
    const token = jwt.sign({ id: admin.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(app)
      .patch('/api/users/student-1/password')
      .set('Authorization', 'Bearer ' + token)
      .send({ password: 'NewPass1!' });

    expect(response.status).toBe(200);
    expect(bcrypt.hash).toHaveBeenCalledWith('NewPass1!', 12);
    expect(target.passwordHash).toBe('hashed-password');
    expect(target.save).toHaveBeenCalled();
    expect(response.body).toEqual({ message: 'Password updated.' });
  });

  test('does not allow non-administrators to reset passwords', async () => {
    const jwt = require('jsonwebtoken');
    const student = { id: 'student-1', name: 'Student', role: 'student' };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(student) });
    const token = jwt.sign({ id: student.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(app)
      .patch('/api/users/student-2/password')
      .set('Authorization', 'Bearer ' + token)
      .send({ password: 'NewPass1!' });

    expect(response.status).toBe(403);
    expect(bcrypt.hash).not.toHaveBeenCalled();
  });

  test('allows administrators to change a user name and university email without changing role', async () => {
    const jwt = require('jsonwebtoken');
    const admin = { id: 'admin-1', name: 'Admin', role: 'admin' };
    const target = {
      id: 'student-1',
      name: 'Old Name',
      email: 'student@ilmara.edu.my',
      role: 'student',
      save: jest.fn().mockResolvedValue(undefined),
    };
    User.findById.mockImplementation(id => id === admin.id
      ? { select: jest.fn().mockResolvedValue(admin) }
      : target);
    const token = jwt.sign({ id: admin.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(app)
      .patch('/api/users/student-1/profile')
      .set('Authorization', 'Bearer ' + token)
      .send({ name: 'Old Name', email: ' Shalinie@Ilmara.edu.my ' });

    expect(response.status).toBe(200);
    expect(target.name).toBe('Old Name');
    expect(target.email).toBe('shalinie@ilmara.edu.my');
    expect(target.role).toBe('student');
    expect(target.save).toHaveBeenCalled();
    expect(response.body).toEqual({
      id: 'student-1',
      name: 'Old Name',
      email: 'shalinie@ilmara.edu.my',
      role: 'student',
    });
  });

  test('requires a valid university email when changing account details', async () => {
    const jwt = require('jsonwebtoken');
    const admin = { id: 'admin-1', name: 'Admin', role: 'admin' };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(admin) });
    const token = jwt.sign({ id: admin.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(app)
      .patch('/api/users/student-1/profile')
      .set('Authorization', 'Bearer ' + token)
      .send({ name: 'Student', email: 'student@example.edu' });

    expect(response.status).toBe(400);
    expect(User.findById).toHaveBeenCalledTimes(1);
  });

  test('signs in accounts by credentials and returns their assigned role', async () => {
    User.findOne.mockResolvedValue({
      id: 'teacher-1',
      name: 'Teacher',
      email: 'teacher@ilmara.edu.my',
      passwordHash: 'hashed-password',
      role: 'lecturer',
    });
    bcrypt.compare.mockResolvedValue(true);

    const response = await request(app).post('/api/auth/login').send({
      email: 'teacher@ilmara.edu.my',
      password: 'password123',
    });

    expect(response.status).toBe(200);
    expect(response.body.user.role).toBe('lecturer');
    expect(response.body.token).toBeTruthy();
  });

  test('uses the current account role instead of stale token permissions', async () => {
    const jwt = require('jsonwebtoken');
    const token = jwt.sign(
      { id: 'user-1', role: 'admin' },
      process.env.JWT_SECRET || 'local-development-secret-change-me',
    );
    User.findById.mockReturnValue({
      select: jest.fn().mockResolvedValue({
        id: 'user-1',
        name: 'Student',
        email: 'student@example.edu',
        role: 'student',
      }),
    });

    const response = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(403);
    expect(response.body.error).toBe('Insufficient role');
  });

  test('automatically assigns new enrollees to the least-full teacher class', async () => {
    const jwt = require('jsonwebtoken');
    const student = { id: 'student-4', name: 'Student', role: 'student' };
    const course = {
      id: 'course-1',
      lecturer: 'teacher-1',
      lecturers: ['teacher-1', 'teacher-2'],
      students: ['student-1', 'student-2', 'student-3'],
      classes: [],
      save: jest.fn().mockResolvedValue(undefined),
    };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(student) });
    Course.findById.mockResolvedValue(course);
    const token = jwt.sign({ id: student.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(app)
      .post('/api/courses/course-1/enrol')
      .set('Authorization', `Bearer ${token}`)
      .send({});

    expect(response.status).toBe(200);
    expect(course.save).toHaveBeenCalled();
    expect(course.classes.map(group => group.students.length)).toEqual([2, 2]);
    expect(course.classes[0].students).toContain('student-1');
    expect(course.classes[1].students).toContain(student.id);
  });

  test('lets admins assign multiple existing teachers to a course', async () => {
    const jwt = require('jsonwebtoken');
    const admin = { id: 'admin-1', name: 'Admin', role: 'admin' };
    const teachers = [{ _id: 'teacher-1' }, { _id: 'teacher-2' }];
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(admin) });
    User.find.mockReturnValue({ select: jest.fn().mockResolvedValue(teachers) });
    Course.create.mockImplementation(async course => course);
    const token = jwt.sign({ id: admin.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(app)
      .post('/api/courses')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Biology',
        code: 'BIO101',
        lecturers: ['teacher-1', 'teacher-2'],
        classNames: { 'teacher-1': 'Morning class', 'teacher-2': 'Afternoon class' },
      });

    expect(response.status).toBe(201);
    expect(Course.create).toHaveBeenCalledWith(expect.objectContaining({
      lecturer: 'teacher-1',
      lecturers: ['teacher-1', 'teacher-2'],
      classes: [
        { lecturer: 'teacher-1', name: 'Morning class', students: [] },
        { lecturer: 'teacher-2', name: 'Afternoon class', students: [] },
      ],
    }));
  });

  test('restricts course record management to administrators', async () => {
    const jwt = require('jsonwebtoken');
    const teacher = { id: 'teacher-1', name: 'Teacher', role: 'lecturer' };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(teacher) });
    const token = jwt.sign({ id: teacher.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const createResponse = await request(app)
      .post('/api/courses')
      .set('Authorization', 'Bearer ' + token);
    const updateResponse = await request(app)
      .patch('/api/courses/course-1')
      .set('Authorization', 'Bearer ' + token);
    const deleteResponse = await request(app)
      .delete('/api/courses/course-1')
      .set('Authorization', 'Bearer ' + token);

    expect(createResponse.status).toBe(403);
    expect(updateResponse.status).toBe(403);
    expect(deleteResponse.status).toBe(403);
  });

  test('lets admins reassign course class teachers and update class names', async () => {
    const jwt = require('jsonwebtoken');
    const admin = { id: 'admin-1', name: 'Admin', role: 'admin' };
    const course = {
      id: 'course-1',
      lecturer: 'teacher-1',
      lecturers: ['teacher-1'],
      students: ['student-1', 'student-2'],
      classes: [{ lecturer: 'teacher-1', name: 'Old class', students: ['student-1', 'student-2'] }],
      save: jest.fn().mockResolvedValue(undefined),
    };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(admin) });
    Course.findById.mockResolvedValue(course);
    User.find.mockReturnValue({ select: jest.fn().mockResolvedValue([{ _id: 'teacher-1' }, { _id: 'teacher-2' }]) });
    TimetableEntry.deleteMany.mockResolvedValue({});
    const token = jwt.sign({ id: admin.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(app)
      .patch('/api/courses/course-1')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Biology',
        code: 'BIO101',
        lecturers: ['teacher-1', 'teacher-2'],
        classNames: { 'teacher-1': 'Morning class', 'teacher-2': 'Afternoon class' },
      });

    expect(response.status).toBe(200);
    expect(course.lecturers).toEqual(['teacher-1', 'teacher-2']);
    expect(course.classes.map(group => group.name)).toEqual(['Morning class', 'Afternoon class']);
    expect(course.classes.flatMap(group => group.students)).toEqual(['student-1', 'student-2']);
    expect(TimetableEntry.deleteMany).toHaveBeenCalledWith({ course: 'course-1', lecturer: { $nin: ['teacher-1', 'teacher-2'] } });
  });

  test('creates an administrator timetable entry for an assigned course class', async () => {
    const jwt = require('jsonwebtoken');
    const admin = { id: 'admin-1', name: 'Admin', role: 'admin' };
    const course = { id: 'course-1', lecturers: ['teacher-1'], lecturer: 'teacher-1' };
    const entry = {
      id: 'timetable-1',
      course: 'course-1',
      lecturer: 'teacher-1',
      dayOfWeek: 0,
      period: 'Period 1',
      startTime: '09:00',
      endTime: '10:00',
      room: 'Room A',
    };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(admin) });
    Course.findById.mockResolvedValue(course);
    TimetableEntry.find.mockResolvedValue([]);
    TimetableEntry.create.mockResolvedValue(entry);
    const token = jwt.sign({ id: admin.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(app)
      .post('/api/timetable')
      .set('Authorization', `Bearer ${token}`)
      .send({
        course: 'course-1',
        lecturer: 'teacher-1',
        dayOfWeek: 0,
        period: 'Period 1',
        startTime: '09:00',
        endTime: '10:00',
        room: 'Room A',
      });

    expect(response.status).toBe(201);
    expect(TimetableEntry.create).toHaveBeenCalledWith(expect.objectContaining({
      course: 'course-1',
      lecturer: 'teacher-1',
      dayOfWeek: 0,
      period: 'Period 1',
    }));
  });

  test('rejects overlapping timetable bookings for the same room case-insensitively', async () => {
    const jwt = require('jsonwebtoken');
    const admin = { id: 'admin-1', name: 'Admin', role: 'admin' };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(admin) });
    Course.findById.mockResolvedValue({ id: 'course-1', lecturers: ['teacher-1'], lecturer: 'teacher-1' });
    TimetableEntry.find.mockResolvedValue([{
      lecturer: 'teacher-2',
      room: 'Room A',
      startTime: '09:00',
      endTime: '10:00',
    }]);
    const token = jwt.sign({ id: admin.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(app)
      .post('/api/timetable')
      .set('Authorization', `Bearer ${token}`)
      .send({
        course: 'course-1',
        lecturer: 'teacher-1',
        dayOfWeek: 0,
        period: 'Period 2',
        startTime: '09:30',
        endTime: '10:30',
        room: 'room a',
      });

    expect(response.status).toBe(409);
    expect(response.body.error).toMatch(/already has a class/);
    expect(TimetableEntry.create).not.toHaveBeenCalled();
  });

  test('rejects overlapping timetable bookings for the same teacher in another room', async () => {
    const jwt = require('jsonwebtoken');
    const admin = { id: 'admin-1', name: 'Admin', role: 'admin' };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(admin) });
    Course.findById.mockResolvedValue({ id: 'course-1', lecturers: ['teacher-1'], lecturer: 'teacher-1' });
    TimetableEntry.find.mockResolvedValue([{
      lecturer: 'teacher-1',
      room: 'Room B',
      startTime: '09:00',
      endTime: '10:00',
    }]);
    const token = jwt.sign({ id: admin.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(app)
      .post('/api/timetable')
      .set('Authorization', `Bearer ${token}`)
      .send({
        course: 'course-1',
        lecturer: 'teacher-1',
        dayOfWeek: 0,
        period: 'Period 2',
        startTime: '09:30',
        endTime: '10:30',
        room: 'Room C',
      });

    expect(response.status).toBe(409);
    expect(TimetableEntry.create).not.toHaveBeenCalled();
  });

  test('updates and deletes administrator timetable entries', async () => {
    const jwt = require('jsonwebtoken');
    const admin = { id: 'admin-1', name: 'Admin', role: 'admin' };
    const currentEntry = {
      id: 'timetable-1',
      lecturer: 'teacher-1',
      room: 'Room A',
      save: jest.fn().mockResolvedValue(undefined),
    };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(admin) });
    Course.findById.mockResolvedValue({ id: 'course-1', lecturers: ['teacher-1'], lecturer: 'teacher-1' });
    TimetableEntry.findById.mockResolvedValue(currentEntry);
    TimetableEntry.find.mockResolvedValue([]);
    TimetableEntry.findByIdAndDelete.mockResolvedValue(currentEntry);
    const token = jwt.sign({ id: admin.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const update = await request(app)
      .patch('/api/timetable/timetable-1')
      .set('Authorization', `Bearer ${token}`)
      .send({
        course: 'course-1',
        lecturer: 'teacher-1',
        dayOfWeek: 2,
        period: 'Period 3',
        startTime: '11:00',
        endTime: '12:00',
        room: 'Room B',
      });

    expect(update.status).toBe(200);
    expect(currentEntry.dayOfWeek).toBe(2);
    expect(currentEntry.room).toBe('Room B');
    expect(currentEntry.save).toHaveBeenCalled();

    const deletion = await request(app)
      .delete('/api/timetable/timetable-1')
      .set('Authorization', `Bearer ${token}`);

    expect(deletion.status).toBe(204);
    expect(TimetableEntry.findByIdAndDelete).toHaveBeenCalledWith('timetable-1');
  });

  test('only administrators can create timetable entries', async () => {
    const jwt = require('jsonwebtoken');
    const student = { id: 'student-1', name: 'Student', role: 'student' };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(student) });
    const token = jwt.sign({ id: student.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(app)
      .post('/api/timetable')
      .set('Authorization', `Bearer ${token}`)
      .send({});

    expect(response.status).toBe(403);
    expect(TimetableEntry.create).not.toHaveBeenCalled();
  });

  test('deletes course schedules and related academic records with an administrator-deleted course', async () => {
    const jwt = require('jsonwebtoken');
    const admin = { id: 'admin-1', name: 'Admin', role: 'admin' };
    const course = {
      id: 'course-1',
      lecturer: 'teacher-1',
      lecturers: ['teacher-1'],
      students: [],
      classes: [],
      save: jest.fn().mockResolvedValue(undefined),
      deleteOne: jest.fn().mockResolvedValue(undefined),
    };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(admin) });
    Course.findById.mockResolvedValue(course);
    Assignment.find.mockReturnValue({ select: jest.fn().mockResolvedValue([{ id: 'assignment-1' }]) });
    TimetableEntry.deleteMany.mockResolvedValue({});
    Announcement.deleteMany.mockResolvedValue({});
    Message.deleteMany.mockResolvedValue({});
    Submission.deleteMany.mockResolvedValue({});
    Assignment.deleteMany.mockResolvedValue({});
    const token = jwt.sign({ id: admin.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(app)
      .delete('/api/courses/course-1')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(204);
    expect(TimetableEntry.deleteMany).toHaveBeenCalledWith({ course: 'course-1' });
    expect(Announcement.deleteMany).toHaveBeenCalledWith({ course: 'course-1' });
    expect(Message.deleteMany).toHaveBeenCalledWith({ course: 'course-1' });
    expect(Submission.deleteMany).toHaveBeenCalledWith({ assignment: { $in: ['assignment-1'] } });
    expect(Assignment.deleteMany).toHaveBeenCalledWith({ course: 'course-1' });
    expect(course.deleteOne).toHaveBeenCalled();
  });

  test('filters student timetable entries to their assigned course class', async () => {
    const jwt = require('jsonwebtoken');
    const student = { id: 'student-1', name: 'Student', role: 'student' };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(student) });
    Course.find.mockResolvedValue([{
      id: 'course-1',
      classes: [{ lecturer: 'teacher-1', students: ['student-1'] }],
    }]);
    TimetableEntry.find.mockResolvedValue([]);
    const token = jwt.sign({ id: student.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(app)
      .get('/api/timetable')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(TimetableEntry.find).toHaveBeenCalledWith({
      $or: [{ course: 'course-1', lecturer: 'teacher-1' }],
    });
  });

  test('limits student dashboard assignment and announcement data to enrolled courses', async () => {
    const jwt = require('jsonwebtoken');
    const student = { id: 'student-1', name: 'Student', role: 'student' };
    const enrolledCourse = {
      id: 'course-1',
      title: 'Biology',
      code: 'BIO101',
      students: ['student-1'],
      classes: [],
      lecturers: [],
      toObject: () => ({ id: 'course-1', title: 'Biology', code: 'BIO101', students: ['student-1'] }),
      populate: jest.fn().mockResolvedValue(undefined),
    };
    const otherCourse = {
      id: 'course-2',
      title: 'Chemistry',
      code: 'CHEM101',
      students: ['another-student'],
      classes: [],
      lecturers: [],
      toObject: () => ({ id: 'course-2', title: 'Chemistry', code: 'CHEM101', students: ['another-student'] }),
      populate: jest.fn().mockResolvedValue(undefined),
    };
    enrolledCourse.populate.mockResolvedValue(enrolledCourse);
    otherCourse.populate.mockResolvedValue(otherCourse);
    const assignment = {
      id: 'assignment-1',
      course: 'course-1',
      title: 'Lab report',
      toObject: () => ({ id: 'assignment-1', course: 'course-1', title: 'Lab report' }),
    };
    const announcement = {
      toObject: () => ({ course: 'course-1', title: 'Lab moved' }),
    };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(student) });
    Course.find.mockResolvedValue([enrolledCourse, otherCourse]);
    Assignment.find.mockReturnValue({ sort: jest.fn().mockResolvedValue([assignment]) });
    Submission.find.mockReturnValue({ populate: jest.fn().mockResolvedValue([]) });
    const announcementQuery = {
      populate: jest.fn(),
      sort: jest.fn(),
      limit: jest.fn().mockResolvedValue([announcement]),
    };
    announcementQuery.populate.mockReturnValue(announcementQuery);
    announcementQuery.sort.mockReturnValue(announcementQuery);
    Announcement.find.mockReturnValue(announcementQuery);
    const token = jwt.sign({ id: student.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.courses).toHaveLength(2);
    expect(response.body.courses[0].students).toBeUndefined();
    expect(response.body.courses[0].studentCount).toBe(1);
    expect(response.body.stats.enrolledCourses).toBe(1);
    expect(Assignment.find).toHaveBeenCalledWith({ course: { $in: ['course-1'] } });
    expect(Submission.find).toHaveBeenCalledWith({
      assignment: { $in: ['assignment-1'] },
      student: student.id,
    });
    expect(Announcement.find).toHaveBeenCalledWith({ course: { $in: ['course-1'] } });
  });

});
