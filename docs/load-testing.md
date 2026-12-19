# Load testing

English | [简体中文](zh/load-testing.md)

Load tests are written with [k6](https://k6.io) and live in `loadtest/`. The Node.js runner
(`loadtest/run.mjs`) starts k6 in Docker, so it needs Node.js and Docker. Run the commands from
the repository root.

Load tests run against the Docker Compose stack: the runner joins the Compose network with
`--network homework_default` and k6 calls the backend container directly at
`http://backend:8080`, bypassing Docker host port forwarding. This works the same way on
Windows, macOS and Linux.

## 1. Start the backend

Start the services (the first start builds the images and can take a while):

```bash
docker compose up -d
```

## 2. Seed data

Generate data directly with the load-test script:

```bash
node loadtest/run.mjs create-vu --network homework_default -e VUS=30 -e DURATION=60s
```

- `VUS=30`: peak number of virtual users; concurrency ramps linearly from 0 to 30
- `DURATION=60s`: ramp duration — concurrency grows from 0 to 30 over 60 seconds

The run keeps calling `POST /transactions`, usually producing several hundred thousand rows (the
actual count depends on machine performance; just check the total count shown in the frontend UI,
and increase `VUS` or `DURATION` if it falls short).

## 3. Run load scenarios

```bash
node loadtest/run.mjs create-vu --network homework_default -e VUS=30 -e DURATION=60s   # ramp load on POST /transactions
node loadtest/run.mjs list-vu --network homework_default -e VUS=30 -e DURATION=60s     # ramp load on GET /transactions
node loadtest/run.mjs modify-vu --network homework_default -e VUS=30 -e DURATION=60s   # list + PATCH 100 rows, needs >= 100 rows
node loadtest/run.mjs delete-vu --network homework_default -e VUS=30 -e DURATION=60s   # list + DELETE 100 rows, destructive, needs >= 100 rows
node loadtest/run.mjs mixed-vu --network homework_default -e VUS=30 -e DURATION=60s    # 80% reads / 20% writes, needs existing rows
```

Any `*-vu` scenario also accepts `-e HOLD=30s`: after the ramp reaches `VUS`, the run keeps
that concurrency for the given duration, so the result includes a steady-state window instead
of only the moving ramp.

The first run pulls the k6 image `grafana/k6:latest`; if it cannot be pulled, use another registry
with `--image`, e.g. `--image docker.1ms.run/grafana/k6:latest`.

To reset the data between runs, restart the backend container with
`docker compose restart backend` (the in-memory H2 database lives in the container and is cleared
on restart).

When done, stop the Compose stack with `docker compose down`.

Local measurement (ramping `mixed-vu`):

```bash
node loadtest/run.mjs mixed-vu --network homework_default -e VUS=100 -e DURATION=60s
```

At around `qps` 8000 the CPU is saturated and performance hits the bottleneck (the load
generator and the target service share the same machine's CPU). In real projects the load
generator and the target service should run on separate machines, and performance should
be observed per specific resource (CPU, memory, network, etc.).

## 4. Reports

Every run writes two files to `reports/` at the repository root (pass `--no-report` to skip
both):

- `reports/<scenario>-<timestamp>.json` — k6's native `--summary-export` output: raw metrics,
  checks and threshold results.
- `reports/<scenario>-<timestamp>.html` — a self-contained HTML report rendered by the runner
  from that JSON: PASS/FAIL verdict, key metric cards, timeline charts (per-second request
  rate, latency avg/p95/p99 and, for `mixed-vu`, request rate per operation), the
  per-operation breakdown of `mixed-vu` (latency from the `mixed_<op>_duration` Trends),
  threshold results, checks and all k6 metrics.

Open the HTML file directly in a browser; it loads no external assets. The timeline charts
are built from per-second bucket metrics (`timeline_*`, recorded by `lib/timeline.js`); when
a summary has no such metrics the Timeline section is omitted. If k6 exits before it
can write the summary (for example an aborted `setup()`), the runner prints a warning and skips
the HTML report while still propagating k6's exit code.

Full option and scenario reference: [manual.md](manual.md#7-load-testing-k6).
