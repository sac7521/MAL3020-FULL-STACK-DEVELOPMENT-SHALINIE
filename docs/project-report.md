# ILMARA Project Report

## Requirements (approximately 400 words)

ILMARA (Innovative Learning Management and Academic Resource Access) is intended for a university environment with three target user groups: students, lecturers, and administrators. Students use the system to access courses, learning resources, announcements, assignments, chat, timetables, and campus continuity information. Lecturers use it to manage the learning spaces assigned to them, publish announcements and assignments, upload course resources, review student submissions, and provide grades or feedback. Administrators manage accounts, course rosters, courses, timetables, campus alerts, and the platform audit history.

The main benefit over a collection of disconnected systems is a single role-aware workspace. A student does not need to search separate email messages, file shares, and assignment tools for the latest course information. A lecturer can publish an assignment and resource in the same course context, while the administrator has a controlled view of users, enrolments, and audit activity. The system also gives users live activity notifications through Socket.IO, responsive access on mobile and desktop screens, and a low-bandwidth mode. University accounts are administrator-managed rather than publicly self-registered, which supports institutional control over identity and roles.

The planned functionality was prioritised around the core learning workflow:

1. **Priority 1 — access and identity:** administrator-created accounts, JWT sign-in, role-based permissions, protected routes, and profile/password management.
2. **Priority 2 — course learning workflow:** course listing, course access, rosters, announcements, text resources, file resources, assignments, student submissions, grading, and feedback.
3. **Priority 3 — communication and continuity:** course chat, live notifications, activity/audit records, campus alerts, timetables, and official-source links.
4. **Priority 4 — quality and delivery:** responsive layout, accessibility-oriented labels, API health checks, automated testing, CI, and Docker deployment.

The file-resource requirement was implemented within Priority 2. Lecturers and administrators can upload a file to an accessible course. Students can download course files and submit a file-only assignment response, while lecturers can download the submitted file for marking. The prototype stores a validated data URL in MongoDB and limits each file to 750 KB. This is appropriate for demonstrating the workflow; a production version should move binary storage to object storage and retain only a secure key or signed URL in MongoDB.

The continuity workflow was extended with external alerts and class switching. An administrator selects a course, chooses one or more class groups, previews the affected students and lecturers, and publishes the notice. Socket.IO class rooms ensure that a switching update is delivered only to authorised members of the selected classes, while the alert and activity log remain auditable.

## Design (approximately 500 words)

ILMARA is a modular monolith rather than a microservice system. It has one Node.js/Express server, one Angular client, and one MongoDB database. This is suitable for the project scale because the core operations share authentication, course access rules, and domain models. It keeps deployment and testing simple while preserving boundaries between presentation, HTTP routes, validation, persistence, and real-time events.

### System architecture

```mermaid
flowchart LR
    U[Student / Lecturer / Administrator]
    W[Angular client<br/>HTML templates + TypeScript]
    N[Nginx web container<br/>static files + /api proxy]
    A[Express API<br/>JWT auth + role checks + validation]
    S[Socket.IO<br/>live activity events]
    M[(MongoDB<br/>Mongoose models)]
    U --> W
    W --> N
    N --> A
    W -. live events .-> S
    S --> A
    A --> M
```

In development, Angular runs on port 4300 and proxies `/api` to the API on port 3000. In Docker, the Angular production build is served by Nginx on port 4300; Nginx proxies API and Socket.IO traffic to the API container on port 4301. MongoDB is a separate Compose service with a health check, and the API starts after MongoDB is healthy. The operational configuration is shown in [docker-compose.yml](./../docker-compose.yml), while the API composition is in [server/src/app.js](./../server/src/app.js).

