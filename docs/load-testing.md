# Load testing

English | [简体中文](zh/load-testing.md)

Load tests are written with [k6](https://k6.io) and live in `loadtest/`. The Node.js runner
(`loadtest/run.mjs`) starts k6 in Docker, so it needs Node.js and Docker regardless of how the
app is running. Run the commands from the repository root.

Pick the section that matches how the backend is running.

## 1. Local run

If the project is started in local-run mode, follow the two steps below.

### Step 1: Seed data

Seed about 500,000 rows:

```bash
node loadtest/run.mjs create-vu -e VUS=30 -e DURATION=60s
```

- `VUS=30`: peak number of virtual users; concurrency ramps linearly from 0 to 30
- `DURATION=60s`: ramp duration — concurrency grows from 0 to 30 over 60 seconds

The run keeps calling `POST /transactions`, usually producing about 500,000 rows (the actual
count depends on machine performance; just check the total count shown in the frontend UI, and
increase `VUS` or `DURATION` if it falls short).

Note: in local-run mode k6 reaches the backend through Docker forwarding, which limits k6
concurrency; start the app with Docker Compose and add the `--network homework_default`
parameter instead.

### Step 2: Run load scenarios

```bash
node loadtest/run.mjs create-vu -e VUS=30 -e DURATION=60s    # ramp load on POST /transactions
node loadtest/run.mjs list-vu -e VUS=30 -e DURATION=60s      # ramp load on GET /transactions
node loadtest/run.mjs modify-vu -e VUS=30 -e DURATION=60s    # list + PATCH 100 rows, needs >= 100 rows
node loadtest/run.mjs delete-vu -e VUS=30 -e DURATION=60s    # list + DELETE 100 rows, destructive, needs >= 100 rows
node loadtest/run.mjs mixed-vu -e VUS=30 -e DURATION=60s     # 80% reads / 20% writes, needs existing rows
```

The first run pulls the k6 image `grafana/k6:latest`; if it cannot be pulled, use another registry
with `--image`, e.g. `--image docker.1ms.run/grafana/k6:latest`.

Reset local Redis with `redis-cli FLUSHALL`.

## 2. Docker Compose

Start the API stack first (or use the full `docker compose up --build -d`):

```bash
docker compose up --build -d redis backend
```

If this hangs, it is usually because the Redis image cannot be pulled: `docker-compose.yml`
hardcodes the image as `docker.1ms.run/library/redis:7-alpine` (the `docker.1ms.run` mirror). To
switch mirrors, edit that `image` field directly (see
[docker-pull-troubleshooting.md](docker-pull-troubleshooting.md)).

Then run the same `node loadtest/run.mjs ...` commands as above. The default target is
`http://host.docker.internal:8080`, which goes through the local Docker host port forwarding to
reach the backend and may limit performance; add the `--network homework_default` parameter to
access the backend directly:

```bash
node loadtest/run.mjs create-vu --network homework_default -e VUS=30 -e DURATION=60s
node loadtest/run.mjs list-vu --network homework_default -e VUS=30 -e DURATION=60s
node loadtest/run.mjs modify-vu --network homework_default -e VUS=30 -e DURATION=60s
node loadtest/run.mjs delete-vu --network homework_default -e VUS=30 -e DURATION=60s
node loadtest/run.mjs mixed-vu --network homework_default -e VUS=30 -e DURATION=60s
```

When done, stop the Compose stack with `docker compose down`.

Full option and scenario reference: [manual.md](manual.md#7-load-testing-k6).
