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
| Redis | 7 | Local backend runs without Docker (`localhost:6379`) |
| Docker + Compose plugin | recent | Docker Compose deployment, image builds, the k6 runner |
| kubectl + a Kubernetes cluster | any (kind, minikube, Docker Desktop) | Kubernetes deployment |
| k6 | latest | Direct load-test runs outside Docker |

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
│   │   ├── mappers/          # MapStruct DTO <-> entity mapper
│   │   ├── models/
│   │   │   ├── dto/request/  # Request payloads
│   │   │   ├── dto/response/ # Response payloads
│   │   │   ├── entity/       # Transaction entity stored in Redis
│   │   │   └── enums/        # TransactionType, TransactionStatus
│   │   ├── services/         # Business logic + Redis persistence
│   │   ├── validations/      # Bean Validation constraint (target account rule)
│   │   └── HomeworkApplication.java
│   ├── src/main/resources/   # application.yml
│   ├── src/test/java/com/example/homework/  # JUnit + MockMvc tests
│   ├── target/               # Maven build output (generated)
│   ├── Dockerfile
│   ├── .dockerignore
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
│   ├── docker-pull-troubleshooting.md  # Registry mirror pull troubleshooting (English)
│   └── zh/                   # Chinese documentation (source of truth)
│       ├── manual.md         # This command manual and directory guide
│       ├── kubernetes.md     # Local Docker Desktop Kubernetes deployment guide
│       ├── load-testing.md   # k6 load-test quick start
│       └── docker-pull-troubleshooting.md
├── k8s/                      # Plain Kubernetes manifests
├── loadtest/                 # k6 load-test scenarios + Node.js runner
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
| `docker-compose.yml` | Defines three services: `redis` (7-alpine, persistence disabled, `/data` on tmpfs), `backend` (built from `./backend`, published on `${BACKEND_PORT}`, waits for Redis health), `frontend` (built from `./frontend`, published on `${FRONTEND_PORT}`, waits for backend health). |
| `deploy-k8s.ps1` | PowerShell one-command build + image delivery + deploy script. Parameters: `-SkipBuild`, `-Registry`, `-Tag`. |
| `deploy-k8s.sh` | Bash equivalent. Options: `--skip-build`, `--registry`, `--tag`, `-h/--help`. |
| `README.md` | English quick-start overview (run, test, load test). |
| `README.zh-CN.md` | Chinese quick-start overview. |
| `.gitignore` | Ignores `target/`, `node_modules/`, `dist/`, `.idea/`, logs, OS files. `.env` is intentionally not ignored: it only holds shared port defaults and is committed. |

### 2.2 `backend/`

Spring Boot REST API.

| Path | Description |
| --- | --- |
| `pom.xml` | Maven project (Spring Boot 4.2.0 parent, Java 21). Dependencies: Spring Web MVC, Spring Boot Validation (Bean Validation / Hibernate Validator), Actuator, Spring Boot Test, Lombok, MyBatis-Plus (provides the Snowflake `Sequence` id generator), Redisson, MapStruct. Compiler plugin runs annotation processors in order: Lombok, Lombok-MapStruct binding, MapStruct. |
| `Dockerfile` | Multi-stage build: `maven:3.9-eclipse-temurin-21` resolves dependencies in a cached layer and packages the jar with tests skipped; `eclipse-temurin:21-jre` runs `/app/app.jar` as non-root `appuser` on port 8080. |
| `.dockerignore` | Excludes `target/`, `.idea/`, `*.iml` from the Docker build context. |
| `target/` | Maven build output (generated, gitignored; safe to delete with `mvn clean`). |
| `HomeworkApplication.java` | Spring Boot entry point. |

Inside `src/main/java/com/example/homework/`:

| Path | Description |
| --- | --- |
| `advices/GlobalExceptionHandler.java` | `@RestControllerAdvice` that converts exceptions into the uniform `ErrorResDTO` body: duplicate reference number → 409, missing transaction → 404, malformed JSON/enum or invalid parameter types → 400, Bean Validation failures on request bodies and query parameters → 400 with every violation joined into `message` (e.g. `amount: must be greater than 0; referenceNo: must not be blank`), any other exception → 500. |
| `configurations/WebConfig.java` | CORS configuration; allowed origins come from `app.cors.allowed-origins` (built from `FRONTEND_PORT`), methods GET/POST/PATCH/DELETE/OPTIONS, preflight cached for 3600s. |
| `controllers/TransactionController.java` | Endpoints under `/transactions`: `POST` create, `PATCH` modify, `DELETE /{id}` delete, `GET` list with pagination. |
| `exceptions/DuplicatedOperationException.java` | Thrown when a `referenceNo` already exists (mapped to 409 Conflict). |
| `exceptions/TransactionNotFoundException.java` | Thrown when an id is missing on modify/delete (mapped to 404 Not Found). |
| `mappers/TransactionMapper.java` | MapStruct mapper: create/modify DTO → entity and entity → response row DTO. |
| `models/dto/request/TransactionRequest.java` | Interface exposing `type` and `targetAccount`, shared by the create and modify DTOs for the cross-field constraint. |
| `models/dto/request/CreateTransactionDTO.java` | Request body for `POST /transactions`: `referenceNo`, `sourceAccount`, `targetAccount`, `amount`, `type`, `status`; all required except `targetAccount` (required for TRANSFER/PAYMENT), `referenceNo` max 128 characters and other strings max 64 characters, amount > 0 with at most 2 decimal places. |
| `models/dto/request/ModifyTransactionDTO.java` | Request body for `PATCH /transactions`: `id` plus the mutable fields (`referenceNo` is immutable and not accepted); same Bean Validation rules as create and all fields required. |
| `models/dto/request/ListTransactionDTO.java` | Query parameters for `GET /transactions`: `pageSize` (0–100, `MAX_PAGE_SIZE`), `start` (negative values are clamped to 0 by the service). |
| `models/dto/response/ListTransactionResDTO.java` | List response `{ "data": [...], "total": n }`; the row `id` is serialized as a JSON string because 64-bit Snowflake ids exceed JavaScript's safe integer range. |
| `models/dto/response/ErrorResDTO.java` | Uniform error body: `status`, `error`, `message`, `timestamp`. |
| `models/entity/Transaction.java` | Entity stored in the Redis hash: `id`, `referenceNo`, `sourceAccount`, `targetAccount`, `amount`, `type`, `status`, `createdAt`, `updatedAt`, `version`. |
| `models/enums/TransactionType.java` | `DEPOSIT`, `WITHDRAWAL`, `TRANSFER`, `PAYMENT`. |
| `models/enums/TransactionStatus.java` | `PENDING`, `COMPLETED`, `FAILED`, `REVERSED`. |
| `services/TransactionService.java` | Core logic over Redisson: Redis hash `transactions` (id → transaction), duplicate detection via Redis buckets `referenceNo_<referenceNo>` reserved atomically with `SET NX` (`trySet`), Snowflake ids, `version + 1` on modify while keeping `referenceNo` immutable, pagination by scanning the hash in batches of 100 and skipping `start` entries. |
| `validations/ValidTargetAccount.java` | Class-level Bean Validation annotation requiring a non-blank `targetAccount` for TRANSFER and PAYMENT transactions. |
| `validations/TargetAccountValidator.java` | Constraint validator backing `@ValidTargetAccount`. |

Resources and tests:

| Path | Description |
| --- | --- |
| `src/main/resources/application.yml` | App name; optionally imports the repo-root `.env`; excludes JDBC auto-configuration; Redis at `localhost:6379` database 0; HTTP port from `BACKEND_PORT` (default 8080); enables `/actuator/health/liveness` and `/actuator/health/readiness`; CORS origins from `FRONTEND_PORT`. |
| `src/test/java/com/example/homework/TransactionApiTest.java` | 23 API tests through MockMvc with a mocked Redisson client backed by in-memory collections (no Redis server needed): all four endpoints, duplicate/concurrent-duplicate creates (409), request validation failures (missing/blank fields, invalid amount, target account rule, missing PATCH id, `pageSize` bounds) (400), malformed body (400), missing rows (404), non-numeric id (400), pagination edge cases, string id serialization, CORS preflight allow/reject. |
| `src/test/java/com/example/homework/HomeworkApplicationTests.java` | Context-load smoke test with a mocked `RedissonClient`. |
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
| `10-redis.yaml` | Redis Deployment (1 replica, `redis:7-alpine`, persistence disabled, `/data` on a memory-backed `emptyDir`, `redis-cli ping` probes, CPU/memory requests and limits) + ClusterIP Service `redis` on port 6379. |
| `20-backend.yaml` | Backend Deployment (1 replica, `homework-backend:latest`, `imagePullPolicy: IfNotPresent`, env `SPRING_DATA_REDIS_HOST=redis`, startup/readiness probe `/actuator/health`, liveness probe `/actuator/health/liveness`, resources) + ClusterIP Service `backend` on port 8080. |
| `30-frontend.yaml` | Frontend Deployment (1 replica, `homework-frontend:latest`, `imagePullPolicy: IfNotPresent`, env `BACKEND_URL=http://backend.homework.svc.cluster.local:8080`, HTTP probes on `/`, resources) + ClusterIP Service `frontend` on port 80. |