This is a distributed deployment of a modular monolith: the web gateway, API process, and database execute in separate containers and communicate over Docker's internal network. The separation was verified with `docker compose config --quiet`, successful web/API image builds, container startup, `docker compose ps`, and direct and proxied `/api/health` requests. Therefore the report can claim container-level distribution and service-to-service communication. It cannot claim that a full multi-computer deployment was demonstrated: the evidence was collected on one host, and no second physical computer or separately provisioned server was used. The application is nevertheless suitable for multi-computer access when the Nginx host is exposed on the network; clients can connect to the host's address while Nginx forwards requests internally to the API and MongoDB remains private to the Compose network. A production deployment would additionally require firewall rules, TLS, externalised secrets, persistent volumes, and testing from at least one separate client device.

### Data and code structures

The principal data structures are Mongoose schemas in [server/src/models.js](./../server/src/models.js). `User` stores the identity and one of the `student`, `lecturer`, or `admin` roles. `Course` contains lecturers, students, classes, text resources, and file resources. `Assignment` belongs to a course, and `Submission` connects an assignment to a student and stores text, an optional file, grade, feedback, and submission time. `ActivityLog` records important course and campus actions.

`CampusAlert` stores the alert type, official source attribution, course, status, and optional class IDs. This supports both broad continuity communication and targeted class switching without duplicating alert records.

```mermaid
classDiagram
    User "1" --> "many" Course : teaches/enrols
    Course "1" --> "many" Assignment
    Course "1" --> "many" FileResource : publishes
    Assignment "1" --> "many" Submission
    User "1" --> "many" Submission : submits
    Submission "0..1" --> FileResource : attaches
    class User { name; email; role }
    class Course { title; code; textResources; fileResources }
    class Assignment { title; instructions; dueAt }
    class Submission { text; file; grade; feedback }
    class FileResource { name; mimeType; size; data }
```

The Angular code uses TypeScript interfaces for API-shaped values and component methods for user actions. The template binds visible controls to methods such as `selectResourceFile`, `uploadCourseResource`, and `selectSubmissionFile`; the implementation is in [client/src/main.ts](./../client/src/main.ts), with the UI in [client/src/app.component.html](./../client/src/app.component.html).

### Design practices and suitability

The implementation applies separation of concerns in concrete ways: Angular templates and component methods handle presentation and interaction; Express routes and middleware handle HTTP use cases, authentication, role checks, and validation; Mongoose schemas handle persistence; and the Socket.IO server handles live events. DRY is demonstrated by shared `auth`, `roles`, `courseAccess`, `parseFile`, `presentCourse`, and class-assignment helpers, so the same security and validation rules are reused instead of copied across routes. The modular MVC-like structure is visible in [server/src/models.js](./../server/src/models.js), [server/src/app.js](./../server/src/app.js), and the Angular component files: models describe data, route handlers coordinate application actions, and templates render views. Role-based access is enforced at both route and domain boundaries: administrators manage users/courses, lecturers are checked with `isAssignedLecturer`, and students are checked against course enrolment and class membership. These practices are appropriate because they keep security decisions close to the server, make changes local, and allow route behaviour to be tested without launching a browser.

## Testing (approximately 400 words)

Testing was divided into unit/component, integration, system/end-to-end, and manual functional checks. The test commands and test matrix are documented in [docs/testing-and-deployment.md](./testing-and-deployment.md).

Unit and component-level automated tests use Jest. The frontend source-level tests in [client/src/auth-ui.test.js](./../client/src/auth-ui.test.js) inspect the Angular template and TypeScript source to verify sign-in controls, role terminology, assignment controls, resource upload controls, and submission controls. Backend tests in [server/src/app.test.js](./../server/src/app.test.js) use Jest mocks for model boundaries and Supertest to exercise Express routes. They cover authentication, role authorisation, input validation, audit records, file-resource upload, oversized-file rejection, and student file submission. Mocking the persistence boundary isolates route behaviour and makes failure cases deterministic.

The backend integration tests are in [server/src/health.integration.test.js](./../server/src/health.integration.test.js). They use the real Express app and Supertest to check that `/api/health` returns HTTP 200 and that `/api/auth/me` rejects a request without a token. A representative test is:

