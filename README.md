# homework

English | [简体中文](README.zh-CN.md)

Bank transaction management app: a React UI and a Spring Boot REST API storing transactions in an in-memory Redis store.

## Tech stack

| Part | Technology |
| --- | --- |
| Backend | Java 21, Spring Boot 4.2, Redisson (Redis), MapStruct, Bean Validation, Maven |
| Frontend | React 19, TypeScript, Vite, Vitest |
| Deployment | Docker, Docker Compose, Kubernetes (plain manifests) |
| Load testing | k6, driven by the Node.js runner in `loadtest/` |

Host-facing ports are configured once in `.env` (`FRONTEND_PORT=3000`, `BACKEND_PORT=8080`).

## Assignment notes

1. The assignment requires an in-memory database, so Redis (Redisson) is used as the storage layer.
2. Because no relational database is used, pagination cannot be optimized with SQL; it relies on the Redis cursor (HSCAN) to scan pages, skipping the first `start` entries and then taking `pageSize` entries.
3. For the same reason, optimistic locking is not implemented: the `version` field is incremented, but it is not checked during updates (noted in a code comment).
4. Because there is no relational database, idempotency and duplicate prevention are also a stopgap: an atomic `SET NX` on `referenceNo_<referenceNo>` blocks duplicate creates (the key has no expiry). Real projects usually use expiring Redis keys for deduplication and a unique index as a backstop.
5. The project uses the MyBatis-Plus Snowflake ID generator for demonstration purposes only. This generator does not work in a Kubernetes cluster; real projects need a specially adapted version.

## Run

Pick **any one** of the three deployment options below — they are alternatives, not sequential steps.

### 1. Local

Prerequisites: JDK 21, Maven 3.9+, Node.js 22, and a Redis instance already running on `localhost:6379`.

```bash
# Terminal 1 - backend -> http://localhost:8080
cd backend
mvn spring-boot:run

# Terminal 2 - frontend -> http://localhost:3000
cd frontend
npm install
npm run dev
```

### 2. Docker Compose

Prerequisites: Docker with the Compose plugin.

```bash
docker compose up --build -d
```

If it hangs, it is usually because the Redis image cannot be pulled: `docker-compose.yml`
hardcodes the Redis image as `docker.1ms.run/library/redis:7-alpine` (the `docker.1ms.run` mirror).
To switch mirrors, edit that `image` field directly (see
[docs/docker-pull-troubleshooting.md](docs/docker-pull-troubleshooting.md)).

| URL | Description |
| --- | --- |
| `http://localhost:3000` | UI |
| `http://localhost:8080/transactions` | REST API |

Stop and clear all data (Redis is in-memory only):

```bash
docker compose down
```

### 3. Kubernetes

See [docs/kubernetes.md](docs/kubernetes.md). Only applies when a local Kubernetes cluster is enabled in Docker Desktop.

## Test

```bash
# Backend: API tests (MockMvc with mocked Redis, no Redis server needed) + context test
cd backend
mvn test

# Frontend: Vitest unit and component tests
cd frontend
npm test
```

## Load test

See [docs/load-testing.md](docs/load-testing.md).

## API

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/transactions` | Create (400 on validation failure, 409 on duplicate `referenceNo`) |
| `GET` | `/transactions?start=0&pageSize=10` | List with pagination and `total` (400 when `pageSize` is outside 0–100) |
| `PATCH` | `/transactions` | Modify (400 on validation failure, 404 if missing) |
| `DELETE` | `/transactions/{id}` | Delete (404 if missing) |

```bash
curl -X POST http://localhost:8080/transactions -H "Content-Type: application/json" \
  -d '{"referenceNo":"REF-0001","sourceAccount":"ACC-001","targetAccount":"ACC-002","amount":250.75,"type":"TRANSFER","status":"PENDING"}'
```

Full command reference and directory guide: [docs/manual.md](docs/manual.md).
