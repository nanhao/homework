# Docker pull hangs for `redis:7-alpine` behind Chinese registry mirrors

English | [简体中文](zh/docker-pull-troubleshooting.md)

- Date: 2026-12-18
- Environment: Windows + Docker Desktop (Linux containers), Docker CLI in PowerShell

## Symptom

With domestic mirrors configured in Docker Desktop (`Settings -> Docker Engine`):

```json
"registry-mirrors": [
  "https://docker.1ms.run/",
  "https://docker.m.daocloud.io/",
  "https://docker.xuanyuan.me/"
]
```

- `docker pull redis:6-alpine` finished successfully (the image was already present locally, so this was not proof the mirrors worked).
- `docker pull redis:7-alpine` hung with no progress.
- `docker manifest inspect redis:7-alpine` also hung (timed out after 25s).

## Diagnosis

1. Check which mirrors the daemon is actually using:

   ```powershell
   docker info --format "{{json .RegistryConfig}}"
   ```

2. Probe each mirror's v2 endpoint:

   ```powershell
   foreach ($m in @("https://docker.1ms.run/","https://docker.m.daocloud.io/","https://docker.xuanyuan.me/","https://public.ecr.aws/")) {
     $code = curl.exe -sS -m 8 -o NUL -w "%{http_code}" "$($m)v2/" 2>&1
     Write-Output "$m -> $code"
   }
   ```

   Results:

   | Mirror                     | Result | Status                     |
   | -------------------------- | ------ | -------------------------- |
   | `docker.1ms.run`           | `401`  | Alive (normal auth challenge) |
   | `docker.m.daocloud.io`     | `401`  | Alive                      |
   | `docker.xuanyuan.me`       | `403`  | Dead / blocked             |
   | `public.ecr.aws`           | `401`  | Alive                      |

3. Pulling directly from the first mirror as an explicit registry worked immediately:

   ```powershell
   docker pull docker.1ms.run/library/redis:7-alpine
   ```

Conclusion: the mirror list contains a dead mirror (`docker.xuanyuan.me`, returns 403),
and the default pull path (mirror chain + fallback to Docker Hub / Docker's CDN) hangs instead
of failing over cleanly. Bypassing the chain by naming a known-good mirror in the image
reference pulls fine.

## Solution

1. Pull explicitly from a working mirror:

   ```powershell
   docker pull docker.1ms.run/library/redis:7-alpine
   ```

2. Re-tag the image to the standard short name so compose files / manifests
   referencing `redis:7-alpine` use the local image without pulling:

   ```powershell
   docker tag docker.1ms.run/library/redis:7-alpine redis:7-alpine
   ```

3. Verify:

   ```powershell
   docker image ls redis
   # redis:6-alpine  3f9c6e23ed6b  42.4MB
   # redis:7-alpine  7f7d30b7fdd0  58.5MB

   docker run --rm redis:7-alpine redis-server --version
   # Redis server v=7.4.12
   ```

4. Optional cleanup of the redundant alias tag:

   ```powershell
   docker rmi docker.1ms.run/library/redis:7-alpine
   ```

## Prevention

- Remove dead mirrors (e.g. `https://docker.xuanyuan.me/`) from `registry-mirrors`
  in Docker Desktop -> Settings -> Docker Engine, then Apply & restart; a dead mirror
  can make default pulls hang while Docker waits on it.
- To test whether a mirror actually works, run `docker pull <mirror-host>/library/<image>:<tag>`
  directly instead of relying on `docker pull <image>:<tag>`.
- `docker pull` succeeding for an already-downloaded tag proves nothing; check
  `docker image ls` first (the output `Image is up to date` means it came from local cache).
- Alternative registries that mirror Docker Hub official images (bypass the mirror config):
  `docker pull public.ecr.aws/docker/library/redis:7-alpine` or
  `docker pull mirror.gcr.io/library/redis:7-alpine`.
