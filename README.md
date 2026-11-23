# ILMARA University Learning Platform

An Angular + Express + MongoDB learning platform based on the MAL3020 project proposal. The included HTML reference is a visual concept; this project implements its core academic workflows as a full-stack application.

## Run with Docker

Install Docker Desktop and make sure your local MongoDB server is running on port `27017`, then from this directory run:

```sh
docker compose up --build
```

Open <http://localhost:8080> (also available at <http://localhost:4200>). The API is available at `/api`, with OpenAPI JSON at `/api/openapi.json`. The API connects to the local `ilmara` MongoDB database on port `27017`; Docker Compose does not start a second MongoDB server.

Connect MongoDB Compass to the same database using `mongodb://localhost:27017/ilmara`.

## Run locally

Requires Node.js 22+ and MongoDB 7+.

```sh
npm install
Copy-Item .env.example .env # PowerShell; or cp .env.example .env
npm start
```

`npm start` launches both the API and Angular frontend. Open <http://localhost:4300> to see the sign-in and account creation screens; MongoDB must be running locally. For separate terminals, use `npm run dev` for the API and `npm run client` for the frontend. Set a unique `JWT_SECRET` in `.env` before using accounts beyond local development.

## AI assistant

The authenticated learning assistant uses the Google Gemini API from the server. Add a Gemini API key to `.env` as `GEMINI_API_KEY=...` (or to the environment used by Docker Compose) and restart the API. `GEMINI_MODEL` optionally selects the model and defaults to `gemini-2.5-flash`. Without a key, the assistant reports that it is not configured; it does not return simulated responses. Prompts are sent to Google when the assistant is used. API keys are never sent to the browser. The server supplies only course titles and codes visible to the signed-in user and does not send grades or submissions.

## Accounts and roles

Public registration creates student accounts only and requires an `@ilmara.edu.my` email address. Passwords must be at least 8 characters and contain an uppercase letter, a lowercase letter, a number, and a symbol. Sign-in uses email and password; the account's assigned role is loaded after authentication and is not exposed as a sign-in choice. Teacher and admin accounts are provisioned privately by an administrator. Promote the first account in MongoDB after registering:

```javascript
db.users.updateOne({ email: "admin@ilmara.edu.my" }, { $set: { role: "admin" } })
```

An administrator can then add student, teacher, and administrator accounts, change account names and email addresses, change user roles, and set or reset account passwords in the Users page. The administrator console can generate a strong temporary password and display it once for secure sharing. Users can open the compact top-right profile menu to see their name, role, and university email; sign-out is at the bottom of that menu. Password changes are administrator-managed. Administrators manage course records and assign teachers to named class groups; teachers manage activities for their assigned courses. Students can enrol in courses, submit work, see announcements, and use the live course chat.

## Implemented features

- Student registration, login, bcrypt password hashes, JWT authentication and backend role checks.
- University email domain validation and strong password validation for registration and administrator-managed account passwords.
- Role-aware side navigation, account profile information, and administrator-only user password resets.
- Administrator-only course creation, editing, deletion, and teacher/class assignment; student enrolment.
- Admins can assign multiple teachers to a course; students are automatically and evenly assigned to the least-full teacher class when they enrol. Existing course rosters are balanced on next access, and each teacher's grading list is limited to their assigned students.
- Assignment publishing, student submissions, lecturer grading and feedback API.
- Course announcements and course access restrictions.
- Persistent Socket.IO course chat and live assignment/announcement events for connected course members.
- Administrator user creation, listing, and role management; passwords are stored as bcrypt hashes.
- Administrator console for course and class CRUD, teacher-to-class assignment, class naming, and user role management.
- Weekly timetable calendar with per-entry periods, start/end times, rooms, and assigned course classes. Students and teachers see only their own class schedules; administrators can create, edit, and delete entries. Overlapping teacher or room bookings are rejected.
- Malaysia Campus Continuity prototype: administrators can publish course-scoped class disruption updates with optional HTTPS links to official information; authorized course members see persisted notices and receive live Socket.IO updates; administrators can resolve or reopen notices.
- Real-time notification bell and role-filtered activity log with persisted audit entries for campus alert publication and status changes.
- Role-specific dashboards backed by permission-filtered course, assignment, submission, and announcement data.
- Reference-inspired responsive dark/light interface with a persistent theme preference and an authenticated AI assistant panel.
- Docker Compose services for Angular/Nginx and Express/Socket.IO, connected to the existing host MongoDB server on port 27017.
- Health endpoint: `/api/health`; OpenAPI document: `/api/openapi.json`.

## API outline

All endpoints except registration and login require `Authorization: Bearer <JWT>`.

| Area | Routes |
| --- | --- |
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` |
| Dashboard | `GET /api/dashboard` returns role-filtered dashboard data |
| AI | `POST /api/ai/chat` sends an authenticated prompt to Gemini (requires `GEMINI_API_KEY`) |
| Timetable | `GET /api/timetable` returns role-filtered weekly entries; admin: `POST/PATCH/DELETE /api/timetable[/:id]` |
| Courses | `GET /api/courses`, admin-only `POST /api/courses` and `GET/PATCH/DELETE /api/courses/:id`, `POST /api/courses/:id/enrol` |
| Assignments | `GET/POST /api/courses/:courseId/assignments`, `POST /api/assignments/:id/submissions`, `GET /api/assignments/:id/submissions` |
| Grading | `PATCH /api/submissions/:id/grade` with `{ "grade": 85, "feedback": "..." }`; student result: `GET /api/assignments/:id/my-submission` |
| Announcements | `GET/POST /api/courses/:courseId/announcements` |
| Chat | `GET /api/courses/:courseId/messages`; Socket.IO events `course:join`, `chat:send`, `chat:new` |
| Campus continuity | `GET /api/continuity/alerts` for role-visible courses; administrator: `POST /api/continuity/alerts`, `PATCH /api/continuity/alerts/:id/status`; Socket.IO events `campus-alert:new`, `campus-alert:updated` |
| Activity | `GET /api/activity` returns up to 100 audit entries for role-visible courses; Socket.IO events `activity:new`, `campus-alert:new`, and `campus-alert:updated` provide live alerts and audit updates to authorized course members |
| Admin | `GET/POST /api/users`, `PATCH /api/users/:id/role`; course edits may include `lecturers` and `classNames` |

## Scope notes

Learning materials currently have a MongoDB course schema for title and URL but no upload pipeline. Submission supports text or a URL; file storage is intentionally not wired. Course chat is live and persisted. Production deployment should set a strong secret, TLS, explicit CORS origin, rate limiting, and managed database credentials.

Campus continuity notices are university-authored course updates. The optional source link supports reference to official Malaysian information such as the Department of Irrigation and Drainage's [Public InfoBanjir portal](https://publicinfobanjir.water.gov.my/main/?lang=en); the prototype does not ingest or verify government alerts and does not declare campus closures automatically.