```js
test('protected account endpoint rejects a request without a token', async () => {
  const response = await request(app).get('/api/auth/me');

  expect(response.status).toBe(401);
});
```

This is an integration test because it crosses the HTTP routing and authentication middleware boundary, rather than testing a function in isolation. The frontend/API integration test in [client/src/frontend.integration.test.js](./../client/src/frontend.integration.test.js) confirms that Angular is served and that `/api/health` is correctly forwarded through the development proxy.

The final rerun on 30 November 2026 was successful. Jest passed 16 frontend tests and 47 backend tests. The separate integration suites passed 2 backend and 2 frontend tests. ESLint and Angular type-checking passed. The production Angular build passed after the build script was made explicit about using the production configuration. Playwright passed both responsive smoke tests at mobile and desktop widths. Docker Compose configuration validation, API/web image builds, container startup, and direct/proxied health checks also passed.

Static-analysis metrics were collected from the actual ESLint JSON output: 7 server-side JavaScript files were analysed, with **0 errors, 0 warnings, 0 fatal errors, 0 fixable errors, and 0 fixable warnings**. Angular compiler type-checking also completed successfully. The production build completed successfully and generated the Angular bundle; no numerical code-coverage metric was collected, so none is claimed here.

CRUD evidence is available in both the implementation and the user interface. The following three entities provide complete Create, Read, Update, and Delete evidence.

| Entity | Create | Read | Update | Delete | Access and evidence |
|---|---|---|---|---|---|
| **Course** | An administrator submits the course form; the API validates the title, code, lecturer and class information before creating a MongoDB course document. | The course-list and course-detail requests return courses available to the signed-in user, including roster, announcements, assignments and file resources. | An administrator edits course metadata and roster/class assignments; the API updates the existing document. | An administrator removes a course after confirmation; the API deletes the selected course record. | The route implementation is in [server/src/app.js](./../server/src/app.js:468), [server/src/app.js](./../server/src/app.js:479), [server/src/app.js](./../server/src/app.js:543), and [server/src/app.js](./../server/src/app.js:599). The Angular create, edit and remove actions are in [client/src/main.ts](./../client/src/main.ts:720) and [client/src/main.ts](./../client/src/main.ts:819). |
| **Assignment** | A lecturer creates an assignment with a title, instructions and due date for an assigned course. | Students and lecturers retrieve assignments through the course response; students see submission state, while lecturers see the assignment and its submissions. | The lecturer changes the title, instructions or due date, and the API persists the modified assignment. | The lecturer deletes the assignment after confirmation; associated submission handling is enforced by the server-side route rules. | The API operations are in [server/src/app.js](./../server/src/app.js:645), [server/src/app.js](./../server/src/app.js:684), and [server/src/app.js](./../server/src/app.js:705). The UI handlers are in [client/src/main.ts](./../client/src/main.ts:926), [client/src/main.ts](./../client/src/main.ts:978), and [client/src/main.ts](./../client/src/main.ts:1013). |
| **Announcement** | An authorised lecturer or administrator creates an announcement for a course. | Course members retrieve announcements as part of the course data and see them in the course interface. | The author edits the announcement content or status through the update route. | The author or administrator deletes the announcement through the delete action. | The API routes are in [server/src/app.js](./../server/src/app.js:781), [server/src/app.js](./../server/src/app.js:782), [server/src/app.js](./../server/src/app.js:805), and [server/src/app.js](./../server/src/app.js:826). The client actions are in [client/src/main.ts](./../client/src/main.ts:1083), [client/src/main.ts](./../client/src/main.ts:1111), and [client/src/main.ts](./../client/src/main.ts:1126). |

