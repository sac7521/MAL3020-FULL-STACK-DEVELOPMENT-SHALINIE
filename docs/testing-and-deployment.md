# ILMARA file-resource feature: testing and deployment guide

## Feature integration

Lecturers and administrators can upload and delete course files from the course detail page. Students can download those files and can attach a file when submitting an assignment. Uploads are stored as data URLs in MongoDB for this prototype and are limited to 750 KB per file. The API validates the file name, MIME type, size, and data URL before saving it. Deletion is restricted to administrators and lecturers assigned to the course.

Administrators can also publish a general, external, or class-switch continuity alert. A class-switch alert requires one or more class groups, previews the selected students and lecturers, and is delivered through a class-specific Socket.IO room. Students and lecturers only receive class-targeted alerts when they belong to the selected class; general alerts remain course-scoped.

Relevant implementation files:

- `server/src/models.js`: `Course.fileResources` and `Submission.file`.
- `server/src/app.js`: `POST /api/courses/:courseId/resources` and file-aware assignment submission validation.
- `client/src/main.ts`: FileReader conversion, size validation, resource upload, and submission upload.
- `client/src/app.component.html`: lecturer upload, student download, and student submission controls.
- `server/src/index.js`: authenticated course and class Socket.IO room membership.
- `client/src/app.component.html`: external-alert/class-switch form and live-notice preview.

For production, replace the data-URL field with object storage (for example S3-compatible storage) and persist only a signed download key/URL. Keep the server-side size and MIME validation even when storage changes.

## Separate integration testing

Backend HTTP integration tests run against the Express app and mocked model boundaries:

```powershell
npm.cmd run test:integration:backend
# Full backend suite
npm.cmd run test:backend
```

The file-resource tests should cover lecturer authorization, a successful upload, oversized-file rejection, student file submission, and grade-field rejection. Example request:

```js
await request(app)
  .post('/api/courses/course-1/resources')
  .set('Authorization', `Bearer ${lecturerToken}`)
  .send({ file: {
    name: 'notes.pdf', mimeType: 'application/pdf', size: 12,
    data: 'data:application/pdf;base64,JVBERi0xLjQ='
  }});
```

Frontend/API integration tests verify that Angular is served and that `/api/health` is forwarded through the development proxy:

```powershell
npm.cmd run test:integration:frontend
npm.cmd run test:integration
```

## Automated testing and static analysis

Run the complete local quality gate:

```powershell
npm.cmd run lint              # ESLint + Angular compiler type-check
npm.cmd run typecheck:frontend
npm.cmd run test:frontend
npm.cmd run test:backend
npm.cmd run test:integration
npm.cmd run build
```

The frontend source-level tests assert the file controls and upload handlers. Backend tests assert HTTP status codes, authorization, payload validation, and persistence calls. CI runs the same checks on every push and pull request.

## Responsive and usability testing

Playwright checks are in `client/e2e/responsive.spec.js`. They test mobile width (390 px) and desktop width (1440 px), verify that the sign-in controls remain visible and enabled, and fail if the page has horizontal overflow.

For manual testing on another phone, tablet, or computer connected to the same Wi-Fi/LAN, use the host computer's private IPv4 address instead of `localhost`. The web server is configured to listen on all interfaces. For example, with this development machine's current address, open:

```text
http://192.168.0.27:4300/
```

The address may change when the computer reconnects to Wi-Fi. Find the current address with `ipconfig` on Windows, then use `http://<IPv4-address>:4300/`. Docker exposes the same port on all host interfaces. If the page is unreachable, check that both devices are on the same network, Windows Firewall allows inbound TCP port 4300 for Node.js/Docker, and no guest-network or VPN isolation is enabled. Do not expose this development link to the public internet.

Manual device protocol:

1. Start the application with `npm.cmd start`, or start the Docker stack with `docker compose up --build -d`.
2. On the second device, open `http://<IPv4-address>:4300/`.
3. Test portrait and landscape orientation, sign-in controls, course navigation, file-resource controls, and assignment submission controls.
4. Record device, browser, viewport/orientation, steps, expected result, actual result, and evidence in the defect template below.

