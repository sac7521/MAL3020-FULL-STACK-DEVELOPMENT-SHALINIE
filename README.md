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

## Installation prerequisites

Choose either the Docker setup or the local-development setup. Do not start both MongoDB setups on the same port unless you intentionally use different ports.

Required software:

1. Git, to clone and update the repository.
2. Node.js 22.12 or newer, which is required by [package.json](./package.json).
3. Docker Desktop with Docker Compose, for the recommended full-stack setup.
4. MongoDB 7 or newer only when running the application without Docker.
5. A modern browser such as Chrome, Edge or Firefox.

Confirm the tools in PowerShell:

```powershell
git --version
node --version
npm.cmd --version
docker --version
docker compose version
```

## Step-by-step local installation

Use this option when you want Angular and the Express API to run as normal Node.js processes while MongoDB runs locally.

### 1. Clone and enter the project

```powershell
git clone https://github.com/sac7521/MAL3020-FULL-STACK-DEVELOPMENT-SHALINIE.git
Set-Location MAL3020-FULL-STACK-DEVELOPMENT-SHALINIE
```

If the repository is already open, use:

```powershell
Set-Location D:\ilmara
```

### 2. Install MongoDB locally

Install MongoDB Community Server 7 or newer and make sure the MongoDB service is running on port `27017`. MongoDB Compass is optional but useful for inspecting the database. If MongoDB authentication is enabled, you must provide a MongoDB username and password; the commands without credentials will produce `MongoServerError[Unauthorized]`.

For a MongoDB installation without authentication, verify the server with:

```powershell
mongosh "mongodb://localhost:27017/ilmara"
```

For an authenticated MongoDB installation, use this command and enter the password when prompted:

```powershell
mongosh --host localhost --port 27017 --username "<mongo-admin-user>" --authenticationDatabase admin --password
```

After connecting to an authenticated server, select the application database:

```javascript
use ilmara
```

In the Mongo shell, test the connection:

```javascript
db.adminCommand({ ping: 1 })
```

The result should contain `ok: 1`. Exit with `exit`.

### 3. Install Node dependencies

```powershell
npm.cmd ci
```

Use `npm.cmd install` only when the lockfile must be regenerated. `npm.cmd ci` is preferred for a reproducible installation.

### 4. Create the local environment file

```powershell
Copy-Item .env.example .env
```

The local `.env` should contain:

```dotenv
PORT=3000
MONGO_URI=mongodb://localhost:27017/ilmara
JWT_SECRET=replace-with-a-long-random-development-secret
CLIENT_ORIGIN=http://localhost:4300
```

The Angular development proxy sends `/api` and Socket.IO requests to port `3000`, so do not change the local API port to `4301` unless you also update [proxy.conf.json](./proxy.conf.json).

If authentication is enabled, replace `MONGO_URI` with a credential-bearing URI:

```dotenv
MONGO_URI=mongodb://<mongo-user>:<url-encoded-password>@localhost:27017/ilmara?authSource=admin
```

URL-encode special password characters such as `@`, `:`, `/`, `?` and `#`. Do not commit the real password or `.env` file.

### 5. Seed the existing demonstration database

The repository includes `ilmara-database-backup-2026-12-03.zip`, containing the existing demonstration users, courses, assignments, announcements, messages and submissions. Seed it after configuring `MONGO_URI` in `.env`:

```powershell
npm.cmd run seed
```

The seed command adds only documents whose `_id` is not already present, so existing records that users have edited are preserved. It can be run repeatedly. If the ZIP is stored somewhere else, pass its path:

```powershell
node scripts/seed-database.js "C:\path\to\ilmara-database-backup-2026-12-03.zip"
```

To reset the listed collections to the archived demonstration data, use the explicit replacement option. This deletes current documents in those collections first:

```powershell
npm.cmd run seed -- --replace
```

For Docker, start MongoDB and the API first, copy the archive and script into the API container, then run the seed against the container's internal MongoDB URI:

```powershell
docker compose up -d mongo api
docker compose cp .\ilmara-database-backup-2026-12-03.zip api:/tmp/ilmara-database-backup.zip
docker compose cp .\scripts\seed-database.js api:/tmp/seed-database.js
docker compose exec api node /tmp/seed-database.js /tmp/ilmara-database-backup.zip
```

### 6. Start the application

```powershell
npm.cmd start
```

This starts the Express API on port `3000` and Angular on port `4300`. Open <http://localhost:4300>.

The API health endpoint is <http://localhost:3000/api/health>. Through the Angular proxy, use <http://localhost:4300/api/health>.

### 7. Stop the local application

Press `Ctrl+C` in the terminal running `npm.cmd start`. MongoDB can remain running as a Windows service for the next development session.