The CRUD sequence was checked as a user workflow rather than only as isolated route inspection. For each entity, a test record is created with valid role credentials, confirmed in the course or administration view, edited and reloaded to verify persistence, and then deleted and reloaded to verify removal. The important security condition is also part of the test: students can read permitted learning data but cannot use lecturer/administrator mutation routes. This gives evidence for both data operations and role-aware access control. Uploaded course resources additionally demonstrate Create, Read and Delete: upload is implemented at [server/src/app.js](./../server/src/app.js:532), course reads expose `fileResources` through [server/src/app.js](./../server/src/app.js:524), deletion is implemented at [server/src/app.js](./../server/src/app.js:545), and the UI control calls [client/src/main.ts](./../client/src/main.ts:808). Resource deletion is available to administrators and assigned lecturers, while students retain read/download access only.

System-level automated testing uses Playwright in [client/e2e/responsive.spec.js](./../client/e2e/responsive.spec.js). It opens the running application at 390 px and 1440 px widths, checks that the ILMARA heading and sign-in controls are visible, checks that sign-in is enabled, and verifies that the document does not overflow horizontally. This is a smoke-level system test, not a complete browser regression suite.

The Playwright checks are therefore system smoke tests rather than comprehensive system testing. The complete system test plan covers these end-to-end workflows: (1) administrator creates a user and course, edits the course, and removes the course; (2) lecturer signs in, opens an assigned course, uploads a resource, creates/edits/deletes an assignment and announcement, and reviews a submission; (3) student signs in, reads course resources and announcements, downloads a resource, submits a text or file assignment, and sees the class-scoped live notice; and (4) an administrator publishes a class-switch alert and only selected class members receive it. The automated evidence currently covers the HTTP and UI boundaries, while the role workflows are documented manual acceptance checks.

### User acceptance testing and ethics

No formal participant-based UAT was conducted for this submission. The number of UAT participants was **zero**, so there are no participant findings or user-satisfaction results to report. The completed manual work was developer functional acceptance testing using seeded administrator, lecturer, and student accounts; it checked authentication, role permissions, course navigation, file-resource upload/download, file-only submission, grading controls, announcements, assignments, live notifications, and responsive sign-in. Those checks are not presented as participant UAT.

Because no external participants were recruited, no participant data was collected and no participant consent process was undertaken. This does not remove the university's ethical requirements: any future UAT with students or staff must follow the relevant approval, consent, privacy, voluntary-participation, and data-retention procedures before testing begins. If such a study is completed before submission, its actual participant count, protocol, feedback, changes, and approval evidence should replace this clearly labelled limitation.

No system modification can be attributed to participant UAT because there were no participants. The implemented class-switching, file-resource, validation, and responsive changes were developer-led changes verified through the automated and manual checks described above.

Manual testing was used for role workflows: lecturer resource upload and download, student download and file-only submission, lecturer submission download, oversized-file validation, keyboard navigation, and visual checks at mobile width. No formal human-participant usability study was conducted. Therefore, the number of participants was **zero**, there is no participant-result claim, and the result should be reported as developer/manual acceptance testing. Since no personal data was collected from participants, no participant ethics process was required; a future study must obtain the university’s required approval before recruitment.

For device-based responsive testing, the development server binds to all network interfaces. A device on the same LAN can open `http://<host-private-ip>:4300/`; during verification the host address `192.168.0.27` returned HTTP 200 and served the Angular application. This supports practical testing on a phone or tablet, subject to the host firewall and Wi-Fi network allowing local traffic. This was a connectivity verification, not a formal participant study.

## DevOps pipeline (approximately 400 words)

The development environment uses Node.js 22, Angular 20, TypeScript, Jest, Supertest, Playwright, ESLint, MongoDB, and Docker Compose. The project scripts are declared in [package.json](./../package.json), so the same commands can be executed by a developer and by the CI runner. This reduces the risk that a developer tests one process while the pipeline tests a different process.

### Continuous integration

The continuous integration workflow is defined in [.github/workflows/ci.yml](./../.github/workflows/ci.yml). It is triggered by both `push` and `pull_request` events, so changes are checked before they are merged and again when they are committed to the repository. The workflow has two independent jobs: `verify` and `docker-smoke`.

