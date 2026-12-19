# Project Manual

English | [简体中文](zh/manual.md)

Complete command reference and directory guide for the homework application (bank transaction
management). [README.md](../README.md) is the quick-start overview; this manual is the
day-to-day reference for running, testing, deploying and troubleshooting the project.

> **Shell note:** commands are written for bash-like shells (Linux, macOS, Git Bash, WSL) unless
> marked **PowerShell**. Windows PowerShell 5.1 does not support `&&` — run the commands on
> separate lines or separate them with `;`.

## Table of contents

1. [Prerequisites](#1-prerequisites)
2. [Directory guide](#2-directory-guide)
3. [Port configuration (.env)](#3-port-configuration-env)
4. [Local development](#4-local-development)
5. [Docker Compose](#5-docker-compose)
6. [Kubernetes](#6-kubernetes)
7. [Load testing (k6)](#7-load-testing-k6)
8. [REST API reference and curl commands](#8-rest-api-reference-and-curl-commands)
9. [Troubleshooting commands](#9-troubleshooting-commands)

---

## 1. Prerequisites

| Tool | Version | Needed for |
| --- | --- | --- |
| Java (JDK) | 21 | Backend build, run and tests (`pom.xml` sets `java.version` to 21; the project runs on Spring Boot 4.x) |
| Maven | 3.9+ | Backend build, tests, packaging |
| Node.js + npm | 22 LTS | Frontend dev/build/test and the `loadtest/run.mjs` runner (Node 18+ is sufficient for the runner) |
| Docker + Compose plugin | recent | Docker Compose deployment, image builds, the k6 runner |
| kubectl + a Kubernetes cluster | any (kind, minikube, Docker Desktop) | Kubernetes deployment |

---

## 2. Directory guide

```text
homework/
├── backend/                  # Spring Boot 4 REST API (Java 21, Maven)
│   ├── src/main/java/com/example/homework/
│   │   ├── advices/          # Global exception handler
│   │   ├── configurations/   # Spring MVC configuration (CORS)
│   │   ├── controllers/      # REST controller (/transactions)
│   │   ├── exceptions/       # Custom runtime exceptions
│   │   ├── mappers/          # MapStruct DTO <-> entity mapper + MyBatis-Plus DB mapper
│   │   ├── models/
│   │   │   ├── dto/request/  # Request payloads
│   │   │   ├── dto/response/ # Response payloads
│   │   │   ├── entity/       # Transaction entity mapped to the transactions table
│   │   │   └── enums/        # TransactionType, TransactionStatus
│   │   ├── services/         # Business logic + H2 persistence
│   │   ├── validations/      # Bean Validation constraint (target account rule)
│   │   └── HomeworkApplication.java
│   ├── src/main/resources/   # application.yml, schema.sql
│   ├── src/test/java/com/example/homework/  # JUnit + MockMvc tests
│   ├── target/               # Maven build output (generated)
│   ├── Dockerfile
│   ├── .dockerignore
│   ├── maven-settings.xml    # Maven Central via the Aliyun mirror
│   └── pom.xml
├── frontend/                 # React 19 + TypeScript SPA (Vite, Vitest)
│   ├── src/
│   │   ├── api/              # fetch client + tests
│   │   ├── components/       # UI components + tests
│   │   ├── hooks/            # Data-loading hook
│   │   ├── test/             # Vitest setup
│   │   ├── utils/            # Formatting and validation helpers
│   │   ├── App.tsx           # Root component (+ App.test.tsx)
│   │   ├── main.tsx
│   │   ├── styles.css
│   │   ├── types.ts
│   │   └── vite-env.d.ts
│   ├── dist/                 # Production build output (generated)
│   ├── node_modules/         # npm dependencies (generated)
│   ├── index.html
│   ├── vite.config.ts
│   ├── tsconfig.json
│   ├── package.json
│   ├── package-lock.json
│   ├── nginx.conf
│   ├── Dockerfile
│   └── .dockerignore
├── docs/                     # Documentation (English)
│   ├── manual.md             # This command manual and directory guide (English)
│   ├── kubernetes.md         # Local Docker Desktop Kubernetes deployment guide (English)
│   ├── load-testing.md       # k6 load-test quick start (English)
│   └── zh/                   # Chinese documentation (source of truth)
│       ├── manual.md         # This command manual and directory guide
│       ├── kubernetes.md     # Local Docker Desktop Kubernetes deployment guide
│       └── load-testing.md   # k6 load-test quick start
├── k8s/                      # Plain Kubernetes manifests
├── loadtest/                 # k6 load-test scenarios + Node.js runner
├── reports/                  # Generated load-test reports (HTML + k6 summary JSON)
├── .env                      # Shared host-facing port configuration
├── .env example              # Template copy of .env (filename contains a space)
├── docker-compose.yml        # One-command containerized deployment
├── deploy-k8s.ps1            # Windows/PowerShell Kubernetes deploy script
├── deploy-k8s.sh             # Linux/macOS/Git Bash Kubernetes deploy script
├── README.md                 # English overview
├── README.zh-CN.md           # Chinese overview
└── .gitignore
```

### 2.1 Repository root

| Path | Description |
| --- | --- |
| `.env` | Single source of truth for host-facing ports (`FRONTEND_PORT=3000`, `BACKEND_PORT=8080`). Read by Vite, Spring Boot (`application.yml` imports it), Docker Compose and both deploy scripts. Comments must stay on their own lines. |
| `.env example` | Template copy of `.env`. Note the filename uses a space, not a dot. |
| `docker-compose.yml` | Defines two services: `backend` (built from `./backend`, published on `${BACKEND_PORT}`, H2 in-memory database inside the container, healthcheck on `/actuator/health`) and `frontend` (built from `./frontend`, published on `${FRONTEND_PORT}`, waits for backend health). |
| `deploy-k8s.ps1` | PowerShell one-command build + image delivery + deploy script. Parameters: `-SkipBuild`, `-Registry`, `-Tag`. |
| `deploy-k8s.sh` | Bash equivalent. Options: `--skip-build`, `--registry`, `--tag`, `-h/--help`. |
| `README.md` | English quick-start overview (run, test, load test). |
| `README.zh-CN.md` | Chinese quick-start overview. |
| `.gitignore` | Ignores `target/`, `node_modules/`, `dist/`, `.idea/`, logs, OS files. `.env` is intentionally not ignored: it only holds shared port defaults and is committed. |

### 2.2 `backend/`

Spring Boot REST API.

| Path | Description |
| --- | --- |
| `pom.xml` | Maven project (Spring Boot 4.2.0 parent, Java 21). Dependencies: Spring Web MVC, Spring Boot Validation (Bean Validation / Hibernate Validator), Actuator, Spring Boot Test, Lombok, MyBatis-Plus (data access + Snowflake `ASSIGN_ID` id generator), H2 (runtime), MapStruct. Compiler plugin runs annotation processors in order: Lombok, Lombok-MapStruct binding, MapStruct. |
| `maven-settings.xml` | Maven settings that route Maven Central through the Aliyun public mirror (`https://maven.aliyun.com/repository/public`). `backend/Dockerfile` passes it with `-s maven-settings.xml`; local Maven commands can opt in the same way. |
| `Dockerfile` | Multi-stage build: `maven:3.9-eclipse-temurin-21` resolves dependencies in a cached layer using `maven-settings.xml` and packages the jar with tests skipped; `eclipse-temurin:21-jre` runs `/app/app.jar` as non-root `appuser` on port 8080. |
| `.dockerignore` | Excludes `target/`, `.idea/`, `*.iml` from the Docker build context. |
| `target/` | Maven build output (generated, gitignored; safe to delete with `mvn clean`). |
| `HomeworkApplication.java` | Spring Boot entry point. |

Inside `src/main/java/com/example/homework/`:

| Path | Description |
| --- | --- |
| `advices/GlobalExceptionHandler.java` | `@RestControllerAdvice` that converts exceptions into the uniform `ErrorResDTO` body: duplicate reference number → 409, stale version on modify → 409 (`Transaction was modified by another request; reload and retry`), missing transaction → 404, malformed JSON/enum or invalid parameter types → 400, Bean Validation failures on request bodies and query parameters → 400 with every violation joined into `message` (e.g. `amount: must be greater than 0; referenceNo: must not be blank`), any other exception → 500. |
| `configurations/WebConfig.java` | CORS configuration; allowed origins come from `app.cors.allowed-origins` (built from `FRONTEND_PORT`), methods GET/POST/PATCH/DELETE/OPTIONS, preflight cached for 3600s. |
| `controllers/TransactionController.java` | Endpoints under `/transactions`: `POST` create, `PATCH` modify, `DELETE /{id}` delete, `GET` list with pagination. |
| `exceptions/DuplicatedOperationException.java` | Thrown when a `referenceNo` already exists (mapped to 409 Conflict). |
| `exceptions/TransactionNotFoundException.java` | Thrown when an id is missing on modify/delete (mapped to 404 Not Found). |
| `exceptions/VersionConflictException.java` | Thrown when a modify request carries a version that no longer matches the stored row (mapped to 409 Conflict). |
| `mappers/TransactionMapper.java` | MapStruct mapper: create/modify DTO → entity and entity → response row DTO. |
| `mappers/TransactionDbMapper.java` | MyBatis-Plus mapper for the `transactions` table: `BaseMapper` CRUD (`insert` with `ASSIGN_ID`, `selectById`, `deleteById`, `selectOne`, `selectCount`) plus explicit SQL for the newest-first page query (`ORDER BY id DESC LIMIT #{pageSize} OFFSET #{start}`), `COUNT(*)`, and the optimistic-lock update (`... version = version + 1 WHERE id = #{id} AND version = #{version}`). |
| `models/dto/request/TransactionRequest.java` | Interface exposing `type` and `targetAccount`, shared by the create and modify DTOs for the cross-field constraint. |
| `models/dto/request/CreateTransactionDTO.java` | Request body for `POST /transactions`: `referenceNo`, `sourceAccount`, `targetAccount`, `amount`, `type`, `status`; all required except `targetAccount` (required for TRANSFER/PAYMENT), `referenceNo` max 128 characters and other strings max 64 characters, amount > 0 with at most 2 decimal places. |
| `models/dto/request/ModifyTransactionDTO.java` | Request body for `PATCH /transactions`: `id` and `version` (required; the version returned by the list, used as the optimistic lock) plus the mutable fields (`referenceNo` is immutable and not accepted); same Bean Validation rules as create and all fields required. |
| `models/dto/request/ListTransactionDTO.java` | Query parameters for `GET /transactions`: `pageSize` (0–100, `MAX_PAGE_SIZE`), `start` (negative values are clamped to 0 by the service). |
| `models/dto/response/ListTransactionResDTO.java` | List response `{ "data": [...], "total": n }`; the row `id` is serialized as a JSON string because 64-bit Snowflake ids exceed JavaScript's safe integer range. |
| `models/dto/response/ErrorResDTO.java` | Uniform error body: `status`, `error`, `message`, `timestamp`. |
| `models/entity/Transaction.java` | Entity mapped to the `transactions` table (`@TableName`, `@TableId(type = IdType.ASSIGN_ID)`): `id`, `referenceNo`, `sourceAccount`, `targetAccount`, `amount`, `type`, `status`, `createdAt`, `updatedAt`, `version`. |
| `models/enums/TransactionType.java` | `DEPOSIT`, `WITHDRAWAL`, `TRANSFER`, `PAYMENT`. |
| `models/enums/TransactionStatus.java` | `PENDING`, `COMPLETED`, `FAILED`, `REVERSED`. |
| `services/TransactionService.java` | Core logic over H2 through `TransactionDbMapper`: duplicate prevention by inserting and mapping the `UNIQUE(reference_no)` violation (`DuplicateKeyException`) to 409, Snowflake ids via `ASSIGN_ID`, delete by affected-row count, optimistic-lock modify (`UPDATE ... WHERE id = ? AND version = ?`; 0 rows → 404 when the id is gone, otherwise 409 stale version) while keeping `referenceNo` immutable, pagination with `COUNT(*)` plus `ORDER BY id DESC LIMIT/OFFSET` (newest first). |
| `validations/ValidTargetAccount.java` | Class-level Bean Validation annotation requiring a non-blank `targetAccount` for TRANSFER and PAYMENT transactions. |
| `validations/TargetAccountValidator.java` | Constraint validator backing `@ValidTargetAccount`. |

Resources and tests:

| Path | Description |
| --- | --- |
| `src/main/resources/application.yml` | App name; optionally imports the repo-root `.env`; H2 in-memory datasource (`jdbc:h2:mem:homework;DB_CLOSE_DELAY=-1`, user `sa`, empty password) with `spring.sql.init.mode: always`; HTTP port from `BACKEND_PORT` (default 8080); enables `/actuator/health/liveness` and `/actuator/health/readiness`; CORS origins from `FRONTEND_PORT`. |
| `src/main/resources/schema.sql` | Creates the `transactions` table on every startup (`CREATE TABLE IF NOT EXISTS`): one column per entity field, `version` default 0, and the `UNIQUE(reference_no)` constraint backing duplicate detection. |
| `src/test/java/com/example/homework/TransactionApiTest.java` | 27 API tests through MockMvc against a real in-memory H2 database (no mocks or external services; the table is cleared before each test): all four endpoints, duplicate/concurrent-duplicate creates (409), request validation failures (missing/blank fields, invalid amount, target account rule, missing PATCH id or version, `pageSize` bounds) (400), malformed body (400), missing rows (404), non-numeric id (400), stale-version PATCH (409), sequential version advance, concurrent PATCH with the same version (one 200, one 409), pagination edge cases and newest-first order, string id serialization, CORS preflight allow/reject. |
| `src/test/java/com/example/homework/HomeworkApplicationTests.java` | Context-load smoke test against the real in-memory H2 database. |
| `src/test/java/com/example/homework/controllers/`, `services/` | Empty placeholder directories reserved for future controller/service-level unit tests. |

### 2.3 `frontend/`

React 19 + TypeScript single-page application.

| Path | Description |
| --- | --- |
| `package.json` / `package-lock.json` | Scripts (`dev`, `build`, `preview`, `test`, `test:watch`) and dependencies (React, Vite, Vitest, Testing Library). |
| `index.html` | Vite HTML entry page. |
| `vite.config.ts` | Vite + Vitest config: reads the repo-root `.env`; dev server listens on `FRONTEND_PORT` with `strictPort`; proxies `/transactions` to `http://localhost:<BACKEND_PORT>`; jsdom test environment with `src/test/setup.ts`. |
| `tsconfig.json` | Strict TypeScript config (`noEmit`, bundler module resolution, Vitest globals types). |
| `Dockerfile` | Multi-stage: `node:22-alpine` runs `npm ci` and `npm run build`; `nginx:alpine` serves `dist/` on port 80. Sets `NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1` and default `BACKEND_URL=http://backend:8080`. |
| `nginx.conf` | Rendered at container start to `/etc/nginx/conf.d/default.conf`. Serves static files with SPA fallback (`try_files ... /index.html`) and reverse-proxies `/transactions` to `${BACKEND_URL}` (resolved dynamically) while preserving the original Host/port headers. |
| `.dockerignore` | Excludes `node_modules/`, `dist/`, `.idea/` from the Docker build context. |
| `dist/` | Production build output (generated by `npm run build`, gitignored). |
| `node_modules/` | Installed npm dependencies (generated, gitignored). |
| `src/main.tsx` | React bootstrap entry. |
| `src/App.tsx` | Root component: transaction table, create/edit modal, delete confirmation dialog, pagination controls, toast notifications, error banner. |
| `src/App.test.tsx` | Application-level component tests. |
| `src/types.ts` | Shared TypeScript types (`Transaction`, enums, form values, API responses). |
| `src/styles.css` | Global stylesheet. |
| `src/vite-env.d.ts` | Vite type reference. |
| `src/api/transactions.ts` | Fetch client: `listTransactions`, `createTransaction`, `modifyTransaction`, `deleteTransaction`; throws `ApiError` carrying status and backend error message. |
| `src/api/transactions.test.ts` | Tests for the API client. |
| `src/components/TransactionTable.tsx` | Read-only table of the current page with Edit/Delete actions. |
| `src/components/TransactionFormModal.tsx` | Create/edit form modal with field validation (+ `TransactionFormModal.test.tsx`). |
| `src/components/ConfirmDialog.tsx` | Generic confirmation dialog used for delete. |
| `src/components/Pagination.tsx` | Offset pagination controls matching the backend `start`/`pageSize` contract (+ `Pagination.test.tsx`). |
| `src/components/Toast.tsx` | Success/error toast message. |
| `src/hooks/useTransactions.ts` | Loads a page of transactions, keeps `page`/`pageSize`/`total` in sync, steps back when the current page becomes empty, exposes `reload`. |
| `src/utils/format.ts` | `formatAmount` (2 decimals) and `formatDateTime` helpers. |
| `src/utils/validation.ts` | Client-side form validation mirroring the core backend rules (required fields, target account required for TRANSFER/PAYMENT, positive amount with up to 2 decimals); max-length and integer-digit limits are enforced by the backend. |
| `src/test/setup.ts` | Vitest setup (loads `@testing-library/jest-dom`). |

### 2.4 `k8s/`

Plain Kubernetes manifests for namespace `homework`. Filenames are prefixed so
`kubectl apply -f k8s/` creates the namespace before the namespaced resources.

| File | Contents |
| --- | --- |
| `00-namespace.yaml` | Namespace `homework`. |
| `20-backend.yaml` | Backend Deployment (1 replica — the in-memory H2 database lives in the pod, `homework-backend:latest`, `imagePullPolicy: IfNotPresent`, startup/readiness probe `/actuator/health`, liveness probe `/actuator/health/liveness`, resources) + ClusterIP Service `backend` on port 8080. |
| `30-frontend.yaml` | Frontend Deployment (1 replica, `homework-frontend:latest`, `imagePullPolicy: IfNotPresent`, env `BACKEND_URL=http://backend.homework.svc.cluster.local:8080`, HTTP probes on `/`, resources) + ClusterIP Service `frontend` on port 80. |

### 2.5 `loadtest/`

k6 load-test scenarios and the cross-platform Node.js runner.

| Path | Description |
| --- | --- |
| `run.mjs` | Zero-dependency Node.js runner that launches `grafana/k6` in Docker, mounts `loadtest/` at `/scripts` and `reports/` at `/report`, passes `BASE_URL` and `-e` knobs, has k6 export its `--summary-export` JSON into `reports/`, renders a self-contained HTML report next to it (unless `--no-report`), and propagates the k6 exit code. |
| `lib/common.js` | Shared helpers: `getBaseUrl`, ramp config readers (`VUS`, `DURATION`, `HOLD`), payload builders with unique reference numbers, HTTP helpers for all four endpoints (also recording per-second timeline buckets), shared checks, thresholds, and the `qps` peak-rate sampler. |
| `lib/report.mjs` | Renders the self-contained HTML load-test report from the k6 summary export (verdict, key metric cards, timeline charts, per-operation breakdown, thresholds, checks, all metrics) and accepts both the legacy flat `--summary-export` layout and the `values`-wrapped layout; `lib/report-charts.mjs` parses the per-second bucket data into inline SVG charts, `lib/report-format.mjs` formats metric values and `lib/report-styles.mjs` holds the inline stylesheet. |
| `lib/timeline.js` | Records each request's operation and latency into per-second buckets (`timeline_requests_<op>_b<n>`, `timeline_latency_b<n>`) to feed the report charts; the number of buckets is sized from `DURATION` + `HOLD`, and the metrics stay out of the “all metrics” table. |
| `create-vu.js` | Ramping-vus load test for `POST /transactions` with unique reference numbers. Knobs: `VUS`, `DURATION`, `HOLD`. |
| `list-vu.js` | Ramping-vus load test for `GET /transactions` with a random `start` in `[0, 200]`. Knobs: `VUS`, `DURATION`, `HOLD`, `PAGE_SIZE` (default 20, range 1–100). |
| `modify-vu.js` | Ramping-vus batch test: list the first 100 rows, then `PATCH` each row with new random values and the listed `version` (200 updated or 409 stale version accepted). Needs ≥ 100 existing rows. Knobs: `VUS`, `DURATION`, `HOLD`. |
| `delete-vu.js` | Ramping-vus batch test: list the first 100 rows, then `DELETE` each row (200 or 404 accepted). Needs ≥ 100 existing rows; destructive. Knobs: `VUS`, `DURATION`, `HOLD`. |
| `mixed-vu.js` | Ramping-vus mixed workload: 80% list, 6.67% each create/modify/delete; modify accepts 200/404/409, delete accepts 200/404. Records per-operation counters `mixed_*_ops` and latency Trends `mixed_*_duration`. Needs existing rows (`setup()` lists a 100-row page and aborts if empty). Knobs: `VUS`, `DURATION`, `HOLD`. |

### 2.6 `docs/`

Every document exists in both English (`docs/`) and Chinese (`docs/zh/`); the Chinese version is the source of truth.

| Path | Description |
| --- | --- |
| `manual.md` | This command manual and directory guide (English). |
| `kubernetes.md` | Local Docker Desktop Kubernetes deployment guide (deploy, port-forward, tear down) (English). |
| `load-testing.md` | k6 load-test quick start (English): Docker Compose workflow, scenarios, knobs, thresholds, seeding/reset. |
| `zh/manual.md` | Chinese version of this manual. |
| `zh/kubernetes.md` | Chinese version of `kubernetes.md`. |
| `zh/load-testing.md` | Chinese version of `load-testing.md`. |

---

## 3. Port configuration (.env)

Default values in the repository-root `.env`:

| Variable | Default | Used by |
| --- | --- | --- |
| `FRONTEND_PORT` | `3000` | Vite dev server, Docker Compose host mapping, `kubectl port-forward` for the UI, backend CORS allowlist |
| `BACKEND_PORT` | `8080` | Spring Boot local server, Vite dev proxy, Docker Compose host mapping, `kubectl port-forward` for the API |

Container-internal ports are fixed: nginx `80`, backend `8080`.

Edit `.env` (plain `KEY=VALUE` lines, comments on their own lines), then restart whatever is
running so the new values are picked up.

---

## 4. Local development

### 4.1 Backend commands (Maven)

Run from the `backend/` directory:

```bash
cd backend
mvn spring-boot:run                              # start on BACKEND_PORT (default 8080)
mvn -s maven-settings.xml spring-boot:run        # same, downloading through the bundled Aliyun mirror
mvn test                                         # run all tests (27 API tests + 1 context test)
mvn -Dtest=TransactionApiTest test               # run only the API tests
mvn -Dtest=HomeworkApplicationTests test         # run only the context-load test
mvn "-Dtest=TransactionApiTest#deleteTransaction_shouldRemoveTransaction" test   # single test method
mvn clean package                                # compile, run tests, build target/homework-backend-0.0.1-SNAPSHOT.jar
mvn -DskipTests package                          # package without tests (same as the Docker build)
mvn clean                                        # delete target/
java -jar target/homework-backend-0.0.1-SNAPSHOT.jar   # run the packaged jar (in-memory H2, no external service)
```

> Quote `-Dtest=Class#method` on PowerShell — an unquoted `#` starts a comment there.

`maven-settings.xml` routes Maven Central through the Aliyun public mirror; pass
`-s maven-settings.xml` to any Maven command when downloads from Central are slow. Once the
artifacts are cached in `~/.m2`, the flag makes no difference.

Health check:

```bash
curl http://localhost:8080/actuator/health
curl http://localhost:8080/actuator/health/liveness
curl http://localhost:8080/actuator/health/readiness
```

The backend imports the repo-root `.env` (`server.port=${BACKEND_PORT:8080}`), so a changed
`BACKEND_PORT` in `.env` also changes the local port.

### 4.2 Frontend commands (npm)

Run from the `frontend/` directory itself (do not use `npm --prefix` from the repo root):

```bash
cd frontend
npm install                                      # install dependencies
npm ci                                           # clean, lockfile-exact install (used in the Docker build)
npm run dev                                      # Vite dev server on FRONTEND_PORT (default 3000), proxies /transactions to the backend
npm run build                                    # tsc --noEmit type-check + vite build into frontend/dist
npm run preview                                  # serve the production build locally (static check; no API proxy)
npm test                                         # Vitest: run all tests once
npm run test:watch                               # Vitest in watch mode
```

Run a single test file:

```bash
npx vitest run src/App.test.tsx
npx vitest run src/api/transactions.test.ts
npx vitest run src/components/Pagination.test.tsx
npx vitest run src/components/TransactionFormModal.test.tsx
```

Open `http://localhost:3000` (or your `FRONTEND_PORT`) while both the backend and the dev server
are running.

---

## 5. Docker Compose

Run from the repository root. Prerequisites: Docker with the Compose plugin.

### 5.1 Lifecycle commands

| Command | Purpose |
| --- | --- |
| `docker compose up --build -d` | Build images and start `backend` and `frontend` in the background |
| `docker compose up --build -d backend` | Start only the backend (enough for API clients and load tests) |
| `docker compose build` | Rebuild all images without starting containers |
| `docker compose build backend` | Rebuild a single service (`backend` or `frontend`) |
| `docker compose ps` | Show container status and health |
| `docker compose logs -f` | Follow logs of all services |
| `docker compose logs -f backend` | Follow logs of one service (`backend`, `frontend`) |
| `docker compose restart backend` | Restart one service |
| `docker compose stop` | Stop containers without removing them |
| `docker compose start` | Start stopped containers |
| `docker compose down` | Stop and remove containers (all in-memory data is cleared) |
| `docker compose down -v` | Also remove anonymous volumes |
| `docker compose config` | Render the final Compose file with `.env` interpolation applied (verify published ports) |

### 5.2 Data reset

The H2 in-memory database lives inside the backend container's memory and is not persisted, so
all transactions are lost when the backend container is removed or restarted.

```bash
docker compose restart backend                   # clear all transactions now (in-memory H2 data resets)
curl "http://localhost:8080/transactions"        # total is 0 after the restart
```

### 5.3 Endpoints after `docker compose up --build -d`

| URL | What |
| --- | --- |
| `http://localhost:3000` | UI (nginx serves the SPA and proxies `/transactions` to the backend) |
| `http://localhost:8080/transactions` | REST API directly |
| `http://localhost:8080/actuator/health` | Health check |

Ports come from `.env` (`FRONTEND_PORT`, `BACKEND_PORT`). Only the frontend and backend publish
ports on the host; the in-memory H2 database needs no separate service.

---

## 6. Kubernetes

Namespace: `homework`. Services are `ClusterIP` only and are reached with `kubectl port-forward`.

### 6.1 Automated deploy scripts

**PowerShell (Windows):**

```powershell
.\deploy-k8s.ps1                                       # build images, load into cluster, deploy, wait for rollout
.\deploy-k8s.ps1 -SkipBuild                            # reuse existing local images
.\deploy-k8s.ps1 -Registry registry.example.com/team   # tag + push to a registry, update Deployments
.\deploy-k8s.ps1 -Registry registry.example.com/team -Tag v1.0.0
```

| Parameter | Description |
| --- | --- |
| `-SkipBuild` | Reuse the local `homework-backend:latest` / `homework-frontend:latest` images instead of rebuilding |
| `-Registry <prefix>` | Registry prefix reachable by the cluster; images are tagged `<prefix>/homework-backend:<tag>` and `<prefix>/homework-frontend:<tag>`, pushed, and the Deployments are updated to use them |
| `-Tag <tag>` | Image tag used with `-Registry` (default: current timestamp `yyyyMMdd-HHmmss`); only valid together with `-Registry` |

**Bash (Linux, macOS, Git Bash, WSL):**

```bash
./deploy-k8s.sh                                        # build, load, deploy, wait
./deploy-k8s.sh --skip-build
./deploy-k8s.sh --registry registry.example.com/team
./deploy-k8s.sh --registry registry.example.com/team --tag v1.0.0
./deploy-k8s.sh --help                                 # usage
```

| Option | Description |
| --- | --- |
| `--skip-build` | Reuse the local images instead of rebuilding |
| `--registry <prefix>` | Registry prefix reachable by the cluster (also accepts `--registry=<prefix>`) |
| `--tag <tag>` | Image tag used with `--registry` (also accepts `--tag=<tag>`) |
| `-h`, `--help` | Show usage |

What both scripts do, in order:

1. Require `docker` and `kubectl`; read the current kubectl context and node names.
2. Build `homework-backend:latest` and `homework-frontend:latest` (unless `-SkipBuild` / `--skip-build`).
3. Deliver images to the cluster:
   - With `-Registry` / `--registry`: tag and `docker push`; Deployments are updated with `kubectl set image`.
   - Otherwise, if every node is a Docker container with `ctr` (Docker Desktop's kind node, kind, k3d): `docker save` → `docker cp` into each node → `ctr -n k8s.io images import`.
   - Otherwise falls back to `kind load docker-image` or `minikube image load` when those CLIs are present.
4. Apply `k8s/`, then either update Deployment images (registry mode) or `kubectl rollout restart` backend and frontend (local mode, so `:latest` pods pick up new images).
5. Wait for `deployment/backend` and `deployment/frontend` rollouts (180s timeout each).
6. Print the port-forward commands for the UI and API using the ports from `.env`.

### 6.2 Manual deployment

```bash
# 1. Build images
docker build -t homework-backend:latest ./backend
docker build -t homework-frontend:latest ./frontend

# 2. Make images available to the cluster (pick the variant for your cluster)
kind load docker-image homework-backend:latest homework-frontend:latest
minikube image load homework-backend:latest
minikube image load homework-frontend:latest

# Docker Desktop's built-in kind node (no kind CLI): export, copy and import per node
docker save -o homework-k8s-images.tar homework-backend:latest homework-frontend:latest
docker cp homework-k8s-images.tar <node-container>:/root/homework-k8s-images.tar
docker exec <node-container> ctr -n k8s.io images import /root/homework-k8s-images.tar

# 3. Deploy
kubectl apply -f k8s/
kubectl -n homework get pods

# 4. Reach the app (each port-forward in its own terminal)
kubectl -n homework port-forward svc/frontend 3000:80      # UI  -> http://localhost:3000
kubectl -n homework port-forward svc/backend 8080:8080     # API -> http://localhost:8080/transactions

# 5. Tear down
kubectl delete -f k8s/
```

### 6.3 Operational commands

| Command | Purpose |
| --- | --- |
| `kubectl config current-context` | Show the active cluster context |
| `kubectl get nodes` | List cluster nodes |
| `kubectl apply -f k8s/` | Re-apply all manifests |
| `kubectl -n homework get pods -o wide` | Pod status, IPs and node placement |
| `kubectl -n homework get services` | List Services and ClusterIPs |
| `kubectl -n homework logs -f deployment/backend` | Follow backend logs |
| `kubectl -n homework logs -f deployment/frontend` | Follow frontend (nginx) logs |
| `kubectl -n homework rollout status deployment/backend --timeout=180s` | Wait for a rollout to finish (same for `frontend`) |
| `kubectl -n homework rollout restart deployment/backend` | Recreate backend pods (needed after loading a new `:latest` image; also clears the in-memory H2 data) |
| `kubectl -n homework rollout restart deployment/frontend` | Recreate frontend pods |
| `kubectl -n homework set image deployment/backend backend=<registry>/homework-backend:<tag>` | Point the backend Deployment at a pushed image |
| `kubectl -n homework set image deployment/frontend frontend=<registry>/homework-frontend:<tag>` | Point the frontend Deployment at a pushed image |
| `kubectl -n homework delete pod -l app=backend` | Restart the backend pod (its in-memory H2 data is cleared) |
| `kubectl delete -f k8s/` | Delete all resources created by the manifests |

> The frontend nginx resolves `BACKEND_URL` (default `http://backend:8080`, overridden in
> `k8s/30-frontend.yaml` to `http://backend.homework.svc.cluster.local:8080`). Renaming the
> backend Service requires updating that value.

---

## 7. Load testing (k6)

Scenarios run inside the `grafana/k6` Docker image against the Docker Compose stack.

### 7.1 Target backend

The scenarios run inside the `grafana/k6` Docker image, so Node.js and Docker are required.
Load tests always target the Compose stack (section 5): start it and wait until it is healthy:

```bash
# from the repository root
docker compose up --build -d backend
docker compose ps                              # wait until backend is healthy
curl http://localhost:8080/actuator/health
```

Every runner command passes `--network homework_default`: k6 joins the Compose network and
calls `http://backend:8080` directly, bypassing Docker host port forwarding, so runs behave the
same on Windows, macOS and Linux. Reset data with `docker compose restart backend`.

### 7.2 Runner options (`loadtest/run.mjs`)

```bash
node loadtest/run.mjs --help
```

| Option | Alias | Default | Meaning |
| --- | --- | --- | --- |
| `SCENARIO` (positional) | — | — (required) | Scenario name matching `loadtest/<name>.js` |
| `--scenario NAME` | `-s` | — (required) | Same as the positional argument |
| `--base-url URL` | `-b` | `http://host.docker.internal:8080` (or `http://backend:8080` with `--network`) | Target API base URL, passed to k6 as `BASE_URL` |
| `--env KEY=VALUE` | `-e` | — | Scenario knob (e.g. `VUS=50`); repeatable |
| `--network NAME` | `-n` | — | Attach the k6 container to an existing Docker network (e.g. `homework_default`) and switch the default target to `http://backend:8080` |
| `--host` | — | — | Run the k6 container with host networking so a host-run backend is reached via `http://localhost:8080`; cannot be combined with `--network` |
| `--no-report` | — | — | Skip the k6 summary export and the HTML report |
| `--image IMAGE` | `-i` | `grafana/k6:latest` | k6 Docker image to run |
| `--help` | `-h` | — | Print usage and the list of scenarios found in `loadtest/` |

Notes:

- The runner requires Node.js and Docker; it works identically on Windows, macOS and Linux.
- The k6 exit code is propagated: a failed threshold makes the runner exit non-zero.
- `--network homework_default` joins the Compose network and calls `http://backend:8080`
  directly, bypassing Docker host port forwarding (which avoids sporadic `dial: i/o timeout`
  errors on high-rate runs). The network name is `<compose-project>_default` —
  `homework_default` when Compose runs from this folder; every command in this chapter passes it.
- An explicit `--base-url` overrides the default target.
- The backend container always listens on `8080` inside the Compose network, so `BACKEND_PORT`
  in `.env` does not affect `--network homework_default` runs.
- Unless `--no-report` is given, k6 writes its native summary export to
  `reports/<scenario>-<timestamp>.json` and the runner renders
  `reports/<scenario>-<timestamp>.html` from it (self-contained, open directly in a browser).
  Report problems only print a warning; the k6 exit code is still propagated.

### 7.3 Scenario reference

Shared ramp knobs (all `*-vu` scenarios):

| Variable | Default | Meaning |
| --- | --- | --- |
| `VUS` | `10` | VU count reached at the end of the linear 0 → VUS ramp |
| `DURATION` | `30s` | Duration of the linear ramp |
| `HOLD` | none | Optional steady-state plateau: keep `VUS` for this duration after the linear ramp ends (e.g. `HOLD=30s`) |

| Scenario | Target workflow | Data requirement | Extra knobs |
| --- | --- | --- | --- |
| `create-vu` | `POST /transactions` with unique reference numbers; only 200 expected | None; each run accumulates rows (each request has its own unique `referenceNo`) | `VUS`, `DURATION`, `HOLD` |
| `list-vu` | `GET /transactions?start=<random 0–200>&pageSize=<PAGE_SIZE>`; 200 with `data` array and numeric `total` | Seed rows first for realistic results | `VUS`, `DURATION`, `HOLD`, `PAGE_SIZE` (default `20`, range `1–100`) |
| `modify-vu` | Lists the first 100 rows, then `PATCH`es every row with new random values and the listed `version`; 200 (updated) and 409 (stale version from a racing VU) accepted | ≥ 100 existing rows (no seeding) | `VUS`, `DURATION`, `HOLD` |
| `delete-vu` | Lists the first 100 rows, then `DELETE`s every row; 200 and 404 both accepted | ≥ 100 existing rows; **destructive** — repopulate before rerunning | `VUS`, `DURATION`, `HOLD` |
| `mixed-vu` | 80% list (random start 0–200, pageSize 20), ~6.67% each create/modify/delete; modify accepts 200, 404 or 409, delete accepts 200 or 404 | Existing rows required — `setup()` lists a 100-row page and aborts if empty | `VUS`, `DURATION`, `HOLD` |

Thresholds: `checks rate==1`, `http_req_failed rate<0.01`,
`http_req_duration p(95)<100ms`, `p(99)<200ms`.

Key metrics in the k6 summary:

| Metric | Meaning |
| --- | --- |
| `qps` | Custom Trend sampled roughly once per second from the test-wide completed-iteration rate; **`qps` max is the peak QPS** during the ramp |
| `iterations/s` | Average completed iterations per second over the whole run |
| `http_reqs/s` | Total HTTP request rate across all endpoints in the scenario |
| `mixed_list_ops`, `mixed_create_ops`, `mixed_modify_ops`, `mixed_delete_ops` | Actual operation split in `mixed-vu` |
| `mixed_list_duration`, `mixed_create_duration`, `mixed_modify_duration`, `mixed_delete_duration` | `mixed-vu` per-operation latency Trends (milliseconds of each sampled request); rendered as the operation breakdown in the HTML report |
| `timeline_requests_<op>_b<n>`, `timeline_latency_b<n>` | Per-second bucket counters and latency Trends (recorded by `lib/timeline.js` to draw the report charts; idle buckets are absent from the summary and stay out of the “all metrics” table) |

For `modify-vu`, `delete-vu` and `mixed-vu`, write requests are the `qps` unit (for
`modify-vu`/`delete-vu`, completed batches × 100-row page size); `iterations/s` counts batches.

### 7.4 Runner examples

Commands run from the repository root against the Compose stack (section 7.1); every command
passes `--network homework_default`.

```bash
# from the repository root (or `cd loadtest` and run `node run.mjs ...`)

# Create ramp
node loadtest/run.mjs create-vu --network homework_default
node loadtest/run.mjs create-vu --network homework_default -e VUS=50
node loadtest/run.mjs create-vu --network homework_default -e VUS=100 -e DURATION=60s

# List ramp
node loadtest/run.mjs list-vu --network homework_default
node loadtest/run.mjs list-vu --network homework_default -e VUS=50 -e PAGE_SIZE=100

# Modify batch ramp
node loadtest/run.mjs modify-vu --network homework_default
node loadtest/run.mjs modify-vu --network homework_default -e VUS=50 -e DURATION=60s

# Delete batch ramp
node loadtest/run.mjs delete-vu --network homework_default
node loadtest/run.mjs delete-vu --network homework_default -e VUS=20

# Mixed workload ramp (HOLD appends a steady-state plateau at the target VUs)
node loadtest/run.mjs mixed-vu --network homework_default
node loadtest/run.mjs mixed-vu --network homework_default -e VUS=100 -e DURATION=60s
node loadtest/run.mjs mixed-vu --network homework_default -e VUS=100 -e DURATION=60s -e HOLD=30s
```

### 7.5 Recommended full sequence

```bash
docker compose up --build -d backend

# Reset data first
docker compose restart backend

# Populate data: create-vu stores one row per successful create; run it long enough to seed >= 100 rows
node loadtest/run.mjs create-vu --network homework_default -e VUS=20 -e DURATION=20s

node loadtest/run.mjs modify-vu --network homework_default -e VUS=30 -e DURATION=30s
node loadtest/run.mjs list-vu --network homework_default -e VUS=50 -e DURATION=30s
node loadtest/run.mjs mixed-vu --network homework_default -e VUS=50 -e DURATION=30s
node loadtest/run.mjs delete-vu --network homework_default -e VUS=20 -e DURATION=20s   # destructive: removes rows

# Reset data again
docker compose restart backend
```

### 7.6 Running k6 directly (without the runner)

Join the Compose network and call the backend container directly.

Bash / Git Bash / WSL:

```bash
cd loadtest

docker run --rm --network homework_default \
  -v "$(pwd):/scripts" -w /scripts \
  -e BASE_URL=http://backend:8080 \
  grafana/k6 run list-vu.js

# Pass scenario knobs the same way
docker run --rm --network homework_default \
  -v "$(pwd):/scripts" -w /scripts \
  -e BASE_URL=http://backend:8080 \
  -e VUS=50 -e DURATION=60s \
  grafana/k6 run create-vu.js
```

PowerShell:

```powershell
cd loadtest

docker run --rm --network homework_default `
  -v "${PWD}:/scripts" -w /scripts `
  -e BASE_URL=http://backend:8080 `
  grafana/k6 run list-vu.js
```

---

## 8. REST API reference and curl commands

Base URL: `http://localhost:8080` (`BACKEND_PORT` from `.env`).

### 8.1 Endpoints

| Method | Path | Description | Success | Error responses |
| --- | --- | --- | --- | --- |
| `POST` | `/transactions` | Create a transaction; inserts the row so the `UNIQUE(reference_no)` constraint rejects duplicates atomically, assigns a Snowflake id (`ASSIGN_ID`), `version = 0`, `createdAt = updatedAt = now` | `200`, empty body | `400` Bean Validation failure, malformed body or unknown enum; `409` duplicate `referenceNo` |
| `GET` | `/transactions?start=&pageSize=` | List a page (`data`) plus total count (`total`); rows are ordered by id descending (newest first) | `200`, JSON | `400` `pageSize` outside 0–100 or non-numeric parameter |
| `PATCH` | `/transactions` | Modify an existing transaction (body includes `id` and the current `version`); preserves `createdAt` and `referenceNo` (immutable), updates `updatedAt`, and increments `version` only when the stored version still matches | `200`, empty body | `400` Bean Validation failure, missing `version` or malformed body; `404` id not found; `409` stale `version` |
| `DELETE` | `/transactions/{id}` | Delete a transaction | `200`, empty body | `400` non-numeric id; `404` id not found |
| `GET` | `/actuator/health` | Health (includes the database check; `503` when DOWN) | `200` UP | `503` DOWN |
| `GET` | `/actuator/health/liveness` | Liveness group | `200` | — |
| `GET` | `/actuator/health/readiness` | Readiness group | `200` | — |

Request body fields (`POST`; `PATCH` sends `id`, `version` plus the mutable fields, never `referenceNo`):

| Field | Type | Notes |
| --- | --- | --- |
| `id` | number or string | `PATCH` only, required; matches the string id returned by `GET` |
| `version` | number | `PATCH` only, required; the row `version` returned by `GET`; a stale value is rejected with 409 |
| `referenceNo` | string | `POST` only, required; 1–128 characters; unique (duplicates rejected with 409) and immutable after creation |
| `sourceAccount` | string | Required; 1–64 characters |
| `targetAccount` | string / null | Optional, max 64 characters; required (non-blank) for `TRANSFER` and `PAYMENT` |
| `amount` | number (decimal) | Required; greater than 0, at most 15 integer digits and 2 decimal places |
| `type` | string | Required; `DEPOSIT` \| `WITHDRAWAL` \| `TRANSFER` \| `PAYMENT` |
| `status` | string | Required; `PENDING` \| `COMPLETED` \| `FAILED` \| `REVERSED` |

`PATCH` replaces all mutable fields, so every field except `targetAccount` must be supplied even when unchanged, and `version` must match the stored version.

List response row fields:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | 64-bit id serialized as string |
| `referenceNo`, `sourceAccount`, `targetAccount` | string | As stored |
| `amount` | number | As stored |
| `type`, `status` | string | Enum names |
| `createdAt`, `updatedAt` | string (ISO-8601 Instant) | Timestamps |
| `version` | number | Starts at 0, +1 on each successful modify; send it back in `PATCH` |

Error body shape (all error responses):

```json
{
  "status": 409,
  "error": "Conflict",
  "message": "Transaction with the same reference number already exists",
  "timestamp": "2026-12-18T08:00:00Z"
}
```

| Status | Error | Message examples |
| --- | --- | --- |
| `400` | `Bad Request` | `Malformed request body`, validation messages such as `amount: must be greater than 0; referenceNo: must not be blank` or `targetAccount must not be blank for TRANSFER and PAYMENT transactions`, and the standard reason phrase for invalid parameter types |
| `404` | `Not Found` | `Transaction not found` |
| `409` | `Conflict` | `Transaction with the same reference number already exists`; `Transaction was modified by another request; reload and retry` (stale `version` on `PATCH`) |
| `500` | `Internal Server Error` | `Unexpected server error` |

### 8.2 curl examples

```bash
# Create a transaction (200, empty body)
curl -i -X POST http://localhost:8080/transactions \
  -H "Content-Type: application/json" \
  -d '{"referenceNo":"REF-20261218-0001","sourceAccount":"ACC-001","targetAccount":"ACC-002","amount":250.75,"type":"TRANSFER","status":"PENDING"}'

# Duplicate create (409 Conflict, JSON error body)
curl -i -X POST http://localhost:8080/transactions \
  -H "Content-Type: application/json" \
  -d '{"referenceNo":"REF-20261218-0001","sourceAccount":"ACC-001","targetAccount":"ACC-002","amount":250.75,"type":"TRANSFER","status":"PENDING"}'

# List a page (200): {"data":[...],"total":N}
curl "http://localhost:8080/transactions?start=0&pageSize=10"
curl "http://localhost:8080/transactions?start=10&pageSize=10"

# Without pagination parameters: total is returned, data is empty
curl "http://localhost:8080/transactions"

# Modify a transaction (200, empty body); id can be a number or a string.
# version is required: pass the row version returned by the list.
# referenceNo is immutable: PATCH does not accept it (a referenceNo in the body is ignored).
curl -i -X PATCH http://localhost:8080/transactions \
  -H "Content-Type: application/json" \
  -d '{"id":"<id-from-list>","version":0,"sourceAccount":"ACC-010","targetAccount":"ACC-020","amount":99.99,"type":"PAYMENT","status":"REVERSED"}'

# Modify with a stale version (409 Conflict: the row was changed in the meantime)
curl -i -X PATCH http://localhost:8080/transactions \
  -H "Content-Type: application/json" \
  -d '{"id":"<id-from-list>","version":0,"sourceAccount":"ACC-010","targetAccount":"ACC-020","amount":99.99,"type":"PAYMENT","status":"REVERSED"}'

# Modify a missing transaction (404)
curl -i -X PATCH http://localhost:8080/transactions \
  -H "Content-Type: application/json" \
  -d '{"id":999,"version":0,"sourceAccount":"ACC-010","targetAccount":"ACC-020","amount":10,"type":"PAYMENT","status":"PENDING"}'

# Delete an existing transaction (200, empty body)
curl -i -X DELETE "http://localhost:8080/transactions/<id>"

# Delete a missing transaction (404) / non-numeric id (400)
curl -i -X DELETE http://localhost:8080/transactions/999
curl -i -X DELETE http://localhost:8080/transactions/not-a-number

# Malformed body, e.g. unknown enum value (400)
curl -i -X POST http://localhost:8080/transactions \
  -H "Content-Type: application/json" \
  -d '{"referenceNo":"REF-BAD","type":"UNKNOWN_TYPE"}'

# Bean Validation failure, e.g. non-positive amount and missing targetAccount for TRANSFER (400)
curl -i -X POST http://localhost:8080/transactions \
  -H "Content-Type: application/json" \
  -d '{"referenceNo":"REF-INVALID","sourceAccount":"ACC-001","amount":-5,"type":"TRANSFER","status":"PENDING"}'
```

**PowerShell equivalents** (plain `curl` is an alias for `Invoke-WebRequest` in Windows PowerShell):

```powershell
# Create
Invoke-RestMethod -Method Post -Uri http://localhost:8080/transactions `
  -ContentType 'application/json' `
  -Body '{"referenceNo":"REF-20261218-0001","sourceAccount":"ACC-001","targetAccount":"ACC-002","amount":250.75,"type":"TRANSFER","status":"PENDING"}'

# List
Invoke-RestMethod -Uri 'http://localhost:8080/transactions?start=0&pageSize=10' |
  ConvertTo-Json -Depth 5

# Delete
Invoke-RestMethod -Method Delete -Uri 'http://localhost:8080/transactions/<id>'
```

---

## 9. Troubleshooting commands

### 9.1 `docker pull` hangs behind registry mirrors

If a pull hangs (the Dockerfile base images or `grafana/k6:latest` for the load-test runner),
probe the configured mirrors:

```powershell
# Show the mirrors the daemon is configured to use
docker info --format "{{json .RegistryConfig}}"

# Probe mirror v2 endpoints (401 = alive, 403/timeout = dead)
foreach ($m in @("https://docker.1ms.run/","https://docker.m.daocloud.io/","https://docker.xuanyuan.me/","https://public.ecr.aws/")) {
  $code = curl.exe -sS -m 8 -o NUL -w "%{http_code}" "$($m)v2/" 2>&1
  Write-Output "$m -> $code"
}
```

Pull through a working mirror and pass it with `--image` for the load-test runner (or re-tag it
as `grafana/k6:latest`):

```bash
docker pull docker.1ms.run/grafana/k6:latest
node loadtest/run.mjs list-vu --image docker.1ms.run/grafana/k6:latest

docker tag docker.1ms.run/grafana/k6:latest grafana/k6:latest
docker image ls grafana/k6
```

### 9.2 Common issues

| Symptom | Cause / fix |
| --- | --- |
| Backend fails to start: port `8080` already in use | Another process uses `BACKEND_PORT`. Stop it or change `BACKEND_PORT` in `.env` (the backend, Vite proxy and Compose all read it) |
| `/actuator/health` returns 503 / DOWN | The health group includes the database check. Check `docker compose ps` and the backend logs; a broken `spring.datasource.url` or a missing `schema.sql` keeps the app DOWN |
| Vite dev server exits immediately | `FRONTEND_PORT` is already in use; `strictPort` is enabled so it fails instead of switching ports. Free the port or change `.env` |
| `docker compose` publishes unexpected ports | Check `.env` and run `docker compose config` |
| Frontend changes not visible in Kubernetes | Manifests use `:latest` with `imagePullPolicy: IfNotPresent`. Re-run `deploy-k8s.ps1` / `deploy-k8s.sh`, or load the new image and run `kubectl -n homework rollout restart deployment/frontend` (same for `backend`) |
| Frontend calls fail in `npm run preview` | Preview serves the static build only; API proxying is configured for the Vite dev server and the nginx container, not preview |
| `PATCH` or the edit form fails with 409 `Transaction was modified by another request; reload and retry` | The row changed since it was read (optimistic lock). Reload the list and retry the edit with the fresh `version` |
| `delete-vu` or `modify-vu` checks fail on a small dataset | Fewer than 100 rows in the table. Seed with `create-vu` (or the UI/API) before running; delete-vu shrinks the dataset as it runs |
| `mixed-vu` aborts during setup with "Setup list returned no rows" | The table is empty. Seed rows first (e.g. with `create-vu`) |
| `node run.mjs ... --network homework_default` says the network was not found | The Compose stack is not running or the project folder/network name differs; run `docker network ls` and pass the actual name |
| `node run.mjs` reports connection errors or timeouts to the API | Make sure the Compose stack is running and pass `--network homework_default` so k6 calls `http://backend:8080` directly, bypassing Docker host port forwarding |
| Stale data between load-test runs | Reset the in-memory H2 data by restarting the backend: `docker compose restart backend` |
| Leftover Kubernetes resources | `kubectl delete -f k8s/` |
