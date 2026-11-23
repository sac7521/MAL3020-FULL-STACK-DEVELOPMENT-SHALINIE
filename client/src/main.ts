import { Component, Injectable, OnDestroy, OnInit, inject } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpHeaders, provideHttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { io, Socket } from 'socket.io-client';

type UserRole = 'student' | 'lecturer' | 'admin';
type User = { id?: string; _id?: string; name: string; email: string; role: UserRole; createdAt?: string };
type Lecturer = { _id: string; name: string; email: string; role: 'lecturer' };
type ClassGroup = {
  id: string;
  name: string;
  lecturer: { id: string; name: string };
  studentCount: number;
};
type Course = {
  _id: string;
  title: string;
  code: string;
  description?: string;
  lecturers?: Array<{ _id: string; name: string }>;
  studentCount?: number;
  assignedStudentCount?: number;
  isEnrolled?: boolean;
  classAssignment?: { lecturer: { id: string; name: string } };
  classGroups?: ClassGroup[];
};
type TimetableEntry = {
  _id: string;
  course: { _id?: string; id?: string; title: string; code: string };
  lecturer: { _id?: string; id?: string; name: string };
  className: string;
  dayOfWeek: number;
  period: string;
  startTime: string;
  endTime: string;
  room: string;
};
type Assignment = {
  _id: string;
  title: string;
  instructions?: string;
  dueAt?: string;
  course?: { id: string; code: string; title: string } | string;
};
type Submission = {
  _id: string;
  assignment: { id: string; title: string } | string;
  course?: { id: string; code: string; title: string };
  student?: { _id: string; name: string; email: string };
  text?: string;
  fileUrl?: string;
  grade?: number;
  feedback?: string;
  submittedAt?: string;
  gradeDraft?: number;
  feedbackDraft?: string;
};
type Announcement = {
  _id: string;
  title: string;
  body?: string;
  createdAt?: string;
  author?: { name: string };
  course?: { id: string; code: string; title: string };
};
type CampusAlert = {
  _id: string;
  title: string;
  message: string;
  sourceUrl?: string;
  status: 'active' | 'resolved';
  createdAt?: string;
  course: { _id?: string; id?: string; code: string; title: string };
  author?: { name: string };
};
type ActivityLog = {
  _id?: string;
  id?: string;
  action: 'campus_alert.published' | 'campus_alert.status_changed';
  summary: string;
  course: string;
  courseCode: string;
  courseTitle: string;
  actor: string;
  actorName: string;
  actorRole: UserRole;
  alertId: string;
  createdAt: string;
};
type DashboardStats = {
  courses: number;
  enrolledCourses?: number;
  students: number;
  pendingSubmissions: number;
  activeAnnouncements: number;
  averageMark: number | null;
  databaseReady: boolean;
  connectedUsers: number;
  totalUsers?: number;
  studentAccounts?: number;
  teacherAccounts?: number;
  adminAccounts?: number;
};
type Dashboard = {
  courses: Course[];
  assignments: Assignment[];
  submissions: Submission[];
  announcements: Announcement[];
  stats: DashboardStats;
};
type AiMessage = { role: 'user' | 'model'; text: string };

@Injectable({ providedIn: 'root' })
class Api {
  private readonly http = inject(HttpClient);
  private readonly base = '/api';
  token = localStorage.getItem('ilmara_token') || '';

  private headers(): HttpHeaders {
    return new HttpHeaders(this.token ? { Authorization: `Bearer ${this.token}` } : {});
  }

  get<T>(path: string): Promise<T> {
    return firstValueFrom(this.http.get<T>(this.base + path, { headers: this.headers() }));
  }

  post<T>(path: string, data: unknown): Promise<T> {
    return firstValueFrom(this.http.post<T>(this.base + path, data, { headers: this.headers() }));
  }

  patch<T>(path: string, data: unknown): Promise<T> {
    return firstValueFrom(this.http.patch<T>(this.base + path, data, { headers: this.headers() }));
  }

  delete(path: string): Promise<void> {
    return firstValueFrom(this.http.delete<void>(this.base + path, { headers: this.headers() }));
  }
}

