<<<<<<< HEAD
# Innovative Learning Management and Academic Resource Access (ILMARA)

**Empowering Your University Learning Journey.**

An Angular + Express + MongoDB learning platform based on the MAL3020 project proposal. The included HTML reference is a visual concept; this project implements its core academic workflows as a full-stack application.

## Run with Docker

Install Docker Desktop and make sure your local MongoDB server is running on port `27017`, then from this directory run:

```sh
docker compose up --build
```

Open <http://localhost:4300>. The API is available directly at <http://localhost:3000/api> and through the web app's `/api` proxy. The API connects to the local `ilmara` MongoDB database on port `27017`; Docker Compose does not start a second MongoDB server.

Connect MongoDB Compass to the same database using `mongodb://localhost:27017/ilmara`.

## Run locally

Requires Node.js 22+ and MongoDB 7+.

```sh
npm install
Copy-Item .env.example .env # PowerShell; or cp .env.example .env
npm start
```

`npm start` launches the API on port `3000` and Angular on port `4300`. Open <http://localhost:4300>; API requests are proxied to `http://localhost:3000`. MongoDB must be running locally. Set a unique `JWT_SECRET` in `.env` before using accounts beyond local development.


## Accounts and roles

Public registration is disabled. Student, lecturer, and administrator accounts are created only by an administrator and require an `@ilmara.edu.my` email address. Passwords must be at least 8 characters and contain an uppercase letter, a lowercase letter, a number, and a symbol. Sign-in uses email and password; the account's assigned role is loaded after authentication and is not exposed as a sign-in choice.

Promote the first existing account to administrator in MongoDB if no administrator account exists:

```javascript
db.users.updateOne({ email: "admin@ilmara.edu.my" }, { $set: { role: "admin" } })
```

An administrator can then add student, lecturer, and administrator accounts, change account names and email addresses, change user roles, and set or reset account passwords in the Users page. The administrator console can generate a strong temporary password and display it once for secure sharing. Users can open the compact top-right profile menu to see their name, role, and university email; sign-out is at the bottom of that menu. Password changes are administrator-managed. Administrators manage course records and assign lecturers to named class groups; lecturers manage activities for their assigned courses. Students can enrol in courses, submit work, see announcements, and use the live course chat.

## Implemented features

- Student registration, login, bcrypt password hashes, JWT authentication and backend role checks.
- University email domain validation and strong password validation for registration and administrator-managed account passwords.
- Role-aware side navigation, account profile information, and administrator-only user password resets.
- Administrator-only course creation, editing, deletion, and lecturer/class assignment; student enrolment.
- Course codes use three letters followed by six digits. Administrators can create six Diploma in Information Technology sample courses with generated `DIT######` codes and assigned lecturers; course and diploma details are stored in MongoDB.
- Admins can assign multiple lecturers to a course; students are automatically and evenly assigned to the least-full lecturer class when they enrol. Existing course rosters are balanced on next access, and each lecturer's grading list is limited to their assigned students.
- Assignment publishing, student submissions, lecturer grading and feedback API.
- Course announcements and course access restrictions.
- Persistent Socket.IO course chat and live assignment/announcement events for connected course members.
- Administrator user creation, listing, and role management; passwords are stored as bcrypt hashes.
- Administrator console for course and class CRUD, lecturer-to-class assignment, class naming, and user role management.
- Weekly timetable calendar with per-entry periods, start/end times, rooms, and assigned course classes. Students and lecturers see only their own class schedules; administrators can create, edit, and delete entries. Overlapping lecturer or room bookings are rejected.
- Malaysia Campus Continuity feature: administrators publish course-scoped class updates and can clearly attribute optional links to Public InfoBanjir or METMalaysia. The prototype does not fetch, automate, verify, or interpret external alerts and does not declare closures; authorized course members receive persisted notices and live Socket.IO updates.
- Real-time notification bell and role-filtered activity log with persisted entries for assessment publication, announcements, and campus alert publication/status changes.
- English/Bahasa Melayu interface switching and persisted low-bandwidth mode.
- Text-based course resources and assignment instructions for learning without media-heavy materials.
- Role-specific dashboards backed by permission-filtered course, assignment, submission, and announcement data.
- Reference-inspired responsive dark/light interface with a persistent theme preference.
- Docker Compose services for Angular/Nginx and Express/Socket.IO, connected to the existing host MongoDB server on port 27017.


## API outline

All endpoints except registration and login require `Authorization: Bearer <JWT>`.

| Area | Routes |
| --- | --- |
| Auth | `POST /api/auth/login`, `GET /api/auth/me`; public registration is disabled |
| Dashboard | `GET /api/dashboard` returns role-filtered dashboard data |
| Timetable | `GET /api/timetable` returns role-filtered weekly entries; admin: `POST/PATCH/DELETE /api/timetable[/:id]` |
| Courses | `GET /api/courses`, admin-only `POST /api/courses` and `GET/PATCH/DELETE /api/courses/:id`, `POST /api/courses/:id/enrol` |
| Assignments | `GET/POST /api/courses/:courseId/assignments`, `POST /api/assignments/:id/submissions`, `GET /api/assignments/:id/submissions` |
| Grading | `PATCH /api/submissions/:id/grade` with `{ "grade": 85, "feedback": "..." }`; student result: `GET /api/assignments/:id/my-submission` |
| Announcements | `GET/POST /api/courses/:courseId/announcements` |
| Chat | `GET /api/courses/:courseId/messages`; Socket.IO events `course:join`, `chat:send`, `chat:new` |
| Campus continuity | `GET /api/continuity/alerts` for role-visible courses; administrator: `POST /api/continuity/alerts`, `PATCH /api/continuity/alerts/:id/status`; Socket.IO events `campus-alert:new`, `campus-alert:updated` |
| Activity | `GET /api/activity` returns up to 100 entries for role-visible courses; Socket.IO events `activity:new`, `assignment:new`, `announcement:new`, `campus-alert:new`, and `campus-alert:updated` provide live updates to authorized course members |
| Admin | `GET/POST /api/users`, `PATCH /api/users/:id/role`; course edits may include `lecturers` and `classNames` |

## Scope notes

Learning materials currently have a MongoDB course schema for title and URL but no upload pipeline. Submission supports text or a URL; file storage is intentionally not wired. Course chat is live and persisted. Production deployment should set a strong secret, TLS, explicit CORS origin, rate limiting, and managed database credentials.

Campus continuity notices are university-authored course updates. The optional source link supports reference to official Malaysian information such as the Department of Irrigation and Drainage's [Public InfoBanjir portal](https://publicinfobanjir.water.gov.my/main/?lang=en); the prototype does not ingest or verify government alerts and does not declare campus closures automatically.

### Malaysia-focused novelty and evaluation

The Malaysia-focused contribution is a course-scoped continuity workflow that brings clearly attributed flood/weather reference links and authorised university decisions into the same workspace. It is intended for administrators, lecturers, and enrolled students: administrators publish the final class update, lecturers and students receive course-visible notices, and external agency pages remain reference sources rather than the university's decision.

Evaluate the feature against the institution's existing process, such as separate WhatsApp, email, portal, or telephone announcements. Candidate measures are time from an external reference to an in-platform update, percentage of affected students reached, consistency of notices across courses, and administrator workload. The project is a local prototype; usefulness and novelty claims should be validated through intended-user testing and measured outcomes rather than asserted automatically.
=======
# MAL3020-FULL-STACK-DEVELOPMENT-SHALINIE
>>>>>>> 8e7ab5feedf9e5166cd435df5215830ec42c6f06