### 2.5 `loadtest/`

k6 load-test scenarios and the cross-platform Node.js runner.

| Path | Description |
| --- | --- |
| `run.mjs` | Zero-dependency Node.js runner that launches `grafana/k6` in Docker, mounts `loadtest/` at `/scripts`, passes `BASE_URL` and `-e` knobs, and propagates the k6 exit code. |
| `lib/common.js` | Shared helpers: `getBaseUrl`, ramp config readers (`VUS`, `DURATION`), payload builders with unique reference numbers, HTTP helpers for all four endpoints, shared checks, thresholds, and the `qps` peak-rate sampler. |
| `create-vu.js` | Ramping-vus load test for `POST /transactions` with unique reference numbers. Knobs: `VUS`, `DURATION`. |
| `list-vu.js` | Ramping-vus load test for `GET /transactions` with a random `start` in `[0, 200]`. Knobs: `VUS`, `DURATION`, `PAGE_SIZE` (default 20, range 1–100). |
| `modify-vu.js` | Ramping-vus batch test: list the first 100 rows, then `PATCH` each row. Needs ≥ 100 existing rows. Knobs: `VUS`, `DURATION`. |
| `delete-vu.js` | Ramping-vus batch test: list the first 100 rows, then `DELETE` each row (200 or 404 accepted). Needs ≥ 100 existing rows; destructive. Knobs: `VUS`, `DURATION`. |
| `mixed-vu.js` | Ramping-vus mixed workload: 80% list, 6.67% each create/modify/delete. Needs existing rows (`setup()` lists a 100-row page and aborts if empty). Knobs: `VUS`, `DURATION`. |

### 2.6 `docs/`

Every document exists in both English (`docs/`) and Chinese (`docs/zh/`); the Chinese version is the source of truth.

| Path | Description |
| --- | --- |
| `manual.md` | This command manual and directory guide (English). |
| `kubernetes.md` | Local Docker Desktop Kubernetes deployment guide (deploy, port-forward, tear down) (English). |
| `load-testing.md` | k6 load-test quick start (English): local run vs Docker Compose, scenarios, knobs, thresholds, seeding/reset. |
| `docker-pull-troubleshooting.md` | Diagnosis and fix for `docker pull` hanging behind Chinese registry mirrors (dead mirror in `registry-mirrors`, probing mirrors, pulling from a working mirror and re-tagging) (English). |
| `zh/manual.md` | Chinese version of this manual. |
| `zh/kubernetes.md` | Chinese version of `kubernetes.md`. |
| `zh/load-testing.md` | Chinese version of `load-testing.md`. |
| `zh/docker-pull-troubleshooting.md` | Chinese version of `docker-pull-troubleshooting.md`. |

---

## 3. Port configuration (.env)

Default values in the repository-root `.env`:

| Variable | Default | Used by |
| --- | --- | --- |
| `FRONTEND_PORT` | `3000` | Vite dev server, Docker Compose host mapping, `kubectl port-forward` for the UI, backend CORS allowlist |
| `BACKEND_PORT` | `8080` | Spring Boot local server, Vite dev proxy, Docker Compose host mapping, `kubectl port-forward` for the API |

Container-internal ports are fixed: nginx `80`, backend `8080`, Redis `6379`.

Edit `.env` (plain `KEY=VALUE` lines, comments on their own lines), then restart whatever is
running so the new values are picked up.

---

## 4. Local development

### 4.1 Redis prerequisite