## Step-by-step Docker installation

Docker Compose is the recommended way to run the complete project because it starts MongoDB, the API and Nginx in separate containers. A local MongoDB installation is not required for this option.

### 1. Start Docker Desktop

Open Docker Desktop and wait until the Docker engine reports that it is running.

### 2. Validate the Compose file

From the project root:

```powershell
docker compose config --quiet
```

No error output means the Compose configuration is valid.

### 3. Build and start all services

```powershell
docker compose up --build -d
```

The services are:

| Service | Purpose | Container port | Host access |
|---|---|---:|---:|
| `mongo` | MongoDB persistence | 27017 | Internal Docker network only |
| `api` | Express, JWT and Socket.IO server | 4301 | `localhost:4301` |
| `web` | Angular production files and Nginx proxy | 80 | `localhost:4300` |

The API waits for MongoDB's health check before starting. The `ilmara-mongo-data` named volume keeps MongoDB data when containers are restarted.

### 4. Confirm container status

```powershell
docker compose ps
```

The `mongo` service should show `healthy`, and the `api` and `web` services should be running.

### 5. Verify the deployment

```powershell
(Invoke-WebRequest -UseBasicParsing http://localhost:4301/api/health).Content
(Invoke-WebRequest -UseBasicParsing http://localhost:4300/api/health).Content
(Invoke-WebRequest -UseBasicParsing http://localhost:4300/).StatusCode
```

Expected output is `{"status":"ok"}` for both health requests and status code `200` for the web request. Open <http://localhost:4300> in a browser.

### 6. Inspect logs

```powershell
docker compose logs --tail=50 mongo api web
```

Follow logs while troubleshooting:

```powershell
docker compose logs -f api web
```

Press `Ctrl+C` to stop following logs.

### 7. Stop or reset Docker

Stop containers but keep the database volume:

```powershell
docker compose down
```

To remove the containers and the MongoDB data volume as well, use the following only when the data is disposable:

```powershell
docker compose down -v
```

The Docker configuration is in [docker-compose.yml](./docker-compose.yml), the API image is built by [server/Dockerfile](./server/Dockerfile), and the Angular/Nginx image is built by [Dockerfile](./Dockerfile).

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

### Restore the downloaded database backup

The committed [ilmara-database-backup-2026-12-03.zip](./ilmara-database-backup-2026-12-03.zip) is a logical JSON backup. To use it on another computer:

1. Download the ZIP from GitHub and place it in the project root.
2. Extract it:

```powershell
Expand-Archive `
  -Path .\ilmara-database-backup-2026-12-03.zip `
  -DestinationPath .\database-backup-2026-12-03
```

3. Install dependencies if this is a new checkout:

```powershell
npm.cmd ci
```

4. For a local MongoDB restore, set the connection in `.env`. For an unauthenticated local server:

```dotenv
MONGO_URI=mongodb://localhost:27017/ilmara
```

For an authenticated server, use:

```dotenv
MONGO_URI=mongodb://<mongo-user>:<url-encoded-password>@localhost:27017/ilmara?authSource=admin
```

Make sure local MongoDB is running:

```powershell
Start-Service MongoDB
```

5. Restore the backup into the selected `ilmara` database:

```powershell
node scripts/restore-database-backup.js .\database-backup-2026-12-03 --replace
```

The `--replace` option clears the collections listed in `manifest.json` before inserting the backup documents. Do not use it against a database containing data that must be kept.

For a Docker MongoDB restore, the `mongo` service is private to the Compose network, so do not use `mongodb://localhost:27017/ilmara` from the host. Start the API and database containers, copy the extracted backup and restore utility into the API container, then run the utility using the API container's `MONGO_URI`:

```powershell
docker compose up -d mongo api
docker compose cp .\database-backup-2026-12-03 api:/tmp/database-backup-2026-12-03
docker compose cp .\scripts\restore-database-backup.js api:/tmp/restore-database-backup.js
docker compose exec api node /tmp/restore-database-backup.js /tmp/database-backup-2026-12-03 --replace
```

The API container connects to MongoDB as `mongodb://mongo:27017/ilmara` through the internal Compose network.

6. Verify the restored data:

```powershell
mongosh --host localhost --port 27017 --username "<mongo-admin-user>" --authenticationDatabase admin --password
```

```javascript
use ilmara
show collections
db.users.find({}, { _id: 0, name: 1, email: 1, role: 1 })
db.courses.countDocuments()
exit
```

7. Start ILMARA:

```powershell
npm.cmd start
```

Open <http://localhost:4300> and sign in with an account listed by `db.users.find`. The backup contains password hashes, not recoverable plain-text passwords. If a password is unknown, reset it through an administrator account.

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