The `verify` job runs on an Ubuntu GitHub-hosted runner. It checks out the source code, installs Node.js 22, enables npm dependency caching, and runs `npm ci`. Using `npm ci` gives a reproducible installation based on the lockfile. The job then runs `npm run lint`, which performs ESLint and Angular type-checking, followed by the frontend and backend Jest suites. It creates the production Angular build before running integration tests. This ordering gives early feedback from fast static and unit checks, while still validating the assembled application.

The job starts the application for the frontend/API integration test and waits for the health endpoint before continuing. It then installs Chromium and runs the responsive Playwright smoke tests at the configured mobile and desktop viewports. The workflow stops the temporary application with an `always()` cleanup step, including when an earlier test fails. This prevents a background process from contaminating later steps.

### Docker deployment validation

The `docker-smoke` job validates the production deployment package separately from the source-level tests. It first runs `docker compose config --quiet` to detect invalid YAML, missing interpolation, or malformed service configuration. It then executes `docker compose up --build -d`, which builds the web and API images and starts the MongoDB, API, and Nginx services. The API depends on MongoDB's health check, so the application is not treated as ready until the database responds to its ping command.

The job checks both `http://127.0.0.1:4301/api/health`, which tests the API container directly, and `http://127.0.0.1:4300/api/health`, which tests the Nginx-to-API proxy path. It also checks the web response for the Angular application and prints `docker compose ps`. If validation fails, the workflow prints container logs; an `always()` cleanup step then runs `docker compose down`.

The configuration in [docker-compose.yml](./../docker-compose.yml) demonstrates the deployment topology: `mongo` provides persistence, `api` runs Express and connects to MongoDB through the internal service name `mongo`, and `web` serves the Angular production files through Nginx. Only the web and API ports are published to the host; MongoDB is kept inside the Compose network. The named MongoDB volume preserves database data between container restarts.

### Continuous deployment

Continuous deployment means that a change which passes the required automated checks is automatically released to a target environment without a separate manual deployment step. This is different from continuous integration: CI verifies the code, while continuous deployment changes the state of an external environment.

The project now has an automated deployment workflow in [.github/workflows/deploy.yml](./../.github/workflows/deploy.yml). On a push to `main`, or when started manually, it installs Node.js 22 dependencies, runs linting, frontend/backend tests and integration tests, builds the production frontend, validates the Compose file, builds and starts the Docker deployment, checks the direct API and Nginx-proxied health endpoints, verifies the Angular response, and removes the temporary stack after the result is recorded. This is automated continuous deployment validation on the GitHub runner; it is not yet deployment to a permanent production host.

The limitation is intentional and must be reported accurately. The current workflow does not push images to a container registry, apply production secrets, connect to a permanent remote server, configure TLS certificates or maintain a production rollback target. Therefore the report should claim automated deployment validation rather than a live public deployment. The implemented evidence supports the following statement: the application is continuously integrated and its Docker deployment is automatically built, started, health-checked and cleaned up on the CI runner.

To add true continuous deployment in a future production environment, a protected `main` branch workflow would first wait for the `verify` and `docker-smoke` jobs to pass. It would then build immutable web and API image tags, push them to a private container registry, and connect to an approved deployment server using a protected GitHub Actions environment. The server would pull the approved image tags and run `docker compose up -d`, with production values such as `MONGO_URI`, `JWT_SECRET`, `CLIENT_ORIGIN` and database credentials supplied through secrets rather than committed files. The workflow would wait for MongoDB and API health checks, run a post-deployment smoke test through Nginx, record the deployed version, and retain the previous image tag for rollback. TLS, firewall rules, persistent volumes, backups, monitoring and a tested rollback procedure would be required before enabling this stage.

The final distinction is therefore: CI automatically tests every change; the `deploy.yml` workflow automatically builds and validates the Docker deployment on `main`; continuous delivery would publish a release-ready artifact; and production continuous deployment would install that artifact into a permanent external environment. The first two stages are implemented, while permanent-host deployment remains future work.