Local development requires a Redis instance already running on `localhost:6379`; how you install or
start it is up to you (no Docker required). Verify it is reachable:

```bash
redis-cli ping        # expected: PONG
```

### 4.2 Backend commands (Maven)

Run from the `backend/` directory:

```bash
cd backend
mvn spring-boot:run                              # start on BACKEND_PORT (default 8080)
mvn test                                         # run all tests (23 API tests + 1 context test)
mvn -Dtest=TransactionApiTest test               # run only the API tests
mvn -Dtest=HomeworkApplicationTests test         # run only the context-load test
mvn "-Dtest=TransactionApiTest#deleteTransaction_shouldRemoveTransaction" test   # single test method
mvn clean package                                # compile, run tests, build target/homework-backend-0.0.1-SNAPSHOT.jar
mvn -DskipTests package                          # package without tests (same as the Docker build)
mvn clean                                        # delete target/
java -jar target/homework-backend-0.0.1-SNAPSHOT.jar   # run the packaged jar (needs Redis at localhost:6379)
```

> Quote `-Dtest=Class#method` on PowerShell — an unquoted `#` starts a comment there.

Health check:

```bash
curl http://localhost:8080/actuator/health
curl http://localhost:8080/actuator/health/liveness
curl http://localhost:8080/actuator/health/readiness
```

The backend imports the repo-root `.env` (`server.port=${BACKEND_PORT:8080}`), so a changed
`BACKEND_PORT` in `.env` also changes the local port.

### 4.3 Frontend commands (npm)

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

Open `http://localhost:3000` (or your `FRONTEND_PORT`) while both Redis, the backend and the
dev server are running.

---

## 5. Docker Compose

Run from the repository root. Prerequisites: Docker with the Compose plugin.

### 5.1 Lifecycle commands

| Command | Purpose |
| --- | --- |
| `docker compose up --build -d` | Build images and start `redis`, `backend`, `frontend` in the background |
| `docker compose up --build -d redis backend` | Start only Redis and the backend (enough for API clients and load tests) |
| `docker compose build` | Rebuild all images without starting containers |
| `docker compose build backend` | Rebuild a single service (`backend` or `frontend`) |
| `docker compose ps` | Show container status and health |
| `docker compose logs -f` | Follow logs of all services |
| `docker compose logs -f backend` | Follow logs of one service (`redis`, `backend`, `frontend`) |
| `docker compose restart backend` | Restart one service |
| `docker compose stop` | Stop containers without removing them |
| `docker compose start` | Start stopped containers |
| `docker compose down` | Stop and remove containers (all in-memory data is cleared) |
| `docker compose down -v` | Also remove anonymous volumes |
| `docker compose config` | Render the final Compose file with `.env` interpolation applied (verify published ports) |

### 5.2 Data inspection and reset

Redis keeps everything in memory with RDB/AOF persistence disabled, so all transactions are
lost when the Redis container is removed or restarted.

```bash
docker compose exec redis redis-cli FLUSHALL     # delete all transactions and reference numbers now
docker compose exec redis redis-cli DBSIZE       # number of keys currently stored
```

### 5.3 Endpoints after `docker compose up --build -d`

| URL | What |
| --- | --- |
| `http://localhost:3000` | UI (nginx serves the SPA and proxies `/transactions` to the backend) |
| `http://localhost:8080/transactions` | REST API directly |
| `http://localhost:8080/actuator/health` | Health check (includes Redis connectivity) |

