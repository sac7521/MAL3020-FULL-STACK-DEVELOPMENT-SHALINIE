# Innovative Learning Management and Academic Resource Access (ILMARA)

ILMARA is a role-based university learning-management platform built with Angular, Express, MongoDB, Mongoose and Socket.IO. It supports students, lecturers and administrators through one responsive learning workspace.

## Main features

- JWT authentication with administrator-managed accounts.
- Student, lecturer and administrator role-based access control.
- University email and strong-password validation.
- Course creation, retrieval, editing, deletion and lecturer/class assignment.
- Student enrolment and lecturer-specific class groups.
- Assignment creation, editing, deletion, student submissions, grading and feedback.
- Course announcements with live Socket.IO updates.
- Text-based learning resources for low-bandwidth access.
- Lecturer and administrator file-resource upload and deletion.
- Student file-based assignment submissions.
- Persistent course chat and role-filtered activity logs.
- Timetable management with overlap validation.
- Targeted class-switching and campus-continuity notices.
- English/Bahasa Melayu interface switching and low-bandwidth mode.
- Responsive Angular interface for desktop and mobile screens.
- Automated Jest, Supertest and Playwright tests.
- ESLint, Angular type-checking, GitHub Actions and Docker Compose validation.

## Architecture

The application is a modular monolith deployed as separate Docker services:

```text
Browser
   |
   v
Nginx web container :4300
   |  /api and Socket.IO proxy
   v
Express API container :4301
   |
   v
MongoDB container :27017
```

The web container serves the Angular production build through Nginx. Nginx forwards API and Socket.IO requests to the API container. The API connects to MongoDB through the internal Docker service name `mongo`. MongoDB is not exposed as a host port in the Compose file.

## Run with Docker Compose

Install Docker Desktop, then run the following commands from the project root:

```powershell
docker compose config --quiet
docker compose up --build -d
docker compose ps
```

Open the application at <http://localhost:4300>.

The API is available directly at <http://localhost:4301>. Health checks are available at:

```text
http://localhost:4301/api/health
http://localhost:4300/api/health
```

Both endpoints should return:

```json
{"status":"ok"}
```

View service logs with:

```powershell
docker compose logs --tail=50 api web mongo
```

Stop the deployment with:

```powershell
docker compose down
```

The MongoDB data is stored in the named `ilmara-mongo-data` volume. The Compose configuration is in [docker-compose.yml](./docker-compose.yml).

## Run locally

Requires Node.js 22 or newer and MongoDB 7 or newer.

```powershell
npm.cmd install
Copy-Item .env.example .env
npm.cmd start
```

`npm start` launches the API on port `3000` and Angular on port `4300`. Open <http://localhost:4300>. Angular proxies API requests to `http://localhost:3000` during local development.

Set a unique `JWT_SECRET` in `.env` before using accounts beyond local development. The environment example is [.env.example](./.env.example).

## Accounts and roles

Public registration is disabled. Accounts are created by an administrator and use an `@ilmara.edu.my` email address. Passwords must contain at least eight characters, including an uppercase letter, lowercase letter, number and symbol.

If an administrator account does not yet exist, promote an existing account in MongoDB:

```javascript
db.users.updateOne(
  { email: "admin@ilmara.edu.my" },
  { $set: { role: "admin" } }
)
```

Administrators manage users, courses, rosters, lecturers, class groups, timetables and continuity alerts. Lecturers manage learning activities for assigned courses. Students access permitted courses, resources, announcements, chat and assignments.

## API outline

All endpoints except login require `Authorization: Bearer <JWT>`.

| Area | Routes |
|---|---|
| Authentication | `POST /api/auth/login`, `GET /api/auth/me` |
| Dashboard | `GET /api/dashboard` |
| Courses | `GET /api/courses`, `POST /api/courses`, `GET/PATCH/DELETE /api/courses/:id` |
| Enrolment | `POST /api/courses/:id/enrol`, `POST /api/courses/:id/students` |
| File resources | `POST /api/courses/:courseId/resources`, `DELETE /api/courses/:courseId/resources/:resourceId` |
| Assignments | `GET/POST /api/courses/:courseId/assignments`, `PATCH/DELETE /api/assignments/:id` |
| Submissions | `POST /api/assignments/:id/submissions`, `GET /api/assignments/:id/submissions` |
| Grading | `PATCH /api/submissions/:id/grade`, `GET /api/assignments/:id/my-submission` |
| Announcements | `GET/POST /api/courses/:courseId/announcements`, `PATCH/DELETE /api/announcements/:id` |
| Chat | `GET /api/courses/:courseId/messages`; Socket.IO `course:join` and `chat:send` |
| Timetable | `GET /api/timetable`; administrator `POST/PATCH/DELETE /api/timetable[/:id]` |
| Continuity | `GET /api/continuity/alerts`; administrator create and status-update routes |
| Activity | `GET /api/activity` and live Socket.IO activity events |
| Administration | `GET/POST /api/users`, `PATCH /api/users/:id/role` |

## Testing

Run the complete local validation set:

```powershell
npm.cmd test
npm.cmd run test:integration
npm.cmd run test:e2e:responsive
npm.cmd run lint
npm.cmd run typecheck:frontend
npm.cmd run build
```

Run individual suites when diagnosing a failure:

```powershell
npm.cmd run test:frontend
npm.cmd run test:backend
npm.cmd run test:integration:backend
npm.cmd run test:integration:frontend
```

The test sources are located in [client/src/auth-ui.test.js](./client/src/auth-ui.test.js), [client/src/frontend.integration.test.js](./client/src/frontend.integration.test.js), [client/e2e/responsive.spec.js](./client/e2e/responsive.spec.js), [server/src/app.test.js](./server/src/app.test.js), and [server/src/health.integration.test.js](./server/src/health.integration.test.js).

The automated test categories are:

- Jest frontend tests for interface and role-control behaviour.
- Jest/Supertest backend tests for routes, validation and authorisation.
- HTTP integration tests for health and protected endpoints.
- Frontend/API integration tests for the running web application and proxy.
- Playwright responsive smoke tests at mobile and desktop widths.
- ESLint and Angular type-checking for static analysis.
- Docker Compose smoke validation for configuration, containers, networking and health endpoints.

## CI/CD

GitHub Actions is configured in [.github/workflows/ci.yml](./.github/workflows/ci.yml). It runs on every push and pull request.

The `verify` job installs Node.js 22, runs `npm ci`, performs linting and type-checking, executes frontend and backend tests, builds Angular, runs integration tests and executes Playwright responsive tests.

The `docker-smoke` job validates the production deployment artifact by checking Compose configuration, building and starting the containers, testing direct and proxied health endpoints, checking the web response, displaying service status and cleaning up the stack.

The current pipeline provides continuous integration and deployment-artifact validation. It does not automatically publish images or deploy to a public production server. A future continuous-delivery stage could publish versioned images, deploy to a secured host, run post-deployment health checks and roll back to the previous image tag if validation fails.

## Documentation

- [Project report](./docs/project-report.md)
- [Testing and deployment guide](./docs/testing-and-deployment.md)
- [CI workflow](./.github/workflows/ci.yml)
- [Docker Compose configuration](./docker-compose.yml)

## Production considerations

Before production deployment, configure a strong secret, TLS, an explicit CORS origin, rate limiting, secure database credentials, persistent backups, monitoring and external object storage for larger files. The current file-resource implementation stores validated data URLs in MongoDB and limits each file to 750 KB, which is suitable for the prototype but not for high-volume production storage.
