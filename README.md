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

| URL | |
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

See [docs/load-testing.en.md](docs/load-testing.en.md).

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
Docker pull issues behind registry mirrors: [docs/docker-pull-troubleshooting.md](docs/docker-pull-troubleshooting.md).