@Component({
  selector: 'ilmara-app',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './app.component.html',
})
class App implements OnInit, OnDestroy {
  private readonly api = inject(Api);
  user: User | null = null;
  page: 'dashboard' | 'courses' | 'assignments' | 'admin' | 'timetable' | 'activity' = 'dashboard';
  adminSection: 'courses' | 'timetable' | 'continuity' | 'users' = 'courses';
  courses: Course[] = [];
  assignments: Assignment[] = [];
  submissions: Submission[] = [];
  announcements: Announcement[] = [];
  campusAlerts: CampusAlert[] = [];
  activityLogs: ActivityLog[] = [];
  unreadActivityCount = 0;
  notificationsOpen = false;
  profileOpen = false;
  stats: DashboardStats | null = null;
  selected: Course | null = null;
  chatMessages: Array<{ sender?: { name: string }; text: string; createdAt?: string }> = [];
  users: User[] = [];
  lecturerOptions: Lecturer[] = [];
  showUserForm = false;
  accountEditTarget: User | null = null;
  accountEditForm: { name?: string; email?: string } = {};
  passwordResetTarget: User | null = null;
  passwordReset = '';
  generatedPassword = '';
  timetable: TimetableEntry[] = [];
  editingTimetable: TimetableEntry | null = null;
  timetableForm: {
    course?: string;
    lecturer?: string;
    dayOfWeek?: number;
    period?: string;
    startTime?: string;
    endTime?: string;
    room?: string;
  } = { dayOfWeek: 0 };
  readonly weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  socket?: Socket;
  notificationSocket?: Socket;
  registering = false;
  showCourseForm = false;
  editingCourse: Course | null = null;
  showSubmissionForm = false;
  submissionAssignment: Assignment | null = null;
  error = '';
  message = '';
  aiError = '';
  aiMessages: AiMessage[] = [];
  aiPrompt = '';
  aiBusy = false;
  aiOpen = false;
  search = '';
  theme: 'dark' | 'light' = (localStorage.getItem('ilmara_theme') as 'dark' | 'light') || 'dark';
  registeringForm: { name?: string; email?: string; password?: string } = {};
  userForm: { name?: string; email?: string; password?: string; role: UserRole } = { role: 'student' };
  readonly universityEmailPattern = '^[^@\\s]+@ilmara\\.edu\\.my$';
  readonly passwordPattern = '^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[^A-Za-z0-9]).{8,}$';
  courseForm: { title?: string; code?: string; description?: string; lecturers?: string[]; classNames?: Record<string, string> } = {};
  assignmentForm: { title?: string; instructions?: string; dueAt?: string } = {};
  announcementForm: { title?: string; body?: string } = {};
  campusAlertForm: { course?: string; title?: string; message?: string; sourceUrl?: string } = {};
  submissionForm: { text?: string } = {};
  chatText = '';
  today = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date());
  private noticeTimer?: ReturnType<typeof setTimeout>;

  ngOnInit(): void {
    if (this.api.token) {
      void this.restoreSession();
    }
  }

  ngOnDestroy(): void {
    this.socket?.disconnect();
    this.notificationSocket?.disconnect();
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
  }

  get firstName(): string {
    return this.user?.name.split(' ')[0] || 'there';
  }

  get roleTitle(): string {
    return this.user ? this.roleLabel(this.user.role) : '';
  }

  get filteredCourses(): Course[] {
    const query = this.search.trim().toLowerCase();
    return this.courses.filter(course =>
      !query || `${course.title} ${course.code} ${course.description || ''}`.toLowerCase().includes(query),
    );
  }

  get filteredAssignments(): Assignment[] {
    const query = this.search.trim().toLowerCase();
    return this.assignments.filter(assignment =>
      !query || `${assignment.title} ${this.assignmentCourseCode(assignment)} ${this.assignmentCourseTitle(assignment)}`.toLowerCase().includes(query),
    );
  }

  get openAssignments(): Assignment[] {
    return this.assignments
      .filter(assignment => !this.submissionFor(assignment._id))
      .sort((a, b) => new Date(a.dueAt || '9999-12-31').getTime() - new Date(b.dueAt || '9999-12-31').getTime());
  }

  get upcomingAssignments(): Assignment[] {
    return this.openAssignments.slice(0, 4);
  }

  get openAssignmentCount(): number {
    return this.openAssignments.length;
  }

  get recentSubmissions(): Submission[] {
    return [...this.submissions].sort((a, b) =>
      new Date(b.submittedAt || 0).getTime() - new Date(a.submittedAt || 0).getTime(),
    ).slice(0, 5);
  }

  get heading(): string {
    if (this.page === 'courses') return 'Courses';
    if (this.page === 'assignments') return 'Assignments';
    if (this.page === 'admin') return 'Administration';
    if (this.page === 'timetable') return 'My timetable';
    if (this.page === 'activity') return 'Activity & audit log';
    return `Welcome back, ${this.firstName}`;
  }

  get adminCourses(): Course[] {
    return this.courses;
  }

  get timetableCourses(): Course[] {
    return this.courses.filter(course => course.lecturers?.length);
  }

  get selectedTimetableCourse(): Course | undefined {
    return this.timetableCourses.find(course => course._id === this.timetableForm.course);
  }

  get selectedCourseTeachers(): Lecturer[] {
    if (!this.selectedTimetableCourse) return [];
    return (this.selectedTimetableCourse.lecturers || [])
      .map(teacher => this.lecturerOptions.find(option => option._id === teacher._id))
      .filter((teacher): teacher is Lecturer => Boolean(teacher));
  }

  get assignedCourseTeachers(): Lecturer[] {
    const assigned = new Set(this.courseForm.lecturers || []);
    return this.lecturerOptions.filter(lecturer => assigned.has(lecturer._id));
  }

  onCourseTeachersChange(): void {
    const selected = new Set(this.courseForm.lecturers || []);
    const names = { ...(this.courseForm.classNames || {}) };
    for (const lecturer of this.lecturerOptions) {
      if (selected.has(lecturer._id) && !names[lecturer._id]) {
        names[lecturer._id] = `Class ${this.assignedCourseTeachers.findIndex(item => item._id === lecturer._id) + 1}`;
      }
    }
    this.courseForm.classNames = names;
  }

  timetableForDay(day: number): TimetableEntry[] {
    return this.timetable.filter(entry => entry.dayOfWeek === day);
  }

  alertsForCourse(courseId: string): CampusAlert[] {
    return this.campusAlerts.filter(alert => (alert.course?._id || alert.course?.id) === courseId);
  }

  get hasActiveCampusAlerts(): boolean {
    return this.campusAlerts.some(alert => alert.status === 'active');
  }

  assignmentTitle(submission: Submission): string {
    return typeof submission.assignment === 'string' ? 'Assignment' : submission.assignment.title;
  }

  assignmentCourseLabel(submission: Submission): string {
    return typeof submission.course === 'object' && submission.course ? submission.course.code : 'Course';
  }

  assignmentCourseCode(assignment: Assignment): string {
    return typeof assignment.course === 'object' && assignment.course ? assignment.course.code : this.selected?.code || '';
  }

  assignmentCourseTitle(assignment: Assignment): string {
    return typeof assignment.course === 'object' && assignment.course ? assignment.course.title : this.selected?.title || '';
  }

  isDueToday(dueAt?: string): boolean {
    if (!dueAt) return false;
    return new Date(dueAt).toDateString() === new Date().toDateString();
  }

  isPastDue(dueAt?: string): boolean {
    return Boolean(dueAt && new Date(dueAt).getTime() < Date.now() && !this.isDueToday(dueAt));
  }

  get dashboardSubheading(): string {
    if (this.user?.role === 'student') return 'Your learning space, all in one place.';
    if (this.user?.role === 'lecturer') return 'Your classes and student work at a glance.';
    return 'A live overview of your learning community.';
  }

  roleLabel(role: UserRole): string {
    return role === 'lecturer' ? 'Teacher' : role === 'admin' ? 'Administrator' : 'Student';
  }

  private errorMessage(error: any, fallback: string): string {
    return error?.error?.error || fallback;
  }

  private notify(text: string): void {
    this.message = text;
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => this.message = '', 4000);
  }

  private clearNotices(): void {
    this.error = '';
    this.message = '';
  }

  async restoreSession(): Promise<void> {
    try {
      this.user = await this.api.get<User>('/auth/me');
      await this.loadDashboard();
    } catch {
      this.logout();
      this.error = 'Your session expired. Please sign in again.';
    }
  }

  async authenticate(): Promise<void> {
    this.clearNotices();
    const credentials = {
      ...this.registeringForm,
      email: String(this.registeringForm.email || '').trim().toLowerCase(),
    };
    try {
      if (this.registering) {
        await this.api.post('/auth/register', credentials);
        this.registeringForm = {};
        this.registering = false;
        this.notify('Student account created. Sign in with your email and password.');
        return;
      }
      const response = await this.api.post<{ token: string; user: User }>('/auth/login', credentials);
      this.api.token = response.token;
      localStorage.setItem('ilmara_token', response.token);
      this.user = response.user;
      await this.loadDashboard();
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not sign in. Check your details and try again.');
    }
  }

  logout(): void {
    this.socket?.disconnect();
    this.socket = undefined;
    this.notificationSocket?.disconnect();
    this.notificationSocket = undefined;
    this.api.token = '';
    localStorage.removeItem('ilmara_token');
    localStorage.removeItem('ilmara_user');
    this.user = null;
    this.selected = null;
    this.courses = [];
    this.assignments = [];
    this.submissions = [];
    this.announcements = [];
    this.stats = null;
    this.page = 'dashboard';
    this.aiOpen = false;
    this.activityLogs = [];
    this.unreadActivityCount = 0;
    this.notificationsOpen = false;
    this.profileOpen = false;
    this.clearNotices();
  }

  async loadDashboard(): Promise<void> {
    try {
      const data = await this.api.get<Dashboard>('/dashboard');
      this.courses = data.courses;
      this.assignments = data.assignments;
      this.submissions = data.submissions;
      this.announcements = data.announcements;
      this.stats = data.stats;
      await Promise.all([this.loadCampusAlerts(), this.loadActivity()]);
      if (!this.notificationSocket) this.connectNotifications();
      else if (this.notificationSocket.connected) this.joinNotificationRooms();
    } catch (error) {
      this.error = this.errorMessage(error, 'Unable to load your dashboard.');
    }
  }

  setPage(page: 'dashboard' | 'courses' | 'assignments' | 'admin' | 'timetable' | 'activity'): void {
    this.page = page;
    this.selected = null;
    this.socket?.disconnect();
    this.socket = undefined;
    if (page === 'admin') void this.loadAdministration();
    if (page === 'timetable') void this.loadTimetable();
    if (page === 'activity') void this.loadActivity();
  }

  toggleNotifications(): void {
    this.notificationsOpen = !this.notificationsOpen;
    if (this.notificationsOpen) this.unreadActivityCount = 0;
    this.profileOpen = false;
  }

  showActivityLog(): void {
    this.notificationsOpen = false;
    this.setPage('activity');
  }

  toggleProfile(): void {
    this.profileOpen = !this.profileOpen;
    this.notificationsOpen = false;
  }

  toggleTheme(): void {
    this.theme = this.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('ilmara_theme', this.theme);
  }

  toggleRegistration(): void {
    this.clearNotices();
    this.registering = !this.registering;
  }

  async openCourseForm(course?: Course): Promise<void> {
    this.editingCourse = course || null;
    this.courseForm = course
      ? {
          title: course.title,
          code: course.code,
          description: course.description,
          lecturers: this.user?.role === 'admin' ? (course.lecturers || []).map(lecturer => lecturer._id) : undefined,
          classNames: this.user?.role === 'admin'
            ? Object.fromEntries((course.classGroups || []).map(group => [group.lecturer.id, group.name]))
            : undefined,
        }
      : {};
    this.showCourseForm = true;
    if (this.user?.role === 'admin') {
      try {
        this.lecturerOptions = await this.api.get<Lecturer[]>('/users?role=lecturer');
      } catch (error) {
        this.error = this.errorMessage(error, 'Could not load teacher accounts.');
      }
    }
  }

  async saveCourse(): Promise<void> {
    if (!this.user) return;
    if (this.user.role === 'admin' && !this.courseForm.lecturers?.length) {
      this.error = 'Select at least one teacher for the course.';
      return;
    }
    try {
      if (this.editingCourse) {
        await this.api.patch(`/courses/${this.editingCourse._id}`, this.courseForm);
        this.notify('Course details updated.');
      } else {
        await this.api.post('/courses', this.courseForm);
        this.notify('Course created and class groups are ready.');
      }
      this.showCourseForm = false;
      this.editingCourse = null;
      this.courseForm = {};
      await this.loadDashboard();
      if (this.page === 'admin') await this.loadAdminCourses();
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not save this course.');
    }
  }

  async removeCourse(course: Course): Promise<void> {
    if (!confirm(`Delete ${course.code}? This permanently removes its class groups, timetable entries, assignments, submissions, announcements, and chat messages.`)) return;
    try {
      await this.api.delete(`/courses/${course._id}`);
      if (this.selected?._id === course._id) this.selected = null;
      await this.loadDashboard();
      this.notify('Course deleted.');
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not delete this course.');
    }
  }

  async enrol(course: Course): Promise<void> {
    try {
      await this.api.post(`/courses/${course._id}/enrol`, {});
      await this.loadDashboard();
      this.notify('You are enrolled and assigned to a balanced class.');
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not enrol in this course.');
    }
  }

  async selectCourse(course: Course): Promise<void> {
    this.selected = course;
    this.page = 'courses';
    this.error = '';
    this.socket?.disconnect();
    this.socket = undefined;
    try {
      const [assignments, announcements, messages] = await Promise.all([
        this.api.get<Assignment[]>(`/courses/${course._id}/assignments`),
        this.api.get<Announcement[]>(`/courses/${course._id}/announcements`),
        this.api.get<Array<{ sender?: { name: string }; text: string; createdAt?: string }>>(`/courses/${course._id}/messages`),
      ]);
      if (this.selected?._id !== course._id) return;
      this.chatMessages = messages;
      this.socket = io({ auth: { token: this.api.token } });
      this.socket.on('connect', () => this.socket?.emit('course:join', { courseId: course._id }));
      this.socket.on('connect_error', () => this.error = 'Live chat connection failed. Course content is still available.');
      this.socket.on('chat:new', message => this.chatMessages = [...this.chatMessages, message]);
      this.socket.on('assignment:new', assignment => {
        this.courseAssignments = [...this.courseAssignments, assignment as Assignment];
        this.notify(`New assignment: ${assignment.title}`);
        void this.loadDashboard();
      });
      this.socket.on('announcement:new', announcement => {
        this.courseAnnouncements = [announcement, ...this.courseAnnouncements];
        this.notify(`New course announcement: ${announcement.title}`);
        void this.loadDashboard();
      });
      this.courseAssignments = assignments;
      this.courseAnnouncements = announcements;
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not load course details.');
    }
  }

  courseAssignments: Assignment[] = [];
  courseAnnouncements: Announcement[] = [];

  async publishAssignment(): Promise<void> {
    if (!this.selected) return;
    try {
      await this.api.post(`/courses/${this.selected._id}/assignments`, this.assignmentForm);
      this.assignmentForm = {};
      await this.loadDashboard();
      await this.selectCourse(this.selected);
      this.notify('Assignment published.');
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not publish assignment.');
    }
  }

  openSubmission(assignment: Assignment): void {
    this.submissionAssignment = assignment;
    this.submissionForm = {};
    this.showSubmissionForm = true;
  }

  async submitAssignment(): Promise<void> {
    if (!this.submissionAssignment || !this.submissionForm.text?.trim()) return;
    try {
      await this.api.post(`/assignments/${this.submissionAssignment._id}/submissions`, { text: this.submissionForm.text });
      this.showSubmissionForm = false;
      this.submissionAssignment = null;
      await this.loadDashboard();
      this.notify('Your submission was saved.');
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not submit your work.');
    }
  }

  submissionFor(assignmentId: string): Submission | undefined {
    return this.submissions.find(submission =>
      (typeof submission.assignment === 'string' ? submission.assignment : submission.assignment.id) === assignmentId,
    );
  }

  async viewGrade(assignment: Assignment): Promise<void> {
    try {
      const submission = await this.api.get<Submission>(`/assignments/${assignment._id}/my-submission`);
      this.notify(submission.grade === undefined
        ? 'Submitted · awaiting teacher grading'
        : `Grade: ${submission.grade}/100 · ${submission.feedback || 'No feedback provided'}`);
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not load your result.');
    }
  }

  async publishAnnouncement(): Promise<void> {
    if (!this.selected) return;
    try {
      await this.api.post(`/courses/${this.selected._id}/announcements`, this.announcementForm);
      this.announcementForm = {};
      await this.loadDashboard();
      await this.selectCourse(this.selected);
      this.notify('Announcement posted.');
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not post this announcement.');
    }
  }

  async loadSubmissions(assignment: Assignment): Promise<void> {
    try {
      const rows = await this.api.get<Submission[]>(`/assignments/${assignment._id}/submissions`);
      this.submissionsForReview = rows.map(row => ({ ...row, gradeDraft: row.grade, feedbackDraft: row.feedback }));
      this.reviewingAssignment = assignment;
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not load submissions.');
    }
  }

  submissionsForReview: Submission[] = [];
  reviewingAssignment: Assignment | null = null;

  async gradeSubmission(submission: Submission): Promise<void> {
    try {
      await this.api.patch(`/submissions/${submission._id}/grade`, {
        grade: Number(submission.gradeDraft),
        feedback: submission.feedbackDraft || '',
      });
      await this.loadDashboard();
      if (this.reviewingAssignment) await this.loadSubmissions(this.reviewingAssignment);
      this.notify('Grade and feedback saved.');
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not save this grade.');
    }
  }

  async loadUsers(): Promise<void> {
    try {
      this.users = await this.api.get<User[]>('/users');
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not load users.');
    }
  }

  async createUser(): Promise<void> {
    try {
      await this.api.post('/users', {
        ...this.userForm,
        name: String(this.userForm.name || '').trim(),
        email: String(this.userForm.email || '').trim().toLowerCase(),
      });
      this.userForm = { role: 'student' };
      this.showUserForm = false;
      await Promise.all([this.loadUsers(), this.loadLecturerOptions(), this.loadDashboard()]);
      this.notify('User account created. Share the temporary password with the user securely.');
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not create this user account.');
    }
  }

  openPasswordReset(account: User): void {
    this.passwordResetTarget = account;
    this.passwordReset = '';
    this.generatedPassword = '';
    this.clearNotices();
  }

  openAccountEdit(account: User): void {
    this.accountEditTarget = account;
    this.accountEditForm = { name: account.name, email: account.email };
    this.clearNotices();
  }

  async saveAccountProfile(): Promise<void> {
    const id = this.accountEditTarget?._id || this.accountEditTarget?.id;
    if (!id) {
      this.error = 'Could not identify this user account.';
      return;
    }
    try {
      const updated = await this.api.patch<User>(`/users/${id}/profile`, {
        name: String(this.accountEditForm.name || '').trim(),
        email: String(this.accountEditForm.email || '').trim().toLowerCase(),
      });
      this.users = this.users.map(user => (user._id || user.id) === id ? { ...user, ...updated } : user);
      if ((this.user?._id || this.user?.id) === id) this.user = { ...this.user, ...updated };
      this.accountEditTarget = null;
      this.accountEditForm = {};
      this.notify('Account details updated.');
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not update this account.');
    }
  }

  private randomIndex(max: number): number {
    const values = new Uint32Array(1);
    crypto.getRandomValues(values);
    return values[0] % max;
  }

  private makeTemporaryPassword(): string {
    const pools = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789', '!@#$%^&*()-_=+'];
    const characters = pools.map(pool => pool[this.randomIndex(pool.length)]);
    const allCharacters = pools.join('');
    while (characters.length < 16) characters.push(allCharacters[this.randomIndex(allCharacters.length)]);
    for (let index = characters.length - 1; index > 0; index--) {
      const otherIndex = this.randomIndex(index + 1);
      [characters[index], characters[otherIndex]] = [characters[otherIndex], characters[index]];
    }
    return characters.join('');
  }

  async generateTemporaryPassword(): Promise<void> {
    this.passwordReset = this.makeTemporaryPassword();
    this.generatedPassword = '';
    await this.saveUserPassword(true);
  }

  async resetUserPassword(): Promise<void> {
    await this.saveUserPassword(false);
  }

  private async saveUserPassword(showGeneratedPassword: boolean): Promise<void> {
    const id = this.passwordResetTarget?._id || this.passwordResetTarget?.id;
    if (!id) {
      this.error = 'Could not identify this user account.';
      return;
    }
    try {
      await this.api.patch(`/users/${id}/password`, { password: this.passwordReset });
      if (showGeneratedPassword) {
        this.generatedPassword = this.passwordReset;
        this.passwordReset = '';
        this.notify('Temporary password set. Copy it now and share it securely with the account holder.');
        return;
      }
      this.passwordResetTarget = null;
      this.passwordReset = '';
      this.notify('User password updated.');
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not update this user password.');
    }
  }

  async loadAdministration(): Promise<void> {
    await Promise.all([
      this.loadUsers(),
      this.loadAdminCourses(),
      this.loadLecturerOptions(),
      this.loadTimetable(),
    ]);
  }

  async loadAdminCourses(): Promise<void> {
    try {
      this.courses = await this.api.get<Course[]>('/courses');
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not load course records.');
    }
  }

  async loadLecturerOptions(): Promise<void> {
    try {
      this.lecturerOptions = await this.api.get<Lecturer[]>('/users?role=lecturer');
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not load teacher accounts.');
    }
  }

  async setAdminSection(section: 'courses' | 'timetable' | 'continuity' | 'users'): Promise<void> {
    this.adminSection = section;
    this.showCourseForm = false;
    this.showUserForm = false;
    if (section === 'courses') {
      await this.loadAdminCourses();
      await this.loadLecturerOptions();
    } else if (section === 'timetable') {
      await Promise.all([this.loadTimetable(), this.loadAdminCourses(), this.loadLecturerOptions()]);
    } else if (section === 'continuity') {
      await Promise.all([this.loadAdminCourses(), this.loadCampusAlerts()]);
    } else {
      await this.loadUsers();
    }
  }

  async loadCampusAlerts(): Promise<void> {
    try {
      this.campusAlerts = await this.api.get<CampusAlert[]>('/continuity/alerts');
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not load campus continuity updates.');
    }
  }

  async loadActivity(): Promise<void> {
    try {
      this.activityLogs = await this.api.get<ActivityLog[]>('/activity');
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not load activity and audit logs.');
    }
  }

  private receiveCampusAlert(alert: CampusAlert): void {
    const existing = this.campusAlerts.findIndex(item => item._id === alert._id);
    this.campusAlerts = existing < 0
      ? [alert, ...this.campusAlerts]
      : this.campusAlerts.map(item => item._id === alert._id ? alert : item);
  }

  private receiveActivity(activity: ActivityLog): void {
    const id = activity._id || activity.id;
    if (id && this.activityLogs.some(item => (item._id || item.id) === id)) return;
    this.activityLogs = [activity, ...this.activityLogs].slice(0, 100);
    const currentUserId = this.user?._id || this.user?.id;
    if (String(activity.actor) !== String(currentUserId)) {
      if (!this.notificationsOpen) this.unreadActivityCount += 1;
      this.notify(activity.summary);
    }
  }

  private connectNotifications(): void {
    if (!this.user || !this.api.token) return;
    this.notificationSocket = io({ auth: { token: this.api.token } });
    this.notificationSocket.on('connect', () => this.joinNotificationRooms());
    this.notificationSocket.on('campus-alert:new', (alert: CampusAlert) => this.receiveCampusAlert(alert));
    this.notificationSocket.on('campus-alert:updated', (alert: CampusAlert) => this.receiveCampusAlert(alert));
    this.notificationSocket.on('activity:new', (activity: ActivityLog) => this.receiveActivity(activity));
  }

  private joinNotificationRooms(): void {
    for (const course of this.courses) this.notificationSocket?.emit('course:join', { courseId: course._id });
  }

  async publishCampusAlert(): Promise<void> {
    try {
      await this.api.post('/continuity/alerts', this.campusAlertForm);
      this.campusAlertForm = {};
      await this.loadCampusAlerts();
      await this.loadActivity();
      this.notify('Campus continuity update published to course members.');
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not publish this campus update.');
    }
  }

  async resolveCampusAlert(alert: CampusAlert): Promise<void> {
    try {
      const updated = await this.api.patch<CampusAlert>(`/continuity/alerts/${alert._id}/status`, {
        status: alert.status === 'active' ? 'resolved' : 'active',
      });
      this.campusAlerts = this.campusAlerts.map(item => item._id === updated._id ? updated : item);
      await this.loadActivity();
      this.notify(updated.status === 'resolved' ? 'Campus update marked as resolved.' : 'Campus update reactivated.');
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not update this campus notice.');
    }
  }

  async loadTimetable(): Promise<void> {
    try {
      this.timetable = await this.api.get<TimetableEntry[]>('/timetable');
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not load the timetable.');
    }
  }

  async saveTimetableEntry(): Promise<void> {
    if (!this.timetableForm.course || !this.timetableForm.lecturer) {
      this.error = 'Select a course and its assigned teacher/class.';
      return;
    }
    try {
      const payload = { ...this.timetableForm, dayOfWeek: Number(this.timetableForm.dayOfWeek) };
      if (this.editingTimetable) {
        await this.api.patch(`/timetable/${this.editingTimetable._id}`, payload);
        this.notify('Timetable entry updated.');
      } else {
        await this.api.post('/timetable', payload);
        this.notify('Timetable entry created.');
      }
      this.cancelTimetableEdit();
      await this.loadTimetable();
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not save this timetable entry.');
    }
  }

  editTimetableEntry(entry: TimetableEntry): void {
    this.editingTimetable = entry;
    const courseId = entry.course._id || entry.course.id || '';
    const lecturerId = entry.lecturer._id || entry.lecturer.id || '';
    this.timetableForm = {
      course: courseId,
      lecturer: lecturerId,
      dayOfWeek: entry.dayOfWeek,
      period: entry.period,
      startTime: entry.startTime,
      endTime: entry.endTime,
      room: entry.room,
    };
  }

  cancelTimetableEdit(): void {
    this.editingTimetable = null;
    this.timetableForm = { dayOfWeek: 0 };
  }

  async deleteTimetableEntry(entry: TimetableEntry): Promise<void> {
    if (!confirm(`Delete ${entry.course.code} ${entry.period} on ${this.weekdays[entry.dayOfWeek]}?`)) return;
    try {
      await this.api.delete(`/timetable/${entry._id}`);
      this.timetable = this.timetable.filter(item => item._id !== entry._id);
      this.notify('Timetable entry deleted.');
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not delete this timetable entry.');
    }
  }

  async setRole(user: User, event: Event): Promise<void> {
    const role = (event.target as HTMLSelectElement).value as UserRole;
    try {
      const id = user._id || user.id;
      if (!id) throw new Error('Missing user id');
      await this.api.patch(`/users/${id}/role`, { role });
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not change this user role.');
      return;
    }
    await this.loadUsers();
    await this.loadDashboard();
    this.notify('User role updated.');
  }

  sendChat(): void {
    const text = this.chatText.trim();
    if (!text || !this.selected) return;
    this.socket?.emit('chat:send', { courseId: this.selected._id, text }, (result: { error?: string }) => {
      if (result?.error) this.error = result.error;
    });
    this.chatText = '';
  }

  openChat(): void {
    this.setPage('courses');
    const course = this.courses.find(item => this.user?.role !== 'student' || item.isEnrolled);
    if (course) void this.selectCourse(course);
  }

  openAi(): void {
    this.aiOpen = true;
    this.aiError = '';
  }

  async sendAiMessage(): Promise<void> {
    const prompt = this.aiPrompt.trim();
    if (!prompt || this.aiBusy) return;
    this.aiMessages = [...this.aiMessages, { role: 'user', text: prompt }];
    this.aiPrompt = '';
    this.aiBusy = true;
    this.aiError = '';
    try {
      const response = await this.api.post<{ answer: string }>('/ai/chat', {
        message: prompt,
        history: this.aiMessages.slice(-11, -1),
      });
      this.aiMessages = [...this.aiMessages, { role: 'model', text: response.answer }];
    } catch (error) {
      this.aiError = this.errorMessage(error, 'The AI assistant could not answer right now.');
    } finally {
      this.aiBusy = false;
    }
  }
}

bootstrapApplication(App, { providers: [provideHttpClient()] }).catch(error => {
  console.error('ILMARA failed to start:', error);
  const root = document.querySelector('ilmara-app');
  if (root) {
    root.innerHTML = '<main style="max-width:560px;margin:15vh auto;padding:32px;font:16px Arial,sans-serif;color:#26304a"><h1>ILMARA could not start</h1><p>Refresh the page. If the problem continues, share the browser console error with your administrator.</p></main>';
  }
});
