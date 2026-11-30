const fs = require('node:fs');
const path = require('node:path');

const template = fs.readFileSync(path.join(__dirname, 'app.component.html'), 'utf8');
const source = fs.readFileSync(path.join(__dirname, 'main.ts'), 'utf8');

describe('authentication UI', () => {
  test('does not include the AI assistant UI or API call', () => {
  expect(template).not.toMatch(/Ask ILMARA AI|floating-ai|ai-drawer|Open ILMARA AI/i);
  expect(source).not.toMatch(/openAi|sendAiMessage|\/ai\/chat|GEMINI_API_KEY/i);
  });
  
  test('provides required email and password fields for sign-in only', () => {
    expect(template).toMatch(/<form class="auth-card glass-card" \(ngSubmit\)="authenticate\(\)">/);
    expect(template).toMatch(/<input name="email" type="email"[^>]*required>/);
    expect(template).toMatch(/<input name="password" type="password"[^>]*required>/);
    expect(template).not.toMatch(/Create student account/);
    expect(template).not.toMatch(/toggleRegistration/);
  });

  test('states that accounts are administrator-managed', () => {
    expect(template).toMatch(/Accounts are created and managed by ILMARA administrators/);
    expect(template).toMatch(/t\('universityAccountsSubtitle'\)/);
  });

  test('shows the full ILMARA name and slogan', () => {
    expect(template).toContain('Innovative Learning Management and Academic Resource Access');
    expect(template).toContain('Empowering Your University Learning Journey.');
  });

  test('uses lecturer terminology in role controls', () => {
    expect(template).toMatch(/<option value="lecturer">Lecturer<\/option>/);
    expect(template).not.toMatch(/<option value="lecturer">Teacher<\/option>/);
  });

  test('provides the standard course creation form and required course-code format', () => {
    expect(template).not.toMatch(/Create six diploma courses/);
    expect(template).not.toMatch(/openBulkCourseForm\(\)/);
    expect(template).not.toMatch(/Create six sample courses/);
    expect(template).toMatch(/\[attr\.pattern\]="[^"]*courseCodePattern/);
  });

  test('provides assignment creation validation and student assignment details', () => {
    expect(template).toMatch(/assignment-create-form/);
    expect(template).toMatch(/assignmentFormError/);
    expect(template).toMatch(/maxlength="160"/);
    expect(template).toMatch(/openAssignmentDetails\(assignment\)/);
    expect(template).toMatch(/ASSIGNMENT DETAILS/);
    expect(template).toMatch(/assignmentDetails\.instructions/);
    expect(template).toMatch(/submissionError/);
    expect(source).toMatch(/Write your work or attach a file before submitting the assignment/);
  });

  test('provides assignment edit and delete controls', () => {
    expect(template).toMatch(/openAssignmentEdit\(assignment\)/);
    expect(template).toMatch(/saveAssignmentEdit\(\)/);
    expect(template).toMatch(/deleteAssignment\(assignment\)/);
    expect(template).toMatch(/EDIT ASSIGNMENT/);
  });

  test('does not allow student enrolment and provides administrator roster and timetable controls', () => {
    expect(template).not.toMatch(/\(click\)="enrol\(course\)"/);
    expect(template).toMatch(/openRoster\(course\)/);
    expect(template).toMatch(/Save student roster/);
    expect(template).toMatch(/createExampleTimetable\(\)/);
  });

  test('provides announcement and chat topic edit and delete controls', () => {
    expect(template).toMatch(/openAnnouncementEdit\(announcement\)/);
    expect(template).toMatch(/deleteAnnouncement\(announcement\)/);
    expect(template).toMatch(/publishChatTopic\(\)/);
    expect(template).toMatch(/openChatEdit\(chatMessage\)/);
    expect(template).toMatch(/deleteChatMessage\(chatMessage\)/);
  });

  test('keeps university email and strong password rules in administrator account creation', () => {
    expect(template).toMatch(/newUserEmail/);
    expect(template).toMatch(/newUserPassword/);
    expect(template).toMatch(/universityEmailPattern/);
    expect(template).toMatch(/passwordPattern/);
  });

  test('provides compact profile and administrator-managed account controls', () => {
    expect(template).toMatch(/class="side-navigation" aria-label="Main navigation"/);
    expect(template).toMatch(/class="profile-popover glass-card" \*ngIf="profileOpen"/);
    expect(template).toMatch(/class="profile-sign-out" \(click\)="logout\(\)">/);
    expect(template).toMatch(/openPasswordReset\(account\)/);
    expect(template).toMatch(/resetUserPassword\(\)/);
    expect(template).toMatch(/openAccountEdit\(account\)/);
    expect(template).toMatch(/generateTemporaryPassword\(\)/);
  });

  test('shows live notifications and an activity log for course updates', () => {
    expect(template).toMatch(/class="icon-button notification-trigger" \(click\)="toggleNotifications\(\)"/);
    expect(template).toMatch(/class="notification-popover glass-card" \*ngIf="notificationsOpen"/);
    expect(template).toMatch(/class="content-panel glass-card activity-panel"/);
    expect(template).toMatch(/Assessments, announcements, campus updates/);
    expect(template).toMatch(/\(click\)="loadActivity\(\)">Refresh/);
    expect(source).toMatch(/this\.notificationSocket\.on\('activity:new'/);
    expect(source).toMatch(/'assignment\.published' \| 'announcement\.published'/);
    expect(template).toMatch(/class="live-indicator"/);
  });

  test('provides targeted class-switch live notice controls and preview', () => {
    expect(template).toMatch(/name="alertType"/);
    expect(template).toMatch(/name="alertClasses" multiple/);
    expect(template).toMatch(/class="live-notice-preview"/);
    expect(template).toMatch(/Socket\.IO/);
    expect(source).toMatch(/classIds/);
    expect(source).toMatch(/classAssignment\?\.classId/);
  });

  test('provides language, low-bandwidth, and text-resource controls', () => {
    expect(template).toMatch(/name="language"/);
    expect(template).toMatch(/Bahasa Melayu/);
    expect(template).toMatch(/t\('universityAccounts'\)/);
    expect(template).toMatch(/t\('manageData'\)/);
    expect(template).toMatch(/t\('setPassword'\)/);
    expect(template).toMatch(/t\('searchPlaceholder'\)/);
    expect(template).toMatch(/toggleLowBandwidth\(\)/);
    expect(template).toMatch(/class="text-resources-section"/);
    expect(template).toMatch(/textResourceContent/);
  });

  test('provides lecturer resource upload and student file submission controls', () => {
    expect(template).toMatch(/courseResourceFile/);
    expect(template).toMatch(/selectResourceFile\(\$event\)/);
    expect(template).toMatch(/submissionFile/);
    expect(template).toMatch(/selectSubmissionFile\(\$event\)/);
    expect(source).toMatch(/750 \* 1024/);
    expect(source).toMatch(/uploadCourseResource/);
  });

  test('provides administrator and lecturer resource deletion controls', () => {
    expect(template).toMatch(/deleteCourseResource\(course, resource\)/);
    expect(source).toMatch(/deleteCourseResource/);
    expect(source).toMatch(/resources\/\$\{resourceId\}/);
  });
});