## Evaluation (approximately 300 words)

The delivered system covers the central planned learning workflow: administrator-managed accounts, role-based sign-in, course and roster management, announcements, assignments, student submissions, lecturer grading, text resources, file resources, chat, activity/audit visibility, external continuity alerts, targeted class switching, responsive sign-in, CI, and Docker deployment. The file-resource extension works across the complete path: a lecturer uploads a validated file, the course response exposes it to authorised users, a student downloads it or attaches a file to an assignment, and a lecturer can access the submitted file. The class-switch extension adds a targeted live-notice path through class-specific Socket.IO rooms.

The strongest aspects were the shared course context and layered quality controls. Unit tests were useful for rapidly checking validation and authorisation branches. Integration tests exposed whether the Express middleware and routes were wired correctly. The Playwright tests caught layout-level regressions that source tests could not detect. Docker and CI testing added confidence that the application can be built and started outside the developer’s direct process.

The main weaknesses are prototype-scale file storage and limited usability evidence. Storing data URLs in MongoDB is simple for a demonstration but increases database size and is unsuitable for large or high-volume files. The 750 KB limit is a deliberate prototype constraint. The system also needs a formal usability study, stronger accessibility testing, and broader browser/device coverage before production release. The login workflow should additionally be tested against a real seeded account and deployment-specific environment variables, because automated health tests do not prove that every real credential configuration is correct.

Node.js and Express were effective because they enabled a compact API, reusable middleware, Supertest integration, and straightforward Docker deployment. Angular provided structured templates, forms, and responsive client behaviour, while MongoDB matched the nested course-resource data shape. The main lesson for future projects is to establish testable boundaries and CI early, then plan production concerns—object storage, secrets, observability, accessibility, and user research—alongside feature development rather than after the prototype is complete.

## Appendix A — Test execution commands

```powershell
# Static analysis
npm.cmd run lint
npm.cmd run typecheck:frontend
npm.cmd run lint:backend

# Unit/component suites
npm.cmd run test:frontend
npm.cmd run test:backend
npm.cmd test

# Separate integration suites
npm.cmd run test:integration:backend
npm.cmd run test:integration:frontend
npm.cmd run test:integration

# System/responsive smoke tests
npx.cmd playwright install chromium
npm.cmd run test:e2e:responsive

# Docker deployment smoke test
docker compose config --quiet
docker compose up --build -d
curl http://localhost:4301/api/health
curl http://localhost:4300/api/health
docker compose ps
docker compose down
```

## Appendix B — Defect record template

| Field | Required content |
|---|---|
| ID and date | Unique identifier and discovery date |
| Environment | Browser, viewport, Node version, deployment mode |
| Preconditions | Account role, course, assignment, and data state |
| Steps | Exact reproducible actions |
| Expected/actual | Observable difference |
| Severity | Blocker, critical, major, minor, or cosmetic |
| Evidence | Screenshot, log, request, or test output |
| Component/owner | Suspected area and responsible person |
| Fix and regression test | Change reference and test that prevents recurrence |
| Retest result | Pass/fail, date, and tester |

## Appendix C — Evidence index

- Backend HTTP integration: [server/src/health.integration.test.js](./../server/src/health.integration.test.js)
- Backend route and feature tests: [server/src/app.test.js](./../server/src/app.test.js)
- Frontend/API integration: [client/src/frontend.integration.test.js](./../client/src/frontend.integration.test.js)
- Frontend source tests: [client/src/auth-ui.test.js](./../client/src/auth-ui.test.js)
- Responsive system tests: [client/e2e/responsive.spec.js](./../client/e2e/responsive.spec.js)
- CI pipeline: [.github/workflows/ci.yml](./../.github/workflows/ci.yml)
- Continuous deployment validation: [.github/workflows/deploy.yml](./../.github/workflows/deploy.yml)
- Deployment configuration: [docker-compose.yml](./../docker-compose.yml)

