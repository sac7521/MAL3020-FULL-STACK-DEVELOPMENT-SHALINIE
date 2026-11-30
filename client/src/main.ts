import { Component, Injectable, OnDestroy, OnInit, inject } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpHeaders, provideHttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { io, Socket } from 'socket.io-client';

type UserRole = 'student' | 'lecturer' | 'admin';
type UploadedFile = { name: string; mimeType: string; size: number; data: string };
type User = { id?: string; _id?: string; name: string; email: string; role: UserRole; createdAt?: string };
type Lecturer = { _id: string; name: string; email: string; role: 'lecturer' };
type ClassGroup = {
  id: string;
  name: string;
  lecturer: { id: string; name: string };
  studentCount: number;
  studentIds?: string[];
};
type Course = {
  _id: string;
  title: string;
  code: string;
  diploma?: string;
  description?: string;
  textResources?: Array<{ _id?: string; id?: string; title: string; content: string }>;
  fileResources?: Array<UploadedFile & { _id?: string; id?: string }>;
  lecturers?: Array<{ _id: string; name: string }>;
  studentCount?: number;
  assignedStudentCount?: number;
  isEnrolled?: boolean;
  classAssignment?: { classId?: string; className?: string; lecturer: { id: string; name: string } };
  classGroups?: ClassGroup[];
  enrolledStudentIds?: string[];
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
  file?: UploadedFile;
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
  author?: { _id?: string; id?: string; name: string };
  course?: { id: string; code: string; title: string };
};
type ChatMessage = {
  _id?: string;
  id?: string;
  sender?: { _id?: string; id?: string; name: string; role?: UserRole };
  text: string;
  isTopic?: boolean;
  createdAt?: string;
};
type CampusAlert = {
  _id: string;
  title: string;
  message: string;
  sourceUrl?: string;
  sourceProvider?: 'public_infobanjir' | 'metmalaysia' | 'other_official' | 'none';
  sourceName?: string;
  alertType?: 'general' | 'external' | 'class_switch';
  classIds?: string[];
  status: 'active' | 'resolved';
  createdAt?: string;
  course: { _id?: string; id?: string; code: string; title: string };
  author?: { name: string };
};
type ActivityLog = {
  _id?: string;
  id?: string;
  action: 'campus_alert.published' | 'campus_alert.status_changed' | 'assignment.published' | 'announcement.published';
  summary: string;
  course: string;
  courseCode: string;
  courseTitle: string;
  actor: string;
  actorName: string;
  actorRole: UserRole;
  alertId?: string;
  assignmentId?: string;
  announcementId?: string;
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
  language: 'en' | 'ms' = (localStorage.getItem('ilmara_language') as 'en' | 'ms') || 'en';
  lowBandwidth = localStorage.getItem('ilmara_low_bandwidth') === '1';
  stats: DashboardStats | null = null;
  selected: Course | null = null;
  chatMessages: ChatMessage[] = [];
  users: User[] = [];
  lecturerOptions: Lecturer[] = [];
  rosterCourse: Course | null = null;
  rosterAssignments: Record<string, string> = {};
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
  exampleTimetableBusy = false;
  readonly weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  socket?: Socket;
  notificationSocket?: Socket;
  showCourseForm = false;
  editingCourse: Course | null = null;
  readonly courseCodePattern = '^[A-Za-z]{3}[0-9]{6}$';
  showSubmissionForm = false;
  submissionAssignment: Assignment | null = null;
  assignmentDetails: Assignment | null = null;
  assignmentFormError = '';
  submissionError = '';
  error = '';
  message = '';
  search = '';
  theme: 'dark' | 'light' = (localStorage.getItem('ilmara_theme') as 'dark' | 'light') || 'dark';
  loginEmail = '';
  loginPassword = '';
  userForm: { name?: string; email?: string; password?: string; role: UserRole } = { role: 'student' };
  readonly universityEmailPattern = '^[^@\\s]+@ilmara\\.edu\\.my$';
  readonly passwordPattern = '^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[^A-Za-z0-9]).{8,}$';
  courseForm: { title?: string; code?: string; diploma?: string; description?: string; lecturers?: string[]; classNames?: Record<string, string>; textResources?: Array<{ title?: string; content?: string }> } = {};
  textResourceDraft: { title?: string; content?: string } = {};
  assignmentForm: { title?: string; instructions?: string; dueAt?: string } = {};
  announcementForm: { title?: string; body?: string } = {};
  editingAnnouncement: Announcement | null = null;
  editAnnouncementForm: { title?: string; body?: string } = {};
  chatTopicText = '';
  editingChatMessage: ChatMessage | null = null;
  editChatText = '';
  campusAlertForm: { course?: string; title?: string; message?: string; sourceUrl?: string; sourceProvider?: 'public_infobanjir' | 'metmalaysia' | 'other_official' | 'none'; sourceName?: string; alertType?: 'general' | 'external' | 'class_switch'; classIds?: string[] } = { alertType: 'class_switch', sourceProvider: 'none', classIds: [] };
  submissionForm: { text?: string; file?: UploadedFile } = {};
  resourceFile?: UploadedFile;
  resourceFileError = '';
  chatText = '';
  today = this.formatToday();
  private noticeTimer?: ReturnType<typeof setTimeout>;
  private translationObserver?: MutationObserver;

  ngOnInit(): void {
    document.documentElement.lang = this.language === 'ms' ? 'ms' : 'en';
    setTimeout(() => this.applyDomTranslations(), 0);
    this.translationObserver = new MutationObserver(() => this.applyDomTranslations());
    this.translationObserver.observe(document.body, { subtree: true, childList: true, characterData: true });
    if (this.api.token) {
      void this.restoreSession();
    }
  }

  ngOnDestroy(): void {
    this.translationObserver?.disconnect();
    this.socket?.disconnect();
    this.notificationSocket?.disconnect();
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
  }

  get firstName(): string {
    return this.user?.name.split(' ')[0] || 'there';
  }

  private readonly translations: Record<'en' | 'ms', Record<string, string>> = {
    en: {
      overview:'Overview', courses:'Courses', assignments:'Assignments', timetable:'Timetable',
      activity:'Activity log', administration:'Administration', notifications:'Notifications',
      search:'Search courses and assignments', theme:'Theme', lowBandwidth:'Low bandwidth',
      welcome:'Welcome back', createAccount:'Create your account', signIn:'Sign in',
      availableCourses:'Available courses', assignmentAndDeadlines:'Assignments and deadlines',
      textResources:'Text-based learning resources', addResource:'Add text resource',
      noResources:'No text resources yet', courseDescription:'Course description',
      dashboard:'Your campus, in a new light.', profile:'Profile', signOut:'Sign out',
      workspace:'workspace', searchPlaceholder:'Search courses and assignments',
      administrationHeading:'Administration',
      administratorConsole:'ADMINISTRATOR CONSOLE', manageData:'Manage ILMARA data',
      manageDataSubtitle:'Create and maintain course/class records, lecturer assignments, timetables, and user roles.',
      coursesAndClasses:'Courses & classes', timetableTab:'Timetable', continuityTab:'Campus continuity', usersAndRoles:'Users & roles',
      universityAccounts:'University accounts', universityAccountsSubtitle:'Create student, lecturer, and administrator accounts here. Public registration is disabled.',
      addUser:'＋ Add user', cancel:'Cancel', account:'ACCOUNT', email:'EMAIL', role:'ROLE', access:'ACCESS',
      setPassword:'Set password', editAccount:'Edit account', administratorWorkspace:'Administrator workspace',
      privateAdministration:'PRIVATE ADMINISTRATION', newAccount:'NEW ACCOUNT',
      fullName:'Full name', universityEmail:'University email', initialPassword:'Initial password',
      addUniversityUser:'Add a university user', createUserAccount:'Create user account',
      teacher:'Lecturer', student:'Student', administrator:'Administrator',
      myTimetable:'My timetable', activityLog:'Activity & audit log',
      activitySubtitle:'Live campus alerts and administrator audit entries.',
      signOutAtEnd:'Sign out',
    },
    ms: {
      overview:'Ringkasan', courses:'Kursus', assignments:'Tugasan', timetable:'Jadual',
      activity:'Log aktiviti', administration:'Pentadbiran', notifications:'Pemberitahuan',
      search:'Cari kursus dan tugasan', theme:'Tema', lowBandwidth:'Mod jalur rendah',
      welcome:'Selamat kembali', createAccount:'Cipta akaun anda', signIn:'Log masuk',
      availableCourses:'Kursus tersedia', assignmentAndDeadlines:'Tugasan dan tarikh akhir',
      textResources:'Sumber pembelajaran berasaskan teks', addResource:'Tambah sumber teks',
      noResources:'Belum ada sumber teks', courseDescription:'Penerangan kursus',
      dashboard:'Kampus anda, dalam cahaya baharu.', profile:'Profil', signOut:'Log keluar',
      workspace:'ruang kerja', searchPlaceholder:'Cari kursus dan tugasan',
      administrationHeading:'Pentadbiran',
      administratorConsole:'KONSEL PENTADBIR', manageData:'Urus data ILMARA',
      manageDataSubtitle:'Cipta dan selenggara rekod kursus/kelas, tugasan pensyarah, jadual waktu dan peranan pengguna.',
      coursesAndClasses:'Kursus & kelas', timetableTab:'Jadual waktu', continuityTab:'Kesinambungan kampus', usersAndRoles:'Pengguna & peranan',
      universityAccounts:'Akaun universiti', universityAccountsSubtitle:'Cipta akaun pelajar, pensyarah dan pentadbir di sini. Pendaftaran awam dilumpuhkan.',
      addUser:'＋ Tambah pengguna', cancel:'Batal', account:'AKAUN', email:'EMEL', role:'PERANAN', access:'AKSES',
      setPassword:'Tetapkan kata laluan', editAccount:'Edit akaun', administratorWorkspace:'Ruang kerja pentadbir',
      privateAdministration:'PENTADBIRAN PERIBADI', newAccount:'AKAUN BAHARU',
      fullName:'Nama penuh', universityEmail:'Emel universiti', initialPassword:'Kata laluan awal',
      addUniversityUser:'Tambah pengguna universiti', createUserAccount:'Cipta akaun pengguna',
      teacher:'Pensyarah', student:'Pelajar', administrator:'Pentadbir',
      myTimetable:'Jadual waktu saya', activityLog:'Log aktiviti & audit',
      activitySubtitle:'Amaran kampus langsung dan rekod audit pentadbir.',
      signOutAtEnd:'Log keluar',
    },
  };

  t(key: string): string {
    return this.translations[this.language][key] || key;
  }

  setLanguage(language: 'en' | 'ms'): void {
    this.language = language;
    localStorage.setItem('ilmara_language', language);
    this.today = this.formatToday();
    document.documentElement.lang = language === 'ms' ? 'ms' : 'en';
    setTimeout(() => this.applyDomTranslations(), 0);
  }

  private applyDomTranslations(): void {
    if (typeof document === 'undefined') return;
    const translations: Record<string, string> = {
      'Overview':'Ringkasan','Courses':'Kursus','Assignments':'Tugasan','Timetable':'Jadual',
      'Activity log':'Log aktiviti','Administration':'Pentadbiran','Notifications':'Pemberitahuan',
      'Search courses and assignments':'Cari kursus dan tugasan','Sign in':'Log masuk',
      'Welcome back':'Selamat kembali','Sign out':'Log keluar',
      'Your learning space, all in one place.':'Ruang pembelajaran anda, semuanya di satu tempat.',
      'Available courses':'Kursus tersedia','My courses':'Kursus saya','All courses':'Semua kursus',
      'Assignments and deadlines':'Tugasan dan tarikh akhir','Course chat':'Sembang kursus',
      'Manage ILMARA data':'Urus data ILMARA','ADMINISTRATOR CONSOLE':'KONSEL PENTADBIR',
      'Courses & classes':'Kursus & kelas','Campus continuity':'Kesinambungan kampus','Users & roles':'Pengguna & peranan',
      'University accounts':'Akaun universiti','PRIVATE ADMINISTRATION':'PENTADBIRAN PERIBADI',
      'NEW ACCOUNT':'AKAUN BAHARU','Add a university user':'Tambah pengguna universiti',
      'Full name':'Nama penuh','University email':'Emel universiti','Initial password':'Kata laluan awal',
      'Role':'PERANAN','ACCOUNT':'AKAUN','EMAIL':'EMEL','ACCESS':'AKSES',
      'Create user account':'Cipta akaun pengguna','Cancel':'Batal','Set password':'Tetapkan kata laluan',
      'Edit account':'Edit akaun','Save account details':'Simpan butiran akaun',
      'Lecturer':'Pensyarah','Student':'Pelajar','Administrator':'Pentadbir',
      'Set a new password':'Tetapkan kata laluan baharu','New password':'Kata laluan baharu',
      'Generate temporary password':'Jana kata laluan sementara','Close':'Tutup',
      'Activity & audit log':'Log aktiviti & audit',
      'View activity log':'Lihat log aktiviti','No recent activity for your courses.':'Tiada aktiviti terkini untuk kursus anda.',
      'Your next assignments':'Tugasan seterusnya','Announcements':'Pengumuman','Recent submissions':'Serahan terkini',
      'View all':'Lihat semua','Submit':'Serah','Review':'Semak','Past due':'Lewat tarikh',
      'No due date':'Tiada tarikh akhir','All caught up':'Semua selesai','No submissions yet':'Tiada serahan lagi',
      'No announcements have been posted.':'Belum ada pengumuman yang disiarkan.',
      'Text-based learning resources':'Sumber pembelajaran berasaskan teks',
      'Add text resource':'Tambah sumber teks','Resource title':'Tajuk sumber','Text content':'Kandungan teks',
      'No text resources yet':'Belum ada sumber teks',
      'Create course':'Cipta kursus','Course title':'Tajuk kursus','Course code':'Kod kursus','Description':'Penerangan',
      'Create six diploma courses':'Cipta enam kursus diploma','Create six sample courses':'Cipta enam kursus contoh',
      'DIPLOMA COURSE SET':'SET KURSUS DIPLOMA','Diploma in Information Technology':'Diploma Teknologi Maklumat',
      'Assign lecturers to these courses':'Tetapkan pensyarah untuk kursus ini',
      'Use 3 letters followed by 6 digits (for example, DIT123456).':'Gunakan 3 huruf diikuti 6 digit (contohnya, DIT123456).',
      'Programming Fundamentals':'Asas Pengaturcaraan','Computer Systems and Architecture':'Sistem Komputer dan Seni Bina',
      'Database Design and Development':'Reka Bentuk dan Pembangunan Pangkalan Data',
      'Web Application Development':'Pembangunan Aplikasi Web','Computer Networking':'Rangkaian Komputer',
      'Cybersecurity Fundamentals':'Asas Keselamatan Siber',
      'Assign lecturers and class groups':'Tetapkan pensyarah dan kumpulan kelas',
      'Save course and classes':'Simpan kursus dan kelas','Edit course':'Edit kursus',
      'WEEKLY CLASS SCHEDULE':'JADUAL KELAS MINGGUAN','Calendar and periods':'Kalendar dan waktu',
      'Add timetable entry':'Tambah entri jadual','Create timetable entry':'Cipta entri jadual',
      'Course':'Kursus','Class and lecturer':'Kelas dan pensyarah','Day':'Hari','Period':'Tempoh','Start time':'Masa mula','End time':'Masa tamat','Room':'Bilik',
      'Assign lecturers':'Tetapkan pensyarah','Your lecturer':'Pensyarah anda','Assigned lecturer':'Pensyarah yang ditugaskan',
      'lecturers':'pensyarah',
      'MALAYSIA CAMPUS CONTINUITY':'KESINAMBUNGAN KAMPUS MALAYSIA','Disruption notices':'Notis gangguan',
    };
    const reverse: Record<string, string> = {
      'Ringkasan':'Overview','Kursus':'Courses','Tugasan':'Assignments','Jadual':'Timetable',
      'Log aktiviti':'Activity log','Pentadbiran':'Administration','Pemberitahuan':'Notifications',
      'Cari kursus dan tugasan':'Search courses and assignments','Log masuk':'Sign in',
      'Selamat kembali':'Welcome back','Log keluar':'Sign out','Pensyarah':'Lecturer',
      'Akaun universiti':'University accounts','Urus data ILMARA':'Manage ILMARA data',
      'Kursus & kelas':'Courses & classes','Kesinambungan kampus':'Campus continuity','Pengguna & peranan':'Users & roles',
      'Tetapkan kata laluan':'Set password','Edit akaun':'Edit account','Cipta akaun pengguna':'Create user account',
      'Batal':'Cancel','Kata laluan baharu':'New password','Jana kata laluan sementara':'Generate temporary password',
      'Cipta enam kursus diploma':'Create six diploma courses','Cipta enam kursus contoh':'Create six sample courses',
      'SET KURSUS DIPLOMA':'DIPLOMA COURSE SET','Diploma Teknologi Maklumat':'Diploma in Information Technology',
      'Tetapkan pensyarah untuk kursus ini':'Assign lecturers to these courses',
      'Asas Pengaturcaraan':'Programming Fundamentals','Sistem Komputer dan Seni Bina':'Computer Systems and Architecture',
      'Reka Bentuk dan Pembangunan Pangkalan Data':'Database Design and Development',
      'Pembangunan Aplikasi Web':'Web Application Development','Rangkaian Komputer':'Computer Networking',
      'Asas Keselamatan Siber':'Cybersecurity Fundamentals',
      'Tetapkan pensyarah':'Assign lecturers','Pensyarah anda':'Your lecturer',
      'Pensyarah yang ditugaskan':'Assigned lecturer','Tetapkan pensyarah dan kumpulan kelas':'Assign lecturers and class groups',
      'Sumber pembelajaran berasaskan teks':'Text-based learning resources','Tambah sumber teks':'Add text resource',
    };
    const map = this.language === 'ms' ? translations : reverse;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    let node = walker.nextNode();
    while (node) {
      nodes.push(node as Text);
      node = walker.nextNode();
    }
    for (const textNode of nodes) {
      const original = textNode.textContent?.trim();
      if (original && map[original]) textNode.textContent = textNode.textContent!.replace(original, map[original]);
    }
  }

  formatToday(): string {
    return new Intl.DateTimeFormat(this.language === 'ms' ? 'ms-MY' : 'en-MY', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    }).format(new Date());
  }

  toggleLowBandwidth(): void {
    this.lowBandwidth = !this.lowBandwidth;
    localStorage.setItem('ilmara_low_bandwidth', this.lowBandwidth ? '1' : '0');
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
    if (this.page === 'courses') return this.t('courses');
    if (this.page === 'assignments') return this.t('assignments');
    if (this.page === 'admin') return this.t('administrationHeading');
    if (this.page === 'timetable') return this.t('myTimetable');
    if (this.page === 'activity') return this.t('activityLog');
    return `${this.t('welcome')}, ${this.firstName}`;
  }

  get adminCourses(): Course[] {
    return this.courses;
  }

  get selectedAlertCourse(): Course | undefined {
    return this.adminCourses.find(course => course._id === this.campusAlertForm.course);
  }

  get selectedAlertClasses(): ClassGroup[] {
    const selectedIds = new Set(this.campusAlertForm.classIds || []);
    return (this.selectedAlertCourse?.classGroups || []).filter(group => selectedIds.has(group.id));
  }

  get selectedAlertStudentCount(): number {
    return this.selectedAlertClasses.reduce((total, group) => total + group.studentCount, 0);
  }

  onAlertCourseChange(): void {
    this.campusAlertForm.classIds = [];
  }

  onAlertTypeChange(): void {
    if (this.campusAlertForm.alertType !== 'class_switch') this.campusAlertForm.classIds = [];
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
    if (role === 'lecturer') return this.t('teacher');
    if (role === 'admin') return this.t('administrator');
    return this.t('student');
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
      email: String(this.loginEmail || '').trim().toLowerCase(),
      password: this.loginPassword || '',
    };
    try {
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

  async openCourseForm(course?: Course): Promise<void> {
    this.editingCourse = course || null;
    this.courseForm = course
      ? {
          title: course.title,
          code: course.code,
          diploma: course.diploma,
          description: course.description,
          textResources: (course.textResources || []).map(resource => ({ title: resource.title, content: resource.content })),
          lecturers: this.user?.role === 'admin' ? (course.lecturers || []).map(lecturer => lecturer._id) : undefined,
          classNames: this.user?.role === 'admin'
            ? Object.fromEntries((course.classGroups || []).map(group => [group.lecturer.id, group.name]))
            : undefined,
        }
      : {};
    this.textResourceDraft = {};
    this.showCourseForm = true;
    if (this.user?.role === 'admin') {
      try {
        this.lecturerOptions = await this.api.get<Lecturer[]>('/users?role=lecturer');
      } catch (error) {
        this.error = this.errorMessage(error, 'Could not load lecturer accounts.');
      }
    }
  }

  async saveCourse(): Promise<void> {
    if (!this.user) return;
    if ((!this.editingCourse || this.courseForm.code !== this.editingCourse.code)
      && !new RegExp(this.courseCodePattern).test(this.courseForm.code?.trim() || '')) {
      this.error = 'Course code must contain three letters followed by six digits.';
      return;
    }
    if (!this.courseForm.title?.trim()) {
      this.error = 'Course title is required.';
      return;
    }
    if (this.user.role === 'admin' && !this.courseForm.lecturers?.length) {
      this.error = 'Select at least one lecturer for the course.';
      return;
    }
    try {
      const payload = {
        ...this.courseForm,
        title: this.courseForm.title.trim(),
        code: this.courseForm.code?.trim().toUpperCase(),
        textResources: (this.courseForm.textResources || []).filter(resource =>
          resource.title?.trim() && resource.content?.trim(),
        ).map(resource => ({ title: resource.title?.trim(), content: resource.content?.trim() })),
      };
      if (this.editingCourse) {
        await this.api.patch(`/courses/${this.editingCourse._id}`, payload);
        this.notify('Course details updated.');
      } else {
        await this.api.post('/courses', payload);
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


  addTextResource(): void {
    const title = this.textResourceDraft.title?.trim();
    const content = this.textResourceDraft.content?.trim();
    if (!title || !content) {
      this.error = 'Provide both a title and text content for the learning resource.';
      return;
    }
    this.courseForm.textResources = [
      ...(this.courseForm.textResources || []),
      { title, content },
    ];
    this.textResourceDraft = {};
  }

  private readUpload(file: File): Promise<UploadedFile> {
    if (file.size < 1 || file.size > 750 * 1024) {
      return Promise.reject(new Error('Files must be between 1 byte and 750 KB.'));
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({ name: file.name, mimeType: file.type || 'application/octet-stream', size: file.size, data: String(reader.result) });
      reader.onerror = () => reject(new Error('The file could not be read.'));
      reader.readAsDataURL(file);
    });
  }

  async selectResourceFile(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try { this.resourceFile = await this.readUpload(file); this.resourceFileError = ''; }
    catch (error) { this.resourceFile = undefined; this.resourceFileError = error instanceof Error ? error.message : 'The file could not be read.'; }
  }

  async uploadCourseResource(): Promise<void> {
    if (!this.selected || !this.resourceFile) { this.resourceFileError = 'Choose a file before uploading.'; return; }
    try {
      await this.api.post(`/courses/${this.selected._id}/resources`, { file: this.resourceFile });
      this.resourceFile = undefined;
      this.resourceFileError = '';
      await this.loadDashboard();
      const refreshed = this.courses.find(course => course._id === this.selected?._id);
      if (refreshed) await this.selectCourse(refreshed);
      this.notify('Course file resource uploaded.');
    } catch (error) { this.resourceFileError = this.errorMessage(error, 'Could not upload the course resource.'); }
  }

  async deleteCourseResource(course: Course, resource: UploadedFile & { _id?: string; id?: string }): Promise<void> {
    const resourceId = resource._id || resource.id;
    if (!resourceId || !confirm(`Delete ${resource.name}?`)) return;
    try {
      await this.api.delete(`/courses/${course._id}/resources/${resourceId}`);
      await this.loadDashboard();
      const refreshed = this.courses.find(item => item._id === course._id);
      if (refreshed) await this.selectCourse(refreshed);
      this.notify('Course file resource deleted.');
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not delete the course resource.');
    }
  }

  async selectSubmissionFile(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try { this.submissionForm.file = await this.readUpload(file); this.submissionError = ''; }
    catch (error) { this.submissionForm.file = undefined; this.submissionError = error instanceof Error ? error.message : 'The file could not be read.'; }
  }

  removeTextResource(index: number): void {
    this.courseForm.textResources = (this.courseForm.textResources || []).filter((_, itemIndex) => itemIndex !== index);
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

  openRoster(course: Course): void {
    this.rosterCourse = course;
    this.rosterAssignments = Object.fromEntries(
      (course.classGroups || []).flatMap(group =>
        (group.studentIds || []).map(studentId => [studentId, group.lecturer.id]),
      ),
    );
  }

  closeRoster(): void {
    this.rosterCourse = null;
    this.rosterAssignments = {};
  }

  async saveRoster(): Promise<void> {
    if (!this.rosterCourse) return;
    const assignments = Object.entries(this.rosterAssignments)
      .filter(([, lecturerId]) => lecturerId)
      .map(([studentId, lecturerId]) => ({ studentId, lecturerId }));
    try {
      await this.api.post(`/courses/${this.rosterCourse._id}/students`, { assignments });
      this.closeRoster();
      await this.loadDashboard();
      await this.loadAdminCourses();
      this.notify('Student roster and class assignments updated.');
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not update the student roster.');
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
      this.socket.on('connect', () => this.socket?.emit('course:join', { courseId: course._id, classId: course.classAssignment?.classId }));
      this.socket.on('connect_error', () => this.error = 'Live chat connection failed. Course content is still available.');
      this.socket.on('chat:new', message => this.chatMessages = [...this.chatMessages, message]);
      this.socket.on('chat:updated', message => {
        this.chatMessages = this.chatMessages.map(item =>
          (item._id || item.id) === (message._id || message.id) ? message : item,
        );
      });
      this.socket.on('chat:deleted', (payload: { id: string }) => {
        this.chatMessages = this.chatMessages.filter(item => (item._id || item.id) !== payload.id);
      });
      this.socket.on('assignment:new', assignment => {
        this.courseAssignments = [...this.courseAssignments, assignment as Assignment];
        void this.loadDashboard();
      });
      this.socket.on('assignment:updated', assignment => {
        const updated = assignment as Assignment;
        this.courseAssignments = this.courseAssignments.map(item => item._id === updated._id ? updated : item);
        if (this.editingAssignment?._id === updated._id) this.cancelAssignmentEdit();
        void this.loadDashboard();
      });
      this.socket.on('assignment:deleted', (payload: { id: string }) => {
        this.courseAssignments = this.courseAssignments.filter(item => item._id !== payload.id);
        if (this.editingAssignment?._id === payload.id) this.cancelAssignmentEdit();
        void this.loadDashboard();
      });
      this.socket.on('announcement:new', announcement => {
        this.courseAnnouncements = [announcement, ...this.courseAnnouncements];
        void this.loadDashboard();
      });
      this.socket.on('announcement:updated', announcement => {
        this.courseAnnouncements = this.courseAnnouncements.map(item =>
          item._id === announcement._id ? announcement : item,
        );
      });
      this.socket.on('announcement:deleted', (payload: { id: string }) => {
        this.courseAnnouncements = this.courseAnnouncements.filter(item => item._id !== payload.id);
      });
      this.courseAssignments = assignments;
      this.courseAnnouncements = announcements;
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not load course details.');
    }
  }

  courseAssignments: Assignment[] = [];
  courseAnnouncements: Announcement[] = [];
  editingAssignment: Assignment | null = null;
  editAssignmentForm: { title?: string; instructions?: string; dueAt?: string } = {};

  async publishAssignment(): Promise<void> {
    if (!this.selected) return;
    const title = this.assignmentForm.title?.trim();
    const instructions = this.assignmentForm.instructions?.trim() || '';
    if (!title) {
      this.assignmentFormError = 'Enter an assignment title before publishing.';
      return;
    }
    if (title.length > 160) {
      this.assignmentFormError = 'Assignment title must be 160 characters or fewer.';
      return;
    }
    if (instructions.length > 10000) {
      this.assignmentFormError = 'Assignment instructions must be 10,000 characters or fewer.';
      return;
    }
    if (this.assignmentForm.dueAt && Number.isNaN(new Date(this.assignmentForm.dueAt).getTime())) {
      this.assignmentFormError = 'Enter a valid assignment due date.';
      return;
    }
    this.assignmentFormError = '';
    try {
      await this.api.post(`/courses/${this.selected._id}/assignments`, {
        title,
        instructions,
        ...(this.assignmentForm.dueAt ? { dueAt: this.assignmentForm.dueAt } : {}),
      });
      this.assignmentForm = {};
      this.assignmentFormError = '';
      await this.loadDashboard();
      await this.selectCourse(this.selected);
      this.notify('Assignment published.');
    } catch (error) {
      this.assignmentFormError = this.errorMessage(error, 'Could not publish assignment.');
    }
  }

  openAssignmentEdit(assignment: Assignment): void {
    this.editingAssignment = assignment;
    this.editAssignmentForm = {
      title: assignment.title,
      instructions: assignment.instructions || '',
      dueAt: assignment.dueAt ? new Date(assignment.dueAt).toISOString().slice(0, 10) : '',
    };
    this.assignmentFormError = '';
  }

  cancelAssignmentEdit(): void {
    this.editingAssignment = null;
    this.editAssignmentForm = {};
  }

  async saveAssignmentEdit(): Promise<void> {
    if (!this.editingAssignment) return;
    const title = this.editAssignmentForm.title?.trim();
    const instructions = this.editAssignmentForm.instructions?.trim() || '';
    if (!title) {
      this.assignmentFormError = 'Enter an assignment title before saving.';
      return;
    }
    if (title.length > 160) {
      this.assignmentFormError = 'Assignment title must be 160 characters or fewer.';
      return;
    }
    if (instructions.length > 10000) {
      this.assignmentFormError = 'Assignment instructions must be 10,000 characters or fewer.';
      return;
    }
    if (this.editAssignmentForm.dueAt && Number.isNaN(new Date(this.editAssignmentForm.dueAt).getTime())) {
      this.assignmentFormError = 'Enter a valid assignment due date.';
      return;
    }
    try {
      await this.api.patch(`/assignments/${this.editingAssignment._id}`, {
        title,
        instructions,
        dueAt: this.editAssignmentForm.dueAt || null,
      });
      this.cancelAssignmentEdit();
      await this.loadDashboard();
      if (this.selected) await this.selectCourse(this.selected);
      this.notify('Assignment updated.');
    } catch (error) {
      this.assignmentFormError = this.errorMessage(error, 'Could not update this assignment.');
    }
  }

  async deleteAssignment(assignment: Assignment): Promise<void> {
    if (!confirm(`Delete "${assignment.title}"? This also permanently deletes all submissions for it.`)) return;
    try {
      await this.api.delete(`/assignments/${assignment._id}`);
      this.cancelAssignmentEdit();
      await this.loadDashboard();
      if (this.selected) await this.selectCourse(this.selected);
      this.notify('Assignment deleted.');
    } catch (error) {
      this.assignmentFormError = this.errorMessage(error, 'Could not delete this assignment.');
    }
  }

  openAssignmentDetails(assignment: Assignment): void {
    this.assignmentDetails = assignment;
  }

  closeAssignmentDetails(): void {
    this.assignmentDetails = null;
  }

  openSubmission(assignment: Assignment): void {
    this.assignmentDetails = null;
    this.submissionAssignment = assignment;
    this.submissionForm = {};
    this.submissionError = '';
    this.showSubmissionForm = true;
  }

  async submitAssignment(): Promise<void> {
    if (!this.submissionAssignment) return;
    if (!this.submissionForm.text?.trim() && !this.submissionForm.file) {
      this.submissionError = 'Write your work or attach a file before submitting the assignment.';
      return;
    }
    this.submissionError = '';
    try {
      await this.api.post(`/assignments/${this.submissionAssignment._id}/submissions`, { text: this.submissionForm.text, file: this.submissionForm.file });
      this.showSubmissionForm = false;
      this.submissionAssignment = null;
      this.submissionError = '';
      await this.loadDashboard();
      this.notify('Your submission was saved.');
    } catch (error) {
      this.submissionError = this.errorMessage(error, 'Could not submit your work.');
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
        ? 'Submitted · awaiting lecturer grading'
        : `Grade: ${submission.grade}/100 · ${submission.feedback || 'No feedback provided'}`);
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not load your result.');
    }
  }

  async viewAssignmentResult(assignment: Assignment): Promise<void> {
    this.closeAssignmentDetails();
    await this.viewGrade(assignment);
  }

  async publishAnnouncement(): Promise<void> {
    if (!this.selected) return;
    const title=this.announcementForm.title?.trim();
    const body=this.announcementForm.body?.trim() || '';
    if(!title){this.error='Announcement title is required.';return;}
    if(title.length>160){this.error='Announcement title must be 160 characters or fewer.';return;}
    if(body.length>10000){this.error='Announcement text must be 10,000 characters or fewer.';return;}
    try {
      await this.api.post(`/courses/${this.selected._id}/announcements`, {title,body});
      this.announcementForm = {};
      await this.loadDashboard();
      await this.selectCourse(this.selected);
      this.notify('Announcement posted.');
    } catch (error) {
      this.error = this.errorMessage(error, 'Could not post this announcement.');
    }
  }

  openAnnouncementEdit(announcement: Announcement): void {
    this.editingAnnouncement = announcement;
    this.editAnnouncementForm = { title: announcement.title, body: announcement.body || '' };
  }

  cancelAnnouncementEdit(): void {
    this.editingAnnouncement = null;
    this.editAnnouncementForm = {};
  }

  async saveAnnouncementEdit(): Promise<void> {
    if(!this.editingAnnouncement)return;
    const title=this.editAnnouncementForm.title?.trim();
    const body=this.editAnnouncementForm.body?.trim() || '';
    if(!title||title.length>160){this.error='Announcement title is required and must be 160 characters or fewer.';return;}
    if(body.length>10000){this.error='Announcement text must be 10,000 characters or fewer.';return;}
    try{
      await this.api.patch(`/announcements/${this.editingAnnouncement._id}`,{title,body});
      this.cancelAnnouncementEdit();
      await this.loadDashboard();
      if(this.selected)await this.selectCourse(this.selected);
      this.notify('Announcement updated.');
    }catch(error){this.error=this.errorMessage(error,'Could not update this announcement.');}
  }

  async deleteAnnouncement(announcement: Announcement): Promise<void> {
    if(!confirm(`Delete announcement "${announcement.title}"?`))return;
    try{
      await this.api.delete(`/announcements/${announcement._id}`);
      this.cancelAnnouncementEdit();
      await this.loadDashboard();
      if(this.selected)await this.selectCourse(this.selected);
      this.notify('Announcement deleted.');
    }catch(error){this.error=this.errorMessage(error,'Could not delete this announcement.');}
  }

  canManageAnnouncement(announcement: Announcement): boolean {
    if(!this.user)return false;
    if(this.user.role==='admin')return true;
    if(this.user.role==='lecturer'){
      const authorId=announcement.author?._id||announcement.author?.id;
      return authorId===this.user._id||authorId===this.user.id;
    }
    return false;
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
      this.error = this.errorMessage(error, 'Could not load lecturer accounts.');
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
    this.notificationSocket.on('connect_error', () => {
      this.error = 'Live notifications are unavailable. Please refresh to reconnect.';
    });
    this.notificationSocket.on('campus-alert:new', (alert: CampusAlert) => this.receiveCampusAlert(alert));
    this.notificationSocket.on('campus-alert:updated', (alert: CampusAlert) => this.receiveCampusAlert(alert));
    this.notificationSocket.on('activity:new', (activity: ActivityLog) => this.receiveActivity(activity));
  }

  private joinNotificationRooms(): void {
    for (const course of this.courses) this.notificationSocket?.emit('course:join', { courseId: course._id, classId: course.classAssignment?.classId });
  }

  async publishCampusAlert(): Promise<void> {
    try {
      await this.api.post('/continuity/alerts', this.campusAlertForm);
      this.campusAlertForm = { alertType: 'class_switch', sourceProvider: 'none', classIds: [] };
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

  async createExampleTimetable(): Promise<void> {
    if (this.user?.role !== 'admin') return;
    this.exampleTimetableBusy = true;
    this.error = '';
    const examples = [
      { code: 'DIT440964', dayOfWeek: 0, period: 'Period 1', startTime: '09:00', endTime: '10:30', room: 'Lab 1' },
      { code: 'DIT710509', dayOfWeek: 1, period: 'Period 2', startTime: '10:45', endTime: '12:15', room: 'Room 101' },
      { code: 'DIT579431', dayOfWeek: 2, period: 'Period 3', startTime: '13:00', endTime: '14:30', room: 'Lab 2' },
      { code: 'DIT876366', dayOfWeek: 3, period: 'Period 4', startTime: '09:30', endTime: '11:00', room: 'Computer Lab' },
      { code: 'DIT927084', dayOfWeek: 4, period: 'Period 5', startTime: '11:15', endTime: '12:45', room: 'Network Lab' },
      { code: 'DIT637588', dayOfWeek: 5, period: 'Period 6', startTime: '09:00', endTime: '10:30', room: 'Room 102' },
    ];
    let created = 0;
    const failures: string[] = [];
    try {
      const existingKeys = new Set(this.timetable.map(entry =>
        `${entry.course.code}|${entry.dayOfWeek}|${entry.startTime}|${entry.endTime}`,
      ));
      for (const example of examples) {
        const course = this.adminCourses.find(item => item.code === example.code);
        const lecturer = course?.lecturers?.[0];
        const lecturerId = lecturer?._id;
        if (!course || !lecturerId) {
          failures.push(`${example.code}: assigned lecturer not found.`);
          continue;
        }
        const key = `${example.code}|${example.dayOfWeek}|${example.startTime}|${example.endTime}`;
        if (existingKeys.has(key)) continue;
        try {
          await this.api.post('/timetable', {
            course: course._id,
            lecturer: lecturerId,
            dayOfWeek: example.dayOfWeek,
            period: example.period,
            startTime: example.startTime,
            endTime: example.endTime,
            room: example.room,
          });
          existingKeys.add(key);
          created += 1;
        } catch (error) {
          failures.push(`${example.code}: ${this.errorMessage(error, 'Could not create timetable entry.')}`);
        }
      }
      await this.loadTimetable();
      if (failures.length) this.error = failures.join(' ');
      this.notify(created ? `Created ${created} example timetable entries.` : 'The example timetable already exists.');
    } finally {
      this.exampleTimetableBusy = false;
    }
  }

  async saveTimetableEntry(): Promise<void> {
    if (!this.timetableForm.course || !this.timetableForm.lecturer) {
      this.error = 'Select a course and its assigned lecturer/class.';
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
    if (!text) { this.error = 'Enter a chat message before sending.'; return; }
    if (!this.selected) return;
    this.socket?.emit('chat:send', { courseId: this.selected._id, text }, (result: { error?: string }) => {
      if (result?.error) { this.error = result.error; return; }
      this.chatText = '';
    });
  }

  async publishChatTopic(): Promise<void> {
    if(!this.selected)return;
    const text=this.chatTopicText.trim();
    if(!text){this.error='Chat topic text is required.';return;}
    try{
      await this.api.post(`/courses/${this.selected._id}/messages/topic`,{text});
      this.chatTopicText='';
      this.notify('Chat topic posted.');
    }catch(error){this.error=this.errorMessage(error,'Could not post chat topic.');}
  }

  chatMessageId(message: ChatMessage): string {
    return message._id||message.id||'';
  }

  senderId(message: ChatMessage): string {
    return message.sender?._id||message.sender?.id||'';
  }

  canManageChatMessage(message: ChatMessage): boolean {
    if(!this.user)return false;
    if(this.user.role==='admin')return true;
    if(message.isTopic&&this.user.role==='lecturer')return true;
    if(this.senderId(message)!==(this.user._id||this.user.id))return false;
    const created=message.createdAt?new Date(message.createdAt).getTime():0;
    return created>0&&Date.now()-created<24*60*60*1000;
  }

  openChatEdit(message: ChatMessage): void {
    if(!this.canManageChatMessage(message))return;
    this.editingChatMessage=message;
    this.editChatText=message.text;
  }

  cancelChatEdit(): void {
    this.editingChatMessage=null;
    this.editChatText='';
  }

  async saveChatEdit(): Promise<void> {
    if(!this.editingChatMessage)return;
    const isTopic=this.editingChatMessage.isTopic;
    const text=this.editChatText.trim();
    if(!text||text.length>2000){this.error='Chat text must be 1–2000 characters.';return;}
    try{
      await this.api.patch(`/messages/${this.chatMessageId(this.editingChatMessage)}`,{text});
      this.cancelChatEdit();
      this.notify(isTopic?'Chat topic updated.':'Chat message updated.');
    }catch(error){this.error=this.errorMessage(error,'Could not update this chat message.');}
  }

  async deleteChatMessage(message: ChatMessage): Promise<void> {
    if(!this.canManageChatMessage(message))return;
    if(!confirm(message.isTopic?'Delete this chat topic?':'Delete this chat message?'))return;
    try{
      await this.api.delete(`/messages/${this.chatMessageId(message)}`);
      if(this.editingChatMessage&&(this.chatMessageId(this.editingChatMessage)===this.chatMessageId(message)))this.cancelChatEdit();
      this.notify(message.isTopic?'Chat topic deleted.':'Chat message deleted.');
    }catch(error){this.error=this.errorMessage(error,'Could not delete this chat message.');}
  }

  openChat(): void {
    this.setPage('courses');
    const course = this.courses.find(item => this.user?.role !== 'student' || item.isEnrolled);
    if (course) void this.selectCourse(course);
  }
}

bootstrapApplication(App, { providers: [provideHttpClient()] }).catch(error => {
  console.error('ILMARA failed to start:', error);
  const root = document.querySelector('ilmara-app');
  if (root) {
    root.innerHTML = '<main style="max-width:560px;margin:15vh auto;padding:32px;font:16px Arial,sans-serif;color:#26304a"><h1>ILMARA could not start</h1><p>Refresh the page. If the problem continues, share the browser console error with your administrator.</p></main>';
  }
});