```powershell
npx playwright install chromium
npm.cmd run test:e2e:responsive
```

Manual usability checklist:

1. Sign in as a lecturer, open a course, choose a file no larger than 750 KB, upload it, and confirm the file name and download link appear.
2. Sign in as a student enrolled in that course, download the resource, open an assignment, attach a file, and submit without entering text.
3. Try an oversized file and confirm an actionable validation message is shown without a network request.
4. Repeat at 390 px wide and keyboard-tab through every file input, button, and download link.
5. As an administrator, publish a class-switch notice for one class group and confirm the preview lists the selected recipients. Sign in as a student in that class and a student in another class; only the selected class should receive the live notice.

## GitHub Actions testing

`.github/workflows/ci.yml` performs:

1. `npm ci`, ESLint, Angular type-check, frontend tests, backend tests, and production build.
2. Starts the API on port 3000 and Angular on port 4300, then runs frontend/API integration tests.
3. Installs Chromium and runs responsive Playwright smoke tests.
4. Validates `docker compose`, builds and starts the MongoDB/API/web stack, checks API and proxied web health, and prints service logs on failure.

To reproduce the application part of CI locally:

```powershell
$env:PORT='3000'; $env:MONGO_URI=''; npm.cmd start
```

## Docker deployment testing

```powershell
docker compose config --quiet
docker compose up --build -d
curl http://localhost:4301/api/health
curl http://localhost:4300/api/health
curl http://localhost:4300/
docker compose ps
docker compose logs
docker compose down
```

The Docker web container proxies `/api` and `/socket.io` to the API container on port 4301. The Compose health check must pass before treating the deployment as usable. Do not use the development Angular proxy configuration inside the Nginx container.

## Defect management and testing summary

Record each defect with: ID, environment, preconditions, exact steps, expected result, actual result, severity, evidence, suspected component, owner, fix commit, regression test, and retest result. Suggested severity: blocker (cannot start/sign in/deploy), critical (data loss or unauthorized access), major (core upload/submission unavailable), minor (workaround exists), and cosmetic.

Current regression summary:

| Area | Automated coverage | Manual/CI status |
|---|---|---|
| Lecturer resource upload | Backend success, authorization, size validation; frontend control assertions | Verify download from lecturer and student roles |
| Resource deletion | Backend administrator/assigned-lecturer authorization and persistence tests; frontend delete control assertion | Verify selected resource disappears for authorised users and remains inaccessible to students |
| Student file submission | Backend persistence and grade-field protection; frontend control assertions | Verify file-only submission and lecturer download |
| Frontend/API integration | Health forwarding and Angular response | CI and local integration commands |
| Responsive usability | Playwright mobile/desktop overflow and control smoke test | Add keyboard and real-device pass before release |
| Static analysis | ESLint and Angular compiler | Required CI gate |
| Docker deployment | Compose config, build, API health, proxied web health | Required CI gate |
| External/class-switch alerts | Backend validation, class-room targeting, frontend preview assertions | Verify selected-class delivery on two accounts |
| Formal UAT | No participant study conducted; developer functional acceptance only | Do not report participant findings; obtain university approval before recruiting |

Successful verification on 30 November 2026:

- `npm.cmd test`: 16 frontend and 47 backend tests passed.
- `npm.cmd run lint`: ESLint and Angular type-check passed.
- ESLint JSON metrics: 7 server files, 0 errors, 0 warnings, 0 fatal errors, 0 fixable errors, and 0 fixable warnings.
- `npm.cmd run test:integration`: 2 backend and 2 frontend integration tests passed.
- `npm.cmd run test:e2e:responsive`: 2 Playwright mobile/desktop tests passed.
- `npm.cmd run build`: production Angular build passed with external font inlining disabled.
- `docker compose config --quiet`: valid configuration.
- `docker compose build api web` and `docker compose up -d`: production images built and containers started successfully.
- `http://localhost:4301/api/health` and `http://localhost:4300/api/health`: both returned `{"status":"ok"}`.

The production build uses the Angular production configuration so it does not require network access to inline Google Fonts. The font stylesheet remains an optional browser resource.
