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
  Assignment: { find: jest.fn(), findById: jest.fn(), create: jest.fn(), deleteMany: jest.fn() },
  Submission: { find: jest.fn(), findOneAndUpdate: jest.fn(), deleteMany: jest.fn() },
  Announcement: { find: jest.fn(), findById: jest.fn(), create: jest.fn(), deleteMany: jest.fn() },
  Message: { find: jest.fn(), findById: jest.fn(), create: jest.fn(), deleteMany: jest.fn() },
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

  test('records and broadcasts a live activity when an assessment is published', async () => {
    const jwt = require('jsonwebtoken');
    const lecturer = { id: 'lecturer-1', name: 'Lecturer', role: 'lecturer' };
    const course = {
      id: 'course-1',
      code: 'BIO101',
      title: 'Biology',
      lecturers: [lecturer.id],
      students: [],
      classes: [{ lecturer: lecturer.id, students: [] }],
    };
    const assignment = { id: 'assessment-1', title: 'Lab report' };
    const activity = { action: 'assignment.published', summary: 'Published assessment: Lab report' };
    const emit = jest.fn();
    const to = jest.fn(() => ({ emit }));
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(lecturer) });
    Course.findById.mockResolvedValue(course);
    Assignment.create.mockResolvedValue(assignment);
    ActivityLog.create.mockResolvedValue(activity);
    const token = jwt.sign({ id: lecturer.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(createApp({ to }))
      .post('/api/courses/course-1/assignments')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: assignment.title });

    expect(response.status).toBe(201);
    expect(ActivityLog.create).toHaveBeenCalledWith(expect.objectContaining({
      action: 'assignment.published',
      assignmentId: assignment.id,
      courseCode: course.code,
      actor: lecturer.id,
    }));
    expect(to).toHaveBeenCalledWith(course.id);
    expect(emit).toHaveBeenCalledWith('activity:new', activity);
  });

  test('records and broadcasts a live activity when an announcement is posted', async () => {
    const jwt = require('jsonwebtoken');
    const lecturer = { id: 'lecturer-1', name: 'Lecturer', role: 'lecturer' };
    const course = {
      id: 'course-1',
      code: 'BIO101',
      title: 'Biology',
      lecturers: [lecturer.id],
      students: [],
      classes: [{ lecturer: lecturer.id, students: [] }],
    };
    const announcement = {
      id: 'announcement-1',
      populate: jest.fn().mockResolvedValue({ id: 'announcement-1', title: 'Lab moved' }),
    };
    const activity = { action: 'announcement.published', summary: 'Posted announcement: Lab moved' };
    const emit = jest.fn();
    const to = jest.fn(() => ({ emit }));
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(lecturer) });
    Course.findById.mockResolvedValue(course);
    Announcement.create.mockResolvedValue(announcement);
    ActivityLog.create.mockResolvedValue(activity);
    const token = jwt.sign({ id: lecturer.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(createApp({ to }))
      .post('/api/courses/course-1/announcements')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Lab moved', body: 'Room 2' });

    expect(response.status).toBe(201);
    expect(ActivityLog.create).toHaveBeenCalledWith(expect.objectContaining({
      action: 'announcement.published',
      announcementId: announcement.id,
      courseCode: course.code,
      actor: lecturer.id,
    }));
    expect(to).toHaveBeenCalledWith(course.id);
    expect(emit).toHaveBeenCalledWith('activity:new', activity);
  });

  test('rejects misleading METMalaysia source attribution', async () => {
    const jwt = require('jsonwebtoken');
    const admin = { id: 'admin-1', name: 'Admin', role: 'admin' };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(admin) });
    const token = jwt.sign({ id: admin.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(app)
      .post('/api/continuity/alerts')
      .set('Authorization', 'Bearer ' + token)
      .send({
        course: 'course-1',
        title: 'Weather update',
        message: 'Check the linked source before changing class plans.',
        sourceProvider: 'metmalaysia',
        sourceUrl: 'https://example.com/weather',
      });

    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/METMalaysia.*met.gov.my/i);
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
    const to = jest.fn(() => ({ emit }));
    const appWithSocket = createApp({ to });

    const response = await request(appWithSocket)
      .post('/api/continuity/alerts')
      .set('Authorization', 'Bearer ' + token)
      .send({
        course: 'course-1',
        title: 'Class update',
        message: 'Please check the course page.',
        sourceProvider: 'public_infobanjir',
        sourceUrl: 'https://publicinfobanjir.water.gov.my/main/?lang=en',
      });

    expect(response.status).toBe(201);
    expect(CampusAlert.create).toHaveBeenCalledWith(expect.objectContaining({
      sourceProvider: 'public_infobanjir',
      sourceName: 'Public InfoBanjir',
      sourceUrl: 'https://publicinfobanjir.water.gov.my/main/?lang=en',
    }));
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

  test('targets class-switch alerts to the selected class room', async () => {
    const jwt = require('jsonwebtoken');
    const admin = { id: 'admin-1', name: 'Admin', role: 'admin' };
    const course = {
      id: 'course-1', code: 'BIO101', title: 'Biology',
      classes: [{ _id: 'class-a', lecturer: 'lecturer-a', students: ['student-a'] }, { _id: 'class-b', lecturer: 'lecturer-b', students: ['student-b'] }],
    };
    const alert = { id: 'alert-2', populate: jest.fn().mockResolvedValue({ id: 'alert-2', title: 'Class switch' }) };
    const emit = jest.fn();
    const to = jest.fn(() => ({ emit }));
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(admin) });
    Course.findById.mockResolvedValue(course);
    CampusAlert.create.mockResolvedValue(alert);
    ActivityLog.create.mockResolvedValue({ action: 'campus_alert.published', summary: 'Published campus alert: Class switch' });
    const token = jwt.sign({ id: admin.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(createApp({ to }))
      .post('/api/continuity/alerts')
      .set('Authorization', 'Bearer ' + token)
      .send({ course: 'course-1', alertType: 'class_switch', classIds: ['class-a'], title: 'Class switch', message: 'Move online.' });

    expect(response.status).toBe(201);
    expect(CampusAlert.create).toHaveBeenCalledWith(expect.objectContaining({ alertType: 'class_switch', classIds: ['class-a'] }));
    expect(to).toHaveBeenCalledWith('course-1:class:class-a');
    expect(to).not.toHaveBeenCalledWith('course-1');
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
    const to = jest.fn(() => ({ emit }));
    const appWithSocket = createApp({ to });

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
    expect(to).toHaveBeenCalledWith(course.id);
    expect(emit).toHaveBeenCalledWith('activity:new', expect.objectContaining({
      action: 'campus_alert.status_changed',
    }));
  });

  test('rejects public registration', async () => {
    const response = await request(app).post('/api/auth/register').send({
      name: 'Student',
      email: 'student@ilmara.edu.my',
      password: 'Password1!',
      role: 'admin',
    });

    expect(response.status).toBe(403);
    expect(response.body.error).toMatch(/administrator/i);
    expect(User.create).not.toHaveBeenCalled();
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

  test('rejects student self-enrollment', async () => {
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

    expect(response.status).toBe(403);
    expect(response.body.error).toBe('Insufficient role');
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
        code: 'BIO000101',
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

  test('creates course text resources for text-based low-bandwidth learning', async () => {
    const jwt = require('jsonwebtoken');
    const admin = { id: 'admin-1', name: 'Admin', role: 'admin' };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(admin) });
    User.find.mockReturnValue({ select: jest.fn().mockResolvedValue([{ _id: 'teacher-1' }]) });
    Course.create.mockImplementation(async course => course);
    const token = jwt.sign({ id: admin.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(app)
      .post('/api/courses')
      .set('Authorization', 'Bearer ' + token)
      .send({
        title: 'Reading Skills',
        code: 'REA000101',
        diploma: 'Diploma in Reading',
        lecturers: ['teacher-1'],
        textResources: [{ title: 'Course overview', content: 'This course uses text-first learning materials.' }],
      });

    expect(response.status).toBe(201);
    expect(Course.create).toHaveBeenCalledWith(expect.objectContaining({
      textResources: [{ title: 'Course overview', content: 'This course uses text-first learning materials.' }],
    }));
  });

  test('requires new course codes to have three letters and six digits and normalizes case', async () => {
    const jwt = require('jsonwebtoken');
    const admin = { id: 'admin-1', name: 'Admin', role: 'admin' };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(admin) });
    User.find.mockReturnValue({ select: jest.fn().mockResolvedValue([{ _id: 'lecturer-1' }]) });
    Course.create.mockImplementation(async course => course);
    const token = jwt.sign({ id: admin.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const invalidResponse = await request(app)
      .post('/api/courses')
      .set('Authorization', 'Bearer ' + token)
      .send({ title: 'Programming', code: 'DIT123', lecturers: ['lecturer-1'] });
    const validResponse = await request(app)
      .post('/api/courses')
      .set('Authorization', 'Bearer ' + token)
      .send({
        title: 'Programming',
        code: 'dit123456',
        diploma: 'Diploma in Information Technology',
        lecturers: ['lecturer-1'],
      });

    expect(invalidResponse.status).toBe(400);
    expect(invalidResponse.body.error).toMatch(/three letters followed by six digits/);
    expect(validResponse.status).toBe(201);
    expect(Course.create).toHaveBeenCalledWith(expect.objectContaining({
      code: 'DIT123456',
      diploma: 'Diploma in Information Technology',
    }));
  });

  test('submissions ignore student-supplied grade fields', async () => {
    const jwt = require('jsonwebtoken');
    const student = { id: 'student-1', name: 'Student', role: 'student' };
    const assignment = { id: 'assignment-1', course: 'course-1' };
    const course = { students: ['student-1'] };
    const savedSubmission = { id: 'submission-1', text: 'My work', assignment: 'assignment-1', student: 'student-1' };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(student) });
    Assignment.findById.mockResolvedValue(assignment);
    Course.findById.mockResolvedValue(course);
    Submission.findOneAndUpdate.mockResolvedValue(savedSubmission);
    const token = jwt.sign({ id: student.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const emptyResponse = await request(app)
      .post('/api/assignments/assignment-1/submissions')
      .set('Authorization', 'Bearer ' + token)
      .send({ text: '   ' });
    const response = await request(app)
      .post('/api/assignments/assignment-1/submissions')
      .set('Authorization', 'Bearer ' + token)
      .send({ text: 'My work', grade: 100, feedback: 'changed' });

    expect(emptyResponse.status).toBe(400);
    expect(emptyResponse.body.error).toMatch(/provide text or a file URL/i);
    expect(response.status).toBe(201);
    expect(Submission.findOneAndUpdate).toHaveBeenCalledWith(
      { assignment: 'assignment-1', student: 'student-1' },
      expect.not.objectContaining({ grade: 100, feedback: 'changed' }),
      expect.any(Object),
    );
  });

  test('allows an assigned lecturer to upload a course file resource', async () => {
    const jwt = require('jsonwebtoken');
    const lecturer = { id: 'lecturer-1', name: 'Lecturer', role: 'lecturer' };
    const course = { id: 'course-1', lecturer: 'lecturer-1', lecturers: ['lecturer-1'], classes: [], students: [], fileResources: [], save: jest.fn() };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(lecturer) });
    Course.findById.mockResolvedValue(course);
    const token = jwt.sign({ id: lecturer.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(app)
      .post('/api/courses/course-1/resources')
      .set('Authorization', 'Bearer ' + token)
      .send({ file: { name: 'notes.pdf', mimeType: 'application/pdf', size: 12, data: 'data:application/pdf;base64,JVBERi0xLjQ=' } });

    expect(response.status).toBe(201);
    expect(course.save).toHaveBeenCalled();
    expect(response.body).toMatchObject({ name: 'notes.pdf', mimeType: 'application/pdf', size: 12 });
  });

  test.each([
    ['lecturer', { id: 'lecturer-1', name: 'Lecturer', role: 'lecturer' }],
    ['admin', { id: 'admin-1', name: 'Admin', role: 'admin' }],
  ])('allows an %s to delete a course file resource', async (_role, user) => {
    const jwt = require('jsonwebtoken');
    const course = { id: 'course-1', lecturer: 'lecturer-1', lecturers: ['lecturer-1'], classes: [], students: [], fileResources: [{ _id: 'resource-1', name: 'notes.pdf' }], save: jest.fn() };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(user) });
    Course.findById.mockResolvedValue(course);
    const token = jwt.sign({ id: user.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(app)
      .delete('/api/courses/course-1/resources/resource-1')
      .set('Authorization', 'Bearer ' + token);

    expect(response.status).toBe(204);
    expect(course.fileResources).toHaveLength(0);
    expect(course.save).toHaveBeenCalled();
  });

  test('accepts a student file submission without trusting grade fields', async () => {
    const jwt = require('jsonwebtoken');
    const student = { id: 'student-1', name: 'Student', role: 'student' };
    const assignment = { id: 'assignment-1', course: 'course-1' };
    const course = { students: ['student-1'] };
    const savedSubmission = { id: 'submission-1', file: { name: 'work.txt' }, assignment: 'assignment-1', student: 'student-1' };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(student) });
    Assignment.findById.mockResolvedValue(assignment);
    Course.findById.mockResolvedValue(course);
    Submission.findOneAndUpdate.mockResolvedValue(savedSubmission);
    const token = jwt.sign({ id: student.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(app)
      .post('/api/assignments/assignment-1/submissions')
      .set('Authorization', 'Bearer ' + token)
      .send({ file: { name: 'work.txt', mimeType: 'text/plain', size: 4, data: 'data:text/plain;base64,d29yaw==' }, grade: 100 });

    expect(response.status).toBe(201);
    expect(Submission.findOneAndUpdate).toHaveBeenCalledWith(
      { assignment: 'assignment-1', student: 'student-1' },
      expect.objectContaining({ file: expect.objectContaining({ name: 'work.txt' }) }),
      expect.any(Object),
    );
    expect(Submission.findOneAndUpdate.mock.calls[0][1]).not.toHaveProperty('grade');
  });

  test('rejects file uploads larger than 750 KB', async () => {
    const jwt = require('jsonwebtoken');
    const lecturer = { id: 'lecturer-1', name: 'Lecturer', role: 'lecturer' };
    const course = { id: 'course-1', lecturer: 'lecturer-1', lecturers: ['lecturer-1'], classes: [], students: [], fileResources: [], save: jest.fn() };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(lecturer) });
    Course.findById.mockResolvedValue(course);
    const token = jwt.sign({ id: lecturer.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const response = await request(app)
      .post('/api/courses/course-1/resources')
      .set('Authorization', 'Bearer ' + token)
      .send({ file: { name: 'large.zip', mimeType: 'application/zip', size: 750 * 1024 + 1, data: 'data:application/zip;base64,AA==' } });

    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/750 KB/);
  });

  test('validates assignment creation fields and persists a valid assignment', async () => {
    const jwt = require('jsonwebtoken');
    const admin = { id: 'admin-1', name: 'Admin', role: 'admin' };
    const course = { id: 'course-1', students: [] };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(admin) });
    Course.findById.mockResolvedValue(course);
    Assignment.create.mockImplementation(async assignment => ({ id: 'assignment-1', ...assignment }));
    const token = jwt.sign({ id: admin.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const missingTitle = await request(app)
      .post('/api/courses/course-1/assignments')
      .set('Authorization', 'Bearer ' + token)
      .send({ instructions: 'Complete the practical.' });
    const invalidDueDate = await request(app)
      .post('/api/courses/course-1/assignments')
      .set('Authorization', 'Bearer ' + token)
      .send({ title: 'Practical', dueAt: 'not-a-date' });
    const validAssignment = await request(app)
      .post('/api/courses/course-1/assignments')
      .set('Authorization', 'Bearer ' + token)
      .send({
        title: '  Practical  ',
        instructions: '  Complete the practical.  ',
        dueAt: '2026-12-01',
      });

    expect(missingTitle.status).toBe(400);
    expect(missingTitle.body.error).toMatch(/title is required/i);
    expect(invalidDueDate.status).toBe(400);
    expect(invalidDueDate.body.error).toMatch(/valid assignment due date/i);
    expect(validAssignment.status).toBe(201);
    expect(Assignment.create).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Practical',
      instructions: 'Complete the practical.',
      course: 'course-1',
    }));
  });

  test('allows assigned lecturers to edit and delete assignments and removes submissions', async () => {
    const jwt = require('jsonwebtoken');
    const lecturer = { id: 'lecturer-1', name: 'Lecturer', role: 'lecturer' };
    const assignment = {
      id: 'assignment-1',
      course: 'course-1',
      title: 'Old title',
      instructions: 'Old instructions',
      save: jest.fn().mockResolvedValue(undefined),
      deleteOne: jest.fn().mockResolvedValue(undefined),
    };
    const course = {
      id: 'course-1',
      lecturer: 'lecturer-1',
      lecturers: ['lecturer-1'],
      classes: [],
      students: [],
    };
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(lecturer) });
    Assignment.findById.mockResolvedValue(assignment);
    Course.findById.mockResolvedValue(course);
    Submission.deleteMany.mockResolvedValue({});
    const token = jwt.sign({ id: lecturer.id }, process.env.JWT_SECRET || 'local-development-secret-change-me');

    const editResponse = await request(app)
      .patch('/api/assignments/assignment-1')
      .set('Authorization', 'Bearer ' + token)
      .send({ title: 'Updated exercise', instructions: 'Updated instructions', dueAt: '2026-12-10' });
    const deleteResponse = await request(app)
      .delete('/api/assignments/assignment-1')
      .set('Authorization', 'Bearer ' + token);

    expect(editResponse.status).toBe(200);
    expect(assignment.title).toBe('Updated exercise');
    expect(assignment.instructions).toBe('Updated instructions');
    expect(assignment.save).toHaveBeenCalled();
    expect(deleteResponse.status).toBe(204);
    expect(Submission.deleteMany).toHaveBeenCalledWith({ assignment: 'assignment-1' });
    expect(assignment.deleteOne).toHaveBeenCalled();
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
        code: 'BIO000101',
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