Ports come from `.env` (`FRONTEND_PORT`, `BACKEND_PORT`). Redis stays internal to the Compose
network and is not published on the host.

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
   - Otherwise, if every node is a Docker container with `ctr` (Docker Desktop's kind node, kind, k3d): `docker save` → `docker cp` into each node → `ctr -n k8s.io images import` (also loads `redis:7-alpine`).
   - Otherwise falls back to `kind load docker-image` or `minikube image load` when those CLIs are present.
4. Apply `k8s/`, then either update Deployment images (registry mode) or `kubectl rollout restart` backend and frontend (local mode, so `:latest` pods pick up new images).
5. Wait for `deployment/redis`, `deployment/backend`, `deployment/frontend` rollouts (180s timeout each).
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
docker save -o homework-k8s-images.tar homework-backend:latest homework-frontend:latest redis:7-alpine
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
| `kubectl -n homework logs -f deployment/redis` | Follow Redis logs |
| `kubectl -n homework rollout status deployment/backend --timeout=180s` | Wait for a rollout to finish (same for `frontend`, `redis`) |
| `kubectl -n homework rollout restart deployment/backend` | Recreate backend pods (needed after loading a new `:latest` image) |
| `kubectl -n homework rollout restart deployment/frontend` | Recreate frontend pods |
| `kubectl -n homework set image deployment/backend backend=<registry>/homework-backend:<tag>` | Point the backend Deployment at a pushed image |
| `kubectl -n homework set image deployment/frontend frontend=<registry>/homework-frontend:<tag>` | Point the frontend Deployment at a pushed image |
| `kubectl -n homework exec deployment/redis -- redis-cli FLUSHALL` | Clear all transactions |
| `kubectl -n homework exec deployment/redis -- redis-cli DBSIZE` | Count Redis keys |
| `kubectl -n homework delete pod -l app=redis` | Restart the Redis pod (its memory-backed `emptyDir` data is cleared) |
| `kubectl delete -f k8s/` | Delete all resources created by the manifests |

> The frontend nginx resolves `BACKEND_URL` (default `http://backend:8080`, overridden in
> `k8s/30-frontend.yaml` to `http://backend.homework.svc.cluster.local:8080`). Renaming the
> backend Service requires updating that value.

---

## 7. Load testing (k6)

Scenarios run inside the `grafana/k6` Docker image against a running deployment.

### 7.1 Target backend

The scenarios run inside the `grafana/k6` Docker image, so Node.js and Docker are required in
both modes. Pick the commands that match how the backend is running.

**Local run** (`mvn spring-boot:run`, section 4): nothing else to start. The runner defaults to
`http://host.docker.internal:8080`, which reaches the backend on the host from inside the k6
container. Do not pass `--network homework_default` — that Docker network only exists for the
Compose stack. Reset data with `redis-cli FLUSHALL`.

**Docker Compose** (section 5): start the API stack and wait for it to be healthy:

```bash
# from the repository root
docker compose up --build -d redis backend
docker compose ps                              # wait until backend is healthy
curl http://localhost:8080/actuator/health
```

The default target goes through Docker Desktop host port forwarding; adding
`--network homework_default` joins the Compose network and calls `http://backend:8080` directly.
Reset data with `docker compose exec redis redis-cli FLUSHALL`.

### 7.2 Runner options (`loadtest/run.mjs`)

```bash
node loadtest/run.mjs --help
```

| Option | Alias | Default | Meaning |
| --- | --- | --- | --- |
| `SCENARIO` (positional) | — | — (required) | Scenario name matching `loadtest/<name>.js` |
| `--scenario NAME` | `-s` | — (required) | Same as the positional argument |
| `--base-url URL` | `-b` | `http://host.docker.internal:8080` (or `http://backend:8080` when `--network` is used) | Target API base URL, passed to k6 as `BASE_URL` |
| `--env KEY=VALUE` | `-e` | — | Scenario knob (e.g. `VUS=50`); repeatable |
| `--network NAME` | `-n` | — | Attach the k6 container to an existing Docker network (e.g. `homework_default`) and switch the default target to `http://backend:8080` |
| `--image IMAGE` | `-i` | `grafana/k6:latest` | k6 Docker image to run |
| `--help` | `-h` | — | Print usage and the list of scenarios found in `loadtest/` |

Notes:

- The runner requires Node.js and Docker; it works identically on Windows, macOS and Linux.
- The k6 exit code is propagated: a failed threshold makes the runner exit non-zero.
- `--network homework_default` bypasses Docker Desktop host port forwarding. Use it when
  high-rate runs hit sporadic `dial: i/o timeout` through `host.docker.internal`. It only works
  with the Compose stack (the local-run backend is not on that network). The network name is
  `<compose-project>_default` — `homework_default` when Compose runs from this folder. An
  explicit `--base-url` always overrides both defaults.
- If `BACKEND_PORT` is not `8080`, pass
  `--base-url http://host.docker.internal:<BACKEND_PORT>`.

### 7.3 Scenario reference

Shared ramp knobs (all `*-vu` scenarios):

| Variable | Default | Meaning |
| --- | --- | --- |
| `VUS` | `10` | VU count reached at the end of the linear 0 → VUS ramp |
| `DURATION` | `30s` | Duration of the linear ramp |

| Scenario | Target workflow | Data requirement | Extra knobs |
| --- | --- | --- | --- |
| `create-vu` | `POST /transactions` with unique reference numbers; only 200 expected | None; each run accumulates rows and reference keys in Redis (no expiry) | `VUS`, `DURATION` |
| `list-vu` | `GET /transactions?start=<random 0–200>&pageSize=<PAGE_SIZE>`; 200 with `data` array and numeric `total` | Seed rows first for realistic results | `VUS`, `DURATION`, `PAGE_SIZE` (default `20`, range `1–100`) |
| `modify-vu` | Lists the first 100 rows, then `PATCH`es every row with new random values; only 200 expected | ≥ 100 existing rows (no seeding) | `VUS`, `DURATION` |
| `delete-vu` | Lists the first 100 rows, then `DELETE`s every row; 200 and 404 both accepted | ≥ 100 existing rows; **destructive** — repopulate before rerunning | `VUS`, `DURATION` |
| `mixed-vu` | 80% list (random start 0–200, pageSize 20), ~6.67% each create/modify/delete; modify/delete accept 200 or 404 | Existing rows required — `setup()` lists a 100-row page and aborts if empty | `VUS`, `DURATION` |

Thresholds: `checks rate==1`, `http_req_failed rate<0.01`,
`http_req_duration p(95)<100ms`, `p(99)<200ms`.

Key metrics in the k6 summary:

| Metric | Meaning |
| --- | --- |
| `qps` | Custom Trend sampled roughly once per second from the test-wide completed-iteration rate; **`qps` max is the peak QPS** during the ramp |
| `iterations/s` | Average completed iterations per second over the whole run |
| `http_reqs/s` | Total HTTP request rate across all endpoints in the scenario |
| `mixed_list_ops`, `mixed_create_ops`, `mixed_modify_ops`, `mixed_delete_ops` | Actual operation split in `mixed-vu` |

For `modify-vu`, `delete-vu` and `mixed-vu`, write requests are the `qps` unit (for
`modify-vu`/`delete-vu`, completed batches × 100-row page size); `iterations/s` counts batches.

### 7.4 Runner examples

Commands without `--network` work in both modes; the `--network homework_default` lines apply
only to the Compose stack.

```bash
# from the repository root (or `cd loadtest` and run `node run.mjs ...`)

# Create ramp
node loadtest/run.mjs create-vu
node loadtest/run.mjs create-vu -e VUS=50
node loadtest/run.mjs create-vu -e VUS=100 -e DURATION=60s
node loadtest/run.mjs create-vu --network homework_default -e VUS=50

# List ramp
node loadtest/run.mjs list-vu
node loadtest/run.mjs list-vu -e VUS=50 -e PAGE_SIZE=100
node loadtest/run.mjs list-vu --network homework_default -e VUS=50

# Modify batch ramp
node loadtest/run.mjs modify-vu
node loadtest/run.mjs modify-vu -e VUS=50 -e DURATION=60s
node loadtest/run.mjs modify-vu --network homework_default -e VUS=50

# Delete batch ramp
node loadtest/run.mjs delete-vu
node loadtest/run.mjs delete-vu -e VUS=20

# Mixed workload ramp
node loadtest/run.mjs mixed-vu
node loadtest/run.mjs mixed-vu -e VUS=100 -e DURATION=60s
node loadtest/run.mjs mixed-vu --network homework_default -e VUS=100
```

### 7.5 Recommended full sequence

```bash
# Docker Compose only; skip when the backend is running locally
docker compose up --build -d redis backend

# Reset data first (local run: redis-cli FLUSHALL)
docker compose exec redis redis-cli FLUSHALL

# Populate data: create-vu stores one row per successful create; run it long enough to seed >= 100 rows
node loadtest/run.mjs create-vu -e VUS=20 -e DURATION=20s

node loadtest/run.mjs modify-vu -e VUS=30 -e DURATION=30s
node loadtest/run.mjs list-vu -e VUS=50 -e DURATION=30s
node loadtest/run.mjs mixed-vu -e VUS=50 -e DURATION=30s
node loadtest/run.mjs delete-vu -e VUS=20 -e DURATION=20s   # destructive: removes rows

# Reset data again (local run: redis-cli FLUSHALL)
docker compose exec redis redis-cli FLUSHALL
```

### 7.6 Running k6 directly (without the runner)

The `host.docker.internal` form works with either local run or Compose; the
`--network homework_default` form applies only to the Compose stack.

Bash / Git Bash / WSL:

```bash
cd loadtest

# Reach the backend through Docker Desktop host port forwarding
docker run --rm --add-host=host.docker.internal:host-gateway \
  -v "$(pwd):/scripts" -w /scripts \
  -e BASE_URL=http://host.docker.internal:8080 \
  grafana/k6 run list-vu.js

# Join the Compose network and call the backend container directly
docker run --rm --network homework_default \
  -v "$(pwd):/scripts" -w /scripts \
  -e BASE_URL=http://backend:8080 \
  grafana/k6 run list-vu.js

# Pass scenario knobs the same way
docker run --rm --add-host=host.docker.internal:host-gateway \
  -v "$(pwd):/scripts" -w /scripts \
  -e BASE_URL=http://host.docker.internal:8080 \
  -e VUS=50 -e DURATION=60s \
  grafana/k6 run create-vu.js
```

PowerShell:

```powershell
cd loadtest

docker run --rm --add-host=host.docker.internal:host-gateway `
  -v "${PWD}:/scripts" -w /scripts `
  -e BASE_URL=http://host.docker.internal:8080 `
  grafana/k6 run list-vu.js

docker run --rm --network homework_default `
  -v "${PWD}:/scripts" -w /scripts `
  -e BASE_URL=http://backend:8080 `
  grafana/k6 run list-vu.js
```

A local k6 binary works too — use `http://localhost:8080` as the target:

```bash
cd loadtest
BASE_URL=http://localhost:8080 k6 run list-vu.js
```

---

## 8. REST API reference and curl commands

Base URL: `http://localhost:8080` (`BACKEND_PORT` from `.env`).

### 8.1 Endpoints

| Method | Path | Description | Success | Error responses |
| --- | --- | --- | --- | --- |
| `POST` | `/transactions` | Create a transaction; reserves `referenceNo` atomically (`SET NX`), assigns a Snowflake id, `version = 0`, `createdAt = updatedAt = now` | `200`, empty body | `400` Bean Validation failure, malformed body or unknown enum; `409` duplicate `referenceNo` |
| `GET` | `/transactions?start=&pageSize=` | List a page (`data`) plus total count (`total`) | `200`, JSON | `400` `pageSize` outside 0–100 or non-numeric parameter |
| `PATCH` | `/transactions` | Modify an existing transaction (body includes `id`); preserves `createdAt` and `referenceNo` (immutable), updates `updatedAt`, increments `version` | `200`, empty body | `400` Bean Validation failure or malformed body; `404` id not found |
| `DELETE` | `/transactions/{id}` | Delete a transaction | `200`, empty body | `400` non-numeric id; `404` id not found |
| `GET` | `/actuator/health` | Health (includes Redis connectivity; `503` when DOWN) | `200` UP | `503` DOWN |
| `GET` | `/actuator/health/liveness` | Liveness group | `200` | — |
| `GET` | `/actuator/health/readiness` | Readiness group | `200` | — |

Request body fields (`POST`; `PATCH` sends `id` plus the mutable fields, never `referenceNo`):

| Field | Type | Notes |
| --- | --- | --- |
| `id` | number or string | `PATCH` only, required; matches the string id returned by `GET` |
| `referenceNo` | string | `POST` only, required; 1–128 characters; unique (duplicates rejected with 409) and immutable after creation |
| `sourceAccount` | string | Required; 1–64 characters |
| `targetAccount` | string / null | Optional, max 64 characters; required (non-blank) for `TRANSFER` and `PAYMENT` |
| `amount` | number (decimal) | Required; greater than 0, at most 15 integer digits and 2 decimal places |
| `type` | string | Required; `DEPOSIT` \| `WITHDRAWAL` \| `TRANSFER` \| `PAYMENT` |
| `status` | string | Required; `PENDING` \| `COMPLETED` \| `FAILED` \| `REVERSED` |

`PATCH` replaces all mutable fields, so every field except `targetAccount` must be supplied even when unchanged.

List response row fields:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | 64-bit id serialized as string |
| `referenceNo`, `sourceAccount`, `targetAccount` | string | As stored |
| `amount` | number | As stored |
| `type`, `status` | string | Enum names |
| `createdAt`, `updatedAt` | string (ISO-8601 Instant) | Timestamps |
| `version` | number | Starts at 0, +1 on each modify |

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
| `409` | `Conflict` | `Transaction with the same reference number already exists` |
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
# referenceNo is immutable: PATCH does not accept it (a referenceNo in the body is ignored).
curl -i -X PATCH http://localhost:8080/transactions \
  -H "Content-Type: application/json" \
  -d '{"id":"<id-from-list>","sourceAccount":"ACC-010","targetAccount":"ACC-020","amount":99.99,"type":"PAYMENT","status":"REVERSED"}'

# Modify a missing transaction (404)
curl -i -X PATCH http://localhost:8080/transactions \
  -H "Content-Type: application/json" \
  -d '{"id":999,"sourceAccount":"ACC-010","targetAccount":"ACC-020","amount":10,"type":"PAYMENT","status":"PENDING"}'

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

See [docker-pull-troubleshooting.md](docker-pull-troubleshooting.md) for the full analysis.
Quick commands:

```powershell
# Show the mirrors the daemon is configured to use
docker info --format "{{json .RegistryConfig}}"

# Probe mirror v2 endpoints (401 = alive, 403/timeout = dead)
foreach ($m in @("https://docker.1ms.run/","https://docker.m.daocloud.io/","https://docker.xuanyuan.me/","https://public.ecr.aws/")) {
  $code = curl.exe -sS -m 8 -o NUL -w "%{http_code}" "$($m)v2/" 2>&1
  Write-Output "$m -> $code"
}

# Pull explicitly through a working mirror and re-tag to the standard name
docker pull docker.1ms.run/library/redis:7-alpine
docker tag docker.1ms.run/library/redis:7-alpine redis:7-alpine
docker image ls redis
docker run --rm redis:7-alpine redis-server --version
```

If pulling `grafana/k6:latest` hangs for the load-test runner, pull it through a working mirror
and pass it with `--image` (or re-tag it as `grafana/k6:latest`):

```bash
docker pull docker.1ms.run/grafana/k6:latest
node loadtest/run.mjs list-vu --image docker.1ms.run/grafana/k6:latest
```

### 9.2 Common issues

| Symptom | Cause / fix |
| --- | --- |
| Backend fails to start locally with Redis connection errors | No Redis on `localhost:6379`. Start a local Redis reachable on port 6379 (section 4.1); note the Compose `redis` service is not published on the host |
| `/actuator/health` returns 503 / DOWN | Redis is unreachable from the backend. Check `docker compose ps`, container logs, and `SPRING_DATA_REDIS_HOST` |
| Vite dev server exits immediately | `FRONTEND_PORT` is already in use; `strictPort` is enabled so it fails instead of switching ports. Free the port or change `.env` |
| `docker compose` publishes unexpected ports | Check `.env` and run `docker compose config` |
| Frontend changes not visible in Kubernetes | Manifests use `:latest` with `imagePullPolicy: IfNotPresent`. Re-run `deploy-k8s.ps1` / `deploy-k8s.sh`, or load the new image and run `kubectl -n homework rollout restart deployment/frontend` (same for `backend`) |
| Frontend calls fail in `npm run preview` | Preview serves the static build only; API proxying is configured for the Vite dev server and the nginx container, not preview |
| `delete-vu` or `modify-vu` checks fail on a small dataset | Fewer than 100 rows in Redis. Seed with `create-vu` (or the UI/API) before running; delete-vu shrinks the dataset as it runs |
| `mixed-vu` aborts during setup with "Setup list returned no rows" | Redis is empty. Seed rows first |
| `node run.mjs ... --network homework_default` says the network was not found | The Compose stack is not running or the project folder/network name differs; run `docker network ls` and pass the actual name |
| `node run.mjs` cannot reach the API through `host.docker.internal` under load | Run with `--network homework_default` so k6 calls `http://backend:8080` directly |
| Stale data between load-test runs | Reset Redis with `docker compose exec redis redis-cli FLUSHALL` |
| Leftover Kubernetes resources | `kubectl delete -f k8s/` |
