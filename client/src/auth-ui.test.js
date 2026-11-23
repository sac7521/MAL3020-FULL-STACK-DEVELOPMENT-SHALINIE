const fs = require('node:fs');
const path = require('node:path');

const template = fs.readFileSync(path.join(__dirname, 'app.component.html'), 'utf8');

describe('authentication UI', () => {
  test('provides required email and password fields for sign-in', () => {
    expect(template).toMatch(/<form class="auth-card glass-card" \(ngSubmit\)="authenticate\(\)">/);
    expect(template).toMatch(/<input name="email" type="email"[^>]*required>/);
    expect(template).toMatch(/<input name="password" type="password"[^>]*minlength="8"[^>]*required>/);
    expect(template).toMatch(/registering \? 'new-password' : 'current-password'/);
  });

  test('provides name entry and student-only messaging during registration', () => {
    expect(template).toMatch(/<label \*ngIf="registering" class="field-label">Full name/);
    expect(template).toMatch(/Create student account/);
    expect(template).toMatch(/Public registration is for students/);
    expect(template).toMatch(/\(click\)="toggleRegistration\(\)"/);
  });

  test('requires a university email and strong password during registration', () => {
    expect(template).toMatch(/registering \? universityEmailPattern : null/);
    expect(template).toMatch(/registering \? passwordPattern : null/);
    expect(template).toMatch(/Use your @ilmara\.edu\.my address/);
    expect(template).toMatch(/uppercase letter, a lowercase letter, a number, and a symbol/);
  });

  test('provides compact profile and administrator-managed account controls', () => {
    expect(template).toMatch(/class="side-navigation" aria-label="Main navigation"/);
    expect(template).toMatch(/class="profile-popover glass-card" \*ngIf="profileOpen"/);
    expect(template).toMatch(/class="profile-sign-out" \(click\)="logout\(\)">Sign out/);
    expect(template).toMatch(/openPasswordReset\(account\)/);
    expect(template).toMatch(/resetUserPassword\(\)/);
    expect(template).toMatch(/openAccountEdit\(account\)/);
    expect(template).toMatch(/generateTemporaryPassword\(\)/);
  });

  test('shows live notifications and a published-alert activity log', () => {
    expect(template).toMatch(/class="icon-button notification-trigger" \(click\)="toggleNotifications\(\)"/);
    expect(template).toMatch(/class="notification-popover glass-card" \*ngIf="notificationsOpen"/);
    expect(template).toMatch(/class="content-panel glass-card activity-panel"/);
    expect(template).toMatch(/Published alerts and administrator actions/);
    expect(template).toMatch(/class="live-indicator"/);
  });
});
